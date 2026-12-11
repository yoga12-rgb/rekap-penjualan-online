import { format } from "date-fns";
import {
  addDaysToDateKey,
  formatWIBDateKey,
  isValidDateKey,
  todayWIBKey,
} from "@/lib/date";

export type TimeData = {
  gross: number;
  net: number;
};

export type OutletData = {
  outlet_id: string;
  outlet_name: string;
  total_gross: number;
  total_net: number;
  time_data: Record<string, TimeData>;
};

export type MerchantGroup = {
  merchant_id: string;
  merchant_name: string;
  merchant_color: string | null;
  outlets: OutletData[];
};

export type PeriodType = "weekly" | "monthly";
export type MetricType = "gross" | "net";

export function normalizeMatrixDateKey(raw: string | null | undefined): string {
  if (!raw) return todayWIBKey();
  if (isValidDateKey(raw)) return raw;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return formatWIBDateKey(parsed);
  }
  return todayWIBKey();
}

export function dateKeyToNoonUTC(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function shiftMatrixDateKey(
  dateKey: string,
  fn: (d: Date) => Date,
): string {
  const shifted = fn(dateKeyToNoonUTC(dateKey));
  return shifted.toISOString().slice(0, 10);
}

export function computeMatrixRange(
  dateKey: string,
  periodType: PeriodType,
): {
  from: string;
  to: string;
  columns: { key: string; label: string }[];
  periodLabel: string;
} {
  const [y, m, d] = dateKey.split("-").map(Number);

  if (periodType === "weekly") {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    const from = addDaysToDateKey(dateKey, -diff);
    const to = addDaysToDateKey(from, 6);
    const columns: { key: string; label: string }[] = [];
    for (let i = 0; i < 7; i += 1) {
      const key = addDaysToDateKey(from, i);
      columns.push({
        key,
        label: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
      });
    }
    const periodLabel = `${format(dateKeyToNoonUTC(from), "dd MMM")} - ${format(dateKeyToNoonUTC(to), "dd MMM yyyy")}`;
    return { from, to, columns, periodLabel };
  }

  const mm = String(m).padStart(2, "0");
  const from = `${y}-${mm}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const to = `${y}-${mm}-${String(lastDay).padStart(2, "0")}`;
  const columns: { key: string; label: string }[] = [];
  for (let dayNum = 1; dayNum <= lastDay; dayNum += 1) {
    const dd = String(dayNum).padStart(2, "0");
    columns.push({
      key: `${y}-${mm}-${dd}`,
      label: String(dayNum),
    });
  }
  const periodLabel = format(dateKeyToNoonUTC(from), "MMMM yyyy");
  return { from, to, columns, periodLabel };
}
