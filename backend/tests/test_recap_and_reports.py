from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.batch import Batch, BatchQuota
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation


def _login_admin(client: TestClient) -> None:
    resp = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert resp.status_code == 200


def test_recap_and_reports_require_login(client: TestClient) -> None:
    assert client.get("/api/admin/recap").status_code == 401
    assert client.get("/api/admin/reports/sales").status_code == 401


def test_production_recap_and_sales_report_only_count_paid_orders(
    client: TestClient,
    db_session: Session,
) -> None:
    target_date = date(2026, 12, 30)
    now_utc = datetime.now(UTC)

    mks = db_session.scalar(select(StoreLocation).where(StoreLocation.slug == "makassar"))
    jkt = db_session.scalar(select(StoreLocation).where(StoreLocation.slug == "jakarta"))
    assert mks is not None and jkt is not None

    pedas_prod = db_session.scalar(select(Product).where(Product.slug == "gogos-pedas"))
    req_prod = db_session.scalar(select(Product).where(Product.slug == "gogos-request"))
    assert pedas_prod is not None and req_prod is not None

    pedas_kecil = db_session.scalar(
        select(ProductVariant)
        .where(ProductVariant.product_id == pedas_prod.id, ProductVariant.name == "Kecil")
    )
    req_jumbo = db_session.scalar(
        select(ProductVariant)
        .where(ProductVariant.product_id == req_prod.id, ProductVariant.name == "Jumbo")
    )
    assert pedas_kecil is not None and req_jumbo is not None

    mks_batch = Batch(
        location_id=mks.id,
        fulfill_date=target_date,
        order_deadline=now_utc + timedelta(hours=24),
        is_open=True,
        notes="Batch MKS",
    )
    mks_batch.quotas.append(BatchQuota(variant_id=pedas_kecil.id, quota=50, reserved=0))
    mks_batch.quotas.append(BatchQuota(variant_id=req_jumbo.id, quota=50, reserved=0))

    jkt_batch = Batch(
        location_id=jkt.id,
        fulfill_date=target_date,
        order_deadline=now_utc + timedelta(hours=24),
        is_open=True,
        notes="Batch JKT",
    )
    jkt_batch.quotas.append(BatchQuota(variant_id=pedas_kecil.id, quota=50, reserved=0))

    db_session.add_all([mks_batch, jkt_batch])
    db_session.commit()

    def make_order(
        batch_id: int,
        name: str,
        method: str,
        slot: str,
        items: list[dict[str, object]],
    ) -> str:
        payload: dict[str, object] = {
            "batch_id": batch_id,
            "customer_name": name,
            "phone": "081234567890",
            "method": method,
            "time_slot": slot,
            "items": items,
        }
        if method == "ANTAR":
            payload["address"] = "Jl. Petta Punggawa No. 5"
        resp = client.post("/api/orders", json=payload)
        assert resp.status_code == 201
        return str(resp.json()["code"])

    # Pesanan 1 (Makassar, DIBAYAR): 3x Pedas Kecil + 2x Request Jumbo + Ambil = 86.000
    code_paid_mks = make_order(
        mks_batch.id,
        "Ayu",
        "AMBIL",
        "09.00 - 11.00",
        [
            {"variant_id": pedas_kecil.id, "qty": 3},
            {"variant_id": req_jumbo.id, "qty": 2, "custom_request": "Ekstra pedas, tanpa bawang"},
        ],
    )
    # Pesanan 2 (Jakarta, SELESAI): 4x Pedas Kecil (56.000) + Antar (20.000) = 76.000
    code_done_jkt = make_order(
        jkt_batch.id,
        "Bima",
        "ANTAR",
        "14.00 - 16.00",
        [{"variant_id": pedas_kecil.id, "qty": 4}],
    )
    # Pesanan 3 (Makassar, MENUNGGU_BAYAR — TIDAK boleh masuk rekap & laporan)
    make_order(
        mks_batch.id,
        "Belum Bayar",
        "AMBIL",
        "09.00 - 11.00",
        [{"variant_id": pedas_kecil.id, "qty": 10}],
    )
    # Pesanan 4 (Makassar, DIBATALKAN — TIDAK boleh masuk rekap & laporan)
    code_canceled = make_order(
        mks_batch.id,
        "Batal",
        "AMBIL",
        "09.00 - 11.00",
        [{"variant_id": pedas_kecil.id, "qty": 8}],
    )

    _login_admin(client)

    orders_by_code = {
        o.code: o
        for o in db_session.scalars(select(Order)).all()
    }
    assert (
        client.patch(
            f"/api/admin/orders/{orders_by_code[code_paid_mks].id}/status",
            json={"status": "DIBAYAR"},
        ).status_code
        == 200
    )
    for st in ("DIBAYAR", "DIPROSES", "SIAP", "SELESAI"):
        assert (
            client.patch(
                f"/api/admin/orders/{orders_by_code[code_done_jkt].id}/status",
                json={"status": st},
            ).status_code
            == 200
        )
    assert (
        client.patch(
            f"/api/admin/orders/{orders_by_code[code_canceled].id}/status",
            json={"status": "DIBATALKAN"},
        ).status_code
        == 200
    )

    # 1. Cek rekap produksi Makassar: hanya code_paid_mks (5 bungkus, 1 custom request)
    recap_mks = client.get(
        f"/api/admin/recap?fulfill_date={target_date.isoformat()}&location_id={mks.id}"
    )
    assert recap_mks.status_code == 200
    rm = recap_mks.json()
    assert rm["total_paid_orders"] == 1
    assert rm["total_qty"] == 5
    assert rm["pickup_orders"] == 1
    assert rm["delivery_orders"] == 0
    assert len(rm["custom_requests"]) == 1
    assert rm["custom_requests"][0]["custom_request"] == "Ekstra pedas, tanpa bawang"
    assert rm["custom_requests"][0]["order_code"] == code_paid_mks

    # 2. Cek rekap produksi semua wilayah: 2 pesanan dibayar, 9 bungkus total
    recap_all = client.get(f"/api/admin/recap?fulfill_date={target_date.isoformat()}").json()
    assert recap_all["total_paid_orders"] == 2
    assert recap_all["total_qty"] == 9

    # 3. Cek laporan penjualan: 2 pesanan, 9 bungkus, produk 142.000, ongkir 20.000, omzet 162.000
    sales = client.get(
        "/api/admin/reports/sales?start_date=2026-12-01&end_date=2026-12-31"
    ).json()
    assert sales["total_orders"] == 2
    assert sales["total_qty"] == 9
    assert sales["product_revenue"] == 142000
    assert sales["shipping_revenue"] == 20000
    assert sales["gross_revenue"] == 162000
    # Terlaris: Gogos Pedas Kecil (7 bungkus) di peringkat 1, Gogos Request Jumbo (2 bungkus) ke-2
    assert sales["top_variants"][0]["product_name"] == "Gogos Pedas"
    assert sales["top_variants"][0]["variant_name"] == "Kecil"
    assert sales["top_variants"][0]["total_qty"] == 7
    assert sales["top_variants"][1]["product_name"] == "Gogos Request"
    assert sales["top_variants"][1]["total_qty"] == 2
