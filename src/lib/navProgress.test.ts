import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PREFETCH_CACHE_ENTRIES,
  POINTER_PREFETCH_TTL_MS,
  isSameDestinationUrl,
  recordPrefetchAttempt,
  resetPointerPrefetchCache,
  shouldPrefetchOnPointerDown,
  shouldStartNavProgress,
  triggerPointerPrefetch,
} from "./navProgress";

describe("navProgress", () => {
  afterEach(() => {
    resetPointerPrefetchCache();
  });

  describe("isSameDestinationUrl", () => {
    const currentUrl = "https://rajaklana.app/dashboard?from=2026-12-01&to=2026-12-07";

    it("returns true for identical pathname and search", () => {
      expect(
        isSameDestinationUrl("/dashboard?from=2026-12-01&to=2026-12-07", currentUrl),
      ).toBe(true);
      expect(isSameDestinationUrl(currentUrl, currentUrl)).toBe(true);
    });

    it("returns true when only the hash differs", () => {
      expect(
        isSameDestinationUrl(
          "/dashboard?from=2026-12-01&to=2026-12-07#summary",
          currentUrl,
        ),
      ).toBe(true);
      expect(isSameDestinationUrl("#section", currentUrl)).toBe(true);
    });

    it("returns false when pathname, query string, or origin differs", () => {
      expect(isSameDestinationUrl("/transactions", currentUrl)).toBe(false);
      expect(
        isSameDestinationUrl("/dashboard?from=2026-12-02&to=2026-12-07", currentUrl),
      ).toBe(false);
      expect(
        isSameDestinationUrl(
          "https://other.example/dashboard?from=2026-12-01&to=2026-12-07",
          currentUrl,
        ),
      ).toBe(false);
    });

    it("returns false for invalid URLs", () => {
      expect(isSameDestinationUrl("http://[::1", currentUrl)).toBe(false);
      expect(isSameDestinationUrl("/dashboard", "not-a-valid-url")).toBe(false);
    });
  });

  describe("shouldStartNavProgress", () => {
    const currentUrl = "https://rajaklana.app/dashboard";

    it("returns true for primary click on different internal routes", () => {
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
        }),
      ).toBe(true);
      expect(
        shouldStartNavProgress({
          href: "/transactions?from=2026-12-01",
          currentUrl,
          button: 0,
          target: "_self",
        }),
      ).toBe(true);
      expect(
        shouldStartNavProgress({
          href: "/dashboard?outlet=123",
          currentUrl,
          button: 0,
          target: null,
        }),
      ).toBe(true);
    });

    it("returns false for prevented, non-primary, or modified clicks", () => {
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          defaultPrevented: true,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          button: 1,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          button: 2,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          metaKey: true,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          ctrlKey: true,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          shiftKey: true,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          altKey: true,
        }),
      ).toBe(false);
    });

    it("returns false for download, _blank, empty, hash, non-http, external, api, and same URL", () => {
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          hasDownload: true,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/transactions",
          currentUrl,
          target: "_blank",
        }),
      ).toBe(false);
      expect(shouldStartNavProgress({ href: "", currentUrl })).toBe(false);
      expect(shouldStartNavProgress({ href: "   ", currentUrl })).toBe(false);
      expect(shouldStartNavProgress({ href: null, currentUrl })).toBe(false);
      expect(shouldStartNavProgress({ href: "#top", currentUrl })).toBe(false);
      expect(
        shouldStartNavProgress({ href: "mailto:admin@rajaklana.app", currentUrl }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({ href: "tel:+628123456789", currentUrl }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({ href: "javascript:void(0)", currentUrl }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "https://google.com/maps",
          currentUrl,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/api/export/dashboard",
          currentUrl,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/dashboard",
          currentUrl,
        }),
      ).toBe(false);
      expect(
        shouldStartNavProgress({
          href: "/dashboard#chart",
          currentUrl,
        }),
      ).toBe(false);
    });
  });

  describe("shouldPrefetchOnPointerDown", () => {
    const currentUrl = "https://rajaklana.app/dashboard";

    it("returns true for touch, pen, and primary mouse button on different internal route", () => {
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "touch",
        }),
      ).toBe(true);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "pen",
        }),
      ).toBe(true);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "mouse",
          button: 0,
        }),
      ).toBe(true);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
        }),
      ).toBe(true);
    });

    it("returns false for non-primary mouse, saveData, external, api, hash, and same destination", () => {
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "mouse",
          button: 1,
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "mouse",
          button: 2,
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/transactions",
          currentUrl,
          pointerType: "touch",
          saveData: true,
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "https://external.example/page",
          currentUrl,
          pointerType: "touch",
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/api/health",
          currentUrl,
          pointerType: "touch",
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "#section",
          currentUrl,
          pointerType: "touch",
        }),
      ).toBe(false);
      expect(
        shouldPrefetchOnPointerDown({
          href: "/dashboard",
          currentUrl,
          pointerType: "touch",
        }),
      ).toBe(false);
    });
  });

  describe("recordPrefetchAttempt", () => {
    it("deduplicates within ttl and allows retry after ttl expires", () => {
      const cache = new Map<string, number>();

      expect(
        recordPrefetchAttempt(cache, "/transactions", 1_000, POINTER_PREFETCH_TTL_MS),
      ).toBe(true);
      expect(
        recordPrefetchAttempt(
          cache,
          "/transactions",
          1_000 + POINTER_PREFETCH_TTL_MS - 1,
          POINTER_PREFETCH_TTL_MS,
        ),
      ).toBe(false);
      expect(
        recordPrefetchAttempt(
          cache,
          "/transactions",
          1_000 + POINTER_PREFETCH_TTL_MS,
          POINTER_PREFETCH_TTL_MS,
        ),
      ).toBe(true);
    });

    it("evicts expired entries first and then oldest entry when cache reaches maxEntries", () => {
      const cache = new Map<string, number>();

      expect(recordPrefetchAttempt(cache, "/a", 100, 500, 3)).toBe(true);
      expect(recordPrefetchAttempt(cache, "/b", 400, 500, 3)).toBe(true);
      expect(recordPrefetchAttempt(cache, "/c", 500, 500, 3)).toBe(true);
      expect(cache.size).toBe(3);

      // At t=650, /a is expired (650 - 100 >= 500), so it should be evicted first
      expect(recordPrefetchAttempt(cache, "/d", 650, 500, 3)).toBe(true);
      expect(cache.size).toBe(3);
      expect(cache.has("/a")).toBe(false);
      expect(cache.has("/b")).toBe(true);
      expect(cache.has("/c")).toBe(true);
      expect(cache.has("/d")).toBe(true);

      // At t=700, none are expired, so oldest (/b) should be evicted
      expect(recordPrefetchAttempt(cache, "/e", 700, 500, 3)).toBe(true);
      expect(cache.size).toBe(3);
      expect(cache.has("/b")).toBe(false);
      expect(cache.has("/c")).toBe(true);
      expect(cache.has("/d")).toBe(true);
      expect(cache.has("/e")).toBe(true);
    });

    it("exposes a sane default max entries constant", () => {
      expect(MAX_PREFETCH_CACHE_ENTRIES).toBe(50);
    });
  });

  describe("triggerPointerPrefetch", () => {
    it("is safe on the server when window is undefined", () => {
      const prefetch = vi.fn();
      expect(
        triggerPointerPrefetch({ prefetch }, "/transactions", {
          pointerType: "touch",
        }),
      ).toBe(false);
      expect(prefetch).not.toHaveBeenCalled();
    });
  });
});
