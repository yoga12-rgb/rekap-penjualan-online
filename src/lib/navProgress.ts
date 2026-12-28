export const NAV_START_EVENT = "rajaklana:nav-start";
export const POINTER_PREFETCH_TTL_MS = 30_000;
export const MAX_PREFETCH_CACHE_ENTRIES = 50;

export interface NavClickCheckInput {
  href: string | null | undefined;
  currentUrl: string;
  defaultPrevented?: boolean;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: string | null;
  hasDownload?: boolean;
}

export interface PointerPrefetchCheckInput {
  href: string | null | undefined;
  currentUrl: string;
  pointerType?: string;
  button?: number;
  saveData?: boolean;
}

const pointerPrefetchCache = new Map<string, number>();

function resolveInternalUrl(
  href: string | null | undefined,
  currentUrl: string,
): { target: URL; current: URL } | null {
  if (typeof href !== "string") return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  let current: URL;
  let target: URL;
  try {
    current = new URL(currentUrl);
    target = new URL(trimmed, current);
  } catch {
    return null;
  }

  if (target.protocol !== "http:" && target.protocol !== "https:") return null;
  if (target.origin !== current.origin) return null;
  if (target.pathname === "/api" || target.pathname.startsWith("/api/")) {
    return null;
  }

  return { target, current };
}

export function isSameDestinationUrl(
  targetHref: string,
  currentUrl: string,
): boolean {
  let current: URL;
  let target: URL;
  try {
    current = new URL(currentUrl);
    target = new URL(targetHref, current);
  } catch {
    return false;
  }

  return (
    target.origin === current.origin &&
    target.pathname === current.pathname &&
    target.search === current.search
  );
}

export function shouldStartNavProgress(input: NavClickCheckInput): boolean {
  if (input.defaultPrevented) return false;
  if (input.button !== undefined && input.button !== 0) return false;
  if (input.metaKey || input.ctrlKey || input.shiftKey || input.altKey) {
    return false;
  }
  if (input.hasDownload) return false;

  const targetAttr = input.target?.trim().toLowerCase();
  if (targetAttr && targetAttr !== "_self") return false;

  const resolved = resolveInternalUrl(input.href, input.currentUrl);
  if (!resolved) return false;

  return !(
    resolved.target.pathname === resolved.current.pathname &&
    resolved.target.search === resolved.current.search
  );
}

export function shouldPrefetchOnPointerDown(
  input: PointerPrefetchCheckInput,
): boolean {
  if (input.saveData) return false;
  if (
    input.pointerType === "mouse" &&
    input.button !== undefined &&
    input.button !== 0
  ) {
    return false;
  }

  const resolved = resolveInternalUrl(input.href, input.currentUrl);
  if (!resolved) return false;

  return !(
    resolved.target.pathname === resolved.current.pathname &&
    resolved.target.search === resolved.current.search
  );
}

export function recordPrefetchAttempt(
  cache: Map<string, number>,
  href: string,
  now: number,
  ttlMs: number = POINTER_PREFETCH_TTL_MS,
  maxEntries: number = MAX_PREFETCH_CACHE_ENTRIES,
): boolean {
  const previous = cache.get(href);
  if (previous !== undefined && now - previous < ttlMs) {
    return false;
  }

  if (previous !== undefined) {
    cache.delete(href);
  }

  if (cache.size >= maxEntries) {
    for (const [key, ts] of cache.entries()) {
      if (now - ts >= ttlMs) {
        cache.delete(key);
      }
    }
  }

  while (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }

  cache.set(href, now);
  return true;
}

export function triggerPointerPrefetch(
  router: { prefetch: (href: string) => void },
  href: string,
  event?: { pointerType?: string; button?: number },
): boolean {
  if (typeof window === "undefined") return false;

  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;

  const allowed = shouldPrefetchOnPointerDown({
    href,
    currentUrl: window.location.href,
    pointerType: event?.pointerType,
    button: event?.button,
    saveData: Boolean(connection?.saveData),
  });
  if (!allowed) return false;

  if (!recordPrefetchAttempt(pointerPrefetchCache, href, Date.now())) {
    return false;
  }

  try {
    router.prefetch(href);
    return true;
  } catch {
    return false;
  }
}

export function dispatchNavStart(targetHref?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ href?: string }>(NAV_START_EVENT, {
      detail: { href: targetHref },
    }),
  );
}

export function subscribeNavStart(
  listener: (targetHref?: string) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ href?: string }>).detail;
    listener(detail?.href);
  };
  window.addEventListener(NAV_START_EVENT, handler);
  return () => {
    window.removeEventListener(NAV_START_EVENT, handler);
  };
}

export function resetPointerPrefetchCache(): void {
  pointerPrefetchCache.clear();
}
