import re
import secrets
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.config import Settings, get_settings
from app.models.base import FulfillmentMethod, OrderStatus
from app.models.batch import Batch, BatchQuota
from app.models.order import Order, OrderItem
from app.models.payment import Payment
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation, StoreSetting
from app.schemas.order import (
    DEFAULT_TIME_SLOTS,
    CatalogBatchResponse,
    CatalogProductResponse,
    CatalogResponse,
    CatalogVariantResponse,
    OrderCreateRequest,
    OrderItemResponse,
    OrderPublicResponse,
)
from app.services.batches import serialize_location
from app.services.notifications import (
    send_admin_po_confirmation_notification,
    send_order_notification,
)
from app.services.payments import ensure_payment_record_for_order
from app.services.security import InMemoryRateLimiter
from app.services.timezone import (
    ensure_utc,
    format_datetime_single,
    format_dual_timezone,
    is_past_order_deadline,
    resolve_timezone,
)

checkout_rate_limiter = InMemoryRateLimiter()

ORDER_PAYMENT_EXPIRY_MINUTES = 30
_DIGITS_ONLY = re.compile(r"\D+")


def normalize_indonesian_phone(raw_phone: str) -> str:
    """Prinsip Postel's law: terima 08..., 62..., +62..., lalu seragamkan ke 62..."""
    digits = _DIGITS_ONLY.sub("", raw_phone.strip())
    if digits.startswith("0"):
        digits = "62" + digits[1:]
    elif digits.startswith("8"):
        digits = "62" + digits

    if not digits.startswith("62") or not (10 <= len(digits) <= 15):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Format nomor WhatsApp tidak valid. Gunakan awalan 08, 62, atau +62",
        )
    return digits


def _generate_order_code(location_slug: str, fulfill_date_str: str) -> str:
    prefix_map = {"makassar": "MKS", "jakarta": "JKT"}
    region_code = prefix_map.get(location_slug, location_slug[:3].upper())
    suffix = secrets.token_hex(2).upper()
    return f"YST-{region_code}-{fulfill_date_str}-{suffix}"


def get_public_catalog(db: Session, location_slug: str | None = None) -> CatalogResponse:
    now_utc = datetime.now(UTC)
    setting = db.scalar(select(StoreSetting).limit(1))
    store_name = setting.store_name if setting else "Yeshtosa"

    locations = db.scalars(
        select(StoreLocation)
        .where(StoreLocation.is_active.is_(True))
        .order_by(StoreLocation.id.asc())
    ).all()
    if not locations:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Belum ada wilayah pre-order aktif",
        )

    selected_loc = locations[0]
    if location_slug:
        cleaned_slug = location_slug.strip().lower()
        matched = next((loc for loc in locations if loc.slug == cleaned_slug), None)
        if matched is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Wilayah pre-order tidak ditemukan",
            )
        selected_loc = matched

    # Ambil produk & varian aktif
    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.is_active.is_(True))
        .order_by(Product.sort_order.asc(), Product.id.asc())
    ).all()

    # Ambil batch terbuka yang belum melewati batas pesan pada wilayah terpilih
    batches = db.scalars(
        select(Batch)
        .options(selectinload(Batch.quotas))
        .where(
            Batch.location_id == selected_loc.id,
            Batch.is_open.is_(True),
        )
        .order_by(Batch.fulfill_date.asc(), Batch.id.asc())
    ).all()

    loc_resolved = resolve_timezone(selected_loc.timezone, now_utc)
    loc_label = loc_resolved.label if loc_resolved else "WITA"

    catalog_batches: list[CatalogBatchResponse] = []
    for batch in batches:
        deadline_utc = ensure_utc(batch.order_deadline)
        if is_past_order_deadline(deadline_utc, now_utc):
            continue

        quota_by_variant = {bq.variant_id: bq for bq in batch.quotas}
        batch_products: list[CatalogProductResponse] = []

        for product in products:
            active_variants = sorted(
                (v for v in product.variants if v.is_active),
                key=lambda v: (v.sort_order, v.id),
            )
            variant_entries: list[CatalogVariantResponse] = []
            for variant in active_variants:
                bq = quota_by_variant.get(variant.id)
                quota_val = bq.quota if bq else 0
                reserved_val = bq.reserved if bq else 0
                variant_entries.append(
                    CatalogVariantResponse(
                        variant_id=variant.id,
                        name=variant.name,
                        price=variant.price,
                        quota=quota_val,
                        reserved=reserved_val,
                        remaining=max(0, quota_val - reserved_val),
                    )
                )

            if variant_entries:
                batch_products.append(
                    CatalogProductResponse(
                        product_id=product.id,
                        slug=product.slug,
                        name=product.name,
                        description=product.description,
                        image_url=product.image_url,
                        allows_custom_request=product.allows_custom_request,
                        variants=variant_entries,
                    )
                )

        catalog_batches.append(
            CatalogBatchResponse(
                id=batch.id,
                location_id=selected_loc.id,
                location_slug=selected_loc.slug,
                location_name=selected_loc.name,
                location_timezone=selected_loc.timezone,
                location_timezone_label=loc_label,
                fulfill_date=batch.fulfill_date,
                order_deadline=deadline_utc,
                order_deadline_store_display=format_datetime_single(
                    deadline_utc,
                    selected_loc.timezone,
                    True,
                ),
                notes=batch.notes,
                time_slots=list(DEFAULT_TIME_SLOTS),
                products=batch_products,
            )
        )

    return CatalogResponse(
        store_name=store_name,
        server_time_utc=now_utc,
        locations=[serialize_location(loc, now_utc) for loc in locations],
        selected_location=serialize_location(selected_loc, now_utc),
        batches=catalog_batches,
    )


def _serialize_order(db: Session, order: Order) -> OrderPublicResponse:
    batch = db.get(Batch, order.batch_id)
    location = db.get(StoreLocation, order.location_id)
    if batch is None or location is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Data batch atau wilayah pesanan tidak konsisten",
        )

    variant_ids = {item.variant_id for item in order.items}
    variant_rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(variant_ids))
    ).all()
    variant_map = {variant.id: (variant, product) for variant, product in variant_rows}

    item_responses: list[OrderItemResponse] = []
    subtotal = 0
    for item in order.items:
        pair = variant_map.get(item.variant_id)
        product_name = pair[1].name if pair else "Produk"
        variant_name = pair[0].name if pair else "Varian"
        line_subtotal = item.unit_price * item.qty
        subtotal += line_subtotal
        item_responses.append(
            OrderItemResponse(
                id=item.id,
                variant_id=item.variant_id,
                product_name=product_name,
                variant_name=variant_name,
                qty=item.qty,
                unit_price=item.unit_price,
                subtotal=line_subtotal,
                custom_request=item.custom_request,
            )
        )

    expires_utc = ensure_utc(order.expires_at)
    loc_tz = resolve_timezone(location.timezone, expires_utc)

    payment = db.scalar(
        select(Payment).where(Payment.order_id == order.id).order_by(Payment.id.desc()).limit(1)
    )
    raw_pay = (payment.raw_payload or {}) if payment is not None else {}
    raw_url = raw_pay.get("redirect_url")
    payment_url = raw_url if isinstance(raw_url, str) else None
    payment_mode = (
        raw_pay.get("mode") if isinstance(raw_pay.get("mode"), str) else "unconfigured"
    )
    paid_at = ensure_utc(payment.paid_at) if payment is not None and payment.paid_at else None

    return OrderPublicResponse(
        code=order.code,
        access_token=order.access_token,
        status=order.status,
        location_slug=location.slug,
        location_name=location.name,
        location_timezone=location.timezone,
        location_timezone_label=loc_tz.label if loc_tz else "WITA",
        pickup_address=location.pickup_address,
        fulfill_date=batch.fulfill_date,
        order_deadline=ensure_utc(batch.order_deadline),
        customer_name=order.customer_name,
        phone=order.phone,
        method=order.method,
        time_slot=order.time_slot,
        address=order.address,
        subtotal=subtotal,
        shipping_fee=order.shipping_fee,
        total=order.total,
        expires_at=expires_utc,
        expires_at_display=format_dual_timezone(
            expires_utc,
            location.timezone,
            order.customer_timezone,
            True,
        ),
        customer_timezone=order.customer_timezone,
        needs_admin_review=order.needs_admin_review,
        approval_status=order.approval_status,
        rejection_reason=order.rejection_reason,
        payment_status=payment.status if payment is not None else None,
        payment_url=payment_url,
        payment_mode=payment_mode,
        paid_at=paid_at,
        items=item_responses,
        created_at=ensure_utc(order.created_at),
    )


def create_order_atomic(
    db: Session,
    payload: OrderCreateRequest,
    now_utc: datetime | None = None,
    settings: Settings | None = None,
) -> OrderPublicResponse:
    """Buat pesanan dan reservasi kuota secara atomik dalam satu transaksi database.

    Aturan wajib:
    - Batas pesan dicek dengan jam server UTC.
    - Harga, ongkir, dan total dihitung 100% di server.
    - Reservasi memakai UPDATE kondisional atomik (`reserved + qty <= quota`).
    """
    current_utc = ensure_utc(now_utc or datetime.now(UTC))
    normalized_phone = normalize_indonesian_phone(payload.phone)

    if payload.time_slot not in DEFAULT_TIME_SLOTS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Slot jam ambil atau antar tidak valid",
        )

    if payload.method == FulfillmentMethod.ANTAR.value and not payload.address:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Alamat pengantaran wajib diisi untuk metode antar",
        )

    batch = db.get(Batch, payload.batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch pre-order tidak ditemukan",
        )
    if not batch.is_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Batch pre-order sudah ditutup",
        )
    if is_past_order_deadline(batch.order_deadline, current_utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Batas waktu pemesanan untuk batch ini sudah berakhir",
        )

    location = db.get(StoreLocation, batch.location_id)
    if location is None or not location.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Wilayah pre-order tidak tersedia",
        )

    # Muat semua varian yang dipesan beserta produknya
    requested_variant_ids = {item.variant_id for item in payload.items}
    variant_rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(requested_variant_ids))
    ).all()
    variant_map = {variant.id: (variant, product) for variant, product in variant_rows}

    if len(variant_map) != len(requested_variant_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Salah satu varian produk tidak ditemukan",
        )

    # Validasi produk aktif, custom_request wajib untuk Gogos Request, dan akumulasi qty per varian
    qty_by_variant: dict[int, int] = defaultdict(int)
    subtotal = 0
    for item in payload.items:
        variant, product = variant_map[item.variant_id]
        if not product.is_active or not variant.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{product.name} ({variant.name}) sedang tidak tersedia",
            )
        if product.allows_custom_request and not item.custom_request:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Catatan request wajib diisi untuk {product.name}",
            )
        qty_by_variant[item.variant_id] += item.qty
        subtotal += variant.price * item.qty

    # Reservasi kuota secara atomik (urutkan variant_id agar bebas deadlock)
    for variant_id in sorted(qty_by_variant.keys()):
        needed_qty = qty_by_variant[variant_id]
        result = db.execute(
            update(BatchQuota)
            .where(
                BatchQuota.batch_id == batch.id,
                BatchQuota.variant_id == variant_id,
                (BatchQuota.reserved + needed_qty) <= BatchQuota.quota,
            )
            .values(reserved=BatchQuota.reserved + needed_qty)
        )
        if result.rowcount != 1:
            db.rollback()
            variant, product = variant_map[variant_id]
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Kuota {product.name} ukuran {variant.name} tidak mencukupi. "
                    "Silakan periksa kembali sisa kuota"
                ),
            )

    shipping_fee = (
        location.shipping_flat_fee if payload.method == FulfillmentMethod.ANTAR.value else 0
    )
    total = subtotal + shipping_fee

    resolved_customer_tz = resolve_timezone(payload.customer_timezone, current_utc)
    customer_tz_iana = resolved_customer_tz.iana if resolved_customer_tz else location.timezone

    fulfill_stamp = batch.fulfill_date.strftime("%y%m%d")
    order = Order(
        code=_generate_order_code(location.slug, fulfill_stamp),
        access_token=secrets.token_urlsafe(24),
        batch_id=batch.id,
        location_id=location.id,
        customer_name=payload.customer_name,
        phone=normalized_phone,
        method=payload.method,
        time_slot=payload.time_slot,
        address=payload.address if payload.method == FulfillmentMethod.ANTAR.value else None,
        shipping_fee=shipping_fee,
        total=total,
        status=OrderStatus.MENUNGGU_BAYAR.value,
        expires_at=current_utc + timedelta(minutes=ORDER_PAYMENT_EXPIRY_MINUTES),
        customer_timezone=customer_tz_iana,
        quota_restored=False,
        needs_admin_review=False,
    )

    for item in payload.items:
        variant, product = variant_map[item.variant_id]
        order.items.append(
            OrderItem(
                variant_id=variant.id,
                qty=item.qty,
                unit_price=variant.price,
                custom_request=item.custom_request if product.allows_custom_request else None,
            )
        )

    db.add(order)
    db.commit()

    loaded = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order.id)
        .execution_options(populate_existing=True)
    )
    assert loaded is not None
    cfg = settings or get_settings()
    ensure_payment_record_for_order(db, loaded, cfg)
    send_order_notification(db, loaded, "ORDER_CREATED", settings=cfg)
    send_admin_po_confirmation_notification(db, loaded, settings=cfg)
    db.commit()
    return _serialize_order(db, loaded)


def refresh_order_payment_link(
    db: Session,
    access_token: str,
    settings: Settings,
) -> OrderPublicResponse:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.access_token == access_token.strip())
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )
    if order.status != OrderStatus.MENUNGGU_BAYAR.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pesanan ini tidak lagi menunggu pembayaran",
        )
    if ensure_utc(order.expires_at) <= datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Batas waktu pembayaran untuk pesanan ini sudah habis",
        )
    ensure_payment_record_for_order(db, order, settings)
    return _serialize_order(db, order)


def get_order_by_token(db: Session, access_token: str) -> OrderPublicResponse:
    cleaned = access_token.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.access_token == cleaned)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )
    return _serialize_order(db, order)
