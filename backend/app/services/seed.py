import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import SessionLocal
from app.models.batch import Batch, BatchQuota
from app.models.product import Product, ProductVariant
from app.models.store import StoreLocation, StoreSetting
from app.models.user import User
from app.services.security import hash_password


@dataclass(frozen=True)
class SeedResult:
    admin_created: bool
    locations_created: int
    products_created: int


INITIAL_LOCATIONS = (
    {
        "slug": "makassar",
        "name": "Makassar",
        "timezone": "Asia/Makassar",
        "pickup_address": "Dapur Yeshtosa Makassar (alamat lengkap diatur admin)",
        "shipping_flat_fee": 15000,
    },
    {
        "slug": "jakarta",
        "name": "Jakarta",
        "timezone": "Asia/Jakarta",
        "pickup_address": "Titik Ambil Yeshtosa Jakarta (alamat lengkap diatur admin)",
        "shipping_flat_fee": 20000,
    },
)

INITIAL_PRODUCTS = (
    {
        "slug": "gogos-pedas",
        "name": "Gogos Pedas",
        "description": (
            "Ketan pulen panggang daun pisang khas Makassar dengan isian pedas gurih."
        ),
        "allows_custom_request": False,
        "sort_order": 1,
    },
    {
        "slug": "gogos-tidak-pedas",
        "name": "Gogos Tidak Pedas",
        "description": (
            "Ketan panggang daun pisang rasa original gurih, ramah untuk semua selera."
        ),
        "allows_custom_request": False,
        "sort_order": 2,
    },
    {
        "slug": "gogos-request",
        "name": "Gogos Request",
        "description": (
            "Gogos panggang daun pisang dengan tingkat kepedasan atau catatan isian sesuai "
            "permintaan Anda."
        ),
        "allows_custom_request": True,
        "sort_order": 3,
    },
)

INITIAL_VARIANTS = (
    {"name": "Kecil", "price": 14000, "sort_order": 1},
    {"name": "Besar", "price": 16500, "sort_order": 2},
    {"name": "Jumbo", "price": 22000, "sort_order": 3},
)


def seed_initial_data(db: Session, settings: Settings | None = None) -> SeedResult:
    cfg = settings or get_settings()

    # 1. Store settings
    store_setting = db.scalar(select(StoreSetting).limit(1))
    if store_setting is None:
        db.add(
            StoreSetting(
                store_name=cfg.default_store_name,
                timezone=cfg.default_store_timezone,
            )
        )

    # 2. Admin user
    admin_email = cfg.admin_email.strip().lower()
    existing_admin = db.scalar(select(User).where(User.email == admin_email))
    admin_created = False
    if existing_admin is None:
        db.add(User(email=admin_email, password_hash=hash_password(cfg.admin_password)))
        admin_created = True

    # 3. Wilayah pre-order (Makassar & Jakarta)
    locations_created = 0
    for loc_data in INITIAL_LOCATIONS:
        existing_loc = db.scalar(
            select(StoreLocation).where(StoreLocation.slug == loc_data["slug"])
        )
        if existing_loc is None:
            db.add(StoreLocation(**loc_data, is_active=True))
            locations_created += 1

    # 4. Produk awal Gogos Yeshtosa (3 rasa x 3 ukuran)
    products_created = 0
    for prod_data in INITIAL_PRODUCTS:
        existing_prod = db.scalar(select(Product).where(Product.slug == prod_data["slug"]))
        if existing_prod is None:
            product = Product(**prod_data, is_active=True)
            for var_data in INITIAL_VARIANTS:
                product.variants.append(ProductVariant(**var_data, is_active=True))
            db.add(product)
            products_created += 1

    db.commit()
    return SeedResult(
        admin_created=admin_created,
        locations_created=locations_created,
        products_created=products_created,
    )


def seed_sample_batches(db: Session) -> int:
    """Buat contoh batch terbuka untuk Makassar & Jakarta bila belum ada batch sama sekali."""
    existing_batches = db.scalar(select(func.count(Batch.id))) or 0
    if existing_batches > 0:
        return 0

    locations = db.scalars(
        select(StoreLocation).where(StoreLocation.is_active.is_(True)).order_by(StoreLocation.id)
    ).all()
    variants = db.scalars(
        select(ProductVariant).where(ProductVariant.is_active.is_(True)).order_by(ProductVariant.id)
    ).all()

    now_utc = datetime.now(UTC)
    fulfill_target = (now_utc + timedelta(days=3)).date()
    deadline_utc = (now_utc + timedelta(days=2)).replace(hour=10, minute=0, second=0, microsecond=0)

    created = 0
    for loc in locations:
        batch = Batch(
            location_id=loc.id,
            fulfill_date=fulfill_target if isinstance(fulfill_target, date) else now_utc.date(),
            order_deadline=deadline_utc,
            is_open=True,
            notes=f"Batch pre-order {loc.name}",
        )
        for variant in variants:
            batch.quotas.append(BatchQuota(variant_id=variant.id, quota=30, reserved=0))
        db.add(batch)
        created += 1

    db.commit()
    return created


if __name__ == "__main__":
    with_batches = "--with-sample-batches" in sys.argv
    with SessionLocal() as session:
        result = seed_initial_data(session)
        batches_created = seed_sample_batches(session) if with_batches else 0
        print(
            "Seed selesai:",
            f"admin_created={result.admin_created},",
            f"locations_created={result.locations_created},",
            f"products_created={result.products_created},",
            f"sample_batches_created={batches_created}",
        )
