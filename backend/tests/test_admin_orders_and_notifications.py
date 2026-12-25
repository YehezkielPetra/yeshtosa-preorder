from datetime import UTC, datetime, timedelta

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import Settings
from app.models.batch import Batch, BatchQuota
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.services.notifications import send_order_notification


def _login_admin(client: TestClient) -> None:
    resp = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert resp.status_code == 200


def _create_makassar_order(
    client: TestClient,
    db: Session,
    customer_tz: str = "Asia/Jakarta",
    qty: int = 2,
) -> tuple[dict[str, object], int, int]:
    loc = db.scalar(select(StoreLocation).where(StoreLocation.slug == "makassar"))
    assert loc is not None
    req_prod = db.scalar(select(Product).where(Product.slug == "gogos-request"))
    assert req_prod is not None
    variant = db.scalar(
        select(ProductVariant)
        .where(ProductVariant.product_id == req_prod.id)
        .order_by(ProductVariant.sort_order.asc())
    )
    assert variant is not None

    now_utc = datetime.now(UTC)
    batch = Batch(
        location_id=loc.id,
        fulfill_date=(now_utc + timedelta(days=2)).date(),
        order_deadline=now_utc + timedelta(hours=24),
        is_open=True,
        notes="Batch uji admin orders",
    )
    batch.quotas.append(BatchQuota(variant_id=variant.id, quota=10, reserved=0))
    db.add(batch)
    db.commit()

    resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch.id,
            "customer_name": "Siti Rahma",
            "phone": "081355556666",
            "method": "AMBIL",
            "time_slot": "14.00 - 16.00",
            "customer_timezone": customer_tz,
            "items": [
                {
                    "variant_id": variant.id,
                    "qty": qty,
                    "custom_request": "Pedas sedang, tanpa daun bawang",
                }
            ],
        },
    )
    assert resp.status_code == 201
    return resp.json(), batch.id, variant.id


def test_admin_orders_require_login(client: TestClient) -> None:
    assert client.get("/api/admin/orders").status_code == 401
    patch_resp = client.patch("/api/admin/orders/1/status", json={"status": "DIPROSES"})
    assert patch_resp.status_code == 401


def test_admin_order_status_flow_and_dual_timezone_whatsapp_message(
    client: TestClient,
    db_session: Session,
) -> None:
    order_public, _, _ = _create_makassar_order(client, db_session, customer_tz="Asia/Jakarta")
    _login_admin(client)

    listed = client.get("/api/admin/orders").json()
    assert len(listed) == 1
    order_id = listed[0]["id"]
    assert listed[0]["code"] == order_public["code"]

    # Checkout mencatat notifikasi pelanggan (ORDER_CREATED) & WA admin (ADMIN_PO_CONFIRMATION)
    notif_by_type = {n["type"]: n for n in listed[0]["notifications"]}
    assert "ORDER_CREATED" in notif_by_type
    assert "ADMIN_PO_CONFIRMATION" in notif_by_type

    initial_msg = notif_by_type["ORDER_CREATED"]["message"]
    assert "14.00 - 16.00 WITA (13.00 - 15.00 WIB waktu Anda)" in initial_msg
    assert "Pedas sedang, tanpa daun bawang" in initial_msg

    admin_msg = notif_by_type["ADMIN_PO_CONFIRMATION"]["message"]
    assert notif_by_type["ADMIN_PO_CONFIRMATION"]["phone"] == "6281144445555"
    assert f"/admin/pesanan?code={order_public['code']}" in admin_msg
    assert "Pedas sedang, tanpa daun bawang" in admin_msg

    # Transisi ilegal MENUNGGU_BAYAR -> SELESAI ditolak 400
    bad = client.patch(f"/api/admin/orders/{order_id}/status", json={"status": "SELESAI"})
    assert bad.status_code == 400

    # Alur valid: MENUNGGU_BAYAR -> DIBAYAR -> DIPROSES -> SIAP -> SELESAI
    for next_status in ("DIBAYAR", "DIPROSES", "SIAP", "SELESAI"):
        upd = client.patch(f"/api/admin/orders/{order_id}/status", json={"status": next_status})
        assert upd.status_code == 200
        assert upd.json()["order"]["status"] == next_status

    # Status SELESAI adalah terminal, tidak dapat diubah lagi
    terminal = client.patch(f"/api/admin/orders/{order_id}/status", json={"status": "DIBATALKAN"})
    assert terminal.status_code == 400

    detail = client.get(f"/api/admin/orders/{order_id}").json()
    assert len(detail["notifications"]) == 6  # 1 created + 1 admin PO notif + 4 status updates


def test_admin_cancel_paid_order_restores_quota_once_and_flags_manual_refund(
    client: TestClient,
    db_session: Session,
) -> None:
    _, batch_id, variant_id = _create_makassar_order(client, db_session, qty=3)
    _login_admin(client)

    orders = client.get("/api/admin/orders").json()
    order_id = orders[0]["id"]

    # Tandai DIBAYAR dulu lalu batalkan -> harus minta manual refund & kembalikan kuota 3 -> 0
    assert (
        client.patch(f"/api/admin/orders/{order_id}/status", json={"status": "DIBAYAR"}).status_code
        == 200
    )
    cancel_resp = client.patch(
        f"/api/admin/orders/{order_id}/status",
        json={"status": "DIBATALKAN"},
    )
    assert cancel_resp.status_code == 200
    body = cancel_resp.json()
    assert body["requires_manual_refund"] is True
    assert body["quota_restored_now"] is True
    assert body["order"]["quota_restored"] is True

    db_session.expire_all()
    bq = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == batch_id,
            BatchQuota.variant_id == variant_id,
        )
    )
    assert bq is not None
    assert bq.reserved == 0


def test_whatsapp_gateway_http_delivery_marks_notification_sent(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    order_public, _, _ = _create_makassar_order(client, db_session)
    order = db_session.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.code == order_public["code"])
    )
    assert order is not None

    captured_payload: dict[str, str] = {}

    def mock_wa(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer wa-secret-token"
        data = request.read().decode("utf-8")
        captured_payload["raw"] = data
        return httpx.Response(200, json={"ok": True})

    cfg = test_settings.model_copy(
        update={
            "wa_gateway_url": "https://wa-gateway.example/send",
            "wa_gateway_token": "wa-secret-token",
        }
    )
    with httpx.Client(transport=httpx.MockTransport(mock_wa)) as mock_client:
        notif = send_order_notification(
            db_session,
            order,
            "PAYMENT_PAID",
            settings=cfg,
            http_client=mock_client,
        )
        db_session.commit()

    assert notif.status == "SENT"
    assert notif.sent_at is not None
    assert "6281355556666" in captured_payload["raw"]


def test_admin_accept_and_reject_po_updates_approval_restores_quota_and_notifies(
    client: TestClient,
    db_session: Session,
) -> None:
    # 1. PO pertama: admin TERIMA PO
    order1_pub, _, _ = _create_makassar_order(client, db_session, qty=2)
    # 2. PO kedua: admin TOLAK PO dengan alasan
    order2_pub, batch2_id, variant2_id = _create_makassar_order(client, db_session, qty=4)
    _login_admin(client)

    pending_orders = client.get("/api/admin/orders?approval_status=PENDING").json()
    by_code = {o["code"]: o for o in pending_orders}
    order1_id = by_code[order1_pub["code"]]["id"]
    order2_id = by_code[order2_pub["code"]]["id"]

    # Terima PO pertama
    accept_resp = client.post(
        f"/api/admin/orders/{order1_id}/decision",
        json={"decision": "ACCEPT"},
    )
    assert accept_resp.status_code == 200
    accepted = accept_resp.json()["order"]
    assert accepted["approval_status"] == "APPROVED"
    assert any(n["type"] == "PO_APPROVED" for n in accepted["notifications"])

    # Cek di halaman lacak publik pelanggan
    tracked1 = client.get(f"/api/orders/{order1_pub['access_token']}").json()
    assert tracked1["approval_status"] == "APPROVED"

    # Tolak PO kedua dengan alasan -> status DIBATALKAN, kuota kembali 4 -> 0, notif PO_REJECTED
    reject_resp = client.post(
        f"/api/admin/orders/{order2_id}/decision",
        json={"decision": "REJECT", "reason": "Request di luar jam produksi batch ini"},
    )
    assert reject_resp.status_code == 200
    rej_body = reject_resp.json()
    assert rej_body["quota_restored_now"] is True
    assert rej_body["order"]["approval_status"] == "REJECTED"
    assert rej_body["order"]["status"] == "DIBATALKAN"
    assert rej_body["order"]["rejection_reason"] == "Request di luar jam produksi batch ini"
    rej_notifs = [n for n in rej_body["order"]["notifications"] if n["type"] == "PO_REJECTED"]
    assert len(rej_notifs) == 1
    assert "Request di luar jam produksi batch ini" in rej_notifs[0]["message"]

    db_session.expire_all()
    bq2 = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == batch2_id,
            BatchQuota.variant_id == variant2_id,
        )
    )
    assert bq2 is not None
    assert bq2.reserved == 0

    tracked2 = client.get(f"/api/orders/{order2_pub['access_token']}").json()
    assert tracked2["approval_status"] == "REJECTED"
    assert tracked2["rejection_reason"] == "Request di luar jam produksi batch ini"
