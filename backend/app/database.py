import os
from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import get_settings


class Base(DeclarativeBase):
    """Base SQLAlchemy 2 declarative model."""


def create_db_engine(database_url: str, use_pooler: bool = False) -> Engine:
    connect_args: dict[str, Any] = {}
    engine_kwargs: dict[str, Any] = {"pool_pre_ping": True}

    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        is_serverless = bool(os.getenv("VERCEL"))
        if is_serverless:
            # Di Vercel Functions + Supabase Transaction Pooler, gunakan NullPool agar
            # koneksi tidak menumpuk antar invocation dan selalu nonaktifkan prepared statements.
            engine_kwargs["poolclass"] = NullPool
            connect_args["prepare_threshold"] = None
        else:
            engine_kwargs["pool_size"] = 5
            engine_kwargs["max_overflow"] = 10
            if use_pooler:
                connect_args["prepare_threshold"] = None

    return create_engine(database_url, connect_args=connect_args, **engine_kwargs)


_settings = get_settings()
engine = create_db_engine(_settings.database_url, use_pooler=_settings.database_use_pooler)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
