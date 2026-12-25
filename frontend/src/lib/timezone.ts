export interface ResolvedTimezone {
  iana: string;
  label: string;
  offsetMinutes: number;
  isIndonesian: boolean;
}

const INDONESIAN_ZONE_ALIASES: Record<string, string> = {
  WIB: "Asia/Jakarta",
  WITA: "Asia/Makassar",
  WIT: "Asia/Jayapura",
};

const OFFSET_MINUTES_TO_ID_LABEL: Record<number, string> = {
  420: "WIB",
  480: "WITA",
  540: "WIT",
};

const MONTH_NAMES_ID = [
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
] as const;

const DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function normalizeZoneName(tzName: string): string {
  const trimmed = tzName.trim();
  const alias = INDONESIAN_ZONE_ALIASES[trimmed.toUpperCase()];
  return alias ?? trimmed;
}

function getZonedParts(date: Date, iana: string): ZonedParts | null {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: iana,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(date);
    const map: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hour = Number(map.hour) % 24;
    const minute = Number(map.minute);
    const second = Number(map.second);
    if (
      Number.isNaN(year) ||
      Number.isNaN(month) ||
      Number.isNaN(day) ||
      Number.isNaN(hour) ||
      Number.isNaN(minute) ||
      Number.isNaN(second)
    ) {
      return null;
    }
    return { year, month, day, hour, minute, second };
  } catch {
    return null;
  }
}

export function detectDeviceTimezone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.trim().length > 0 ? tz : null;
  } catch {
    return null;
  }
}

export function resolveTimezone(
  tzName: string | null | undefined,
  referenceDate: Date = new Date(),
): ResolvedTimezone | null {
  if (!tzName || tzName.trim().length === 0) {
    return null;
  }

  const iana = normalizeZoneName(tzName);
  const parts = getZonedParts(referenceDate, iana);
  if (!parts) {
    return null;
  }

  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const refSecondsMs = Math.floor(referenceDate.getTime() / 1000) * 1000;
  const offsetMinutes = Math.round((asUtcMs - refSecondsMs) / 60000);

  const idLabel = OFFSET_MINUTES_TO_ID_LABEL[offsetMinutes];
  if (idLabel) {
    return {
      iana,
      label: idLabel,
      offsetMinutes,
      isIndonesian: true,
    };
  }

  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMinutes);
  const hours = Math.floor(absMin / 60);
  const minutes = absMin % 60;
  const label =
    minutes === 0
      ? `UTC${sign}${hours}`
      : `UTC${sign}${hours}:${String(minutes).padStart(2, "0")}`;

  return {
    iana,
    label,
    offsetMinutes,
    isIndonesian: false,
  };
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatDateTimeSingle(
  value: Date | string,
  tzName: string,
  includeDate = true,
): string {
  const date = toDate(value);
  const resolved = resolveTimezone(tzName, date) ?? {
    iana: "Asia/Makassar",
    label: "WITA",
    offsetMinutes: 480,
    isIndonesian: true,
  };

  const parts = getZonedParts(date, resolved.iana);
  if (!parts) {
    return "";
  }

  const hh = String(parts.hour).padStart(2, "0");
  const mm = String(parts.minute).padStart(2, "0");
  const timePart = `${hh}.${mm} ${resolved.label}`;
  if (!includeDate) {
    return timePart;
  }

  const monthLabel = MONTH_NAMES_ID[parts.month] ?? "";
  return `${parts.day} ${monthLabel} ${parts.year}, ${timePart}`;
}

export function formatDualTimezone(
  value: Date | string,
  storeTz: string,
  customerTz?: string | null,
  includeDate = true,
): string {
  const date = toDate(value);
  const storeResolved = resolveTimezone(storeTz, date) ?? {
    iana: "Asia/Makassar",
    label: "WITA",
    offsetMinutes: 480,
    isIndonesian: true,
  };
  const customerResolved = resolveTimezone(customerTz, date);

  if (!customerResolved || customerResolved.offsetMinutes === storeResolved.offsetMinutes) {
    return formatDateTimeSingle(date, storeResolved.iana, includeDate);
  }

  const storeParts = getZonedParts(date, storeResolved.iana);
  const customerParts = getZonedParts(date, customerResolved.iana);
  const dateShifted =
    storeParts !== null &&
    customerParts !== null &&
    (storeParts.year !== customerParts.year ||
      storeParts.month !== customerParts.month ||
      storeParts.day !== customerParts.day);

  const showDate = includeDate || dateShifted;
  const storeText = formatDateTimeSingle(date, storeResolved.iana, showDate);
  const customerText = formatDateTimeSingle(date, customerResolved.iana, showDate);
  return `${storeText} (${customerText} waktu Anda)`;
}

export function formatDateOnlyId(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) {
    return isoDate;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const dayName = DAY_NAMES_ID[utcDate.getUTCDay()] ?? "";
  const monthName = MONTH_NAMES_ID[month] ?? "";
  return `${dayName}, ${day} ${monthName} ${year}`;
}

export function formatUtcToLocalDateTimeInput(value: Date | string, ianaTz: string): string {
  const date = toDate(value);
  const resolved = resolveTimezone(ianaTz, date);
  const parts = getZonedParts(date, resolved?.iana ?? "Asia/Makassar");
  if (!parts) {
    return "";
  }
  const yyyy = String(parts.year).padStart(4, "0");
  const mm = String(parts.month).padStart(2, "0");
  const dd = String(parts.day).padStart(2, "0");
  const hh = String(parts.hour).padStart(2, "0");
  const min = String(parts.minute).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function zonedLocalToUtc(
  isoDate: string,
  hour: number,
  minute: number,
  ianaTz: string,
): Date | null {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  const guessUtc = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  const resolved = resolveTimezone(ianaTz, guessUtc);
  if (!resolved) return null;
  return new Date(guessUtc.getTime() - resolved.offsetMinutes * 60_000);
}

/**
 * Format slot jam seperti "14.00 - 16.00" dalam zona toko, ditambah zona pelanggan bila berbeda.
 */
export function formatTimeSlotDual(
  isoDate: string,
  slotRange: string,
  storeTz: string,
  customerTz?: string | null,
): string {
  const match = /^(\d{2})\.(\d{2})\s*-\s*(\d{2})\.(\d{2})$/.exec(slotRange.trim());
  const storeResolved = resolveTimezone(storeTz) ?? {
    iana: "Asia/Makassar",
    label: "WITA",
    offsetMinutes: 480,
    isIndonesian: true,
  };
  if (!match) {
    return `${slotRange} ${storeResolved.label}`;
  }

  const startH = Number(match[1]);
  const startM = Number(match[2]);
  const endH = Number(match[3]);
  const endM = Number(match[4]);

  const startUtc = zonedLocalToUtc(isoDate, startH, startM, storeResolved.iana);
  const endUtc = zonedLocalToUtc(isoDate, endH, endM, storeResolved.iana);
  const baseLabel = `${slotRange.trim()} ${storeResolved.label}`;

  if (!startUtc || !endUtc) {
    return baseLabel;
  }

  const customerResolved = resolveTimezone(customerTz, startUtc);
  if (!customerResolved || customerResolved.offsetMinutes === storeResolved.offsetMinutes) {
    return baseLabel;
  }

  const startCust = formatDateTimeSingle(startUtc, customerResolved.iana, false).replace(
    ` ${customerResolved.label}`,
    "",
  );
  const endCust = formatDateTimeSingle(endUtc, customerResolved.iana, false);
  return `${baseLabel} (${startCust} - ${endCust} waktu Anda)`;
}
