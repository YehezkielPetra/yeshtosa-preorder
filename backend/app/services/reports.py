from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.base import FulfillmentMethod, OrderStatus
from app.models.batch import Batch
from app.models.order import Order
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.schemas.report import (
    ProductionRecapResponse,
    RecapCustomRequestRow,
    RecapSlotSummary,
    RecapVariantRow,
    RegionSalesRow,
    SalesDailyPoint,
    SalesReportResponse,
    TopVariantRow,
)
from app.services.timezone import resolve_timezone

PAID_PRODUCTION_STATUSES: tuple[str, ...] = (
    OrderStatus.DIBAYAR.value,
    OrderStatus.DIPROSES.value,
    OrderStatus.SIAP.value,
    OrderStatus.SELESAI.value,
)


def _load_variant_product_map(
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


def get_production_recap(
    db: Session,
    fulfill_date: date | None = None,
    location_id: int | None = None,
) -> ProductionRecapResponse:
    """Rekap produksi per tanggal & wilayah — hanya menghitung pesanan yang sudah dibayar."""
    loc_name = "Semua wilayah"
    if location_id is not None:
        loc = db.get(StoreLocation, location_id)
        if loc is not None:
            loc_name = loc.name

    # Daftar tanggal batch yang tersedia untuk memudahkan dropdown di UI
    dates_stmt = select(Batch.fulfill_date).distinct().order_by(Batch.fulfill_date.desc())
    if location_id is not None:
        dates_stmt = dates_stmt.where(Batch.location_id == location_id)
    available_dates = list(db.scalars(dates_stmt.limit(60)).all())

    target_date = fulfill_date or (available_dates[0] if available_dates else date.today())

    order_stmt = (
        select(Order)
        .join(Batch, Order.batch_id == Batch.id)
        .options(selectinload(Order.items))
        .where(
            Batch.fulfill_date == target_date,
            Order.status.in_(PAID_PRODUCTION_STATUSES),
        )
        .order_by(Order.time_slot.asc(), Order.id.asc())
    )
    if location_id is not None:
        order_stmt = order_stmt.where(Order.location_id == location_id)

    orders = list(db.scalars(order_stmt).all())

    loc_ids = {o.location_id for o in orders}
    locations_map = (
        {
            loc.id: loc
            for loc in db.scalars(
                select(StoreLocation).where(StoreLocation.id.in_(loc_ids))
            ).all()
        }
        if loc_ids
        else {}
    )
    variant_ids = {item.variant_id for o in orders for item in o.items}
    vmap = _load_variant_product_map(db, variant_ids)

    variant_totals: dict[int, int] = defaultdict(int)
    variant_slots: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    slot_orders: dict[str, int] = defaultdict(int)
    slot_qty: dict[str, int] = defaultdict(int)
    custom_requests: list[RecapCustomRequestRow] = []

    pickup_orders = 0
    delivery_orders = 0
    total_qty = 0

    for order in orders:
        if order.method == FulfillmentMethod.ANTAR.value:
            delivery_orders += 1
        else:
            pickup_orders += 1

        slot_orders[order.time_slot] += 1
        loc_obj = locations_map.get(order.location_id)
        order_loc_name = loc_obj.name if loc_obj else "-"

        for item in order.items:
            total_qty += item.qty
            slot_qty[order.time_slot] += item.qty
            variant_totals[item.variant_id] += item.qty
            variant_slots[item.variant_id][order.time_slot] += item.qty

            if item.custom_request:
                pair = vmap.get(item.variant_id)
                custom_requests.append(
                    RecapCustomRequestRow(
                        order_code=order.code,
                        customer_name=order.customer_name,
                        location_name=order_loc_name,
                        time_slot=order.time_slot,
                        product_name=pair[1].name if pair else "Produk",
                        variant_name=pair[0].name if pair else "Varian",
                        qty=item.qty,
                        custom_request=item.custom_request,
                    )
                )

    by_variant: list[RecapVariantRow] = []
    for vid, qty in variant_totals.items():
        pair = vmap.get(vid)
        if pair is None:
            continue
        variant, product = pair
        by_variant.append(
            RecapVariantRow(
                variant_id=vid,
                product_name=product.name,
                variant_name=variant.name,
                allows_custom_request=product.allows_custom_request,
                total_qty=qty,
                by_slot=dict(sorted(variant_slots[vid].items())),
            )
        )

    by_variant.sort(
        key=lambda row: (
            vmap[row.variant_id][1].sort_order,
            vmap[row.variant_id][1].id,
            vmap[row.variant_id][0].sort_order,
            row.variant_id,
        )
    )

    by_slot = [
        RecapSlotSummary(
            time_slot=slot,
            order_count=slot_orders[slot],
            total_qty=slot_qty[slot],
        )
        for slot in sorted(slot_orders.keys())
    ]

    return ProductionRecapResponse(
        fulfill_date=target_date,
        location_id=location_id,
        location_name=loc_name,
        available_dates=available_dates,
        total_paid_orders=len(orders),
        total_qty=total_qty,
        pickup_orders=pickup_orders,
        delivery_orders=delivery_orders,
        by_variant=by_variant,
        by_slot=by_slot,
        custom_requests=custom_requests,
    )


def get_sales_report(
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
    location_id: int | None = None,
) -> SalesReportResponse:
    """Laporan penjualan & produk terlaris dari pesanan dibayar pada rentang tanggal batch."""
    today = date.today()
    effective_end = end_date or (today + timedelta(days=14))
    effective_start = start_date or (today - timedelta(days=30))
    if effective_start > effective_end:
        effective_start, effective_end = effective_end, effective_start

    loc_name = "Semua wilayah"
    if location_id is not None:
        loc = db.get(StoreLocation, location_id)
        if loc is not None:
            loc_name = loc.name

    stmt = (
        select(Order, Batch.fulfill_date)
        .join(Batch, Order.batch_id == Batch.id)
        .options(selectinload(Order.items))
        .where(
            Batch.fulfill_date >= effective_start,
            Batch.fulfill_date <= effective_end,
            Order.status.in_(PAID_PRODUCTION_STATUSES),
        )
        .order_by(Batch.fulfill_date.asc(), Order.id.asc())
    )
    if location_id is not None:
        stmt = stmt.where(Order.location_id == location_id)

    rows = db.execute(stmt).all()
    all_locations = list(db.scalars(select(StoreLocation).order_by(StoreLocation.id.asc())).all())
    variant_ids = {item.variant_id for order, _ in rows for item in order.items}
    vmap = _load_variant_product_map(db, variant_ids)

    daily_orders: dict[date, int] = defaultdict(int)
    daily_qty: dict[date, int] = defaultdict(int)
    daily_revenue: dict[date, int] = defaultdict(int)

    variant_qty: dict[int, int] = defaultdict(int)
    variant_revenue: dict[int, int] = defaultdict(int)

    region_orders: dict[int, int] = defaultdict(int)
    region_qty: dict[int, int] = defaultdict(int)
    region_revenue: dict[int, int] = defaultdict(int)

    total_qty = 0
    product_revenue = 0
    shipping_revenue = 0
    gross_revenue = 0

    for order, fulfill_dt in rows:
        order_qty = sum(item.qty for item in order.items)
        order_prod_rev = sum(item.qty * item.unit_price for item in order.items)

        total_qty += order_qty
        product_revenue += order_prod_rev
        shipping_revenue += order.shipping_fee
        gross_revenue += order.total

        daily_orders[fulfill_dt] += 1
        daily_qty[fulfill_dt] += order_qty
        daily_revenue[fulfill_dt] += order.total

        region_orders[order.location_id] += 1
        region_qty[order.location_id] += order_qty
        region_revenue[order.location_id] += order.total

        for item in order.items:
            variant_qty[item.variant_id] += item.qty
            variant_revenue[item.variant_id] += item.qty * item.unit_price

    daily_trend = [
        SalesDailyPoint(
            date=dt,
            orders_count=daily_orders[dt],
            total_qty=daily_qty[dt],
            revenue=daily_revenue[dt],
        )
        for dt in sorted(daily_revenue.keys())
    ]

    top_variants: list[TopVariantRow] = []
    for vid, qty in variant_qty.items():
        pair = vmap.get(vid)
        if pair is None:
            continue
        variant, product = pair
        top_variants.append(
            TopVariantRow(
                variant_id=vid,
                product_name=product.name,
                variant_name=variant.name,
                total_qty=qty,
                revenue=variant_revenue[vid],
            )
        )
    top_variants.sort(key=lambda item: (-item.total_qty, -item.revenue, item.variant_id))

    by_region: list[RegionSalesRow] = []
    for loc in all_locations:
        if location_id is not None and loc.id != location_id:
            continue
        resolved_tz = resolve_timezone(loc.timezone)
        by_region.append(
            RegionSalesRow(
                location_id=loc.id,
                location_name=loc.name,
                timezone_label=resolved_tz.label if resolved_tz else "WITA",
                orders_count=region_orders[loc.id],
                total_qty=region_qty[loc.id],
                revenue=region_revenue[loc.id],
            )
        )

    return SalesReportResponse(
        start_date=effective_start,
        end_date=effective_end,
        location_id=location_id,
        location_name=loc_name,
        total_orders=len(rows),
        total_qty=total_qty,
        product_revenue=product_revenue,
        shipping_revenue=shipping_revenue,
        gross_revenue=gross_revenue,
        daily_trend=daily_trend,
        top_variants=top_variants,
        by_region=by_region,
    )
