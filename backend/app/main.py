from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import (
    admin_auth,
    admin_batches,
    admin_orders,
    admin_overview,
    admin_products,
    admin_reports,
    cron,
    health,
    orders,
    store,
    webhooks,
)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/api/docs" if settings.app_env != "production" else None,
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Cron-Secret"],
    )

    app.include_router(health.router)
    app.include_router(store.router)
    app.include_router(orders.router)
    app.include_router(webhooks.router)
    app.include_router(cron.router)
    app.include_router(admin_auth.router)
    app.include_router(admin_overview.router)
    app.include_router(admin_products.router)
    app.include_router(admin_batches.router)
    app.include_router(admin_orders.router)
    app.include_router(admin_reports.router)
    return app


app = create_app()
