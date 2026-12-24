import type { SupabaseClient } from "@supabase/supabase-js";

export const JWKS_TTL_MS = 10 * 60 * 1000;
const JWKS_FETCH_TIMEOUT_MS = 5_000;

export type JwksDocument = NonNullable<
  NonNullable<Parameters<SupabaseClient["auth"]["getClaims"]>[1]>["jwks"]
>;

export type ClaimsAuthClient = {
  auth: {
    getClaims: (
      jwt?: string,
      options?: { jwks?: JwksDocument },
    ) => Promise<{
      data: { claims?: Record<string, unknown> | null } | null;
      error: unknown;
    }>;
  };
};

type CachedJwksEntry = {
  jwks: JwksDocument;
  expiresAt: number;
};

let cachedEntry: CachedJwksEntry | null = null;
let inFlightFetch: Promise<JwksDocument | null> | null = null;

function isValidJwksDocument(payload: unknown): payload is JwksDocument {
  if (!payload || typeof payload !== "object") return false;
  const keys = (payload as { keys?: unknown }).keys;
  return Array.isArray(keys) && keys.length > 0;
}

function getJwksEndpointUrl(): string | null {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`;
}

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (
    typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function"
  ) {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

async function fetchJwksFromSupabase(): Promise<JwksDocument | null> {
  const endpoint = getJwksEndpointUrl();
  if (!endpoint) return null;

  try {
    const signal = createTimeoutSignal(JWKS_FETCH_TIMEOUT_MS);
    const response = await fetch(endpoint, {
      cache: "no-store",
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return null;

    const json: unknown = await response.json();
    if (!isValidJwksDocument(json)) return null;

    cachedEntry = {
      jwks: json,
      expiresAt: Date.now() + JWKS_TTL_MS,
    };
    return json;
  } catch {
    return null;
  }
}

export async function getCachedJwks(options?: {
  forceRefresh?: boolean;
}): Promise<JwksDocument | null> {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (!forceRefresh && cachedEntry && Date.now() < cachedEntry.expiresAt) {
    return cachedEntry.jwks;
  }

  if (inFlightFetch) {
    return inFlightFetch;
  }

  inFlightFetch = fetchJwksFromSupabase().finally(() => {
    inFlightFetch = null;
  });
  return inFlightFetch;
}

export function resetJwksCache() {
  cachedEntry = null;
  inFlightFetch = null;
}

function extractUserId(
  data: { claims?: Record<string, unknown> | null } | null,
): string | null {
  const sub = data?.claims?.sub;
  return typeof sub === "string" && sub.length > 0 ? sub : null;
}

export async function getVerifiedUserIdFromClient(
  supabase: ClaimsAuthClient,
): Promise<string | null> {
  const cachedJwks = await getCachedJwks();
  const initialResult = await supabase.auth.getClaims(
    undefined,
    cachedJwks ? { jwks: cachedJwks } : undefined,
  );

  if (!initialResult.error) {
    return extractUserId(initialResult.data);
  }

  if (!cachedJwks) {
    return null;
  }

  // Retry once with a refreshed JWKS in case Supabase rotated its signing key.
  const freshJwks = await getCachedJwks({ forceRefresh: true });
  if (!freshJwks) {
    return null;
  }

  const retryResult = await supabase.auth.getClaims(undefined, {
    jwks: freshJwks,
  });
  if (retryResult.error) {
    return null;
  }

  return extractUserId(retryResult.data);
}
