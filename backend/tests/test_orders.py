from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.database import Base
from app.models.batch import Batch, BatchQuota
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.schemas.order import OrderCreateRequest, OrderItemCreate
from app.services.orders import create_order_atomic, normalize_indonesian_phone
from app.services.seed import seed_initial_data


def _setup_open_batch(
    db: Session,
    location_slug: str = "makassar",
    quota_per_variant: int = 10,
    deadline_delta_hours: int = 24,
    is_open: bool = True,
) -> tuple[Batch, dict[str, list[ProductVariant]]]:
    loc = db.scalar(select(StoreLocation).where(StoreLocation.slug == location_slug))
    assert loc is not None
    products = db.scalars(select(Product).order_by(Product.sort_order.asc())).all()
    variants_by_slug: dict[str, list[ProductVariant]] = {}

    now_utc = datetime.now(UTC)
    batch = Batch(
        location_id=loc.id,
        fulfill_date=(now_utc + timedelta(days=2)).date(),
        order_deadline=now_utc + timedelta(hours=deadline_delta_hours),
        is_open=is_open,
        notes="Batch uji",
    )
    for prod in products:
        prod_variants = db.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id == prod.id)
            .order_by(ProductVariant.sort_order.asc())
        ).all()
        variants_by_slug[prod.slug] = list(prod_variants)
        for v in prod_variants:
            batch.quotas.append(BatchQuota(variant_id=v.id, quota=quota_per_variant, reserved=0))

    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch, variants_by_slug


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("081234567890", "6281234567890"),
        ("+62 812-3456-7890", "6281234567890"),
        ("6281234567890", "6281234567890"),
        ("81234567890", "6281234567890"),
    ],
)
def test_phone_normalization_postels_law(raw: str, expected: str) -> None:
    assert normalize_indonesian_phone(raw) == expected


def test_phone_normalization_rejects_invalid() -> None:
    with pytest.raises(HTTPException) as exc:
        normalize_indonesian_phone("12345")
    assert exc.value.status_code == 422


def test_public_catalog_filters_region_and_excludes_closed_or_expired_batches(
    client: TestClient,
    db_session: Session,
) -> None:
    open_mks, _ = _setup_open_batch(db_session, "makassar", quota_per_variant=15)
    _setup_open_batch(db_session, "makassar", quota_per_variant=15, deadline_delta_hours=-1)
    _setup_open_batch(db_session, "makassar", quota_per_variant=15, is_open=False)
    open_jkt, _ = _setup_open_batch(db_session, "jakarta", quota_per_variant=20)

    mks_resp = client.get("/api/catalog?location=makassar")
    assert mks_resp.status_code == 200
    mks_data = mks_resp.json()
    assert mks_data["selected_location"]["slug"] == "makassar"
    assert [b["id"] for b in mks_data["batches"]] == [open_mks.id]
    assert len(mks_data["batches"][0]["products"]) == 3
    assert mks_data["batches"][0]["products"][0]["variants"][0]["remaining"] == 15

    jkt_resp = client.get("/api/catalog?location=jakarta")
    assert jkt_resp.status_code == 200
    jkt_data = jkt_resp.json()
    assert jkt_data["selected_location"]["slug"] == "jakarta"
    assert [b["id"] for b in jkt_data["batches"]] == [open_jkt.id]


def test_checkout_server_pricing_custom_request_and_tracking(
    client: TestClient,
    db_session: Session,
) -> None:
    batch, variants = _setup_open_batch(db_session, "jakarta", quota_per_variant=10)
    pedas_kecil = variants["gogos-pedas"][0]  # 14.000
    request_jumbo = variants["gogos-request"][2]  # 22.000

    # 1. Gogos Request tanpa catatan ditolak 422
    missing_req = client.post(
        "/api/orders",
        json={
            "batch_id": batch.id,
            "customer_name": "Rina Putri",
            "phone": "0812-3456-7890",
            "method": "AMBIL",
            "time_slot": "14.00 - 16.00",
            "customer_timezone": "Asia/Makassar",
            "items": [{"variant_id": request_jumbo.id, "qty": 1}],
        },
    )
    assert missing_req.status_code == 422

    # 2. Metode ANTAR tanpa alamat ditolak 422
    missing_addr = client.post(
        "/api/orders",
        json={
            "batch_id": batch.id,
            "customer_name": "Rina Putri",
            "phone": "081234567890",
            "method": "ANTAR",
            "time_slot": "14.00 - 16.00",
            "items": [{"variant_id": pedas_kecil.id, "qty": 2}],
        },
    )
    assert missing_addr.status_code == 422

    # 3. Checkout lengkap berhasil: 2 x 14.000 + 1 x 22.000 + ongkir Jakarta 20.000 = 70.000
    ok_resp = client.post(
        "/api/orders",
        json={
            "batch_id": batch.id,
            "customer_name": "Rina Putri",
            "phone": "+62 812-3456-7890",
            "method": "ANTAR",
            "time_slot": "14.00 - 16.00",
            "address": "Jl. Kemang Raya No. 10, Jakarta Selatan",
            "customer_timezone": "Asia/Makassar",
            "items": [
                {"variant_id": pedas_kecil.id, "qty": 2},
                {
                    "variant_id": request_jumbo.id,
                    "qty": 1,
                    "custom_request": "Pedas sedang, tanpa daun bawang",
                },
            ],
        },
    )
    assert ok_resp.status_code == 201
    order = ok_resp.json()
    assert order["phone"] == "6281234567890"
    assert order["subtotal"] == 50000
    assert order["shipping_fee"] == 20000
    assert order["total"] == 70000
    assert order["status"] == "MENUNGGU_BAYAR"
    assert order["location_slug"] == "jakarta"
    assert "waktu Anda" in order["expires_at_display"]  # Jakarta WIB vs customer WITA
    assert order["items"][1]["custom_request"] == "Pedas sedang, tanpa daun bawang"

    # 4. Cek status via access_token acak
    track_resp = client.get(f"/api/orders/{order['access_token']}")
    assert track_resp.status_code == 200
    assert track_resp.json()["code"] == order["code"]

    # 5. Token tidak dikenal -> 404
    assert client.get("/api/orders/token-tidak-ada").status_code == 404


def test_checkout_rejects_after_deadline_and_aggregates_duplicate_variant_lines(
    client: TestClient,
    db_session: Session,
) -> None:
    expired_batch, variants = _setup_open_batch(
        db_session,
        "makassar",
        quota_per_variant=5,
        deadline_delta_hours=-1,
    )
    pedas_kecil = variants["gogos-pedas"][0]
    expired_resp = client.post(
        "/api/orders",
        json={
            "batch_id": expired_batch.id,
            "customer_name": "Budi",
            "phone": "081111111111",
            "method": "AMBIL",
            "time_slot": "09.00 - 11.00",
            "items": [{"variant_id": pedas_kecil.id, "qty": 1}],
        },
    )
    assert expired_resp.status_code == 400

    # Dua baris Gogos Request ukuran sama dengan 2 catatan berbeda: total 4 melebihi kuota 3 -> 409
    tight_batch, tight_variants = _setup_open_batch(db_session, "makassar", quota_per_variant=3)
    req_kecil = tight_variants["gogos-request"][0]
    over_resp = client.post(
        "/api/orders",
        json={
            "batch_id": tight_batch.id,
            "customer_name": "Budi",
            "phone": "081111111111",
            "method": "AMBIL",
            "time_slot": "09.00 - 11.00",
            "items": [
                {"variant_id": req_kecil.id, "qty": 2, "custom_request": "Pedas sedikit"},
                {"variant_id": req_kecil.id, "qty": 2, "custom_request": "Ekstra abon"},
            ],
        },
    )
    assert over_resp.status_code == 409


def test_concurrent_orders_on_last_quota_only_one_succeeds(
    tmp_path: Path,
    test_settings: Settings,
) -> None:
    """Kriteria selesai: dua pesanan bersamaan pada kuota terakhir, hanya satu berhasil."""
    db_file = tmp_path / "concurrent_quota.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 15},
    )
    Base.metadata.create_all(bind=engine)
    LocalSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    with LocalSession() as setup_db:
        seed_initial_data(setup_db, test_settings)
        batch, variants = _setup_open_batch(setup_db, "makassar", quota_per_variant=1)
        batch_id = batch.id
        variant_id = variants["gogos-pedas"][0].id

    def attempt_order(customer_idx: int) -> int:
        with LocalSession() as thread_db:
            payload = OrderCreateRequest(
                batch_id=batch_id,
                customer_name=f"Pelanggan {customer_idx}",
                phone=f"08123456789{customer_idx}",
                method="AMBIL",
                time_slot="11.00 - 13.00",
                items=[OrderItemCreate(variant_id=variant_id, qty=1)],
            )
            try:
                create_order_atomic(thread_db, payload)
                return 201
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(attempt_order, [1, 2]))

    assert results == [201, 409]

    with LocalSession() as verify_db:
        bq = verify_db.scalar(
            select(BatchQuota).where(
                BatchQuota.batch_id == batch_id,
                BatchQuota.variant_id == variant_id,
            )
        )
        assert bq is not None
        assert bq.reserved == 1
        assert bq.reserved <= bq.quota

    engine.dispose()
