from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models.base import NotificationStatus
from app.models.batch import Batch
from app.models.notification import Notification
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.services.timezone import (
    ensure_utc,
    format_datetime_single,
    format_dual_timezone,
    resolve_timezone,
)

STATUS_LABELS_ID: dict[str, str] = {
    "MENUNGGU_BAYAR": "Menunggu pembayaran",
    "DIBAYAR": "Sudah dibayar",
    "DIPROSES": "Sedang diproses di dapur",
    "SIAP": "Siap diambil atau diantar",
    "SELESAI": "Selesai",
    "KEDALUWARSA": "Kedaluwarsa",
    "DIBATALKAN": "Dibatalkan",
}


def _format_rupiah(amount: int) -> str:
    return f"Rp{amount:,.0f}".replace(",", ".")


def format_slot_dual_timezone(
    fulfill_date_iso: str,
    slot_range: str,
    store_tz: str,
    customer_tz: str | None,
) -> str:
    """Format slot jam seperti '14.00 - 16.00 WITA (13.00 - 15.00 WIB waktu Anda)'."""
    store_resolved = resolve_timezone(store_tz)
    store_iana = store_resolved.iana if store_resolved else "Asia/Makassar"
    store_label = store_resolved.label if store_resolved else "WITA"

    parts = [p.strip() for p in slot_range.split("-")]
    if len(parts) != 2:
        return f"{slot_range} {store_label}"

    try:
        y, m, d = [int(x) for x in fulfill_date_iso.split("-")]
        sh, sm = [int(x) for x in parts[0].split(".")]
        eh, em = [int(x) for x in parts[1].split(".")]
    except ValueError:
        return f"{slot_range} {store_label}"

    tz_obj = ZoneInfo(store_iana)
    start_utc = datetime(y, m, d, sh, sm, tzinfo=tz_obj).astimezone(UTC)
    end_utc = datetime(y, m, d, eh, em, tzinfo=tz_obj).astimezone(UTC)

    base = f"{slot_range.strip()} {store_label}"
    cust_resolved = resolve_timezone(customer_tz, start_utc)
    if cust_resolved is None or (
        store_resolved is not None and cust_resolved.offset_hours == store_resolved.offset_hours
    ):
        return base

    start_cust = format_datetime_single(start_utc, cust_resolved.iana, include_date=False).replace(
        f" {cust_resolved.label}",
        "",
    )
    end_cust = format_datetime_single(end_utc, cust_resolved.iana, include_date=False)
    return f"{base} ({start_cust} - {end_cust} waktu Anda)"


def build_whatsapp_message(
    db: Session,
    order: Order,
    notification_type: str,
    settings: Settings,
) -> str:
    batch = db.get(Batch, order.batch_id)
    location = db.get(StoreLocation, order.location_id)
    store_tz = location.timezone if location else settings.default_store_timezone
    loc_name = location.name if location else "Yeshtosa"

    base_url = settings.cors_origin_list[0].rstrip("/") if settings.cors_origin_list else ""
    track_path = f"/pesanan/{order.access_token}"
    track_url = f"{base_url}{track_path}" if base_url else track_path

    variant_ids = {item.variant_id for item in order.items}
    variant_rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(variant_ids))
    ).all()
    vmap = {v.id: (v, p) for v, p in variant_rows}

    item_lines: list[str] = []
    for item in order.items:
        pair = vmap.get(item.variant_id)
        label = f"{pair[1].name} ({pair[0].name})" if pair else f"Varian #{item.variant_id}"
        line = f"- {item.qty}x {label}"
        if item.custom_request:
            line += f" [Request: {item.custom_request}]"
        item_lines.append(line)

    fulfill_str = batch.fulfill_date.isoformat() if batch else "-"
    slot_dual = (
        format_slot_dual_timezone(
            batch.fulfill_date.isoformat(),
            order.time_slot,
            store_tz,
            order.customer_timezone,
        )
        if batch
        else order.time_slot
    )
    expires_dual = format_dual_timezone(
        ensure_utc(order.expires_at),
        store_tz,
        order.customer_timezone,
        include_date=True,
    )
    status_label = STATUS_LABELS_ID.get(order.status, order.status)

    header_by_type = {
        "ORDER_CREATED": f"Pesanan Yeshtosa {loc_name} dicatat ({order.code})",
        "PO_APPROVED": f"Pre-order {order.code} diterima oleh admin Yeshtosa",
        "PO_REJECTED": f"Pre-order {order.code} tidak dapat diproses",
        "PAYMENT_PAID": f"Pembayaran diterima untuk pesanan {order.code}",
        "ORDER_EXPIRED": f"Pesanan {order.code} telah kedaluwarsa",
        "ORDER_STATUS_UPDATED": f"Pembaruan status pesanan {order.code}: {status_label}",
    }
    heading = header_by_type.get(
        notification_type,
        f"Informasi pesanan Yeshtosa {order.code}",
    )

    lines = [
        heading,
        f"Pemesan: {order.customer_name}",
        f"Wilayah: {loc_name}",
        f"Jadwal: {fulfill_str}, {slot_dual}",
        f"Metode: {'Diantar' if order.method == 'ANTAR' else 'Ambil sendiri'}",
        f"Total: {_format_rupiah(order.total)}",
    ]

    if notification_type == "ORDER_CREATED":
        lines.append(f"Batas pembayaran: {expires_dual}")
        lines.append("Pesanan Anda sedang menunggu konfirmasi dari admin Yeshtosa.")
        lines.append("Rincian:")
        lines.extend(item_lines)
    elif notification_type == "PO_APPROVED":
        if order.status == "MENUNGGU_BAYAR":
            lines.append("PO Anda telah dikonfirmasi. Silakan selesaikan pembayaran.")
            lines.append(f"Batas pembayaran: {expires_dual}")
        else:
            lines.append("PO Anda telah dikonfirmasi dan sedang disiapkan oleh dapur.")
        lines.extend(item_lines)
    elif notification_type == "PO_REJECTED":
        lines.append("Mohon maaf, pre-order Anda ditolak oleh admin.")
        if order.rejection_reason:
            lines.append(f"Alasan: {order.rejection_reason}")
        lines.append(
            "Kuota telah dikembalikan. Jika sudah dibayar, admin akan menghubungi untuk refund."
        )
    elif notification_type == "PAYMENT_PAID":
        lines.append("Pesanan Anda masuk antrean produksi batch.")
        lines.extend(item_lines)
    elif notification_type == "ORDER_EXPIRED":
        lines.append("Batas waktu pembayaran telah berakhir dan kuota dikembalikan ke batch.")
    elif order.status == "DIBATALKAN":
        lines.append("Pesanan dibatalkan. Jika sudah dibayar, admin akan menghubungi untuk refund.")
    elif order.status == "SIAP":
        if order.method == "AMBIL" and location and location.pickup_address:
            lines.append(f"Pesanan siap diambil di: {location.pickup_address}")
        else:
            lines.append("Pesanan siap diantar ke alamat tujuan Anda.")

    lines.append(f"Lacak pesanan: {track_url}")
    return "\n".join(lines)


def send_order_notification(
    db: Session,
    order: Order,
    notification_type: str,
    settings: Settings | None = None,
    http_client: httpx.Client | None = None,
) -> Notification:
    """Bangun pesan dua zona waktu, kirim ke WA gateway bila terkonfigurasi, lalu simpan log."""
    cfg = settings or get_settings()
    message = build_whatsapp_message(db, order, notification_type, cfg)

    gateway_url = cfg.wa_gateway_url.strip()
    now_utc = datetime.now(UTC)

    notif_status = NotificationStatus.PENDING.value
    sent_at: datetime | None = None
    provider_response: dict[str, object] | None = None

    if gateway_url and (cfg.app_env != "test" or http_client is not None):
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if cfg.wa_gateway_token.strip():
            headers["Authorization"] = f"Bearer {cfg.wa_gateway_token.strip()}"
        body = {"target": order.phone, "message": message}
        try:
            if http_client is not None:
                resp = http_client.post(gateway_url, json=body, headers=headers, timeout=10.0)
            else:
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(gateway_url, json=body, headers=headers)
            resp.raise_for_status()
            notif_status = NotificationStatus.SENT.value
            sent_at = now_utc
            provider_response = {"http_status": resp.status_code}
        except httpx.HTTPError as exc:
            notif_status = NotificationStatus.FAILED.value
            provider_response = {"error": str(exc)}

    notif = Notification(
        order_id=order.id,
        type=notification_type,
        status=notif_status,
        payload={
            "phone": order.phone,
            "message": message,
            "provider_response": provider_response,
        },
        sent_at=sent_at,
    )
    db.add(notif)
    db.flush()
    return notif


def _normalize_admin_phone(raw_phone: str) -> str | None:
    digits = "".join(ch for ch in raw_phone.strip() if ch.isdigit())
    if not digits:
        return None
    if digits.startswith("0"):
        digits = "62" + digits[1:]
    elif digits.startswith("8"):
        digits = "62" + digits
    if not digits.startswith("62") or not (10 <= len(digits) <= 15):
        return None
    return digits


def build_admin_po_confirmation_message(
    db: Session,
    order: Order,
    settings: Settings,
) -> str:
    """Bangun pesan WhatsApp ke admin saat ada PO baru untuk diterima atau ditolak."""
    batch = db.get(Batch, order.batch_id)
    location = db.get(StoreLocation, order.location_id)
    store_tz = location.timezone if location else settings.default_store_timezone
    loc_name = location.name if location else "Yeshtosa"
    loc_tz = resolve_timezone(store_tz)
    tz_label = loc_tz.label if loc_tz else "WITA"

    base_url = settings.cors_origin_list[0].rstrip("/") if settings.cors_origin_list else ""
    admin_path = f"/admin/pesanan?code={order.code}"
    admin_url = f"{base_url}{admin_path}" if base_url else admin_path

    variant_ids = {item.variant_id for item in order.items}
    variant_rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(variant_ids))
    ).all()
    vmap = {v.id: (v, p) for v, p in variant_rows}

    item_lines: list[str] = []
    for item in order.items:
        pair = vmap.get(item.variant_id)
        label = f"{pair[1].name} ({pair[0].name})" if pair else f"Varian #{item.variant_id}"
        line = f"- {item.qty}x {label}"
        if item.custom_request:
            line += f" [Request: {item.custom_request}]"
        item_lines.append(line)

    fulfill_str = batch.fulfill_date.isoformat() if batch else "-"
    method_str = (
        f"Diantar ({order.address})" if order.method == "ANTAR" else "Ambil sendiri"
    )

    lines = [
        f"PO baru Yeshtosa {loc_name} — perlu konfirmasi ({order.code})",
        f"Pemesan: {order.customer_name} (+{order.phone})",
        f"Jadwal: {fulfill_str}, {order.time_slot} {tz_label}",
        f"Metode: {method_str}",
        f"Total: {_format_rupiah(order.total)}",
        "Rincian:",
        *item_lines,
        f"Terima atau tolak PO di sini: {admin_url}",
    ]
    return "\n".join(lines)


def send_admin_po_confirmation_notification(
    db: Session,
    order: Order,
    settings: Settings | None = None,
    http_client: httpx.Client | None = None,
) -> Notification | None:
    """Kirim notifikasi konfirmasi PO baru ke nomor WhatsApp admin."""
    cfg = settings or get_settings()
    admin_phone = _normalize_admin_phone(cfg.admin_whatsapp_phone)
    if not admin_phone:
        return None

    message = build_admin_po_confirmation_message(db, order, cfg)
    gateway_url = cfg.wa_gateway_url.strip()
    now_utc = datetime.now(UTC)

    notif_status = NotificationStatus.PENDING.value
    sent_at: datetime | None = None
    provider_response: dict[str, object] | None = None

    if gateway_url and (cfg.app_env != "test" or http_client is not None):
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if cfg.wa_gateway_token.strip():
            headers["Authorization"] = f"Bearer {cfg.wa_gateway_token.strip()}"
        body = {"target": admin_phone, "message": message}
        try:
            if http_client is not None:
                resp = http_client.post(gateway_url, json=body, headers=headers, timeout=10.0)
            else:
                with httpx.Client(timeout=10.0) as client:
                    resp = client.post(gateway_url, json=body, headers=headers)
            resp.raise_for_status()
            notif_status = NotificationStatus.SENT.value
            sent_at = now_utc
            provider_response = {"http_status": resp.status_code}
        except httpx.HTTPError as exc:
            notif_status = NotificationStatus.FAILED.value
            provider_response = {"error": str(exc)}

    notif = Notification(
        order_id=order.id,
        type="ADMIN_PO_CONFIRMATION",
        status=notif_status,
        payload={
            "phone": admin_phone,
            "recipient": "admin",
            "message": message,
            "provider_response": provider_response,
        },
        sent_at=sent_at,
    )
    db.add(notif)
    db.flush()
    return notif
