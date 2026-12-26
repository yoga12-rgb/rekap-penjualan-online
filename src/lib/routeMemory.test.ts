import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ROUTE_MEMORY_STORAGE_KEY,
  clearRouteMemory,
  getRememberedHref,
  normalizeRouteBase,
  recordVisitedHref,
  subscribeRouteMemory,
} from "./routeMemory";

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("routeMemory", () => {
  beforeEach(() => {
    clearRouteMemory(createMemoryStorage());
  });

  it("normalizes menu routes and ignores non-menu or print routes", () => {
    expect(normalizeRouteBase("/transactions")).toBe("/transactions");
    expect(normalizeRouteBase("/reports/matrix")).toBe("/reports/matrix");
    expect(normalizeRouteBase("/masters/products")).toBe("/masters/products");
    expect(normalizeRouteBase("/statements")).toBe("/statements");
    expect(normalizeRouteBase("/statements/abc-123/print")).toBeNull();
    expect(normalizeRouteBase("/login")).toBeNull();
    expect(normalizeRouteBase("/")).toBeNull();
  });

  it("remembers canonical URLs across Matrix -> Transactions -> Matrix -> Transactions", () => {
    const storage = createMemoryStorage();

    recordVisitedHref("/reports/matrix", "period=monthly&metric=net&date=2026-12-01", storage);
    recordVisitedHref("/transactions", "from=2026-12-20&to=2026-12-20&merchant=m1", storage);

    expect(getRememberedHref("/reports/matrix", "/reports/matrix", storage)).toBe(
      "/reports/matrix?period=monthly&metric=net&date=2026-12-01",
    );
    expect(getRememberedHref("/transactions", "/transactions", storage)).toBe(
      "/transactions?from=2026-12-20&to=2026-12-20&merchant=m1",
    );
  });

  it("preserves theme/sidebar from fallbackHref when not already present on remembered href", () => {
    const storage = createMemoryStorage();
    recordVisitedHref("/transactions", "from=2026-12-20&to=2026-12-20", storage);

    expect(
      getRememberedHref("/transactions", "/transactions?theme=dark&sidebar=collapsed", storage),
    ).toBe("/transactions?from=2026-12-20&to=2026-12-20&theme=dark&sidebar=collapsed");
  });

  it("does not let /statements/[id]/print overwrite /statements", () => {
    const storage = createMemoryStorage();
    recordVisitedHref("/statements", "tab=list&status=pending_spv", storage);
    recordVisitedHref("/statements/6f865d1b/print", "", storage);

    expect(getRememberedHref("/statements", "/statements", storage)).toBe(
      "/statements?tab=list&status=pending_spv",
    );
  });

  it("notifies subscribers only when stored href actually changes", () => {
    const storage = createMemoryStorage();
    const listener = vi.fn();
    const unsubscribe = subscribeRouteMemory(listener);

    recordVisitedHref("/dashboard", "from=2026-12-01&to=2026-12-07", storage);
    recordVisitedHref("/dashboard", "from=2026-12-01&to=2026-12-07", storage);
    expect(listener).toHaveBeenCalledTimes(1);

    recordVisitedHref("/dashboard", "from=2026-12-02&to=2026-12-08", storage);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    recordVisitedHref("/dashboard", "from=2026-12-03&to=2026-12-09", storage);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("handles corrupt sessionStorage JSON safely and clears state", () => {
    const storage = createMemoryStorage({
      [ROUTE_MEMORY_STORAGE_KEY]: "{broken json",
    });

    expect(getRememberedHref("/transactions", "/transactions", storage)).toBe(
      "/transactions",
    );
    expect(storage.getItem(ROUTE_MEMORY_STORAGE_KEY)).toBeNull();

    recordVisitedHref("/transactions", "from=2026-12-20", storage);
    clearRouteMemory(storage);
    expect(getRememberedHref("/transactions", "/transactions", storage)).toBe(
      "/transactions",
    );
  });
});
