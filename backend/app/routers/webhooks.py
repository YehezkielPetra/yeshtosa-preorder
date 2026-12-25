from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.schemas.payment import MidtransWebhookPayload, WebhookProcessResponse
from app.services.payments import process_midtrans_webhook

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


@router.post("/midtrans", response_model=WebhookProcessResponse)
def midtrans_webhook(
    payload: MidtransWebhookPayload,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WebhookProcessResponse:
    return process_midtrans_webhook(db, payload, settings)
