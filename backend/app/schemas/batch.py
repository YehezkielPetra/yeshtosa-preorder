from datetime import date, datetime

from pydantic import BaseModel, Field


class StoreLocationUpdate(BaseModel):
    pickup_address: str | None = Field(default=None, max_length=500)
    shipping_flat_fee: int | None = Field(default=None, ge=0, le=10_000_000)
    is_active: bool | None = None


class BatchQuotaItemInput(BaseModel):
    variant_id: int = Field(gt=0)
    quota: int = Field(ge=0, le=100_000)


class BatchQuotaUpsertRequest(BaseModel):
    quotas: list[BatchQuotaItemInput] = Field(min_length=1)


class BatchQuotaResponse(BaseModel):
    id: int
    batch_id: int
    variant_id: int
    product_id: int
    product_name: str
    allows_custom_request: bool
    variant_name: str
    price: int
    quota: int
    reserved: int
    remaining: int


class BatchCreate(BaseModel):
    location_id: int = Field(gt=0)
    fulfill_date: date
    order_deadline: datetime
    is_open: bool = True
    notes: str = Field(default="", max_length=500)
    quotas: list[BatchQuotaItemInput] = Field(default_factory=list)


class BatchUpdate(BaseModel):
    fulfill_date: date | None = None
    order_deadline: datetime | None = None
    is_open: bool | None = None
    notes: str | None = Field(default=None, max_length=500)


class BatchResponse(BaseModel):
    id: int
    location_id: int
    location_slug: str
    location_name: str
    location_timezone: str
    location_timezone_label: str
    fulfill_date: date
    order_deadline: datetime
    order_deadline_store_display: str
    is_open: bool
    is_past_deadline: bool
    notes: str
    total_quota: int
    total_reserved: int
    total_remaining: int
    quotas: list[BatchQuotaResponse]
    created_at: datetime
    updated_at: datetime
