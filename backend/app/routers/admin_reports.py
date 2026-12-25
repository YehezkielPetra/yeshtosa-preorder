from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.report import ProductionRecapResponse, SalesReportResponse
from app.services.auth import require_admin
from app.services.reports import get_production_recap, get_sales_report

router = APIRouter(prefix="/api/admin", tags=["admin-reports"])


@router.get("/recap", response_model=ProductionRecapResponse)
def admin_production_recap(
    fulfill_date: date | None = Query(default=None),
    location_id: int | None = Query(default=None, gt=0),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProductionRecapResponse:
    return get_production_recap(db, fulfill_date=fulfill_date, location_id=location_id)


@router.get("/reports/sales", response_model=SalesReportResponse)
def admin_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    location_id: int | None = Query(default=None, gt=0),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SalesReportResponse:
    return get_sales_report(
        db,
        start_date=start_date,
        end_date=end_date,
        location_id=location_id,
    )
