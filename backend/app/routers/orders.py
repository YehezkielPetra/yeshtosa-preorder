from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.schemas.order import CatalogResponse, OrderCreateRequest, OrderPublicResponse
from app.services.orders import (
    checkout_rate_limiter,
    create_order_atomic,
    get_order_by_token,
    get_public_catalog,
    refresh_order_payment_link,
)

router = APIRouter(prefix="/api", tags=["orders"])

CHECKOUT_MAX_ATTEMPTS = 20
CHECKOUT_WINDOW_SECONDS = 300


@router.get("/catalog", response_model=CatalogResponse)
def public_catalog(
    location: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> CatalogResponse:
    return get_public_catalog(db, location_slug=location)


@router.post("/orders", response_model=OrderPublicResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> OrderPublicResponse:
    client_host = request.client.host if request.client else "unknown"
    rate_key = f"checkout:{client_host}"
    if checkout_rate_limiter.is_limited(
        rate_key,
        max_attempts=CHECKOUT_MAX_ATTEMPTS,
        window_seconds=CHECKOUT_WINDOW_SECONDS,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Terlalu banyak percobaan pemesanan. Tunggu sebentar lalu coba lagi",
        )
    checkout_rate_limiter.record_failure(rate_key, CHECKOUT_WINDOW_SECONDS)
    return create_order_atomic(db, payload, settings=settings)


@router.get("/orders/{access_token}", response_model=OrderPublicResponse)
def read_order_status(
    access_token: str,
    db: Session = Depends(get_db),
) -> OrderPublicResponse:
    return get_order_by_token(db, access_token)


@router.post("/orders/{access_token}/pay", response_model=OrderPublicResponse)
def initiate_order_payment(
    access_token: str,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> OrderPublicResponse:
    return refresh_order_payment_link(db, access_token, settings)
