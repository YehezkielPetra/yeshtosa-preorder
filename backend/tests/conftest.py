from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings, get_settings
from app.database import Base, get_db
from app.main import create_app
from app.services.orders import checkout_rate_limiter
from app.services.security import login_rate_limiter
from app.services.seed import seed_initial_data


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        app_env="test",
        database_url="sqlite:///:memory:",
        session_secret="test-secret-key-with-at-least-32-characters-1234",
        cookie_secure=False,
        admin_email="admin@yeshtosa.id",
        admin_password="PasswordAdmin123!",
        cron_secret="test-cron-secret-value",
        midtrans_server_key="SB-Mid-server-TestKey12345",
        admin_whatsapp_phone="081144445555",
        login_rate_limit_max_attempts=3,
        login_rate_limit_window_seconds=60,
    )


@pytest.fixture()
def db_session(test_settings: Settings) -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    session = TestingSessionLocal()
    seed_initial_data(session, test_settings)
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(
    db_session: Session,
    test_settings: Settings,
) -> Generator[TestClient, None, None]:
    login_rate_limiter.reset_all()
    checkout_rate_limiter.reset_all()
    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    def override_get_settings() -> Settings:
        return test_settings

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = override_get_settings

    with TestClient(app) as test_client:
        yield test_client

    login_rate_limiter.reset_all()
    checkout_rate_limiter.reset_all()
