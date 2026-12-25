import { describe, expect, it } from "vitest";
import { formatRupiah } from "../format";

describe("formatRupiah", () => {
  it("formats Yeshtosa gogos prices consistently without decimals", () => {
    expect(formatRupiah(14000)).toBe("Rp14.000");
    expect(formatRupiah(16500)).toBe("Rp16.500");
    expect(formatRupiah(22000)).toBe("Rp22.000");
  });
});
