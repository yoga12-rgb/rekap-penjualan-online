export type ThemeParam = "light" | "dark" | "system";
export type FilterScope =
  | "dashboard"
  | "transactions"
  | "transfers"
  | "adCosts"
  | "surveys"
  | "tiktok"
  | "bundling"
  | "statements";

export const THEME_PARAM = "theme";
export const SIDEBAR_PARAM = "sidebar";

const FILTER_PREFIX: Record<FilterScope, string> = {
  dashboard: "dash",
  transactions: "tx",
  transfers: "tf",
  adCosts: "ad",
  surveys: "survey",
  tiktok: "tt",
  bundling: "bd",
  statements: "st",
};

const FILTER_KEYS: Record<FilterScope, string[]> = {
  dashboard: [
    "from",
    "to",
    "outlet",
    "merchant",
    "variant",
    "comp_mode",
    "comp_from",
    "comp_to",
  ],
  transactions: ["from", "to", "outlet", "merchant", "variant", "q"],
  transfers: ["tab", "from", "to", "outlet", "bank", "source", "status", "q"],
  adCosts: ["tab", "from", "to", "outlet", "merchant"],
  surveys: ["tab", "from", "to", "outlet"],
  tiktok: ["tab", "from", "to", "outlet"],
  bundling: ["tab", "from", "to", "outlet", "pkg"],
  statements: ["tab", "from", "to", "outlet", "category", "status"],
};

function scopedName(scope: FilterScope, key: string) {
  return `${FILTER_PREFIX[scope]}_${key}`;
}

export function isThemeParam(value: string | null | undefined): value is ThemeParam {
  return value === "light" || value === "dark" || value === "system";
}

export function themeParam(value: string | null | undefined): ThemeParam {
  return isThemeParam(value) ? value : "system";
}

/**
 * Hanya menyalin preferensi UI global (`theme`, `sidebar`) agar URL setiap halaman
 * tetap kanonis dan bisa dimanfaatkan maksimal oleh Client Router Cache Next.js.
 */
export function copyPersistentUrlParams(
  source: URLSearchParams,
  target: URLSearchParams,
) {
  const theme = source.get(THEME_PARAM);
  if (isThemeParam(theme)) target.set(THEME_PARAM, theme);

  if (source.get(SIDEBAR_PARAM) === "collapsed") {
    target.set(SIDEBAR_PARAM, "collapsed");
  }
}

/**
 * Membersihkan parameter legacy berawalan scope (`tx_*`, `dash_*`, dll.) sehingga
 * filter hidup hanya di key kanonis (`from`, `to`, `outlet`, ...).
 */
export function setScopedFilterParams(
  scope: FilterScope,
  target: URLSearchParams,
  _values: Record<string, string>,
) {
  void _values;
  for (const key of FILTER_KEYS[scope]) {
    target.delete(scopedName(scope, key));
  }
}

export function clearScopedFilterParams(
  scope: FilterScope,
  target: URLSearchParams,
) {
  for (const key of FILTER_KEYS[scope]) {
    target.delete(scopedName(scope, key));
  }
}

export function queryString(params: URLSearchParams) {
  const value = params.toString();
  return value ? `?${value}` : "";
}

export function hrefWithPersistentParams(
  href: string,
  source: URLSearchParams,
) {
  const params = new URLSearchParams();
  copyPersistentUrlParams(source, params);
  return `${href}${queryString(params)}`;
}

export function hrefWithCurrentOrPersistentParams(
  href: string,
  currentPathname: string,
  source: URLSearchParams,
) {
  const isCurrentPage =
    currentPathname === href || currentPathname.startsWith(`${href}/`);
  if (isCurrentPage) return `${href}${queryString(source)}`;

  const params = new URLSearchParams();
  copyPersistentUrlParams(source, params);
  return `${href}${queryString(params)}`;
}
