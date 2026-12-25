"""Add admin PO approval status and rejection reason on orders.

Revision ID: 0002_order_admin_approval
Revises: 0001_initial_schema
Create Date: 2026-12-25 07:45:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_order_admin_approval"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column(
            "approval_status",
            sa.Text(),
            nullable=False,
            server_default="PENDING",
        ),
    )
    op.add_column(
        "orders",
        sa.Column("rejection_reason", sa.Text(), nullable=True),
    )
    op.create_index("ix_orders_approval_status", "orders", ["approval_status"])


def downgrade() -> None:
    op.drop_index("ix_orders_approval_status", table_name="orders")
    op.drop_column("orders", "rejection_reason")
    op.drop_column("orders", "approval_status")
