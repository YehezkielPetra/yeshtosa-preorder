import base64
import hashlib
import hmac
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.config import Settings
from app.models.base import OrderStatus, PaymentStatus
from app.models.batch import BatchQuota
from app.models.order import Order
from app.models.payment import Payment
from app.schemas.payment import (
    CronExpireResponse,
    MidtransWebhookPayload,
    WebhookProcessResponse,
)
from app.services.notifications import send_order_notification
from app.services.timezone import ensure_utc

MIDTRANS_SANDBOX_SNAP_URL = "https://app.sandbox.midtrans.com/snap/v1/transactions"
MIDTRANS_PROD_SNAP_URL = "https://app.midtrans.com/snap/v1/transactions"


def is_midtrans_configured(settings: Settings) -> bool:
    key = settings.midtrans_server_key.strip()
    return bool(key) and "CHANGE_ME" not in key


def compute_midtrans_signature(
    order_id: str,
    status_code: str,
    gross_amount: str,
    server_key: str,
) -> str:
    raw = f"{order_id}{status_code}{gross_amount}{server_key}".encode()
    return hashlib.sha512(raw).hexdigest()


def verify_midtrans_signature(
    payload: MidtransWebhookPayload,
    server_key: str,
) -> bool:
    if not server_key.strip():
        return False
    expected = compute_midtrans_signature(
        payload.order_id,
        payload.status_code,
        payload.gross_amount,
        server_key,
    )
    return hmac.compare_digest(payload.signature_key.strip().lower(), expected.lower())


def parse_gross_amount_rupiah(gross_amount: str) -> int | None:
    try:
        dec = Decimal(gross_amount.strip())
    except InvalidOperation:
        return None
    if dec < 0 or dec != dec.to_integral_value():
        return None
    return int(dec)


def create_midtrans_snap_transaction(
    order: Order,
    settings: Settings,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Buat transaksi Snap Midtrans (sandbox atau produksi).

    Jika MIDTRANS_SERVER_KEY belum diatur pada environment non-produksi, kembalikan
    metadata mode unconfigured agar alur checkout lokal tetap bisa diuji.
    """
    if not is_midtrans_configured(settings):
        return {
            "mode": "unconfigured",
            "snap_token": None,
            "redirect_url": None,
        }

    if settings.app_env == "test" and http_client is None:
        return {
            "mode": "midtrans_sandbox",
            "snap_token": f"test-snap-{order.code}",
            "redirect_url": f"https://app.sandbox.midtrans.com/snap/v4/redirection/test-{order.code}",
        }

    url = MIDTRANS_PROD_SNAP_URL if settings.midtrans_is_production else MIDTRANS_SANDBOX_SNAP_URL
    mode = "midtrans_production" if settings.midtrans_is_production else "midtrans_sandbox"
    auth_raw = f"{settings.midtrans_server_key}:".encode()
    auth_header = "Basic " + base64.b64encode(auth_raw).decode("ascii")

    body: dict[str, Any] = {
        "transaction_details": {
            "order_id": order.code,
            "gross_amount": order.total,
        },
        "customer_details": {
            "first_name": order.customer_name,
            "phone": order.phone,
        },
        "enabled_payments": [
            "other_qris",
            "gopay",
            "shopeepay",
            "bca_va",
            "bni_va",
            "bri_va",
            "mandiri_va",
            "permata_va",
        ],
        "expiry": {
            "unit": "minutes",
            "duration": 30,
        },
    }

    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": auth_header,
    }

    try:
        if http_client is not None:
            resp = http_client.post(url, json=body, headers=headers, timeout=15.0)
        else:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(url, json=body, headers=headers)
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPError as exc:
        return {
            "mode": mode,
            "snap_token": None,
            "redirect_url": None,
            "gateway_error": str(exc),
        }

    return {
        "mode": mode,
        "snap_token": data.get("token"),
        "redirect_url": data.get("redirect_url"),
    }


def ensure_payment_record_for_order(
    db: Session,
    order: Order,
    settings: Settings,
    http_client: httpx.Client | None = None,
) -> Payment:
    existing = db.scalar(select(Payment).where(Payment.order_id == order.id).limit(1))
    if existing is not None:
        raw = existing.raw_payload or {}
        if raw.get("redirect_url") or not is_midtrans_configured(settings):
            return existing
        snap_info = create_midtrans_snap_transaction(order, settings, http_client=http_client)
        existing.raw_payload = {**raw, **snap_info}
        db.commit()
        db.refresh(existing)
        return existing

    snap_info = create_midtrans_snap_transaction(order, settings, http_client=http_client)
    payment = Payment(
        order_id=order.id,
        gateway_ref=order.code,
        status=PaymentStatus.PENDING.value,
        amount=order.total,
        raw_payload=snap_info,
        paid_at=None,
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return payment


def restore_order_quota_once(db: Session, order_id: int) -> bool:
    """Kembalikan kuota batch tepat satu kali secara atomik.

    Memakai UPDATE kondisional pada `orders.quota_restored = FALSE` agar tidak pernah
    mengembalikan kuota dua kali meskipun cron expire dan webhook datang bersamaan.
    """
    claim = db.execute(
        update(Order)
        .where(Order.id == order_id, Order.quota_restored.is_(False))
        .values(quota_restored=True)
    )
    if claim.rowcount != 1:
        return False

    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
    )
    if order is None:
        return False

    qty_by_variant: dict[int, int] = defaultdict(int)
    for item in order.items:
        qty_by_variant[item.variant_id] += item.qty

    for variant_id in sorted(qty_by_variant.keys()):
        qty_to_return = qty_by_variant[variant_id]
        bq = db.scalar(
            select(BatchQuota).where(
                BatchQuota.batch_id == order.batch_id,
                BatchQuota.variant_id == variant_id,
            )
        )
        if bq is not None:
            new_reserved = max(0, bq.reserved - qty_to_return)
            db.execute(
                update(BatchQuota)
                .where(BatchQuota.id == bq.id)
                .values(reserved=new_reserved)
            )

    return True


def _map_midtrans_status(
    transaction_status: str,
    fraud_status: str | None,
) -> PaymentStatus:
    normalized = transaction_status.strip().lower()
    fraud = (fraud_status or "").strip().lower()

    if normalized == "settlement":
        return PaymentStatus.SETTLEMENT
    if normalized == "capture":
        if fraud in ("", "accept"):
            return PaymentStatus.SETTLEMENT
        return PaymentStatus.PENDING
    if normalized == "pending":
        return PaymentStatus.PENDING
    if normalized == "expire":
        return PaymentStatus.EXPIRE
    if normalized == "cancel":
        return PaymentStatus.CANCEL
    if normalized == "deny":
        return PaymentStatus.DENY
    if normalized in ("refund", "partial_refund"):
        return PaymentStatus.REFUND
    return PaymentStatus.PENDING


def process_midtrans_webhook(
    db: Session,
    payload: MidtransWebhookPayload,
    settings: Settings,
    now_utc: datetime | None = None,
) -> WebhookProcessResponse:
    """Proses webhook Midtrans secara terverifikasi, cocok nominal, dan idempoten."""
    if not verify_midtrans_signature(payload, settings.midtrans_server_key):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Signature webhook Midtrans tidak valid",
        )

    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.code == payload.order_id)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )

    paid_amount = parse_gross_amount_rupiah(payload.gross_amount)
    if paid_amount is None or paid_amount != order.total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nominal pembayaran tidak sesuai dengan total pesanan",
        )

    current_utc = ensure_utc(now_utc or datetime.now(UTC))
    mapped_payment_status = _map_midtrans_status(
        payload.transaction_status,
        payload.fraud_status,
    )

    payment = db.scalar(select(Payment).where(Payment.gateway_ref == order.code))
    if payment is None:
        payment = Payment(
            order_id=order.id,
            gateway_ref=order.code,
            status=PaymentStatus.PENDING.value,
            amount=order.total,
            raw_payload={},
            paid_at=None,
        )
        db.add(payment)
        db.flush()

    raw_snapshot = {**(payment.raw_payload or {}), "last_webhook": payload.to_raw_dict()}
    idempotent = False
    flagged_for_review = False

    if mapped_payment_status == PaymentStatus.SETTLEMENT:
        # Idempotensi: sudah tercatat settlement sebelumnya
        if payment.status == PaymentStatus.SETTLEMENT.value and order.status in (
            OrderStatus.DIBAYAR.value,
            OrderStatus.DIPROSES.value,
            OrderStatus.SIAP.value,
            OrderStatus.SELESAI.value,
        ):
            idempotent = True
        elif order.status in (OrderStatus.KEDALUWARSA.value, OrderStatus.DIBATALKAN.value):
            # Aturan bisnis #6: pembayaran masuk setelah kedaluwarsa/batal -> tandai review admin
            if payment.status == PaymentStatus.SETTLEMENT.value and order.needs_admin_review:
                idempotent = True
            else:
                order.needs_admin_review = True
                payment.status = PaymentStatus.SETTLEMENT.value
                payment.paid_at = payment.paid_at or current_utc
                payment.raw_payload = raw_snapshot
            flagged_for_review = True
        else:
            order.status = OrderStatus.DIBAYAR.value
            payment.status = PaymentStatus.SETTLEMENT.value
            payment.paid_at = payment.paid_at or current_utc
            payment.raw_payload = raw_snapshot
            send_order_notification(db, order, "PAYMENT_PAID", settings=settings)

    elif mapped_payment_status == PaymentStatus.EXPIRE:
        if order.status == OrderStatus.MENUNGGU_BAYAR.value:
            order.status = OrderStatus.KEDALUWARSA.value
            restore_order_quota_once(db, order.id)
            payment.status = PaymentStatus.EXPIRE.value
            payment.raw_payload = raw_snapshot
            send_order_notification(db, order, "ORDER_EXPIRED", settings=settings)
        else:
            idempotent = True

    elif mapped_payment_status in (PaymentStatus.CANCEL, PaymentStatus.DENY):
        if order.status == OrderStatus.MENUNGGU_BAYAR.value:
            order.status = OrderStatus.DIBATALKAN.value
            restore_order_quota_once(db, order.id)
            payment.status = mapped_payment_status.value
            payment.raw_payload = raw_snapshot
        else:
            idempotent = True

    elif mapped_payment_status == PaymentStatus.REFUND:
        payment.status = PaymentStatus.REFUND.value
        payment.raw_payload = raw_snapshot

    else:
        # PENDING: simpan payload terbaru tanpa mengubah status jika sudah lanjut
        if payment.status == PaymentStatus.PENDING.value:
            payment.raw_payload = raw_snapshot
        else:
            idempotent = True

    db.commit()
    return WebhookProcessResponse(
        status="ok",
        order_code=order.code,
        order_status=order.status,
        payment_status=payment.status,
        idempotent=idempotent,
        flagged_for_review=flagged_for_review,
    )


def expire_overdue_orders(
    db: Session,
    now_utc: datetime | None = None,
    settings: Settings | None = None,
) -> CronExpireResponse:
    """Kedaluwarsakan pesanan MENUNGGU_BAYAR yang melewati expires_at dan kembalikan kuota 1x."""
    current_utc = ensure_utc(now_utc or datetime.now(UTC))

    candidates = db.scalars(
        select(Order)
        .options(selectinload(Order.items))
        .where(
            Order.status == OrderStatus.MENUNGGU_BAYAR.value,
            Order.expires_at <= current_utc,
        )
    ).all()

    restored_codes: list[str] = []
    for order in candidates:
        updated = db.execute(
            update(Order)
            .where(
                Order.id == order.id,
                Order.status == OrderStatus.MENUNGGU_BAYAR.value,
            )
            .values(status=OrderStatus.KEDALUWARSA.value)
        )
        if updated.rowcount == 1:
            order.status = OrderStatus.KEDALUWARSA.value
            restore_order_quota_once(db, order.id)
            db.execute(
                update(Payment)
                .where(
                    Payment.order_id == order.id,
                    Payment.status == PaymentStatus.PENDING.value,
                )
                .values(status=PaymentStatus.EXPIRE.value)
            )
            send_order_notification(db, order, "ORDER_EXPIRED", settings=settings)
            restored_codes.append(order.code)

    db.commit()
    return CronExpireResponse(
        checked_at_utc=current_utc,
        expired_count=len(restored_codes),
        restored_order_codes=restored_codes,
    )
