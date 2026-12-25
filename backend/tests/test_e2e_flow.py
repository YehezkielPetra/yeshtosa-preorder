from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.batch import BatchQuota
from app.models.order import Order
from app.services.payments import compute_midtrans_signature


def test_full_yeshtosa_preorder_e2e_lifecycle(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    """Uji terpadu end-to-end: admin setup batch -> pelanggan PO Makassar (Request) ->
    WA konfirmasi admin -> admin terima PO -> webhook Midtrans 2x (idempoten) ->
    produksi sampai selesai -> rekap produksi & laporan cocok -> pesanan lain expire
    dan kuota kembali tepat sekali.
    """
    # 1. Admin login & ambil produk + wilayah Makassar
    login = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert login.status_code == 200

    locations = {loc["slug"]: loc for loc in client.get("/api/admin/locations").json()}
    makassar = locations["makassar"]
    products = {p["slug"]: p for p in client.get("/api/admin/products").json()}

    pedas_besar = next(v for v in products["gogos-pedas"]["variants"] if v["name"] == "Besar")
    req_jumbo = next(v for v in products["gogos-request"]["variants"] if v["name"] == "Jumbo")

    fulfill_target = (datetime.now(UTC) + timedelta(days=3)).date()
    deadline_local = (datetime.now(UTC) + timedelta(days=2)).strftime("%Y-%m-%dT18:00:00")

    # 2. Admin membuat batch Makassar (WITA) dengan kuota terbatas
    batch_resp = client.post(
        "/api/admin/batches",
        json={
            "location_id": makassar["id"],
            "fulfill_date": fulfill_target.isoformat(),
            "order_deadline": deadline_local,
            "notes": "Batch E2E Makassar",
            "quotas": [
                {"variant_id": pedas_besar["id"], "quota": 5},
                {"variant_id": req_jumbo["id"], "quota": 2},
            ],
        },
    )
    assert batch_resp.status_code == 201
    batch_id = batch_resp.json()["id"]

    # 3. Pelanggan (di Jakarta/WIB) melihat katalog Makassar (WITA) & melakukan PO
    catalog = client.get("/api/catalog?location=makassar").json()
    assert len(catalog["batches"]) == 1

    order_a_resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch_id,
            "customer_name": "Nadia",
            "phone": "+62 812-9000-1111",
            "method": "ANTAR",
            "time_slot": "14.00 - 16.00",
            "address": "Jl. Boulevard Panakkukang No. 8",
            "customer_timezone": "Asia/Jakarta",
            "items": [
                {"variant_id": pedas_besar["id"], "qty": 2},
                {
                    "variant_id": req_jumbo["id"],
                    "qty": 1,
                    "custom_request": "Pedas sedang, ekstra abon",
                },
            ],
        },
    )
    assert order_a_resp.status_code == 201
    order_a = order_a_resp.json()
    # 2 x 16.500 + 1 x 22.000 + ongkir Makassar 15.000 = 70.000
    assert order_a["total"] == 70000
    assert order_a["approval_status"] == "PENDING"

    # 4. Pelanggan kedua memesan sisa 1 Request Jumbo tapi tidak pernah membayar (akan expire)
    order_b_resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch_id,
            "customer_name": "Hendra",
            "phone": "081399990000",
            "method": "AMBIL",
            "time_slot": "14.00 - 16.00",
            "customer_timezone": "Asia/Makassar",
            "items": [
                {
                    "variant_id": req_jumbo["id"],
                    "qty": 1,
                    "custom_request": "Tidak pedas sama sekali",
                }
            ],
        },
    )
    assert order_b_resp.status_code == 201
    order_b = order_b_resp.json()

    # Kuota Request Jumbo (2) sekarang penuh -> pesanan ke-3 harus ditolak 409
    over_resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch_id,
            "customer_name": "Terlambat",
            "phone": "081300001111",
            "method": "AMBIL",
            "time_slot": "14.00 - 16.00",
            "items": [{"variant_id": req_jumbo["id"], "qty": 1, "custom_request": "Pedas"}],
        },
    )
    assert over_resp.status_code == 409

    # 5. Admin menerima PO Nadia via endpoint decision (notifikasi WA admin tercatat sebelumnya)
    admin_orders = {o["code"]: o for o in client.get("/api/admin/orders").json()}
    order_a_admin = admin_orders[order_a["code"]]
    assert any(n["type"] == "ADMIN_PO_CONFIRMATION" for n in order_a_admin["notifications"])

    accept_resp = client.post(
        f"/api/admin/orders/{order_a_admin['id']}/decision",
        json={"decision": "ACCEPT"},
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["order"]["approval_status"] == "APPROVED"

    # 6. Midtrans webhook settlement dikirim 2x (idempoten)
    gross = f"{order_a['total']}.00"
    sig = compute_midtrans_signature(
        order_a["code"], "200", gross, test_settings.midtrans_server_key
    )
    wh_payload = {
        "order_id": order_a["code"],
        "status_code": "200",
        "gross_amount": gross,
        "signature_key": sig,
        "transaction_status": "settlement",
    }
    wh1 = client.post("/api/webhooks/midtrans", json=wh_payload)
    wh2 = client.post("/api/webhooks/midtrans", json=wh_payload)
    assert wh1.status_code == 200 and wh1.json()["idempotent"] is False
    assert wh2.status_code == 200 and wh2.json()["idempotent"] is True

    # 7. Pesanan Hendra kedaluwarsa oleh cron -> kuota Request Jumbo kembali 1
    order_b_row = db_session.scalar(select(Order).where(Order.code == order_b["code"]))
    assert order_b_row is not None
    order_b_row.expires_at = datetime.now(UTC) - timedelta(minutes=2)
    db_session.commit()

    cron = client.get(
        "/api/cron/expire",
        headers={"X-Cron-Secret": test_settings.cron_secret},
    )
    assert cron.status_code == 200
    assert cron.json()["expired_count"] == 1

    db_session.expire_all()
    bq_req = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == batch_id,
            BatchQuota.variant_id == req_jumbo["id"],
        )
    )
    assert bq_req is not None
    assert bq_req.reserved == 1  # Hanya Nadia, milik Hendra sudah kembali

    # 8. Admin proses pesanan Nadia sampai SELESAI
    for st in ("DIPROSES", "SIAP", "SELESAI"):
        upd = client.patch(
            f"/api/admin/orders/{order_a_admin['id']}/status",
            json={"status": st},
        )
        assert upd.status_code == 200

    # 9. Rekap produksi & laporan penjualan harus cocok persis dengan pesanan Nadia saja
    recap = client.get(
        f"/api/admin/recap?fulfill_date={fulfill_target.isoformat()}&location_id={makassar['id']}"
    ).json()
    assert recap["total_paid_orders"] == 1
    assert recap["total_qty"] == 3
    assert len(recap["custom_requests"]) == 1
    assert recap["custom_requests"][0]["custom_request"] == "Pedas sedang, ekstra abon"

    start_iso = (fulfill_target - timedelta(days=1)).isoformat()
    end_iso = (fulfill_target + timedelta(days=1)).isoformat()
    sales = client.get(
        f"/api/admin/reports/sales?start_date={start_iso}&end_date={end_iso}"
    ).json()
    assert isinstance(fulfill_target, date)
    assert sales["total_orders"] == 1
    assert sales["total_qty"] == 3
    assert sales["gross_revenue"] == 70000
