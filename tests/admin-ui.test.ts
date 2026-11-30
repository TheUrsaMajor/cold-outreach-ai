import { describe, expect, it } from "vitest";
import { fmt, num, pct, safeHref, duration } from "../src/components/admin/AdminUi";

describe("admin UI helpers", () => {
  it("never throws on odd numbers", () => {
    expect(num(undefined)).toBe(0);
    expect(num("12")).toBe(12);
    expect(num("abc")).toBe(0);
    expect(fmt(null)).toBe("0");
    expect(fmt(1234567)).toBe("1,234,567");
  });
  it("computes percentages safely", () => {
    expect(pct(1, 0)).toBe("—");
    expect(pct(1, 3)).toBe("33.3%");
    expect(pct(undefined, 4)).toBe("0%");
  });
  it("formats durations", () => {
    expect(duration(null)).toBe("—");
    expect(duration(250)).toBe("250 ms");
    expect(duration(12_345)).toBe("12.3s");
  });
  it("only links http(s) URLs", () => {
    expect(safeHref("https://a.com/x")).toBe("https://a.com/x");
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("not a url")).toBeUndefined();
    expect(safeHref(42)).toBeUndefined();
  });
});
