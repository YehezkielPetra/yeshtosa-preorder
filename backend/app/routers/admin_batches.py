from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.batch import (
    BatchCreate,
    BatchQuotaUpsertRequest,
    BatchResponse,
    BatchUpdate,
    StoreLocationUpdate,
)
from app.schemas.store import StoreLocationPublic
from app.services import batches as batch_service
from app.services.auth import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin-batches"])


@router.get("/locations", response_model=list[StoreLocationPublic])
def admin_list_locations(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[StoreLocationPublic]:
    return batch_service.list_locations(db)


@router.put("/locations/{location_id}", response_model=StoreLocationPublic)
def admin_update_location(
    location_id: int,
    payload: StoreLocationUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StoreLocationPublic:
    return batch_service.update_location(db, location_id, payload)


@router.get("/batches", response_model=list[BatchResponse])
def admin_list_batches(
    location_id: int | None = Query(default=None, gt=0),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[BatchResponse]:
    return batch_service.list_batches(db, location_id=location_id)


@router.get("/batches/{batch_id}", response_model=BatchResponse)
def admin_get_batch(
    batch_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BatchResponse:
    return batch_service.get_batch_detail(db, batch_id)


@router.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def admin_create_batch(
    payload: BatchCreate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BatchResponse:
    return batch_service.create_batch(db, payload)


@router.put("/batches/{batch_id}", response_model=BatchResponse)
def admin_update_batch(
    batch_id: int,
    payload: BatchUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BatchResponse:
    return batch_service.update_batch(db, batch_id, payload)


@router.put("/batches/{batch_id}/quotas", response_model=BatchResponse)
def admin_upsert_batch_quotas(
    batch_id: int,
    payload: BatchQuotaUpsertRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BatchResponse:
    return batch_service.upsert_batch_quotas(db, batch_id, payload.quotas)


@router.delete("/batches/{batch_id}", response_model=MessageResponse)
def admin_delete_batch(
    batch_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    batch_service.delete_batch(db, batch_id)
    return MessageResponse(message="Batch berhasil dihapus")
