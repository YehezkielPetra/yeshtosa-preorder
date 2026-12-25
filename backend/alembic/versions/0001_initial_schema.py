"""Initial Yeshtosa pre-order schema (Supabase PostgreSQL + RLS).

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-25 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BIGINT_ID = sa.BigInteger().with_variant(sa.Integer(), "sqlite")
JSON_PAYLOAD = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")

PUBLIC_TABLES = (
    "users",
    "store_settings",
    "store_locations",
    "products",
    "product_variants",
    "batches",
    "batch_quotas",
    "orders",
    "order_items",
    "payments",
    "notifications",
)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_index("ix_users_email", "users", ["email"])

    op.create_table(
        "store_settings",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column("store_name", sa.Text(), nullable=False),
        sa.Column("timezone", sa.Text(), nullable=False, server_default="Asia/Makassar"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "store_locations",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("timezone", sa.Text(), nullable=False),
        sa.Column("pickup_address", sa.Text(), nullable=False, server_default=""),
        sa.Column("shipping_flat_fee", sa.Integer(), nullable=False, server_default="15000"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("slug", name="uq_store_locations_slug"),
        sa.CheckConstraint(
            "shipping_flat_fee >= 0",
            name="ck_store_locations_shipping_fee_non_negative",
        ),
    )
    op.create_index("ix_store_locations_slug", "store_locations", ["slug"])

    op.create_table(
        "products",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column(
            "allows_custom_request",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("slug", name="uq_products_slug"),
    )
    op.create_index("ix_products_slug", "products", ["slug"])

    op.create_table(
        "product_variants",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "product_id",
            BIGINT_ID,
            sa.ForeignKey("products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.CheckConstraint("price >= 0", name="ck_product_variants_price_non_negative"),
    )
    op.create_index("ix_product_variants_product_id", "product_variants", ["product_id"])

    op.create_table(
        "batches",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "location_id",
            BIGINT_ID,
            sa.ForeignKey("store_locations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("fulfill_date", sa.Date(), nullable=False),
        sa.Column("order_deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column("is_open", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_batches_location_id", "batches", ["location_id"])
    op.create_index("ix_batches_fulfill_date", "batches", ["fulfill_date"])

    op.create_table(
        "batch_quotas",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "batch_id",
            BIGINT_ID,
            sa.ForeignKey("batches.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "variant_id",
            BIGINT_ID,
            sa.ForeignKey("product_variants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quota", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reserved", sa.Integer(), nullable=False, server_default="0"),
        sa.UniqueConstraint("batch_id", "variant_id", name="uq_batch_quotas_batch_variant"),
        sa.CheckConstraint("quota >= 0", name="ck_batch_quotas_quota_non_negative"),
        sa.CheckConstraint(
            "reserved >= 0 AND reserved <= quota",
            name="ck_batch_quotas_reserved_within_quota",
        ),
    )
    op.create_index("ix_batch_quotas_batch_id", "batch_quotas", ["batch_id"])
    op.create_index("ix_batch_quotas_variant_id", "batch_quotas", ["variant_id"])

    op.create_table(
        "orders",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("access_token", sa.Text(), nullable=False),
        sa.Column(
            "batch_id",
            BIGINT_ID,
            sa.ForeignKey("batches.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "location_id",
            BIGINT_ID,
            sa.ForeignKey("store_locations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("customer_name", sa.Text(), nullable=False),
        sa.Column("phone", sa.Text(), nullable=False),
        sa.Column("method", sa.Text(), nullable=False, server_default="AMBIL"),
        sa.Column("time_slot", sa.Text(), nullable=False),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("shipping_fee", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="MENUNGGU_BAYAR"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("customer_timezone", sa.Text(), nullable=False, server_default="Asia/Makassar"),
        sa.Column("quota_restored", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("needs_admin_review", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("code", name="uq_orders_code"),
        sa.UniqueConstraint("access_token", name="uq_orders_access_token"),
        sa.CheckConstraint("shipping_fee >= 0", name="ck_orders_shipping_fee_non_negative"),
        sa.CheckConstraint("total >= 0", name="ck_orders_total_non_negative"),
    )
    op.create_index("ix_orders_code", "orders", ["code"])
    op.create_index("ix_orders_access_token", "orders", ["access_token"])
    op.create_index("ix_orders_batch_id", "orders", ["batch_id"])
    op.create_index("ix_orders_location_id", "orders", ["location_id"])
    op.create_index("ix_orders_phone", "orders", ["phone"])
    op.create_index("ix_orders_status", "orders", ["status"])
    op.create_index("ix_orders_expires_at", "orders", ["expires_at"])

    op.create_table(
        "order_items",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "order_id",
            BIGINT_ID,
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "variant_id",
            BIGINT_ID,
            sa.ForeignKey("product_variants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("qty", sa.Integer(), nullable=False),
        sa.Column("unit_price", sa.Integer(), nullable=False),
        sa.Column("custom_request", sa.Text(), nullable=True),
        sa.CheckConstraint("qty > 0", name="ck_order_items_qty_positive"),
        sa.CheckConstraint("unit_price >= 0", name="ck_order_items_unit_price_non_negative"),
    )
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"])
    op.create_index("ix_order_items_variant_id", "order_items", ["variant_id"])

    op.create_table(
        "payments",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "order_id",
            BIGINT_ID,
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("gateway_ref", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="PENDING"),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("raw_payload", JSON_PAYLOAD, nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("gateway_ref", name="uq_payments_gateway_ref"),
        sa.CheckConstraint("amount >= 0", name="ck_payments_amount_non_negative"),
    )
    op.create_index("ix_payments_order_id", "payments", ["order_id"])
    op.create_index("ix_payments_gateway_ref", "payments", ["gateway_ref"])
    op.create_index("ix_payments_status", "payments", ["status"])

    op.create_table(
        "notifications",
        sa.Column("id", BIGINT_ID, primary_key=True, autoincrement=True),
        sa.Column(
            "order_id",
            BIGINT_ID,
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="PENDING"),
        sa.Column("payload", JSON_PAYLOAD, nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notifications_order_id", "notifications", ["order_id"])
    op.create_index("ix_notifications_status", "notifications", ["status"])

    # Supabase security best practice: aktifkan RLS di semua tabel skema public
    # sehingga Data API (anon/authenticated) tidak bisa mengakses tabel secara langsung,
    # sementara backend FastAPI tetap dapat mengakses melalui peran database server.
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table_name in PUBLIC_TABLES:
            op.execute(sa.text(f"ALTER TABLE public.{table_name} ENABLE ROW LEVEL SECURITY"))


def downgrade() -> None:
    for table_name in reversed(PUBLIC_TABLES):
        op.drop_table(table_name)
