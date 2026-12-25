from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import BigIntId, TimestampMixin


class Batch(TimestampMixin, Base):
    __tablename__ = "batches"

    id: Mapped[int] = mapped_column(BigIntId, primary_key=True, autoincrement=True)
    location_id: Mapped[int] = mapped_column(
        BigIntId,
        ForeignKey("store_locations.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    fulfill_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    order_deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")

    quotas: Mapped[list["BatchQuota"]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
    )


class BatchQuota(Base):
    __tablename__ = "batch_quotas"
    __table_args__ = (
        UniqueConstraint("batch_id", "variant_id", name="uq_batch_quotas_batch_variant"),
        CheckConstraint("quota >= 0", name="ck_batch_quotas_quota_non_negative"),
        CheckConstraint(
            "reserved >= 0 AND reserved <= quota",
            name="ck_batch_quotas_reserved_within_quota",
        ),
    )

    id: Mapped[int] = mapped_column(BigIntId, primary_key=True, autoincrement=True)
    batch_id: Mapped[int] = mapped_column(
        BigIntId,
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    variant_id: Mapped[int] = mapped_column(
        BigIntId,
        ForeignKey("product_variants.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    quota: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reserved: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    batch: Mapped["Batch"] = relationship(back_populates="quotas")
