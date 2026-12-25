from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.base import OrderStatus
from app.models.batch import Batch
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation, StoreSetting
from app.models.user import User
from app.schemas.store import AdminOverviewResponse, StoreLocationPublic
from app.services.auth import require_admin
from app.services.timezone import resolve_timezone

router = APIRouter(prefix="/api/admin", tags=["admin-overview"])


@router.get("/overview", response_model=AdminOverviewResponse)
def get_admin_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    now_utc = datetime.now(UTC)
    setting = db.scalar(select(StoreSetting).limit(1))
    store_name = setting.store_name if setting else "Yeshtosa"
    default_tz = setting.timezone if setting else "Asia/Makassar"
    resolved_default = resolve_timezone(default_tz, now_utc)

    locations = db.scalars(
        select(StoreLocation)
        .where(StoreLocation.is_active.is_(True))
        .order_by(StoreLocation.id.asc())
    ).all()

    location_items = []
    for loc in locations:
        loc_resolved = resolve_timezone(loc.timezone, now_utc)
        location_items.append(
            StoreLocationPublic(
                id=loc.id,
                slug=loc.slug,
                name=loc.name,
                timezone=loc.timezone,
                timezone_label=loc_resolved.label if loc_resolved else "WITA",
                pickup_address=loc.pickup_address,
                shipping_flat_fee=loc.shipping_flat_fee,
            )
        )

    total_products = db.scalar(select(func.count(Product.id))) or 0
    total_variants = db.scalar(select(func.count(ProductVariant.id))) or 0
    open_batches = db.scalar(select(func.count(Batch.id)).where(Batch.is_open.is_(True))) or 0
    pending_orders = (
        db.scalar(
            select(func.count(Order.id)).where(
                Order.status.in_(
                    [
                        OrderStatus.MENUNGGU_BAYAR.value,
                        OrderStatus.DIBAYAR.value,
                        OrderStatus.DIPROSES.value,
                    ]
                )
            )
        )
        or 0
    )

    return AdminOverviewResponse(
        store_name=store_name,
        default_timezone=default_tz,
        default_timezone_label=resolved_default.label if resolved_default else "WITA",
        server_time_utc=now_utc,
        locations=location_items,
        total_products=total_products,
        total_variants=total_variants,
        open_batches=open_batches,
        pending_orders=pending_orders,
    )
