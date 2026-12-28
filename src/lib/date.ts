/**
 * Helper tanggal aware WIB (Asia/Jakarta, GMT+7).
 * Semua filter, bucket harian, dan input transaksi pakai util ini agar konsisten.
 */

export const WIB_OFFSET = "+07:00";
export const WIB_TZ = "Asia/Jakarta";
export const TRANSACTION_MIN_YEAR = 2020;
export const TRANSACTION_MAX_YEAR = 2100;

const wibDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibLocalInputFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: WIB_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const wibHourFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: WIB_TZ,
  hour: "2-digit",
  hour12: false,
});

const wibWeekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: WIB_TZ,
  weekday: "short",
});

const wibDisplayFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TZ,
  dateStyle: "short",
  timeStyle: "short",
});

const wibDateOnlyFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TZ,
});

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

const DAY_OF_WEEK_LABELS = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];

/** "YYYY-MM-DD" hari ini di WIB */
export function todayWIBKey(): string {
  return formatWIBDateKey(new Date());
}

/** "YYYY-MM-DD" sebuah Date dilihat di WIB */
export function formatWIBDateKey(d: Date): string {
  return wibDateKeyFormatter.format(d); // en-CA → "YYYY-MM-DD"
}

/** "YYYY-MM-DD" n hari lalu di kalender WIB */
export function daysAgoWIBKey(n: number): string {
  const todayKey = todayWIBKey();
  const [y, m, d] = todayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - n);
  return dt.toISOString().slice(0, 10);
}

function dateKeyToUTCDate(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Tambah/kurangi n hari dari date key kalender. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const dt = dateKeyToUTCDate(dateKey);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Selisih hari inklusif untuk rentang tanggal. */
export function inclusiveDaysBetween(from: string, to: string): number {
  const start = dateKeyToUTCDate(from).getTime();
  const end = dateKeyToUTCDate(to).getTime();
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

/** Rentang periode sebelumnya dengan panjang hari yang sama. */
export function previousPeriodForRange(
  from: string,
  to: string,
): { from: string; to: string } {
  const length = inclusiveDaysBetween(from, to);
  const previousTo = addDaysToDateKey(from, -1);
  return {
    from: addDaysToDateKey(previousTo, -(length - 1)),
    to: previousTo,
  };
}

/** Rentang periode tahun lalu (YoY) dengan tanggal/bulan yang sama. */
export function yoyPeriodForRange(
  from: string,
  to: string,
): { from: string; to: string } {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);

  const prevYearFromStr = `${y1 - 1}-${String(m1).padStart(2, "0")}-${String(d1).padStart(2, "0")}`;
  const prevYearToStr = `${y2 - 1}-${String(m2).padStart(2, "0")}-${String(d2).padStart(2, "0")}`;

  const finalFrom = isValidDateKey(prevYearFromStr)
    ? prevYearFromStr
    : addDaysToDateKey(prevYearFromStr, -1);
  const finalTo = isValidDateKey(prevYearToStr)
    ? prevYearToStr
    : addDaysToDateKey(prevYearToStr, -1);

  return {
    from: finalFrom,
    to: finalTo,
  };
}

export function startOfMonthWIBKey(): string {
  return todayWIBKey().slice(0, 7) + "-01";
}

export function endOfMonthWIBKey(): string {
  const [y, m] = todayWIBKey().split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function startOfPreviousMonthWIBKey(): string {
  const [y, m] = todayWIBKey().split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
}

export function endOfPreviousMonthWIBKey(): string {
  const [y, m] = todayWIBKey().split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}

export function startOfYearWIBKey(): string {
  return todayWIBKey().slice(0, 4) + "-01-01";
}
export function endOfYearWIBKey(): string {
  return todayWIBKey().slice(0, 4) + "-12-31";
}

export function startOfWeekWIBKey(): string {
  const todayKey = todayWIBKey();
  const [y, m, d] = todayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  dt.setUTCDate(dt.getUTCDate() - diff);
  return dt.toISOString().slice(0, 10);
}

export function endOfWeekWIBKey(): string {
  return addDaysToDateKey(startOfWeekWIBKey(), 6);
}

export function startOfPreviousWeekWIBKey(): string {
  return addDaysToDateKey(startOfWeekWIBKey(), -7);
}

export function endOfPreviousWeekWIBKey(): string {
  return addDaysToDateKey(startOfWeekWIBKey(), -1);
}

/** Validasi date key dari query/input agar tidak mengirim range malformed ke DB. */
export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** Validasi timestamp transaksi (datetime-local WIB atau ISO) dan cegah typo tahun seperti 0026. */
export function isValidTransactionTimestamp(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const datePrefix = /^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/.exec(trimmed)?.[1];
  if (!datePrefix || !isValidDateKey(datePrefix)) return false;
  const iso = wibLocalToIso(trimmed);
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;
  const wibYear = Number(isoToWIBDateKey(dt.toISOString()).slice(0, 4));
  return (
    Number.isInteger(wibYear) &&
    wibYear >= TRANSACTION_MIN_YEAR &&
    wibYear <= TRANSACTION_MAX_YEAR
  );
}

/** Awal hari WIB sebagai timestamptz untuk Postgres `>=` */
export function wibStartOfDay(dateKey: string): string {
  return `${dateKey}T00:00:00${WIB_OFFSET}`;
}
/** Akhir hari WIB sebagai timestamptz untuk Postgres `<=` */
export function wibEndOfDay(dateKey: string): string {
  return `${dateKey}T23:59:59.999${WIB_OFFSET}`;
}

/**
 * Konversi nilai `<input type="datetime-local">` (tanpa TZ) → ISO dengan offset WIB.
 * "2025-01-15T14:30" → "2025-01-15T14:30:00+07:00"
 */
export function wibLocalToIso(local: string): string {
  if (!local) return local;
  if (/[+-]\d{2}:\d{2}$|Z$/.test(local)) return local; // sudah ada TZ
  const withSec = /T\d{2}:\d{2}$/.test(local) ? local + ":00" : local;
  return withSec + WIB_OFFSET;
}

/**
 * Konversi ISO timestamp dari server → "YYYY-MM-DDTHH:MM" yang dibaca di WIB,
 * cocok untuk default value `<input type="datetime-local">`.
 */
export function isoToWIBLocalInput(iso: string): string {
  // sv-SE → "YYYY-MM-DD HH:MM"
  return wibLocalInputFormatter.format(new Date(iso)).replace(" ", "T");
}

/** Bucket key tanggal WIB dari ISO timestamp */
export function isoToWIBDateKey(iso: string): string {
  return formatWIBDateKey(new Date(iso));
}

/** Bucket jam WIB dari ISO timestamp, 0-23. */
export function isoToWIBHour(iso: string): number {
  const hour = wibHourFormatter.format(new Date(iso));
  return Number(hour === "24" ? "0" : hour);
}

/** Hari dalam seminggu di WIB, 0=Senin, 6=Minggu */
export function isoToWIBDayOfWeek(iso: string): number {
  const fmt = wibWeekdayFormatter.format(new Date(iso));
  return WEEKDAY_MAP[fmt] ?? 0;
}

/** Label hari dari indeks (0=Senin, 6=Minggu) */
export function dayOfWeekLabel(index: number): string {
  return DAY_OF_WEEK_LABELS[index] ?? "-";
}

/** Format ISO timestamp ke string lokal WIB (untuk export & label tabel). */
export function isoToWIBDisplay(iso: string): string {
  return wibDisplayFormatter.format(new Date(iso));
}

/** Format date key "YYYY-MM-DD" ke tampilan lokal Indonesia. */
export function formatDateKeyID(dateKey: string): string {
  return wibDateOnlyFormatter.format(new Date(`${dateKey}T00:00:00${WIB_OFFSET}`));
}

/** Util untuk normalisasi searchParams `string | string[] | undefined` */
export function firstParam(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}
