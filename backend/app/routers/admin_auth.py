from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models.user import User
from app.schemas.auth import AdminUserResponse, LoginRequest, MessageResponse
from app.services.auth import authenticate_admin, require_admin
from app.services.security import create_session_token, login_rate_limiter

router = APIRouter(prefix="/api/admin/auth", tags=["admin-auth"])


def _client_key(request: Request, email: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{host}:{email.strip().lower()}"


@router.post("/login", response_model=AdminUserResponse)
def admin_login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminUserResponse:
    rate_key = _client_key(request, payload.email)
    if login_rate_limiter.is_limited(
        rate_key,
        max_attempts=settings.login_rate_limit_max_attempts,
        window_seconds=settings.login_rate_limit_window_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi",
        )

    user = authenticate_admin(db, payload.email, payload.password)
    if user is None:
        login_rate_limiter.record_failure(rate_key, settings.login_rate_limit_window_seconds)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email atau kata sandi tidak sesuai",
        )

    login_rate_limiter.clear(rate_key)
    token = create_session_token(user.id, settings)
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_max_age_seconds,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return AdminUserResponse(id=user.id, email=user.email, created_at=user.created_at)


@router.post("/logout", response_model=MessageResponse)
def admin_logout(
    response: Response,
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return MessageResponse(message="Berhasil keluar")


@router.get("/me", response_model=AdminUserResponse)
def admin_me(current_admin: User = Depends(require_admin)) -> AdminUserResponse:
    return AdminUserResponse(
        id=current_admin.id,
        email=current_admin.email,
        created_at=current_admin.created_at,
    )
