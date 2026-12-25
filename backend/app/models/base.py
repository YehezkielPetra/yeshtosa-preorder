from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import BigInteger, DateTime, Integer
from sqlalchemy.orm import Mapped, mapped_column

# BIGINT di PostgreSQL/Supabase, INTEGER di SQLite agar AUTOINCREMENT berjalan lancar saat test
BigIntId = BigInteger().with_variant(Integer, "sqlite")


def utc_now() -> datetime:
    return datetime.now(UTC)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )


class OrderStatus(StrEnum):
    MENUNGGU_BAYAR = "MENUNGGU_BAYAR"
    DIBAYAR = "DIBAYAR"
    DIPROSES = "DIPROSES"
    SIAP = "SIAP"
    SELESAI = "SELESAI"
    KEDALUWARSA = "KEDALUWARSA"
    DIBATALKAN = "DIBATALKAN"


class FulfillmentMethod(StrEnum):
    AMBIL = "AMBIL"
    ANTAR = "ANTAR"


class PaymentStatus(StrEnum):
    PENDING = "PENDING"
    SETTLEMENT = "SETTLEMENT"
    EXPIRE = "EXPIRE"
    CANCEL = "CANCEL"
    DENY = "DENY"
    REFUND = "REFUND"


class NotificationStatus(StrEnum):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"


class ApprovalStatus(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
