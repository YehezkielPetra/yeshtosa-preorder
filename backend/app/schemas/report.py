from datetime import date

from pydantic import BaseModel


class RecapVariantRow(BaseModel):
    variant_id: int
    product_name: str
    variant_name: str
    allows_custom_request: bool
    total_qty: int
    by_slot: dict[str, int]


class RecapCustomRequestRow(BaseModel):
    order_code: str
    customer_name: str
    location_name: str
    time_slot: str
    product_name: str
    variant_name: str
    qty: int
    custom_request: str


class RecapSlotSummary(BaseModel):
    time_slot: str
    order_count: int
    total_qty: int


class ProductionRecapResponse(BaseModel):
    fulfill_date: date
    location_id: int | None
    location_name: str
    available_dates: list[date]
    total_paid_orders: int
    total_qty: int
    pickup_orders: int
    delivery_orders: int
    by_variant: list[RecapVariantRow]
    by_slot: list[RecapSlotSummary]
    custom_requests: list[RecapCustomRequestRow]


class SalesDailyPoint(BaseModel):
    date: date
    orders_count: int
    total_qty: int
    revenue: int


class TopVariantRow(BaseModel):
    variant_id: int
    product_name: str
    variant_name: str
    total_qty: int
    revenue: int


class RegionSalesRow(BaseModel):
    location_id: int
    location_name: str
    timezone_label: str
    orders_count: int
    total_qty: int
    revenue: int


class SalesReportResponse(BaseModel):
    start_date: date
    end_date: date
    location_id: int | None
    location_name: str
    total_orders: int
    total_qty: int
    product_revenue: int
    shipping_revenue: int
    gross_revenue: int
    daily_trend: list[SalesDailyPoint]
    top_variants: list[TopVariantRow]
    by_region: list[RegionSalesRow]
