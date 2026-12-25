from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.batch import BatchQuota


def _login_admin(client: TestClient) -> None:
    resp = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert resp.status_code == 200


def test_admin_batches_require_login(client: TestClient) -> None:
    assert client.get("/api/admin/locations").status_code == 401
    assert client.get("/api/admin/batches").status_code == 401
    assert client.post("/api/admin/batches", json={}).status_code == 401


def test_create_batches_for_makassar_wita_and_jakarta_wib_and_manage_quotas(
    client: TestClient,
    db_session: Session,
) -> None:
    _login_admin(client)

    locations = client.get("/api/admin/locations").json()
    loc_by_slug = {loc["slug"]: loc for loc in locations}
    makassar = loc_by_slug["makassar"]
    jakarta = loc_by_slug["jakarta"]

    products = client.get("/api/admin/products").json()
    v1_id = products[0]["variants"][0]["id"]  # Gogos Pedas Kecil
    v2_id = products[0]["variants"][1]["id"]  # Gogos Pedas Besar

    # 1. Buat batch Makassar dengan naive deadline 18:00 WITA -> harus tersimpan 10:00 UTC
    mks_resp = client.post(
        "/api/admin/batches",
        json={
            "location_id": makassar["id"],
            "fulfill_date": "2026-12-28",
            "order_deadline": "2026-12-27T18:00:00",
            "notes": "Batch akhir tahun Makassar",
            "quotas": [
                {"variant_id": v1_id, "quota": 30},
                {"variant_id": v2_id, "quota": 20},
            ],
        },
    )
    assert mks_resp.status_code == 201
    mks_batch = mks_resp.json()
    assert mks_batch["location_slug"] == "makassar"
    assert mks_batch["location_timezone_label"] == "WITA"
    assert mks_batch["order_deadline"].startswith("2026-12-27T10:00:00")
    assert "18.00 WITA" in mks_batch["order_deadline_store_display"]
    assert mks_batch["total_quota"] == 50
    assert mks_batch["total_remaining"] == 50

    # 2. Buat batch Jakarta dengan naive deadline 18:00 WIB -> harus tersimpan 11:00 UTC
    jkt_resp = client.post(
        "/api/admin/batches",
        json={
            "location_id": jakarta["id"],
            "fulfill_date": "2026-12-29",
            "order_deadline": "2026-12-28T18:00:00",
            "quotas": [{"variant_id": v1_id, "quota": 40}],
        },
    )
    assert jkt_resp.status_code == 201
    jkt_batch = jkt_resp.json()
    assert jkt_batch["location_slug"] == "jakarta"
    assert jkt_batch["location_timezone_label"] == "WIB"
    assert jkt_batch["order_deadline"].startswith("2026-12-28T11:00:00")
    assert "18.00 WIB" in jkt_batch["order_deadline_store_display"]

    # 3. Filter daftar batch per wilayah
    only_jkt = client.get(f"/api/admin/batches?location_id={jakarta['id']}").json()
    assert len(only_jkt) == 1
    assert only_jkt[0]["id"] == jkt_batch["id"]

    # 4. Simulasikan 10 bungkus sudah terpesan pada batch Makassar varian v1
    bq = db_session.scalar(
        select(BatchQuota).where(
            BatchQuota.batch_id == mks_batch["id"],
            BatchQuota.variant_id == v1_id,
        )
    )
    assert bq is not None
    bq.reserved = 10
    db_session.commit()

    # Menurunkan kuota di bawah jumlah reserved (10) harus ditolak 400
    reject_resp = client.put(
        f"/api/admin/batches/{mks_batch['id']}/quotas",
        json={"quotas": [{"variant_id": v1_id, "quota": 5}]},
    )
    assert reject_resp.status_code == 400

    # Menaikkan kuota dan menambah varian baru berhasil
    v3_id = products[2]["variants"][2]["id"]  # Gogos Request Jumbo
    ok_quota_resp = client.put(
        f"/api/admin/batches/{mks_batch['id']}/quotas",
        json={
            "quotas": [
                {"variant_id": v1_id, "quota": 35},
                {"variant_id": v3_id, "quota": 15},
            ]
        },
    )
    assert ok_quota_resp.status_code == 200
    updated_batch = ok_quota_resp.json()
    assert updated_batch["total_quota"] == 70  # 35 + 20 + 15
    assert updated_batch["total_reserved"] == 10
    assert updated_batch["total_remaining"] == 60

    # 5. Tutup batch dan hapus batch Jakarta (kosong)
    close_resp = client.put(
        f"/api/admin/batches/{mks_batch['id']}",
        json={"is_open": False, "notes": "Penuh"},
    )
    assert close_resp.status_code == 200
    assert close_resp.json()["is_open"] is False

    del_resp = client.delete(f"/api/admin/batches/{jkt_batch['id']}")
    assert del_resp.status_code == 200
