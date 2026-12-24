import { describe, expect, it } from "vitest";
import {
  previousPeriodForRange,
  yoyPeriodForRange,
  inclusiveDaysBetween,
  isoToWIBHour,
  isoToWIBDayOfWeek,
  isoToWIBDateKey,
  formatDateKeyID,
  isValidTransactionTimestamp,
} from "./date";
import { formatIDR, formatNumberID } from "./utils";

describe("helper tanggal (date helpers)", () => {
  describe("inclusiveDaysBetween", () => {
    it("menghitung selisih hari inklusif dengan benar", () => {
      expect(inclusiveDaysBetween("2026-06-01", "2026-06-01")).toBe(1);
      expect(inclusiveDaysBetween("2026-06-01", "2026-06-07")).toBe(7);
      expect(inclusiveDaysBetween("2026-01-01", "2026-12-31")).toBe(365);
    });
  });

  describe("previousPeriodForRange", () => {
    it("menghitung periode sebelumnya dengan durasi hari yang sama", () => {
      // 1 hari: 2026-06-02 -> sebelumnya: 2026-06-01 s.d 2026-06-01
      expect(previousPeriodForRange("2026-06-02", "2026-06-02")).toEqual({
        from: "2026-06-01",
        to: "2026-06-01",
      });

      // 7 hari: 2026-06-08 s.d 2026-06-14 -> sebelumnya: 2026-06-01 s.d 2026-06-07
      expect(previousPeriodForRange("2026-06-08", "2026-06-14")).toEqual({
        from: "2026-06-01",
        to: "2026-06-07",
      });
    });
  });

  describe("yoyPeriodForRange", () => {
    it("menghitung periode tahun lalu (YoY) untuk tanggal yang sama", () => {
      // 1 hari biasa: 2026-06-23 -> tahun lalu: 2025-06-23
      expect(yoyPeriodForRange("2026-06-23", "2026-06-23")).toEqual({
        from: "2025-06-23",
        to: "2025-06-23",
      });

      // Rentang hari: 2026-06-01 s.d 2026-06-07 -> tahun lalu: 2025-06-01 s.d 2025-06-07
      expect(yoyPeriodForRange("2026-06-01", "2026-06-07")).toEqual({
        from: "2025-06-01",
        to: "2025-06-07",
      });
    });

    it("menangani tanggal kabisat (leap year) secara aman", () => {
      // Tanggal 29 Februari 2024 (tahun kabisat) -> tahun lalu (2023) bukan kabisat, harus dimundurkan ke 28 Februari
      expect(yoyPeriodForRange("2024-02-29", "2024-02-29")).toEqual({
        from: "2023-02-28",
        to: "2023-02-28",
      });
    });
  });

  describe("singleton WIB & formatter helpers", () => {
    it("mengonversi ISO timestamp ke tanggal, jam, dan hari WIB dengan benar", () => {
      // 2026-06-01 adalah Senin; 03:00Z = 10:00 WIB
      const iso = "2026-06-01T03:00:00.000Z";
      expect(isoToWIBDateKey(iso)).toBe("2026-06-01");
      expect(isoToWIBHour(iso)).toBe(10);
      expect(isoToWIBDayOfWeek(iso)).toBe(0);

      // 2026-06-01T17:30:00Z = 2026-06-02 00:30 WIB (Selasa)
      const nextDayIso = "2026-06-01T17:30:00.000Z";
      expect(isoToWIBDateKey(nextDayIso)).toBe("2026-06-02");
      expect(isoToWIBHour(nextDayIso)).toBe(0);
      expect(isoToWIBDayOfWeek(nextDayIso)).toBe(1);
    });

    it("memformat tanggal dan angka rupiah secara konsisten", () => {
      expect(formatDateKeyID("2026-06-01")).toContain("2026");
      expect(formatNumberID(12500)).toBe("12.500");
      expect(formatIDR(15000)).toMatch(/Rp\s?15\.000/);
      expect(formatIDR(Number.NaN)).toMatch(/Rp\s?0/);
    });
  });

  describe("isValidTransactionTimestamp", () => {
    it("menerima string datetime-local WIB dan ISO timestamp yang valid", () => {
      expect(isValidTransactionTimestamp("2026-05-16T13:32")).toBe(true);
      expect(isValidTransactionTimestamp("2026-05-16T13:32:45")).toBe(true);
      expect(isValidTransactionTimestamp("2026-05-16T06:32:00.000Z")).toBe(true);
      expect(isValidTransactionTimestamp("2026-05-16T13:32:00+07:00")).toBe(true);
    });

    it("menolak salah ketik tahun dan tahun di luar rentang 2020-2100", () => {
      expect(isValidTransactionTimestamp("0026-05-16T13:32")).toBe(false);
      expect(isValidTransactionTimestamp("0206-05-16T13:32")).toBe(false);
      expect(isValidTransactionTimestamp("2019-12-31T23:59")).toBe(false);
      expect(isValidTransactionTimestamp("2101-01-01T00:00")).toBe(false);
    });

    it("menolak tanggal kalender mustahil dan string kosong/malformed", () => {
      expect(isValidTransactionTimestamp("2026-02-30T10:00")).toBe(false);
      expect(isValidTransactionTimestamp("2026-13-01T10:00")).toBe(false);
      expect(isValidTransactionTimestamp("")).toBe(false);
      expect(isValidTransactionTimestamp("not-a-date")).toBe(false);
    });
  });
});
