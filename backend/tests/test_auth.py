from fastapi.testclient import TestClient


def test_admin_endpoints_require_login(client: TestClient) -> None:
    assert client.get("/api/admin/auth/me").status_code == 401
    assert client.get("/api/admin/overview").status_code == 401


def test_admin_login_sets_httponly_cookie_and_allows_access(client: TestClient) -> None:
    response = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "admin@yeshtosa.id"

    set_cookie = response.headers.get("set-cookie", "")
    assert "yeshtosa_admin_session=" in set_cookie
    assert "HttpOnly" in set_cookie

    me_response = client.get("/api/admin/auth/me")
    assert me_response.status_code == 200
    assert me_response.json()["email"] == "admin@yeshtosa.id"

    overview_response = client.get("/api/admin/overview")
    assert overview_response.status_code == 200
    overview = overview_response.json()
    assert overview["store_name"] == "Yeshtosa"
    assert overview["total_products"] == 3
    assert overview["total_variants"] == 9
    assert len(overview["locations"]) == 2


def test_admin_logout_clears_session(client: TestClient) -> None:
    login_resp = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert login_resp.status_code == 200

    logout_resp = client.post("/api/admin/auth/logout")
    assert logout_resp.status_code == 200

    assert client.get("/api/admin/auth/me").status_code == 401


def test_admin_login_invalid_password_and_rate_limit(client: TestClient) -> None:
    for _ in range(3):
        resp = client.post(
            "/api/admin/auth/login",
            json={"email": "admin@yeshtosa.id", "password": "SalahPassword!"},
        )
        assert resp.status_code == 401

    limited = client.post(
        "/api/admin/auth/login",
        json={"email": "admin@yeshtosa.id", "password": "PasswordAdmin123!"},
    )
    assert limited.status_code == 429
