import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCachedJwks,
  getVerifiedUserIdFromClient,
  JWKS_TTL_MS,
  resetJwksCache,
} from "./jwks";

const TEST_URL = "https://example.supabase.co";
const SAMPLE_JWKS = {
  keys: [
    {
      alg: "ES256" as const,
      crv: "P-256",
      key_ops: ["verify"],
      kid: "kid-1",
      kty: "EC" as const,
      use: "sig" as const,
      x: "abc",
      y: "def",
    },
  ],
};
const ROTATED_JWKS = {
  keys: [
    {
      alg: "ES256" as const,
      crv: "P-256",
      key_ops: ["verify"],
      kid: "kid-2",
      kty: "EC" as const,
      use: "sig" as const,
      x: "ghi",
      y: "jkl",
    },
  ],
};

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

describe("supabase jwks helper", () => {
  const originalEnvUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T15:00:00Z"));
    process.env.NEXT_PUBLIC_SUPABASE_URL = TEST_URL;
    resetJwksCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalEnvUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalEnvUrl;
    }
    resetJwksCache();
  });

  it("caches JWKS in memory across calls within TTL", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(SAMPLE_JWKS));
    vi.stubGlobal("fetch", fetchMock);

    const first = await getCachedJwks();
    const second = await getCachedJwks();

    expect(first).toEqual(SAMPLE_JWKS);
    expect(second).toEqual(SAMPLE_JWKS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${TEST_URL}/auth/v1/.well-known/jwks.json`,
      expect.anything(),
    );
  });

  it("deduplicates concurrent in-flight JWKS fetches", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = getCachedJwks();
    const p2 = getCachedJwks();
    const p3 = getCachedJwks();

    resolveFetch(jsonResponse(SAMPLE_JWKS));
    const results = await Promise.all([p1, p2, p3]);

    expect(results).toEqual([SAMPLE_JWKS, SAMPLE_JWKS, SAMPLE_JWKS]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes JWKS after TTL expiry or when forceRefresh is true", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(SAMPLE_JWKS))
      .mockResolvedValueOnce(jsonResponse(ROTATED_JWKS))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_JWKS));
    vi.stubGlobal("fetch", fetchMock);

    expect(await getCachedJwks()).toEqual(SAMPLE_JWKS);

    vi.advanceTimersByTime(JWKS_TTL_MS + 1);
    expect(await getCachedJwks()).toEqual(ROTATED_JWKS);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect(await getCachedJwks({ forceRefresh: true })).toEqual(SAMPLE_JWKS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns null safely on errors without caching failures", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(jsonResponse({}, false, 503))
      .mockResolvedValueOnce(jsonResponse({ keys: [] }))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_JWKS));
    vi.stubGlobal("fetch", fetchMock);

    expect(await getCachedJwks()).toBeNull();
    expect(await getCachedJwks()).toBeNull();
    expect(await getCachedJwks()).toBeNull();
    expect(await getCachedJwks()).toEqual(SAMPLE_JWKS);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("returns null when NEXT_PUBLIC_SUPABASE_URL is missing", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(await getCachedJwks()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("getVerifiedUserIdFromClient returns claims.sub when valid", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(SAMPLE_JWKS));
    vi.stubGlobal("fetch", fetchMock);
    const getClaims = vi.fn(async () => ({
      data: { claims: { sub: "user-123" } },
      error: null,
    }));

    const userId = await getVerifiedUserIdFromClient({ auth: { getClaims } });

    expect(userId).toBe("user-123");
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(getClaims).toHaveBeenCalledWith(undefined, { jwks: SAMPLE_JWKS });
  });

  it("retries once with forceRefresh on key rotation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(SAMPLE_JWKS))
      .mockResolvedValueOnce(jsonResponse(ROTATED_JWKS));
    vi.stubGlobal("fetch", fetchMock);

    const getClaims = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: new Error("kid not found"),
      })
      .mockResolvedValueOnce({
        data: { claims: { sub: "user-rotated" } },
        error: null,
      });

    const userId = await getVerifiedUserIdFromClient({ auth: { getClaims } });

    expect(userId).toBe("user-rotated");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getClaims).toHaveBeenNthCalledWith(1, undefined, { jwks: SAMPLE_JWKS });
    expect(getClaims).toHaveBeenNthCalledWith(2, undefined, { jwks: ROTATED_JWKS });
  });

  it("returns null when session is missing or JWT remains invalid", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(SAMPLE_JWKS));
    vi.stubGlobal("fetch", fetchMock);

    const missingClaims = vi.fn(async () => ({ data: null, error: null }));
    expect(
      await getVerifiedUserIdFromClient({ auth: { getClaims: missingClaims } }),
    ).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const invalidClaims = vi.fn(async () => ({
      data: null,
      error: new Error("invalid signature"),
    }));
    expect(
      await getVerifiedUserIdFromClient({ auth: { getClaims: invalidClaims } }),
    ).toBeNull();
    expect(invalidClaims).toHaveBeenCalledTimes(2);
  });
});
