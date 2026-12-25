from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.store import StoreLocationPublic

DEFAULT_TIME_SLOTS: tuple[str, ...] = (
    "09.00 - 11.00",
    "11.00 - 13.00",
    "14.00 - 16.00",
    "16.00 - 18.00",
)


class CatalogVariantResponse(BaseModel):
    variant_id: int
    name: str
    price: int
    quota: int
    reserved: int
    remaining: int


class CatalogProductResponse(BaseModel):
    product_id: int
    slug: str
    name: str
    description: str
    image_url: str | None
    allows_custom_request: bool
    variants: list[CatalogVariantResponse]


class CatalogBatchResponse(BaseModel):
    id: int
    location_id: int
    location_slug: str
    location_name: str
    location_timezone: str
    location_timezone_label: str
    fulfill_date: date
    order_deadline: datetime
    order_deadline_store_display: str
    notes: str
    time_slots: list[str]
    products: list[CatalogProductResponse]


class CatalogResponse(BaseModel):
    store_name: str
    server_time_utc: datetime
    locations: list[StoreLocationPublic]
    selected_location: StoreLocationPublic
    batches: list[CatalogBatchResponse]


class OrderItemCreate(BaseModel):
    variant_id: int = Field(gt=0)
    qty: int = Field(ge=1, le=500)
    custom_request: str | None = Field(default=None, max_length=250)

    @field_validator("custom_request")
    @classmethod
    def normalize_custom_request(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class OrderCreateRequest(BaseModel):
    batch_id: int = Field(gt=0)
    customer_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=8, max_length=30)
    method: Literal["AMBIL", "ANTAR"]
    time_slot: str = Field(min_length=3, max_length=50)
    address: str | None = Field(default=None, max_length=500)
    customer_timezone: str | None = Field(default=None, max_length=80)
    items: list[OrderItemCreate] = Field(min_length=1, max_length=50)

    @field_validator("customer_name", "time_slot")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Kolom wajib diisi")
        return cleaned

    @field_validator("address")
    @classmethod
    def normalize_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class OrderItemResponse(BaseModel):
    id: int
    variant_id: int
    product_name: str
    variant_name: str
    qty: int
    unit_price: int
    subtotal: int
    custom_request: str | None


class OrderPublicResponse(BaseModel):
    code: str
    access_token: str
    status: str
    location_slug: str
    location_name: str
    location_timezone: str
    location_timezone_label: str
    pickup_address: str
    fulfill_date: date
    order_deadline: datetime
    customer_name: str
    phone: str
    method: str
    time_slot: str
    address: str | None
    subtotal: int
    shipping_fee: int
    total: int
    expires_at: datetime
    expires_at_display: str
    customer_timezone: str
    needs_admin_review: bool
    approval_status: str = "PENDING"
    rejection_reason: str | None = None
    payment_status: str | None = None
    payment_url: str | None = None
    payment_mode: str = "unconfigured"
    paid_at: datetime | None = None
    items: list[OrderItemResponse]
    created_at: datetime
