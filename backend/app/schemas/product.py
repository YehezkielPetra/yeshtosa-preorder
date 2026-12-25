from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ProductVariantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    price: int = Field(ge=0, le=100_000_000)
    sort_order: int = Field(default=0, ge=0, le=1000)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nama varian wajib diisi")
        return cleaned


class ProductVariantUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    price: int | None = Field(default=None, ge=0, le=100_000_000)
    sort_order: int | None = Field(default=None, ge=0, le=1000)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_optional_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nama varian tidak boleh kosong")
        return cleaned


class ProductVariantResponse(BaseModel):
    id: int
    product_id: int
    name: str
    price: int
    sort_order: int
    is_active: bool


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str | None = Field(default=None, max_length=120)
    description: str = Field(default="", max_length=1000)
    image_url: str | None = Field(default=None, max_length=500)
    allows_custom_request: bool = False
    is_active: bool = True
    sort_order: int = Field(default=0, ge=0, le=1000)
    variants: list[ProductVariantCreate] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nama produk wajib diisi")
        return cleaned

    @field_validator("image_url")
    @classmethod
    def normalize_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    slug: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    image_url: str | None = Field(default=None, max_length=500)
    allows_custom_request: bool | None = None
    is_active: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=1000)

    @field_validator("name")
    @classmethod
    def strip_optional_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nama produk tidak boleh kosong")
        return cleaned

    @field_validator("image_url")
    @classmethod
    def normalize_optional_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ProductResponse(BaseModel):
    id: int
    name: str
    slug: str
    description: str
    image_url: str | None
    allows_custom_request: bool
    is_active: bool
    sort_order: int
    variants: list[ProductVariantResponse]
    created_at: datetime
    updated_at: datetime
