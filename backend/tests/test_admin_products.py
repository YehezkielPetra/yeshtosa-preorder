from fastapi.testclient import TestClient


def _login_admin(client: TestClient) -> None:
    resp = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert resp.status_code == 200


def test_admin_products_require_login(client: TestClient) -> None:
    assert client.get("/api/admin/products").status_code == 401
    assert client.post("/api/admin/products", json={"name": "Tes"}).status_code == 401
    assert client.put("/api/admin/products/1", json={"name": "Tes"}).status_code == 401
    assert client.delete("/api/admin/products/1").status_code == 401


def test_admin_product_and_variant_crud_lifecycle(client: TestClient) -> None:
    _login_admin(client)

    # 1. List produk awal hasil seed (3 rasa x 3 ukuran)
    list_resp = client.get("/api/admin/products")
    assert list_resp.status_code == 200
    products = list_resp.json()
    assert len(products) == 3

    # 2. Tambah produk baru beserta varian
    create_resp = client.post(
        "/api/admin/products",
        json={
            "name": "Gogos Keju Pedas",
            "description": "Edisi terbatas isi keju gurih dan cabai.",
            "allows_custom_request": True,
            "variants": [
                {"name": "Kecil", "price": 15000, "sort_order": 1},
                {"name": "Jumbo", "price": 24000, "sort_order": 2},
            ],
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["slug"] == "gogos-keju-pedas"
    assert created["allows_custom_request"] is True
    assert len(created["variants"]) == 2
    product_id = created["id"]

    # 3. Slug duplikat ditolak 409
    dup_resp = client.post(
        "/api/admin/products",
        json={"name": "Gogos Keju Pedas"},
    )
    assert dup_resp.status_code == 409

    # 4. Ubah produk
    upd_resp = client.put(
        f"/api/admin/products/{product_id}",
        json={"name": "Gogos Keju Spesial", "is_active": False},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["name"] == "Gogos Keju Spesial"
    assert upd_resp.json()["is_active"] is False

    # 5. Tambah, ubah, dan hapus varian
    add_var_resp = client.post(
        f"/api/admin/products/{product_id}/variants",
        json={"name": "Besar", "price": 18500, "sort_order": 2},
    )
    assert add_var_resp.status_code == 201
    variant_id = add_var_resp.json()["id"]

    upd_var_resp = client.put(
        f"/api/admin/variants/{variant_id}",
        json={"price": 19000},
    )
    assert upd_var_resp.status_code == 200
    assert upd_var_resp.json()["price"] == 19000

    # Harga negatif ditolak 422
    invalid_price = client.put(
        f"/api/admin/variants/{variant_id}",
        json={"price": -500},
    )
    assert invalid_price.status_code == 422

    del_var_resp = client.delete(f"/api/admin/variants/{variant_id}")
    assert del_var_resp.status_code == 200

    # 6. Hapus produk yang belum terikat batch/pesanan berhasil
    del_prod_resp = client.delete(f"/api/admin/products/{product_id}")
    assert del_prod_resp.status_code == 200


def test_cannot_delete_product_or_variant_used_in_batch_quota(client: TestClient) -> None:
    _login_admin(client)

    products = client.get("/api/admin/products").json()
    first_product = products[0]
    first_variant_id = first_product["variants"][0]["id"]
    locations = client.get("/api/admin/locations").json()
    makassar_id = locations[0]["id"]

    # Buat batch dengan kuota memakai varian pertama
    batch_resp = client.post(
        "/api/admin/batches",
        json={
            "location_id": makassar_id,
            "fulfill_date": "2026-12-28",
            "order_deadline": "2026-12-27T18:00:00",
            "quotas": [{"variant_id": first_variant_id, "quota": 25}],
        },
    )
    assert batch_resp.status_code == 201

    assert client.delete(f"/api/admin/variants/{first_variant_id}").status_code == 409
    assert client.delete(f"/api/admin/products/{first_product['id']}").status_code == 409
