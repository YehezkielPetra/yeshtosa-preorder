from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.product import Product
from app.models.store import StoreLocation, StoreSetting
from app.schemas.store import (
    ProductPreviewPublic,
    ProductVariantPublic,
    StoreLocationPublic,
    StorePublicResponse,
)
from app.services.timezone import resolve_timezone

router = APIRouter(prefix="/api", tags=["store"])


@router.get("/store", response_model=StorePublicResponse)
def get_store_info(db: Session = Depends(get_db)) -> StorePublicResponse:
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

    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.is_active.is_(True))
        .order_by(Product.sort_order.asc(), Product.id.asc())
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

    product_items = [
        ProductPreviewPublic(
            id=prod.id,
            slug=prod.slug,
            name=prod.name,
            description=prod.description,
            image_url=prod.image_url,
            allows_custom_request=prod.allows_custom_request,
            variants=[
                ProductVariantPublic(id=v.id, name=v.name, price=v.price)
                for v in prod.variants
                if v.is_active
            ],
        )
        for prod in products
    ]

    return StorePublicResponse(
        store_name=store_name,
        default_timezone=default_tz,
        default_timezone_label=resolved_default.label if resolved_default else "WITA",
        server_time_utc=now_utc,
        locations=location_items,
        products=product_items,
    )
