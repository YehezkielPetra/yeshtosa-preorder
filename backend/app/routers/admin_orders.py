from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models.user import User
from app.schemas.admin_order import (
    AdminOrderDecisionRequest,
    AdminOrderResponse,
    AdminOrderStatusUpdateRequest,
    AdminOrderStatusUpdateResponse,
)
from app.services import admin_orders as admin_order_service
from app.services.auth import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin-orders"])


@router.get("/orders", response_model=list[AdminOrderResponse])
def admin_list_orders(
    location_id: int | None = Query(default=None, gt=0),
    status: str | None = Query(default=None),
    approval_status: str | None = Query(default=None),
    needs_review: bool | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[AdminOrderResponse]:
    return admin_order_service.list_admin_orders(
        db,
        location_id=location_id,
        status_filter=status,
        approval_status_filter=approval_status,
        needs_review=needs_review,
        search=search,
    )


@router.get("/orders/{order_id}", response_model=AdminOrderResponse)
def admin_get_order(
    order_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOrderResponse:
    return admin_order_service.get_admin_order(db, order_id)


@router.patch("/orders/{order_id}/status", response_model=AdminOrderStatusUpdateResponse)
def admin_update_order_status(
    order_id: int,
    payload: AdminOrderStatusUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminOrderStatusUpdateResponse:
    return admin_order_service.update_admin_order_status(
        db,
        order_id,
        payload.status,
        settings=settings,
    )


@router.post("/orders/{order_id}/decision", response_model=AdminOrderStatusUpdateResponse)
def admin_decide_order(
    order_id: int,
    payload: AdminOrderDecisionRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminOrderStatusUpdateResponse:
    return admin_order_service.decide_admin_order_approval(
        db,
        order_id,
        decision=payload.decision,
        reason=payload.reason,
        settings=settings,
    )


@router.post("/orders/{order_id}/resolve-review", response_model=AdminOrderResponse)
def admin_resolve_order_review(
    order_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOrderResponse:
    return admin_order_service.resolve_order_admin_review(db, order_id)


@router.post("/orders/{order_id}/notify", response_model=AdminOrderResponse)
def admin_resend_notification(
    order_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminOrderResponse:
    return admin_order_service.resend_order_notification(db, order_id, settings=settings)
