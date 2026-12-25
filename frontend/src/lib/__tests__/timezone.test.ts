import { describe, expect, it } from "vitest";
import {
  formatDateOnlyId,
  formatDateTimeSingle,
  formatDualTimezone,
  formatTimeSlotDual,
  formatUtcToLocalDateTimeInput,
  resolveTimezone,
} from "../timezone";

describe("timezone helpers", () => {
  it("resolves WIB, WITA, WIT and offset-equivalent Indonesian zones", () => {
    expect(resolveTimezone("Asia/Jakarta")?.label).toBe("WIB");
    expect(resolveTimezone("Asia/Pontianak")?.label).toBe("WIB");
    expect(resolveTimezone("Asia/Makassar")?.label).toBe("WITA");
    expect(resolveTimezone("Asia/Jayapura")?.label).toBe("WIT");
  });

  it("handles all 9 combinations of store and customer Indonesian zones", () => {
    // 2026-12-25 06:00 UTC -> 13.00 WIB, 14.00 WITA, 15.00 WIT
    const utc = new Date("2026-12-25T06:00:00Z");
    const cases: Array<[string, string, string, string | null]> = [
      ["Asia/Jakarta", "Asia/Jakarta", "13.00 WIB", null],
      ["Asia/Jakarta", "Asia/Makassar", "13.00 WIB", "14.00 WITA"],
      ["Asia/Jakarta", "Asia/Jayapura", "13.00 WIB", "15.00 WIT"],
      ["Asia/Makassar", "Asia/Jakarta", "14.00 WITA", "13.00 WIB"],
      ["Asia/Makassar", "Asia/Makassar", "14.00 WITA", null],
      ["Asia/Makassar", "Asia/Jayapura", "14.00 WITA", "15.00 WIT"],
      ["Asia/Jayapura", "Asia/Jakarta", "15.00 WIT", "13.00 WIB"],
      ["Asia/Jayapura", "Asia/Makassar", "15.00 WIT", "14.00 WITA"],
      ["Asia/Jayapura", "Asia/Jayapura", "15.00 WIT", null],
    ];

    for (const [storeTz, customerTz, expectedStore, expectedCustomer] of cases) {
      const result = formatDualTimezone(utc, storeTz, customerTz, true);
      expect(result).toContain(expectedStore);
      if (expectedCustomer) {
        expect(result).toContain(`${expectedCustomer} waktu Anda`);
      } else {
        expect(result).not.toContain("waktu Anda");
      }
    }
  });

  it("includes date automatically when midnight shift occurs across timezones", () => {
    // 2026-12-25 16:30 UTC -> Makassar 26 Des 2026 00.30 WITA, Jakarta 25 Des 2026 23.30 WIB
    const utc = new Date("2026-12-25T16:30:00Z");
    const result = formatDualTimezone(utc, "Asia/Makassar", "Asia/Jakarta", false);
    expect(result).toBe("26 Des 2026, 00.30 WITA (25 Des 2026, 23.30 WIB waktu Anda)");
  });

  it("treats Asia/Pontianak as same offset with Asia/Jakarta (WIB)", () => {
    const utc = new Date("2026-12-25T06:00:00Z");
    expect(formatDualTimezone(utc, "Asia/Jakarta", "Asia/Pontianak", true)).toBe(
      formatDateTimeSingle(utc, "Asia/Jakarta", true),
    );
  });

  it("handles outside Indonesia and invalid timezone gracefully", () => {
    const utc = new Date("2026-12-25T10:00:00Z");
    expect(formatDualTimezone(utc, "Asia/Makassar", "UTC", true)).toBe(
      "25 Des 2026, 18.00 WITA (25 Des 2026, 10.00 UTC+0 waktu Anda)",
    );
    expect(formatDualTimezone(utc, "Asia/Makassar", "Invalid/Zone", true)).toBe(
      "25 Des 2026, 18.00 WITA",
    );
  });

  it("formats calendar date and datetime-local input in target store timezone", () => {
    expect(formatDateOnlyId("2026-12-28")).toBe("Sen, 28 Des 2026");
    expect(formatUtcToLocalDateTimeInput("2026-12-27T10:00:00Z", "Asia/Makassar")).toBe(
      "2026-12-27T18:00",
    );
    expect(formatUtcToLocalDateTimeInput("2026-12-27T10:00:00Z", "Asia/Jakarta")).toBe(
      "2026-12-27T17:00",
    );
    expect(
      formatTimeSlotDual("2026-12-28", "14.00 - 16.00", "Asia/Makassar", "Asia/Jakarta"),
    ).toBe("14.00 - 16.00 WITA (13.00 - 15.00 WIB waktu Anda)");
    expect(
      formatTimeSlotDual("2026-12-28", "14.00 - 16.00", "Asia/Makassar", "Asia/Makassar"),
    ).toBe("14.00 - 16.00 WITA");
  });
});
