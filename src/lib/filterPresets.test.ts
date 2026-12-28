import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DATE_PRESET_LABELS,
  EXTENDED_DATE_PRESETS,
  STANDARD_DATE_PRESETS,
  formatDateRangeSummary,
  getDatePresetRange,
  isDatePresetActive,
  isDateRangeInvalid,
} from "./filterPresets";

describe("filterPresets", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("exports expected standard and extended preset sets and labels", () => {
    expect(STANDARD_DATE_PRESETS).toEqual([
      "today",
      "7d",
      "lastWeek",
      "30d",
      "month",
      "lastMonth",
      "ytd",
    ]);
    expect(EXTENDED_DATE_PRESETS).toEqual([
      "today",
      "7d",
      "week",
      "lastWeek",
      "30d",
      "month",
      "lastMonth",
      "ytd",
      "year",
    ]);
    expect(DATE_PRESET_LABELS.today).toBe("Hari ini");
    expect(DATE_PRESET_LABELS.lastWeek).toBe("Minggu lalu");
    expect(DATE_PRESET_LABELS.month).toBe("Bulan ini");
    expect(DATE_PRESET_LABELS.lastMonth).toBe("Bulan lalu");
    expect(DATE_PRESET_LABELS.ytd).toBe("YTD");
  });

  it("computes WIB date ranges for all 8 presets", () => {
    // Selasa, 29 Des 2026 pukul 05:00 WIB
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T05:00:00+07:00"));

    expect(getDatePresetRange("today")).toEqual({
      from: "2026-12-29",
      to: "2026-12-29",
    });
    expect(getDatePresetRange("7d")).toEqual({
      from: "2026-12-23",
      to: "2026-12-29",
    });
    expect(getDatePresetRange("week")).toEqual({
      from: "2026-12-28",
      to: "2027-01-03",
    });
    expect(getDatePresetRange("lastWeek")).toEqual({
      from: "2026-12-21",
      to: "2026-12-27",
    });
    expect(getDatePresetRange("30d")).toEqual({
      from: "2026-11-30",
      to: "2026-12-29",
    });
    expect(getDatePresetRange("month")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(getDatePresetRange("lastMonth")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(getDatePresetRange("ytd")).toEqual({
      from: "2026-01-01",
      to: "2026-12-29",
    });
    expect(getDatePresetRange("year")).toEqual({
      from: "2026-01-01",
      to: "2026-12-31",
    });
  });

  it("computes previous week correctly when today is Sunday in WIB", () => {
    // Minggu, 27 Des 2026 pukul 10:00 WIB -> minggu ini 21–27 Des, minggu lalu 14–20 Des
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00+07:00"));

    expect(getDatePresetRange("lastWeek")).toEqual({
      from: "2026-12-14",
      to: "2026-12-20",
    });
  });

  it("checks whether a range matches a preset", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T05:00:00+07:00"));

    expect(
      isDatePresetActive({ from: "2026-12-21", to: "2026-12-27" }, "lastWeek"),
    ).toBe(true);
    expect(
      isDatePresetActive({ from: "2026-12-01", to: "2026-12-31" }, "month"),
    ).toBe(true);
    expect(
      isDatePresetActive({ from: "2026-12-01", to: "2026-12-29" }, "month"),
    ).toBe(false);
  });

  it("formats compact Indonesian date range summaries without timezone drift", () => {
    expect(formatDateRangeSummary("2026-12-29", "2026-12-29")).toBe(
      "29 Des 2026",
    );
    expect(formatDateRangeSummary("2026-12-22", "2026-12-29")).toBe(
      "22–29 Des 2026",
    );
    expect(formatDateRangeSummary("2026-11-28", "2026-12-29")).toBe(
      "28 Nov – 29 Des 2026",
    );
    expect(formatDateRangeSummary("2025-12-28", "2026-01-03")).toBe(
      "28 Des 2025 – 3 Jan 2026",
    );
    expect(formatDateRangeSummary("", "")).toBe("-");
    expect(formatDateRangeSummary("invalid", "2026-12-29")).toBe(
      "invalid s/d 2026-12-29",
    );
  });

  it("detects invalid reversed date ranges", () => {
    expect(isDateRangeInvalid("2026-12-30", "2026-12-29")).toBe(true);
    expect(isDateRangeInvalid("2026-12-29", "2026-12-29")).toBe(false);
    expect(isDateRangeInvalid("2026-12-28", "2026-12-29")).toBe(false);
    expect(isDateRangeInvalid("", "2026-12-29")).toBe(false);
  });
});
