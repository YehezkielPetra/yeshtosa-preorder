from collections import defaultdict, deque
from time import monotonic

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from app.config import Settings

_password_hasher = PasswordHasher()


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def create_session_token(user_id: int, settings: Settings) -> str:
    serializer = URLSafeTimedSerializer(settings.session_secret, salt="yeshtosa-admin-session")
    return serializer.dumps({"uid": user_id})


def verify_session_token(token: str, settings: Settings) -> int | None:
    serializer = URLSafeTimedSerializer(settings.session_secret, salt="yeshtosa-admin-session")
    try:
        data = serializer.loads(token, max_age=settings.session_max_age_seconds)
    except (BadSignature, SignatureExpired):
        return None
    uid = data.get("uid") if isinstance(data, dict) else None
    return int(uid) if isinstance(uid, int) else None


class InMemoryRateLimiter:
    """Rate limiter sederhana berbasis sliding window per kunci (IP / email)."""

    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, window_seconds: int, now: float) -> deque[float]:
        bucket = self._attempts[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def is_limited(self, key: str, max_attempts: int, window_seconds: int) -> bool:
        now = monotonic()
        bucket = self._prune(key, window_seconds, now)
        return len(bucket) >= max_attempts

    def record_failure(self, key: str, window_seconds: int) -> None:
        now = monotonic()
        bucket = self._prune(key, window_seconds, now)
        bucket.append(now)

    def clear(self, key: str) -> None:
        self._attempts.pop(key, None)

    def reset_all(self) -> None:
        self._attempts.clear()


login_rate_limiter = InMemoryRateLimiter()
