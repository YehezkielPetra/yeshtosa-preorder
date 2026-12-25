from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class MidtransWebhookPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    order_id: str = Field(min_length=1)
    status_code: str = Field(min_length=1)
    gross_amount: str = Field(min_length=1)
    signature_key: str = Field(min_length=1)
    transaction_status: str = Field(min_length=1)
    fraud_status: str | None = None
    transaction_id: str | None = None
    payment_type: str | None = None
    settlement_time: str | None = None

    def to_raw_dict(self) -> dict[str, Any]:
        return self.model_dump()


class WebhookProcessResponse(BaseModel):
    status: str
    order_code: str
    order_status: str
    payment_status: str
    idempotent: bool = False
    flagged_for_review: bool = False


class CronExpireResponse(BaseModel):
    checked_at_utc: datetime
    expired_count: int
    restored_order_codes: list[str]
