from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.services.seed import seed_initial_data


def test_health_endpoint(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_public_store_returns_yeshtosa_locations_and_gogos_variants(client: TestClient) -> None:
    resp = client.get("/api/store")
    assert resp.status_code == 200
    data = resp.json()

    assert data["store_name"] == "Yeshtosa"
    location_slugs = [loc["slug"] for loc in data["locations"]]
    assert location_slugs == ["makassar", "jakarta"]
    assert data["locations"][0]["timezone_label"] == "WITA"
    assert data["locations"][1]["timezone_label"] == "WIB"

    products = data["products"]
    assert len(products) == 3
    assert [p["name"] for p in products] == [
        "Gogos Pedas",
        "Gogos Tidak Pedas",
        "Gogos Request",
    ]
    assert products[2]["allows_custom_request"] is True

    for product in products:
        variants = [(v["name"], v["price"]) for v in product["variants"]]
        assert variants == [
            ("Kecil", 14000),
            ("Besar", 16500),
            ("Jumbo", 22000),
        ]


def test_seed_is_idempotent(db_session: Session, test_settings: Settings) -> None:
    second_run = seed_initial_data(db_session, test_settings)
    assert second_run.admin_created is False
    assert second_run.locations_created == 0
    assert second_run.products_created == 0
