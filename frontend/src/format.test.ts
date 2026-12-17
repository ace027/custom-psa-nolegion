import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fmtDate, fmtDateTime, fmtDuration, fmtPercent, fmtRelative } from "./format";

describe("fmtDate", () => {
  it("formats as 'Sat 12 Dec 2026'", () => {
    expect(fmtDate("2026-12-12T14:30:00")).toBe("Sat 12 Dec 2026");
  });
  it("uses an explicit zone", () => {
    // 23:30 UTC on Friday is already Saturday in Auckland.
    expect(fmtDate("2026-12-11T23:30:00Z", "UTC")).toBe("Fri 11 Dec 2026");
    expect(fmtDate("2026-12-11T23:30:00Z", "Pacific/Auckland")).toBe("Sat 12 Dec 2026");
  });
  it("shows a dash for missing or bad input", () => {
    expect(fmtDate(null)).toBe("—");
    expect(fmtDate("not a date")).toBe("—");
  });
});

describe("fmtDateTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("omits the year in the current year, 24-hour, no seconds", () => {
    expect(fmtDateTime("2026-12-12T14:30:45Z", "UTC")).toBe("Sat 12 Dec, 14:30");
  });
  it("adds the year outside the current year", () => {
    expect(fmtDateTime("2025-12-31T23:59:00Z", "UTC")).toBe("Wed 31 Dec 2025, 23:59");
    expect(fmtDateTime("2027-01-01T00:05:00Z", "UTC")).toBe("Fri 1 Jan 2027, 00:05");
  });
  it("judges the year boundary in the given zone", () => {
    // 2025-12-31 20:00 UTC is already 2026 in Auckland (+13), so no year there.
    expect(fmtDateTime("2025-12-31T20:00:00Z", "UTC")).toBe("Wed 31 Dec 2025, 20:00");
    expect(fmtDateTime("2025-12-31T20:00:00Z", "Pacific/Auckland")).toBe("Thu 1 Jan, 09:00");
  });
  it("shows a dash for null", () => {
    expect(fmtDateTime(undefined)).toBe("—");
  });
});

describe("fmtRelative", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("describes past and future in minutes, hours and days", () => {
    expect(fmtRelative("2026-12-13T11:59:50Z", now)).toBe("just now");
    expect(fmtRelative("2026-12-13T11:55:00Z", now)).toBe("5 min ago");
    expect(fmtRelative("2026-12-13T14:00:00Z", now)).toBe("in 2 h");
    expect(fmtRelative("2026-12-10T12:00:00Z", now)).toBe("3 d ago");
  });
  it("falls back to the date after 7 days", () => {
    expect(fmtRelative("2026-12-01T12:00:00", now)).toBe("Tue 1 Dec 2026");
  });
});

describe("fmtDuration", () => {
  it.each([
    [0, "0h 00m"],
    [5, "0h 05m"],
    [59, "0h 59m"],
    [60, "1h 00m"],
    [61, "1h 01m"],
    [65, "1h 05m"],
    [1440, "24h 00m"],
    [-30, "−0h 30m"],
  ])("%s minutes -> %s", (m, out) => {
    expect(fmtDuration(m)).toBe(out);
  });
  it("shows a dash for null", () => {
    expect(fmtDuration(null)).toBe("—");
  });
});

describe("fmtPercent", () => {
  it("rounds to a whole number with a real minus sign", () => {
    expect(fmtPercent(12.4)).toBe("12%");
    expect(fmtPercent(99.5)).toBe("100%");
    expect(fmtPercent(-5.2)).toBe("−5%");
    expect(fmtPercent(-0.2)).toBe("0%");
    expect(fmtPercent(null)).toBe("—");
  });
});
