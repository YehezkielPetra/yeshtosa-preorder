from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.order import OrderItemResponse


class NotificationLogResponse(BaseModel):
    id: int
    type: str
    status: str
    phone: str
    message: str
    sent_at: datetime | None
    created_at: datetime


class AdminOrderResponse(BaseModel):
    id: int
    code: str
    access_token: str
    batch_id: int
    location_id: int
    location_slug: str
    location_name: str
    location_timezone: str
    location_timezone_label: str
    fulfill_date: date
    customer_name: str
    phone: str
    method: str
    time_slot: str
    address: str | None
    subtotal: int
    shipping_fee: int
    total: int
    status: str
    expires_at: datetime
    customer_timezone: str
    quota_restored: bool
    needs_admin_review: bool
    approval_status: str
    rejection_reason: str | None
    payment_status: str | None
    paid_at: datetime | None
    items: list[OrderItemResponse]
    notifications: list[NotificationLogResponse]
    allowed_next_statuses: list[str]
    created_at: datetime
    updated_at: datetime


class AdminOrderStatusUpdateRequest(BaseModel):
    status: Literal["DIBAYAR", "DIPROSES", "SIAP", "SELESAI", "DIBATALKAN"]


class AdminOrderStatusUpdateResponse(BaseModel):
    order: AdminOrderResponse
    requires_manual_refund: bool = False
    quota_restored_now: bool = False


class AdminOrderDecisionRequest(BaseModel):
    decision: Literal["ACCEPT", "REJECT"]
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None
