from datetime import UTC, datetime, timedelta

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.batch import Batch, BatchQuota
from app.models.order import Order
from app.models.payment import Payment
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.services.payments import (
    compute_midtrans_signature,
    create_midtrans_snap_transaction,
)


def _create_batch_and_order(
    client: TestClient,
    db: Session,
    quota: int = 10,
    qty: int = 2,
) -> tuple[dict[str, object], int, int]:
    loc = db.scalar(select(StoreLocation).where(StoreLocation.slug == "makassar"))
    assert loc is not None
    prod = db.scalar(select(Product).where(Product.slug == "gogos-pedas"))
    assert prod is not None
    variant = db.scalar(
        select(ProductVariant)
        .where(ProductVariant.product_id == prod.id)
        .order_by(ProductVariant.sort_order.asc())
    )
    assert variant is not None

    now_utc = datetime.now(UTC)
    batch = Batch(
        location_id=loc.id,
        fulfill_date=(now_utc + timedelta(days=2)).date(),
        order_deadline=now_utc + timedelta(hours=24),
        is_open=True,
        notes="Batch bayar",
    )
    batch.quotas.append(BatchQuota(variant_id=variant.id, quota=quota, reserved=0))
    db.add(batch)
    db.commit()

    resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch.id,
            "customer_name": "Andi Baso",
            "phone": "081234567890",
            "method": "AMBIL",
            "time_slot": "14.00 - 16.00",
            "customer_timezone": "Asia/Makassar",
            "items": [{"variant_id": variant.id, "qty": qty}],
        },
    )
    assert resp.status_code == 201
    return resp.json(), batch.id, variant.id


def test_midtrans_snap_transaction_call_parses_redirect_url(
    db_session: Session,
    test_settings: Settings,
    client: TestClient,
) -> None:
    order_data, _, _ = _create_batch_and_order(client, db_session, quota=10, qty=1)
    order = db_session.scalar(select(Order).where(Order.code == order_data["code"]))
    assert order is not None

    def mock_handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/snap/v1/transactions"
        assert request.headers["Authorization"].startswith("Basic ")
        return httpx.Response(
            201,
            json={
                "token": "snap-token-abc123",
                "redirect_url": "https://app.sandbox.midtrans.com/snap/v4/redirection/snap-token-abc123",
            },
        )

    transport = httpx.MockTransport(mock_handler)
    with httpx.Client(transport=transport) as mock_client:
        snap = create_midtrans_snap_transaction(order, test_settings, http_client=mock_client)

    assert snap["mode"] == "midtrans_sandbox"
    assert snap["snap_token"] == "snap-token-abc123"
    assert snap["redirect_url"].endswith("snap-token-abc123")


def test_webhook_verifies_signature_and_amount_and_is_idempotent(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    order_data, batch_id, variant_id = _create_batch_and_order(client, db_session, quota=10, qty=2)
    order_code = str(order_data["code"])
    gross_amount = f"{order_data['total']}.00"

    # 1. Signature salah -> 403
    bad_sig = client.post(
        "/api/webhooks/midtrans",
        json={
            "order_id": order_code,
            "status_code": "200",
            "gross_amount": gross_amount,
            "signature_key": "invalid-signature",
            "transaction_status": "settlement",
        },
    )
    assert bad_sig.status_code == 403

    # 2. Nominal salah (walau signature valid untuk nominal salah) -> 400
    wrong_amount = "1000.00"
    wrong_sig = compute_midtrans_signature(
        order_code, "200", wrong_amount, test_settings.midtrans_server_key
    )
    bad_amt = client.post(
        "/api/webhooks/midtrans",
        json={
            "order_id": order_code,
            "status_code": "200",
            "gross_amount": wrong_amount,
            "signature_key": wrong_sig,
            "transaction_status": "settlement",
        },
    )
    assert bad_amt.status_code == 400

    # 3. Webhook settlement valid pertama -> status DIBAYAR
    valid_sig = compute_midtrans_signature(
        order_code, "200", gross_amount, test_settings.midtrans_server_key
    )
    payload = {
        "order_id": order_code,
        "status_code": "200",
        "gross_amount": gross_amount,
        "signature_key": valid_sig,
        "transaction_status": "settlement",
        "payment_type": "qris",
    }
    first = client.post("/api/webhooks/midtrans", json=payload)
    assert first.status_code == 200
    assert first.json()["order_status"] == "DIBAYAR"
    assert first.json()["idempotent"] is False

    payment_after_first = db_session.scalar(
        select(Payment).where(Payment.gateway_ref == order_code)
    )
    assert payment_after_first is not None
    first_paid_at = payment_after_first.paid_at
    assert first_paid_at is not None

    # 4. Webhook settlement yang sama dikirim kedua kali -> idempoten, tidak ubah data dua kali
    second = client.post("/api/webhooks/midtrans", json=payload)
    assert second.status_code == 200
    assert second.json()["idempotent"] is True
    assert second.json()["order_status"] == "DIBAYAR"

    db_session.expire_all()
    payment_after_second = db_session.scalar(
        select(Payment).where(Payment.gateway_ref == order_code)
    )
    assert payment_after_second is not None
    assert payment_after_second.paid_at == first_paid_at

    bq = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == batch_id,
            BatchQuota.variant_id == variant_id,
        )
    )
    assert bq is not None
    assert bq.reserved == 2


def test_cron_expire_restores_quota_once_and_late_payment_flags_admin_review(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    order_data, batch_id, variant_id = _create_batch_and_order(client, db_session, quota=10, qty=3)
    order_code = str(order_data["code"])

    # Paksa expires_at sudah lewat 5 menit
    order = db_session.scalar(select(Order).where(Order.code == order_code))
    assert order is not None
    order.expires_at = datetime.now(UTC) - timedelta(minutes=5)
    db_session.commit()

    # 1. Cron tanpa secret atau secret salah -> 401
    assert client.get("/api/cron/expire").status_code == 401
    assert (
        client.get("/api/cron/expire", headers={"X-Cron-Secret": "salah"}).status_code == 401
    )

    # 2. Cron dengan secret benar -> kedaluwarsakan & kembalikan kuota 3 -> 0
    cron_first = client.get(
        "/api/cron/expire",
        headers={"X-Cron-Secret": test_settings.cron_secret},
    )
    assert cron_first.status_code == 200
    assert cron_first.json()["expired_count"] == 1
    assert cron_first.json()["restored_order_codes"] == [order_code]

    db_session.expire_all()
    bq = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == batch_id,
            BatchQuota.variant_id == variant_id,
        )
    )
    assert bq is not None
    assert bq.reserved == 0

    # 3. Cron dijalankan lagi & webhook expire datang menyusul -> kuota tidak dikembalikan 2x
    cron_second = client.get(
        "/api/cron/expire",
        headers={"X-Cron-Secret": test_settings.cron_secret},
    )
    assert cron_second.status_code == 200
    assert cron_second.json()["expired_count"] == 0

    gross_amount = f"{order_data['total']}.00"
    exp_sig = compute_midtrans_signature(
        order_code, "202", gross_amount, test_settings.midtrans_server_key
    )
    wh_expire = client.post(
        "/api/webhooks/midtrans",
        json={
            "order_id": order_code,
            "status_code": "202",
            "gross_amount": gross_amount,
            "signature_key": exp_sig,
            "transaction_status": "expire",
        },
    )
    assert wh_expire.status_code == 200
    assert wh_expire.json()["idempotent"] is True

    # 4. Aturan bisnis #6: pembayaran terlambat masuk setelah kedaluwarsa -> needs_admin_review=True
    late_sig = compute_midtrans_signature(
        order_code, "200", gross_amount, test_settings.midtrans_server_key
    )
    late_wh = client.post(
        "/api/webhooks/midtrans",
        json={
            "order_id": order_code,
            "status_code": "200",
            "gross_amount": gross_amount,
            "signature_key": late_sig,
            "transaction_status": "settlement",
        },
    )
    assert late_wh.status_code == 200
    assert late_wh.json()["flagged_for_review"] is True
    assert late_wh.json()["order_status"] == "KEDALUWARSA"

    tracked = client.get(f"/api/orders/{order_data['access_token']}").json()
    assert tracked["needs_admin_review"] is True
    assert tracked["payment_status"] == "SETTLEMENT"
