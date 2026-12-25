import os
from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "staging", "production", "test"] = "development"
    app_name: str = "Yeshtosa API"

    # Database (Supabase PostgreSQL untuk dev/prod; SQLite hanya untuk fallback uji cepat)
    database_url: str = "sqlite:///./yeshtosa_dev.db"
    database_use_pooler: bool = False

    # Keamanan sesi admin
    session_secret: str = Field(
        default="dev-only-insecure-secret-change-in-production-32chars",
        min_length=32,
    )
    session_cookie_name: str = "yeshtosa_admin_session"
    session_max_age_seconds: int = 43200  # 12 jam
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    # CORS
    cors_origins: str = "http://localhost:5173"

    # Seed awal
    admin_email: str = "admin@yeshtosa.id"
    admin_password: str = "YeshtosaAdmin123!"
    default_store_name: str = "Yeshtosa"
    default_store_timezone: str = "Asia/Makassar"

    # Cron & Integrasi (dipakai di tahap berikutnya)
    cron_secret: str = "dev-cron-secret-change-me"
    midtrans_is_production: bool = False
    midtrans_server_key: str = ""
    midtrans_client_key: str = ""
    wa_gateway_url: str = ""
    wa_gateway_token: str = ""
    admin_whatsapp_phone: str = ""

    # Rate limit login
    login_rate_limit_max_attempts: int = 10
    login_rate_limit_window_seconds: int = 300

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_postgres_scheme(cls, value: str) -> str:
        """Pastikan URL Supabase postgres:// atau postgresql:// memakai driver psycopg."""
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return value.replace("postgres://", "postgresql+psycopg://", 1)
            if value.startswith("postgresql://"):
                return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    @property
    def effective_cookie_secure(self) -> bool:
        """Browser mewajibkan Secure=True bila SameSite=None."""
        return True if self.cookie_samesite == "none" else self.cookie_secure

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        vercel_url = os.getenv("VERCEL_URL", "").strip()
        if vercel_url:
            https_url = vercel_url if vercel_url.startswith("http") else f"https://{vercel_url}"
            if https_url not in origins:
                origins.append(https_url)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
