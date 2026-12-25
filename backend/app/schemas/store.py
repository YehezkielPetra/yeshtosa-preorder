from datetime import datetime

from pydantic import BaseModel


class StoreLocationPublic(BaseModel):
    id: int
    slug: str
    name: str
    timezone: str
    timezone_label: str
    pickup_address: str
    shipping_flat_fee: int


class ProductVariantPublic(BaseModel):
    id: int
    name: str
    price: int


class ProductPreviewPublic(BaseModel):
    id: int
    slug: str
    name: str
    description: str
    image_url: str | None
    allows_custom_request: bool
    variants: list[ProductVariantPublic]


class StorePublicResponse(BaseModel):
    store_name: str
    default_timezone: str
    default_timezone_label: str
    server_time_utc: datetime
    locations: list[StoreLocationPublic]
    products: list[ProductPreviewPublic]


class AdminOverviewResponse(BaseModel):
    store_name: str
    default_timezone: str
    default_timezone_label: str
    server_time_utc: datetime
    locations: list[StoreLocationPublic]
    total_products: int
    total_variants: int
    open_batches: int
    pending_orders: int
