from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.product import (
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    ProductVariantCreate,
    ProductVariantResponse,
    ProductVariantUpdate,
)
from app.services import products as product_service
from app.services.auth import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin-products"])


@router.get("/products", response_model=list[ProductResponse])
def admin_list_products(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[ProductResponse]:
    return product_service.list_products(db)


@router.post("/products", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def admin_create_product(
    payload: ProductCreate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProductResponse:
    return product_service.create_product(db, payload)


@router.put("/products/{product_id}", response_model=ProductResponse)
def admin_update_product(
    product_id: int,
    payload: ProductUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProductResponse:
    return product_service.update_product(db, product_id, payload)


@router.delete("/products/{product_id}", response_model=MessageResponse)
def admin_delete_product(
    product_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    product_service.delete_product(db, product_id)
    return MessageResponse(message="Produk berhasil dihapus")


@router.post(
    "/products/{product_id}/variants",
    response_model=ProductVariantResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_variant(
    product_id: int,
    payload: ProductVariantCreate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProductVariantResponse:
    return product_service.create_variant(db, product_id, payload)


@router.put("/variants/{variant_id}", response_model=ProductVariantResponse)
def admin_update_variant(
    variant_id: int,
    payload: ProductVariantUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProductVariantResponse:
    return product_service.update_variant(db, variant_id, payload)


@router.delete("/variants/{variant_id}", response_model=MessageResponse)
def admin_delete_variant(
    variant_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    product_service.delete_variant(db, variant_id)
    return MessageResponse(message="Varian berhasil dihapus")
