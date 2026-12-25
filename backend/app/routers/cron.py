import hmac

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.schemas.payment import CronExpireResponse
from app.services.payments import expire_overdue_orders

router = APIRouter(prefix="/api/cron", tags=["cron"])


def _extract_cron_token(
    x_cron_secret: str | None,
    authorization: str | None,
) -> str | None:
    if x_cron_secret and x_cron_secret.strip():
        return x_cron_secret.strip()
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


@router.get("/expire", response_model=CronExpireResponse)
def run_expire_orders_cron(
    x_cron_secret: str | None = Header(default=None, alias="X-Cron-Secret"),
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CronExpireResponse:
    provided = _extract_cron_token(x_cron_secret, authorization)
    expected = settings.cron_secret.strip()
    if not provided or not expected or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kunci cron tidak valid",
        )
    return expire_overdue_orders(db, settings=settings)
