from datetime import UTC, datetime

import pytest

from app.services.timezone import (
    format_datetime_single,
    format_dual_timezone,
    is_past_order_deadline,
    resolve_timezone,
)


@pytest.mark.parametrize(
    ("iana", "expected_label", "expected_offset"),
    [
        ("Asia/Jakarta", "WIB", 7.0),
        ("Asia/Pontianak", "WIB", 7.0),
        ("Asia/Makassar", "WITA", 8.0),
        ("Asia/Jayapura", "WIT", 9.0),
        ("WIB", "WIB", 7.0),
        ("WITA", "WITA", 8.0),
        ("WIT", "WIT", 9.0),
    ],
)
def test_resolve_indonesian_zones_by_offset(
    iana: str,
    expected_label: str,
    expected_offset: float,
) -> None:
    resolved = resolve_timezone(iana)
    assert resolved is not None
    assert resolved.label == expected_label
    assert resolved.offset_hours == expected_offset
    assert resolved.is_indonesian is True


def test_resolve_non_indonesian_and_invalid_timezone() -> None:
    tokyo = resolve_timezone("Asia/Tokyo")
    assert tokyo is not None
    assert tokyo.label == "WIT"  # Tokyo sama-sama UTC+9

    london = resolve_timezone("Europe/London", datetime(2026, 12, 25, 12, 0, tzinfo=UTC))
    assert london is not None
    assert london.is_indonesian is False
    assert london.label == "UTC+0"

    assert resolve_timezone("Invalid/Timezone") is None
    assert resolve_timezone(None) is None


@pytest.mark.parametrize(
    ("store_tz", "customer_tz", "expected_store", "expected_customer"),
    [
        # 3 zona toko x 3 zona pelanggan pada 2026-12-25 06:00 UTC
        ("Asia/Jakarta", "Asia/Jakarta", "13.00 WIB", None),
        ("Asia/Jakarta", "Asia/Makassar", "13.00 WIB", "14.00 WITA"),
        ("Asia/Jakarta", "Asia/Jayapura", "13.00 WIB", "15.00 WIT"),
        ("Asia/Makassar", "Asia/Jakarta", "14.00 WITA", "13.00 WIB"),
        ("Asia/Makassar", "Asia/Makassar", "14.00 WITA", None),
        ("Asia/Makassar", "Asia/Jayapura", "14.00 WITA", "15.00 WIT"),
        ("Asia/Jayapura", "Asia/Jakarta", "15.00 WIT", "13.00 WIB"),
        ("Asia/Jayapura", "Asia/Makassar", "15.00 WIT", "14.00 WITA"),
        ("Asia/Jayapura", "Asia/Jayapura", "15.00 WIT", None),
    ],
)
def test_all_nine_store_vs_customer_zone_combinations(
    store_tz: str,
    customer_tz: str,
    expected_store: str,
    expected_customer: str | None,
) -> None:
    dt_utc = datetime(2026, 12, 25, 6, 0, tzinfo=UTC)
    formatted = format_dual_timezone(dt_utc, store_tz, customer_tz, include_date=True)
    assert expected_store in formatted
    if expected_customer is None:
        assert "waktu Anda" not in formatted
    else:
        assert f"{expected_customer} waktu Anda" in formatted


def test_midnight_date_shift_always_includes_dates() -> None:
    # 2026-12-25 16:30 UTC -> Makassar: 26 Des 2026 00.30 WITA, Jakarta: 25 Des 2026 23.30 WIB
    dt_utc = datetime(2026, 12, 25, 16, 30, tzinfo=UTC)
    formatted = format_dual_timezone(
        dt_utc,
        store_tz="Asia/Makassar",
        customer_tz="Asia/Jakarta",
        include_date=False,
    )
    assert "26 Des 2026, 00.30 WITA" in formatted
    assert "25 Des 2026, 23.30 WIB waktu Anda" in formatted


def test_pontianak_matches_jakarta_as_single_wib() -> None:
    dt_utc = datetime(2026, 12, 25, 6, 0, tzinfo=UTC)
    formatted = format_dual_timezone(dt_utc, "Asia/Jakarta", "Asia/Pontianak")
    assert formatted == format_datetime_single(dt_utc, "Asia/Jakarta")
    assert "waktu Anda" not in formatted


def test_outside_indonesia_shows_store_and_device_time() -> None:
    dt_utc = datetime(2026, 12, 25, 10, 0, tzinfo=UTC)
    formatted = format_dual_timezone(dt_utc, "Asia/Makassar", "UTC")
    assert "25 Des 2026, 18.00 WITA" in formatted
    assert "25 Des 2026, 10.00 UTC+0 waktu Anda" in formatted


def test_invalid_customer_timezone_falls_back_to_store_only() -> None:
    dt_utc = datetime(2026, 12, 25, 6, 0, tzinfo=UTC)
    formatted = format_dual_timezone(dt_utc, "Asia/Makassar", "Not/Valid")
    assert formatted == "25 Des 2026, 14.00 WITA"


def test_order_deadline_boundary() -> None:
    deadline = datetime(2026, 12, 26, 12, 0, 0, tzinfo=UTC)
    before = datetime(2026, 12, 26, 11, 59, 59, tzinfo=UTC)
    exact = datetime(2026, 12, 26, 12, 0, 0, tzinfo=UTC)
    after = datetime(2026, 12, 26, 12, 0, 1, tzinfo=UTC)

    assert is_past_order_deadline(deadline, before) is False
    assert is_past_order_deadline(deadline, exact) is False
    assert is_past_order_deadline(deadline, after) is True
