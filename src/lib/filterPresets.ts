import {
  daysAgoWIBKey,
  endOfMonthWIBKey,
  endOfPreviousMonthWIBKey,
  endOfPreviousWeekWIBKey,
  endOfWeekWIBKey,
  endOfYearWIBKey,
  isValidDateKey,
  startOfMonthWIBKey,
  startOfPreviousMonthWIBKey,
  startOfPreviousWeekWIBKey,
  startOfWeekWIBKey,
  startOfYearWIBKey,
  todayWIBKey,
} from "@/lib/date";

export type DatePresetKey =
  | "today"
  | "7d"
  | "week"
  | "lastWeek"
  | "30d"
  | "month"
  | "lastMonth"
  | "ytd"
  | "year";

export type StandardDatePresetKey =
  | "today"
  | "7d"
  | "lastWeek"
  | "30d"
  | "month"
  | "lastMonth"
  | "ytd";

export const DATE_PRESET_LABELS: Record<DatePresetKey, string> = {
  today: "Hari ini",
  "7d": "7H",
  week: "Minggu ini",
  lastWeek: "Minggu lalu",
  "30d": "30H",
  month: "Bulan ini",
  lastMonth: "Bulan lalu",
  ytd: "YTD",
  year: "Tahun",
};

export const STANDARD_DATE_PRESETS: readonly StandardDatePresetKey[] = [
  "today",
  "7d",
  "lastWeek",
  "30d",
  "month",
  "lastMonth",
  "ytd",
];

export const EXTENDED_DATE_PRESETS: readonly DatePresetKey[] = [
  "today",
  "7d",
  "week",
  "lastWeek",
  "30d",
  "month",
  "lastMonth",
  "ytd",
  "year",
];

const SHORT_MONTHS_ID = [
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
];

/** Hitung rentang tanggal kalender WIB untuk preset yang dipilih. */
export function getDatePresetRange(preset: DatePresetKey): {
  from: string;
  to: string;
} {
  if (preset === "today") return { from: todayWIBKey(), to: todayWIBKey() };
  if (preset === "7d") return { from: daysAgoWIBKey(6), to: todayWIBKey() };
  if (preset === "week") {
    return { from: startOfWeekWIBKey(), to: endOfWeekWIBKey() };
  }
  if (preset === "lastWeek") {
    return {
      from: startOfPreviousWeekWIBKey(),
      to: endOfPreviousWeekWIBKey(),
    };
  }
  if (preset === "30d") return { from: daysAgoWIBKey(29), to: todayWIBKey() };
  if (preset === "month") {
    return { from: startOfMonthWIBKey(), to: endOfMonthWIBKey() };
  }
  if (preset === "lastMonth") {
    return {
      from: startOfPreviousMonthWIBKey(),
      to: endOfPreviousMonthWIBKey(),
    };
  }
  if (preset === "ytd") {
    return { from: startOfYearWIBKey(), to: todayWIBKey() };
  }
  return { from: startOfYearWIBKey(), to: endOfYearWIBKey() };
}

/** Cek apakah rentang tanggal aktif persis sama dengan preset tertentu. */
export function isDatePresetActive(
  range: { from: string; to: string },
  preset: DatePresetKey,
): boolean {
  const target = getDatePresetRange(preset);
  return range.from === target.from && range.to === target.to;
}

/** Cek apakah rentang tanggal tidak valid (tanggal awal melebihi akhir). */
export function isDateRangeInvalid(from: string, to: string): boolean {
  return Boolean(from && to && from > to);
}

function parseDateParts(key: string): { y: number; m: number; d: number } | null {
  if (!isValidDateKey(key)) return null;
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
}

/**
 * Format rentang tanggal kalender Indonesia secara ringkas tanpa geser timezone.
 * Contoh: "29 Des 2026", "22–29 Des 2026", "28 Nov – 29 Des 2026".
 */
export function formatDateRangeSummary(from: string, to: string): string {
  if (!from && !to) return "-";
  if (from && !to) return from;
  if (!from && to) return to;

  const start = parseDateParts(from);
  const end = parseDateParts(to);
  if (!start || !end) return `${from} s/d ${to}`;

  const startMonth = SHORT_MONTHS_ID[start.m - 1];
  const endMonth = SHORT_MONTHS_ID[end.m - 1];

  if (start.y === end.y && start.m === end.m && start.d === end.d) {
    return `${start.d} ${startMonth} ${start.y}`;
  }
  if (start.y === end.y && start.m === end.m) {
    return `${start.d}–${end.d} ${startMonth} ${start.y}`;
  }
  if (start.y === end.y) {
    return `${start.d} ${startMonth} – ${end.d} ${endMonth} ${start.y}`;
  }
  return `${start.d} ${startMonth} ${start.y} – ${end.d} ${endMonth} ${end.y}`;
}
