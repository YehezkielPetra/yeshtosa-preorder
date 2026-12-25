from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.batch import Batch, BatchQuota
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.schemas.batch import (
    BatchCreate,
    BatchQuotaItemInput,
    BatchQuotaResponse,
    BatchResponse,
    BatchUpdate,
    StoreLocationUpdate,
)
from app.schemas.store import StoreLocationPublic
from app.services.timezone import (
    ensure_utc,
    format_datetime_single,
    is_past_order_deadline,
    resolve_timezone,
)


def _to_utc_from_location_tz(dt: datetime, location_tz: str) -> datetime:
    """Konversi deadline ke UTC.

    Jika datetime tidak menyertakan tzinfo (naive), dianggap berada pada zona waktu
    wilayah batch (misal Asia/Makassar WITA atau Asia/Jakarta WIB).
    """
    if dt.tzinfo is None:
        return dt.replace(tzinfo=ZoneInfo(location_tz)).astimezone(UTC)
    return dt.astimezone(UTC)


def serialize_location(
    location: StoreLocation,
    now_utc: datetime | None = None,
) -> StoreLocationPublic:
    resolved = resolve_timezone(location.timezone, now_utc)
    return StoreLocationPublic(
        id=location.id,
        slug=location.slug,
        name=location.name,
        timezone=location.timezone,
        timezone_label=resolved.label if resolved else "WITA",
        pickup_address=location.pickup_address,
        shipping_flat_fee=location.shipping_flat_fee,
    )


def list_locations(db: Session) -> list[StoreLocationPublic]:
    now_utc = datetime.now(UTC)
    locations = db.scalars(select(StoreLocation).order_by(StoreLocation.id.asc())).all()
    return [serialize_location(loc, now_utc) for loc in locations]


def update_location(
    db: Session,
    location_id: int,
    payload: StoreLocationUpdate,
) -> StoreLocationPublic:
    location = db.get(StoreLocation, location_id)
    if location is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wilayah tidak ditemukan",
        )

    fields_set = payload.model_fields_set
    if "pickup_address" in fields_set and payload.pickup_address is not None:
        location.pickup_address = payload.pickup_address.strip()
    if "shipping_flat_fee" in fields_set and payload.shipping_flat_fee is not None:
        location.shipping_flat_fee = payload.shipping_flat_fee
    if "is_active" in fields_set and payload.is_active is not None:
        location.is_active = payload.is_active

    db.commit()
    db.refresh(location)
    return serialize_location(location)


def _serialize_batch(
    batch: Batch,
    location: StoreLocation,
    variant_map: dict[int, tuple[ProductVariant, Product]],
    now_utc: datetime,
) -> BatchResponse:
    loc_tz = resolve_timezone(location.timezone, now_utc)
    deadline_utc = ensure_utc(batch.order_deadline)

    quota_items: list[BatchQuotaResponse] = []
    for bq in batch.quotas:
        pair = variant_map.get(bq.variant_id)
        if pair is None:
            continue
        variant, product = pair
        quota_items.append(
            BatchQuotaResponse(
                id=bq.id,
                batch_id=bq.batch_id,
                variant_id=bq.variant_id,
                product_id=product.id,
                product_name=product.name,
                allows_custom_request=product.allows_custom_request,
                variant_name=variant.name,
                price=variant.price,
                quota=bq.quota,
                reserved=bq.reserved,
                remaining=max(0, bq.quota - bq.reserved),
            )
        )

    quota_items.sort(
        key=lambda item: (
            variant_map[item.variant_id][1].sort_order,
            item.product_id,
            variant_map[item.variant_id][0].sort_order,
            item.variant_id,
        )
    )

    total_quota = sum(item.quota for item in quota_items)
    total_reserved = sum(item.reserved for item in quota_items)

    return BatchResponse(
        id=batch.id,
        location_id=location.id,
        location_slug=location.slug,
        location_name=location.name,
        location_timezone=location.timezone,
        location_timezone_label=loc_tz.label if loc_tz else "WITA",
        fulfill_date=batch.fulfill_date,
        order_deadline=deadline_utc,
        order_deadline_store_display=format_datetime_single(deadline_utc, location.timezone, True),
        is_open=batch.is_open,
        is_past_deadline=is_past_order_deadline(deadline_utc, now_utc),
        notes=batch.notes,
        total_quota=total_quota,
        total_reserved=total_reserved,
        total_remaining=max(0, total_quota - total_reserved),
        quotas=quota_items,
        created_at=ensure_utc(batch.created_at),
        updated_at=ensure_utc(batch.updated_at),
    )


def _load_variant_map(
    db: Session,
    variant_ids: set[int],
) -> dict[int, tuple[ProductVariant, Product]]:
    if not variant_ids:
        return {}
    rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(variant_ids))
    ).all()
    return {variant.id: (variant, product) for variant, product in rows}


def _validate_quota_inputs(
    db: Session,
    quotas: list[BatchQuotaItemInput],
) -> list[BatchQuotaItemInput]:
    seen: set[int] = set()
    for item in quotas:
        if item.variant_id in seen:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Varian duplikat terdeteksi pada daftar kuota (id {item.variant_id})",
            )
        seen.add(item.variant_id)

    if seen:
        existing_ids = set(
            db.scalars(select(ProductVariant.id).where(ProductVariant.id.in_(seen))).all()
        )
        missing = seen - existing_ids
        if missing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Salah satu varian produk tidak ditemukan",
            )
    return quotas


def list_batches(db: Session, location_id: int | None = None) -> list[BatchResponse]:
    now_utc = datetime.now(UTC)
    stmt = (
        select(Batch)
        .options(selectinload(Batch.quotas))
        .order_by(Batch.fulfill_date.desc(), Batch.id.desc())
    )
    if location_id is not None:
        stmt = stmt.where(Batch.location_id == location_id)

    batches = db.scalars(stmt).all()
    if not batches:
        return []

    loc_ids = {b.location_id for b in batches}
    locations = {
        loc.id: loc
        for loc in db.scalars(select(StoreLocation).where(StoreLocation.id.in_(loc_ids))).all()
    }
    variant_ids = {bq.variant_id for b in batches for bq in b.quotas}
    variant_map = _load_variant_map(db, variant_ids)

    return [
        _serialize_batch(batch, locations[batch.location_id], variant_map, now_utc)
        for batch in batches
        if batch.location_id in locations
    ]


def get_batch_detail(db: Session, batch_id: int) -> BatchResponse:
    now_utc = datetime.now(UTC)
    batch = db.scalar(
        select(Batch)
        .options(selectinload(Batch.quotas))
        .where(Batch.id == batch_id)
        .execution_options(populate_existing=True)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch tidak ditemukan",
        )
    location = db.get(StoreLocation, batch.location_id)
    if location is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wilayah batch tidak ditemukan",
        )
    variant_ids = {bq.variant_id for bq in batch.quotas}
    variant_map = _load_variant_map(db, variant_ids)
    return _serialize_batch(batch, location, variant_map, now_utc)


def create_batch(db: Session, payload: BatchCreate) -> BatchResponse:
    location = db.get(StoreLocation, payload.location_id)
    if location is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wilayah pre-order tidak ditemukan",
        )

    validated_quotas = _validate_quota_inputs(db, payload.quotas)
    deadline_utc = _to_utc_from_location_tz(payload.order_deadline, location.timezone)

    batch = Batch(
        location_id=location.id,
        fulfill_date=payload.fulfill_date,
        order_deadline=deadline_utc,
        is_open=payload.is_open,
        notes=payload.notes.strip(),
    )
    for q in validated_quotas:
        batch.quotas.append(BatchQuota(variant_id=q.variant_id, quota=q.quota, reserved=0))

    db.add(batch)
    db.commit()
    return get_batch_detail(db, batch.id)


def update_batch(db: Session, batch_id: int, payload: BatchUpdate) -> BatchResponse:
    batch = db.get(Batch, batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch tidak ditemukan",
        )
    location = db.get(StoreLocation, batch.location_id)
    if location is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wilayah batch tidak ditemukan",
        )

    fields_set = payload.model_fields_set
    if "fulfill_date" in fields_set and payload.fulfill_date is not None:
        batch.fulfill_date = payload.fulfill_date
    if "order_deadline" in fields_set and payload.order_deadline is not None:
        batch.order_deadline = _to_utc_from_location_tz(payload.order_deadline, location.timezone)
    if "is_open" in fields_set and payload.is_open is not None:
        batch.is_open = payload.is_open
    if "notes" in fields_set and payload.notes is not None:
        batch.notes = payload.notes.strip()

    db.commit()
    return get_batch_detail(db, batch.id)


def upsert_batch_quotas(
    db: Session,
    batch_id: int,
    quotas: list[BatchQuotaItemInput],
) -> BatchResponse:
    batch = db.scalar(
        select(Batch).options(selectinload(Batch.quotas)).where(Batch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch tidak ditemukan",
        )

    validated = _validate_quota_inputs(db, quotas)
    existing_by_variant = {bq.variant_id: bq for bq in batch.quotas}

    for item in validated:
        existing = existing_by_variant.get(item.variant_id)
        if existing is not None:
            if item.quota < existing.reserved:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Kuota tidak boleh lebih kecil dari jumlah yang sudah dipesan "
                        f"({existing.reserved} bungkus)"
                    ),
                )
            existing.quota = item.quota
        else:
            batch.quotas.append(
                BatchQuota(
                    batch_id=batch.id,
                    variant_id=item.variant_id,
                    quota=item.quota,
                    reserved=0,
                )
            )

    db.commit()
    return get_batch_detail(db, batch.id)


def delete_batch(db: Session, batch_id: int) -> None:
    batch = db.get(Batch, batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch tidak ditemukan",
        )

    order_count = db.scalar(select(func.count(Order.id)).where(Order.batch_id == batch.id)) or 0
    if order_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Batch sudah memiliki pesanan. Tutup batch ini sebagai gantinya",
        )

    db.delete(batch)
    db.commit()
