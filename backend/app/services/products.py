import re

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.batch import BatchQuota
from app.models.order import OrderItem
from app.models.product import Product, ProductVariant
from app.schemas.product import (
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    ProductVariantCreate,
    ProductVariantResponse,
    ProductVariantUpdate,
)

_NON_SLUG_CHARS = re.compile(r"[^a-z0-9]+")


def slugify(text: str) -> str:
    slug = _NON_SLUG_CHARS.sub("-", text.strip().lower()).strip("-")
    return slug or "produk"


def serialize_variant(variant: ProductVariant) -> ProductVariantResponse:
    return ProductVariantResponse(
        id=variant.id,
        product_id=variant.product_id,
        name=variant.name,
        price=variant.price,
        sort_order=variant.sort_order,
        is_active=variant.is_active,
    )


def serialize_product(product: Product) -> ProductResponse:
    sorted_variants = sorted(product.variants, key=lambda v: (v.sort_order, v.id))
    return ProductResponse(
        id=product.id,
        name=product.name,
        slug=product.slug,
        description=product.description,
        image_url=product.image_url,
        allows_custom_request=product.allows_custom_request,
        is_active=product.is_active,
        sort_order=product.sort_order,
        variants=[serialize_variant(v) for v in sorted_variants],
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def list_products(db: Session) -> list[ProductResponse]:
    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .order_by(Product.sort_order.asc(), Product.id.asc())
    ).all()
    return [serialize_product(prod) for prod in products]


def _ensure_unique_slug(db: Session, candidate: str, exclude_product_id: int | None = None) -> str:
    slug = slugify(candidate)
    stmt = select(Product).where(Product.slug == slug)
    if exclude_product_id is not None:
        stmt = stmt.where(Product.id != exclude_product_id)
    existing = db.scalar(stmt)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Slug produk '{slug}' sudah digunakan",
        )
    return slug


def create_product(db: Session, payload: ProductCreate) -> ProductResponse:
    slug = _ensure_unique_slug(db, payload.slug or payload.name)
    product = Product(
        name=payload.name,
        slug=slug,
        description=payload.description.strip(),
        image_url=payload.image_url,
        allows_custom_request=payload.allows_custom_request,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    for idx, var in enumerate(payload.variants):
        product.variants.append(
            ProductVariant(
                name=var.name,
                price=var.price,
                sort_order=var.sort_order or (idx + 1),
                is_active=var.is_active,
            )
        )
    db.add(product)
    db.commit()
    db.refresh(product)
    loaded = db.scalar(
        select(Product).options(selectinload(Product.variants)).where(Product.id == product.id)
    )
    assert loaded is not None
    return serialize_product(loaded)


def update_product(db: Session, product_id: int, payload: ProductUpdate) -> ProductResponse:
    product = db.scalar(
        select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    )
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produk tidak ditemukan",
        )

    fields_set = payload.model_fields_set
    if "name" in fields_set and payload.name is not None:
        product.name = payload.name
    if "slug" in fields_set and payload.slug is not None:
        product.slug = _ensure_unique_slug(db, payload.slug, exclude_product_id=product.id)
    if "description" in fields_set and payload.description is not None:
        product.description = payload.description.strip()
    if "image_url" in fields_set:
        product.image_url = payload.image_url
    if "allows_custom_request" in fields_set and payload.allows_custom_request is not None:
        product.allows_custom_request = payload.allows_custom_request
    if "is_active" in fields_set and payload.is_active is not None:
        product.is_active = payload.is_active
    if "sort_order" in fields_set and payload.sort_order is not None:
        product.sort_order = payload.sort_order

    db.commit()
    db.refresh(product)
    return serialize_product(product)


def _variant_has_references(db: Session, variant_ids: list[int]) -> bool:
    if not variant_ids:
        return False
    quota_count = (
        db.scalar(
            select(func.count(BatchQuota.id)).where(BatchQuota.variant_id.in_(variant_ids))
        )
        or 0
    )
    if quota_count > 0:
        return True
    order_item_count = (
        db.scalar(
            select(func.count(OrderItem.id)).where(OrderItem.variant_id.in_(variant_ids))
        )
        or 0
    )
    return order_item_count > 0


def delete_product(db: Session, product_id: int) -> None:
    product = db.scalar(
        select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    )
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produk tidak ditemukan",
        )

    variant_ids = [v.id for v in product.variants]
    if _variant_has_references(db, variant_ids):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Produk sudah dipakai di batch atau pesanan. "
                "Nonaktifkan produk ini sebagai gantinya"
            ),
        )

    db.delete(product)
    db.commit()


def create_variant(
    db: Session,
    product_id: int,
    payload: ProductVariantCreate,
) -> ProductVariantResponse:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produk tidak ditemukan",
        )

    variant = ProductVariant(
        product_id=product.id,
        name=payload.name,
        price=payload.price,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    db.add(variant)
    db.commit()
    db.refresh(variant)
    return serialize_variant(variant)


def update_variant(
    db: Session,
    variant_id: int,
    payload: ProductVariantUpdate,
) -> ProductVariantResponse:
    variant = db.get(ProductVariant, variant_id)
    if variant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Varian tidak ditemukan",
        )

    fields_set = payload.model_fields_set
    if "name" in fields_set and payload.name is not None:
        variant.name = payload.name
    if "price" in fields_set and payload.price is not None:
        variant.price = payload.price
    if "sort_order" in fields_set and payload.sort_order is not None:
        variant.sort_order = payload.sort_order
    if "is_active" in fields_set and payload.is_active is not None:
        variant.is_active = payload.is_active

    db.commit()
    db.refresh(variant)
    return serialize_variant(variant)


def delete_variant(db: Session, variant_id: int) -> None:
    variant = db.get(ProductVariant, variant_id)
    if variant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Varian tidak ditemukan",
        )

    if _variant_has_references(db, [variant.id]):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Varian sudah dipakai di batch atau pesanan. "
                "Nonaktifkan varian ini sebagai gantinya"
            ),
        )

    db.delete(variant)
    db.commit()
