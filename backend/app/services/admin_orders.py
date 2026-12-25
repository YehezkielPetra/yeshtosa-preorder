from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.config import Settings
from app.models.base import ApprovalStatus, OrderStatus, PaymentStatus
from app.models.batch import Batch
from app.models.notification import Notification
from app.models.order import Order
from app.models.payment import Payment
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation
from app.schemas.admin_order import (
    AdminOrderResponse,
    AdminOrderStatusUpdateResponse,
    NotificationLogResponse,
)
from app.schemas.order import OrderItemResponse
from app.services.notifications import send_order_notification
from app.services.payments import restore_order_quota_once
from app.services.timezone import ensure_utc, resolve_timezone

ALLOWED_TRANSITIONS: dict[str, tuple[str, ...]] = {
    OrderStatus.MENUNGGU_BAYAR.value: (
        OrderStatus.DIBAYAR.value,
        OrderStatus.DIBATALKAN.value,
    ),
    OrderStatus.DIBAYAR.value: (
        OrderStatus.DIPROSES.value,
        OrderStatus.DIBATALKAN.value,
    ),
    OrderStatus.DIPROSES.value: (
        OrderStatus.SIAP.value,
        OrderStatus.DIBATALKAN.value,
    ),
    OrderStatus.SIAP.value: (OrderStatus.SELESAI.value,),
    OrderStatus.SELESAI.value: (),
    OrderStatus.KEDALUWARSA.value: (),
    OrderStatus.DIBATALKAN.value: (),
}


def _serialize_admin_orders(db: Session, orders: list[Order]) -> list[AdminOrderResponse]:
    if not orders:
        return []

    order_ids = [o.id for o in orders]
    batch_ids = {o.batch_id for o in orders}
    loc_ids = {o.location_id for o in orders}
    variant_ids = {item.variant_id for o in orders for item in o.items}

    batches = {
        b.id: b for b in db.scalars(select(Batch).where(Batch.id.in_(batch_ids))).all()
    }
    locations = {
        loc.id: loc
        for loc in db.scalars(select(StoreLocation).where(StoreLocation.id.in_(loc_ids))).all()
    }
    variant_rows = db.execute(
        select(ProductVariant, Product)
        .join(Product, ProductVariant.product_id == Product.id)
        .where(ProductVariant.id.in_(variant_ids))
    ).all()
    vmap = {v.id: (v, p) for v, p in variant_rows}

    payments_by_order: dict[int, Payment] = {}
    for pay in db.scalars(
        select(Payment).where(Payment.order_id.in_(order_ids)).order_by(Payment.id.asc())
    ).all():
        payments_by_order[pay.order_id] = pay

    notifs_by_order: dict[int, list[NotificationLogResponse]] = {oid: [] for oid in order_ids}
    for notif in db.scalars(
        select(Notification)
        .where(Notification.order_id.in_(order_ids))
        .order_by(Notification.created_at.desc(), Notification.id.desc())
    ).all():
        payload = notif.payload or {}
        notifs_by_order[notif.order_id].append(
            NotificationLogResponse(
                id=notif.id,
                type=notif.type,
                status=notif.status,
                phone=str(payload.get("phone", "")),
                message=str(payload.get("message", "")),
                sent_at=ensure_utc(notif.sent_at) if notif.sent_at else None,
                created_at=ensure_utc(notif.created_at),
            )
        )

    results: list[AdminOrderResponse] = []
    for order in orders:
        batch = batches[order.batch_id]
        location = locations[order.location_id]
        loc_tz = resolve_timezone(location.timezone)
        payment = payments_by_order.get(order.id)

        item_responses: list[OrderItemResponse] = []
        subtotal = 0
        for item in order.items:
            pair = vmap.get(item.variant_id)
            line_sub = item.unit_price * item.qty
            subtotal += line_sub
            item_responses.append(
                OrderItemResponse(
                    id=item.id,
                    variant_id=item.variant_id,
                    product_name=pair[1].name if pair else "Produk",
                    variant_name=pair[0].name if pair else "Varian",
                    qty=item.qty,
                    unit_price=item.unit_price,
                    subtotal=line_sub,
                    custom_request=item.custom_request,
                )
            )

        results.append(
            AdminOrderResponse(
                id=order.id,
                code=order.code,
                access_token=order.access_token,
                batch_id=order.batch_id,
                location_id=location.id,
                location_slug=location.slug,
                location_name=location.name,
                location_timezone=location.timezone,
                location_timezone_label=loc_tz.label if loc_tz else "WITA",
                fulfill_date=batch.fulfill_date,
                customer_name=order.customer_name,
                phone=order.phone,
                method=order.method,
                time_slot=order.time_slot,
                address=order.address,
                subtotal=subtotal,
                shipping_fee=order.shipping_fee,
                total=order.total,
                status=order.status,
                expires_at=ensure_utc(order.expires_at),
                customer_timezone=order.customer_timezone,
                quota_restored=order.quota_restored,
                needs_admin_review=order.needs_admin_review,
                approval_status=order.approval_status,
                rejection_reason=order.rejection_reason,
                payment_status=payment.status if payment else None,
                paid_at=ensure_utc(payment.paid_at) if payment and payment.paid_at else None,
                items=item_responses,
                notifications=notifs_by_order.get(order.id, []),
                allowed_next_statuses=list(ALLOWED_TRANSITIONS.get(order.status, ())),
                created_at=ensure_utc(order.created_at),
                updated_at=ensure_utc(order.updated_at),
            )
        )

    return results


def list_admin_orders(
    db: Session,
    location_id: int | None = None,
    status_filter: str | None = None,
    approval_status_filter: str | None = None,
    needs_review: bool | None = None,
    search: str | None = None,
) -> list[AdminOrderResponse]:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    if location_id is not None:
        stmt = stmt.where(Order.location_id == location_id)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter.strip().upper())
    if approval_status_filter:
        stmt = stmt.where(Order.approval_status == approval_status_filter.strip().upper())
    if needs_review is True:
        stmt = stmt.where(Order.needs_admin_review.is_(True))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Order.code.ilike(pattern),
                Order.customer_name.ilike(pattern),
                Order.phone.ilike(pattern),
            )
        )

    orders = list(db.scalars(stmt.limit(200)).all())
    return _serialize_admin_orders(db, orders)


def get_admin_order(db: Session, order_id: int) -> AdminOrderResponse:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
        .execution_options(populate_existing=True)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )
    return _serialize_admin_orders(db, [order])[0]


def update_admin_order_status(
    db: Session,
    order_id: int,
    target_status: str,
    settings: Settings,
) -> AdminOrderStatusUpdateResponse:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )

    allowed = ALLOWED_TRANSITIONS.get(order.status, ())
    if target_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Status tidak dapat diubah dari {order.status} ke {target_status}",
        )

    previous_status = order.status
    requires_manual_refund = False
    quota_restored_now = False

    order.status = target_status

    if target_status == OrderStatus.DIBAYAR.value:
        payment = db.scalar(select(Payment).where(Payment.order_id == order.id).limit(1))
        if payment is not None and payment.status != PaymentStatus.SETTLEMENT.value:
            payment.status = PaymentStatus.SETTLEMENT.value
            payment.paid_at = payment.paid_at or datetime.now(UTC)

    if target_status == OrderStatus.DIBATALKAN.value:
        if previous_status in (OrderStatus.DIBAYAR.value, OrderStatus.DIPROSES.value):
            requires_manual_refund = True
        quota_restored_now = restore_order_quota_once(db, order.id)

    notif_type = (
        "PAYMENT_PAID"
        if target_status == OrderStatus.DIBAYAR.value
        else "ORDER_STATUS_UPDATED"
    )
    send_order_notification(db, order, notif_type, settings=settings)

    db.commit()
    refreshed = get_admin_order(db, order.id)
    return AdminOrderStatusUpdateResponse(
        order=refreshed,
        requires_manual_refund=requires_manual_refund,
        quota_restored_now=quota_restored_now,
    )


def resolve_order_admin_review(db: Session, order_id: int) -> AdminOrderResponse:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )
    order.needs_admin_review = False
    db.commit()
    return get_admin_order(db, order.id)


def resend_order_notification(
    db: Session,
    order_id: int,
    settings: Settings,
) -> AdminOrderResponse:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )

    notif_type = (
        "ORDER_CREATED"
        if order.status == OrderStatus.MENUNGGU_BAYAR.value
        else "ORDER_EXPIRED"
        if order.status == OrderStatus.KEDALUWARSA.value
        else "ORDER_STATUS_UPDATED"
    )
    send_order_notification(db, order, notif_type, settings=settings)
    db.commit()
    return get_admin_order(db, order.id)


def decide_admin_order_approval(
    db: Session,
    order_id: int,
    decision: str,
    reason: str | None,
    settings: Settings,
) -> AdminOrderStatusUpdateResponse:
    """Admin menerima (ACCEPT) atau menolak (REJECT) PO masuk, lalu kirim WA ke pelanggan."""
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pesanan tidak ditemukan",
        )

    if order.status in (
        OrderStatus.SELESAI.value,
        OrderStatus.KEDALUWARSA.value,
        OrderStatus.DIBATALKAN.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Pesanan berstatus {order.status} tidak dapat dikonfirmasi lagi",
        )

    requires_manual_refund = False
    quota_restored_now = False

    if decision == "ACCEPT":
        order.approval_status = ApprovalStatus.APPROVED.value
        order.rejection_reason = None
        send_order_notification(db, order, "PO_APPROVED", settings=settings)
    else:
        previous_status = order.status
        order.approval_status = ApprovalStatus.REJECTED.value
        order.rejection_reason = reason
        order.status = OrderStatus.DIBATALKAN.value
        if previous_status in (OrderStatus.DIBAYAR.value, OrderStatus.DIPROSES.value):
            requires_manual_refund = True
        quota_restored_now = restore_order_quota_once(db, order.id)
        send_order_notification(db, order, "PO_REJECTED", settings=settings)

    db.commit()
    refreshed = get_admin_order(db, order.id)
    return AdminOrderStatusUpdateResponse(
        order=refreshed,
        requires_manual_refund=requires_manual_refund,
        quota_restored_now=quota_restored_now,
    )
