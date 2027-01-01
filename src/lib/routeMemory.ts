import { SIDEBAR_PARAM, THEME_PARAM, isThemeParam } from "./urlParams";

export const ROUTE_MEMORY_STORAGE_KEY = "rajaklana_route_memory_v1";

const KNOWN_MENU_ROUTES = new Set<string>([
  "/dashboard",
  "/transactions",
  "/transfers",
  "/ad-costs",
  "/surveys",
  "/tiktok",
  "/bundling",
  "/outlet-admin",
  "/statements",
  "/reports/matrix",
  "/masters/outlets",
  "/masters/merchants",
  "/masters/products",
  "/masters/surveys",
  "/masters/users",
  "/masters/user-presence",
  "/inventory",
  "/inventory/stock",
  "/inventory/production",
  "/inventory/sales",
  "/inventory/transfers",
  "/inventory/opname",
  "/inventory/eod",
  "/inventory/matrix",
  "/inventory/activity",
  "/inventory/initial-stock",
  "/inventory/master/categories",
  "/inventory/master/products",
]);

const memoryCache = new Map<string, string>();
const listeners = new Set<() => void>();
let hydratedFromStorage = false;

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function hydrateFromStorage(storage: Storage | null, forceRead: boolean) {
  if (!storage) return;
  if (hydratedFromStorage && !forceRead) return;
  try {
    const raw = storage.getItem(ROUTE_MEMORY_STORAGE_KEY);
    if (!raw) {
      if (forceRead) memoryCache.clear();
      hydratedFromStorage = true;
      return;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      storage.removeItem(ROUTE_MEMORY_STORAGE_KEY);
      if (forceRead) memoryCache.clear();
      hydratedFromStorage = true;
      return;
    }
    if (forceRead) memoryCache.clear();
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (KNOWN_MENU_ROUTES.has(k) && typeof v === "string" && v.startsWith(k)) {
        memoryCache.set(k, v);
      }
    }
    hydratedFromStorage = true;
  } catch {
    try {
      storage.removeItem(ROUTE_MEMORY_STORAGE_KEY);
    } catch {
      // Abaikan error pembersihan storage
    }
    if (forceRead) memoryCache.clear();
    hydratedFromStorage = true;
  }
}

function persistToStorage(storage: Storage | null) {
  if (!storage) return;
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
    }
    storage.setItem(ROUTE_MEMORY_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Abaikan jika quota penuh atau storage diblokir
  }
}

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function normalizeRouteBase(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (KNOWN_MENU_ROUTES.has(clean)) return clean;
  return null;
}

export function recordVisitedHref(
  pathname: string,
  search: string,
  storage?: Storage,
): void {
  const base = normalizeRouteBase(pathname);
  if (!base) return;

  const targetStorage = resolveStorage(storage);
  hydrateFromStorage(targetStorage, Boolean(storage));

  const cleanSearch = search.replace(/^\?/, "");
  const href = `${base}${cleanSearch ? `?${cleanSearch}` : ""}`;
  if (memoryCache.get(base) === href) return;

  memoryCache.set(base, href);
  persistToStorage(targetStorage);
  notifyListeners();
}

export function getRememberedHref(
  targetHref: string,
  fallbackHref: string,
  storage?: Storage,
): string {
  const base = normalizeRouteBase(targetHref);
  if (!base) return fallbackHref;

  const targetStorage = resolveStorage(storage);
  hydrateFromStorage(targetStorage, Boolean(storage));

  const remembered = memoryCache.get(base);
  if (!remembered) return fallbackHref;

  const qIdx = fallbackHref.indexOf("?");
  if (qIdx === -1) return remembered;

  const fallbackParams = new URLSearchParams(fallbackHref.slice(qIdx + 1));
  const theme = fallbackParams.get(THEME_PARAM);
  const sidebar = fallbackParams.get(SIDEBAR_PARAM);

  if (!isThemeParam(theme) && sidebar !== "collapsed") {
    return remembered;
  }

  const rIdx = remembered.indexOf("?");
  const rParams = new URLSearchParams(
    rIdx === -1 ? "" : remembered.slice(rIdx + 1),
  );
  let changed = false;
  if (isThemeParam(theme) && !rParams.has(THEME_PARAM)) {
    rParams.set(THEME_PARAM, theme);
    changed = true;
  }
  if (sidebar === "collapsed" && !rParams.has(SIDEBAR_PARAM)) {
    rParams.set(SIDEBAR_PARAM, "collapsed");
    changed = true;
  }
  if (!changed) return remembered;
  const qs = rParams.toString();
  return `${base}${qs ? `?${qs}` : ""}`;
}

export function subscribeRouteMemory(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearRouteMemory(storage?: Storage): void {
  memoryCache.clear();
  hydratedFromStorage = false;
  const targetStorage = resolveStorage(storage);
  if (targetStorage) {
    try {
      targetStorage.removeItem(ROUTE_MEMORY_STORAGE_KEY);
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }
  notifyListeners();
}
