from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

INDONESIAN_ZONES: dict[str, str] = {
    "WIB": "Asia/Jakarta",
    "WITA": "Asia/Makassar",
    "WIT": "Asia/Jayapura",
}

OFFSET_TO_ID_LABEL: dict[int, str] = {
    7: "WIB",
    8: "WITA",
    9: "WIT",
}

MONTH_NAMES_ID = (
    "",
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
)


@dataclass(frozen=True)
class ResolvedTimezone:
    iana: str
    label: str
    offset_hours: float
    is_indonesian: bool


def ensure_utc(dt: datetime) -> datetime:
    """Pastikan objek datetime memiliki zona UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def resolve_timezone(
    tz_name: str | None,
    reference_utc: datetime | None = None,
) -> ResolvedTimezone | None:
    """Peta nama IANA (atau kode WIB/WITA/WIT) ke informasi zona waktu.

    Zona seperti Asia/Pontianak (UTC+7) dikelompokkan sebagai WIB berdasarkan offset.
    Mengembalikan None jika tz_name kosong atau tidak valid.
    """
    if not tz_name or not tz_name.strip():
        return None

    cleaned = tz_name.strip()
    upper = cleaned.upper()
    if upper in INDONESIAN_ZONES:
        cleaned = INDONESIAN_ZONES[upper]

    try:
        tz = ZoneInfo(cleaned)
    except ZoneInfoNotFoundError:
        return None

    ref = ensure_utc(reference_utc or datetime.now(UTC))
    localized = ref.astimezone(tz)
    offset = localized.utcoffset() or timedelta(0)
    offset_minutes = int(offset.total_seconds() // 60)
    offset_hours = offset_minutes / 60

    if offset_minutes % 60 == 0 and int(offset_hours) in OFFSET_TO_ID_LABEL:
        label = OFFSET_TO_ID_LABEL[int(offset_hours)]
        return ResolvedTimezone(
            iana=cleaned,
            label=label,
            offset_hours=offset_hours,
            is_indonesian=True,
        )

    # Zona di luar WIB/WITA/WIT: tampilkan singkatan atau UTC±HH:MM
    sign = "+" if offset_minutes >= 0 else "-"
    abs_min = abs(offset_minutes)
    hours_part, mins_part = divmod(abs_min, 60)
    if mins_part == 0:
        fallback_label = f"UTC{sign}{hours_part}"
    else:
        fallback_label = f"UTC{sign}{hours_part}:{mins_part:02d}"

    return ResolvedTimezone(
        iana=cleaned,
        label=fallback_label,
        offset_hours=offset_hours,
        is_indonesian=False,
    )


def format_datetime_single(dt_utc: datetime, tz_name: str, include_date: bool = True) -> str:
    """Format waktu ke satu zona dalam bahasa Indonesia (format titik untuk jam: 14.00 WITA)."""
    utc_dt = ensure_utc(dt_utc)
    resolved = resolve_timezone(tz_name, utc_dt)
    if resolved is None:
        resolved = ResolvedTimezone(
            iana="Asia/Makassar",
            label="WITA",
            offset_hours=8.0,
            is_indonesian=True,
        )

    local_dt = utc_dt.astimezone(ZoneInfo(resolved.iana))
    time_part = f"{local_dt.hour:02d}.{local_dt.minute:02d} {resolved.label}"
    if not include_date:
        return time_part
    date_part = f"{local_dt.day} {MONTH_NAMES_ID[local_dt.month]} {local_dt.year}"
    return f"{date_part}, {time_part}"


def format_dual_timezone(
    dt_utc: datetime,
    store_tz: str,
    customer_tz: str | None = None,
    include_date: bool = True,
) -> str:
    """Format waktu mengikuti zona toko, ditambah zona pelanggan jika berbeda.

    Jika tanggal bergeser di sekitar tengah malam antara zona toko dan zona pelanggan,
    tanggal ikut ditampilkan pada keduanya agar tidak menimbulkan salah paham.
    """
    utc_dt = ensure_utc(dt_utc)
    store_resolved = resolve_timezone(store_tz, utc_dt) or ResolvedTimezone(
        iana="Asia/Makassar",
        label="WITA",
        offset_hours=8.0,
        is_indonesian=True,
    )
    customer_resolved = resolve_timezone(customer_tz, utc_dt)

    store_local = utc_dt.astimezone(ZoneInfo(store_resolved.iana))

    if customer_resolved is None:
        return format_datetime_single(utc_dt, store_resolved.iana, include_date=include_date)

    # Jika offset sama (misal Asia/Pontianak dan Asia/Jakarta sama-sama WIB), tampilkan satu zona
    if store_resolved.offset_hours == customer_resolved.offset_hours:
        return format_datetime_single(utc_dt, store_resolved.iana, include_date=include_date)

    customer_local = utc_dt.astimezone(ZoneInfo(customer_resolved.iana))
    date_shifted = store_local.date() != customer_local.date()
    effective_include_date = include_date or date_shifted

    store_str = format_datetime_single(
        utc_dt,
        store_resolved.iana,
        include_date=effective_include_date,
    )
    customer_str = format_datetime_single(
        utc_dt,
        customer_resolved.iana,
        include_date=effective_include_date,
    )
    return f"{store_str} ({customer_str} waktu Anda)"


def is_past_order_deadline(
    order_deadline_utc: datetime,
    now_utc: datetime | None = None,
) -> bool:
    """Validasi batas pesan memakai jam server UTC.

    Pesanan ditolak hanya jika waktu server sudah melewati order_deadline.
    """
    current = ensure_utc(now_utc or datetime.now(UTC))
    deadline = ensure_utc(order_deadline_utc)
    return current > deadline
