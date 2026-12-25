export type GoogleReviewSnapshot = {
  reviewer_name: string | null;
  rating: number | null;
  comment: string | null;
  place_name: string | null;
  resolved_url: string | null;
  fetched_at: string | null;
  source: "auto" | "hybrid" | "manual";
};

export const MAX_GOOGLE_REVIEW_URL_LENGTH = 1000;
export const MAX_GOOGLE_REVIEW_COMMENT_LENGTH = 2000;
export const MAX_GOOGLE_REVIEW_NAME_LENGTH = 120;
export const MAX_GOOGLE_REVIEW_PLACE_LENGTH = 160;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECT_HOPS = 5;

const VOLATILE_QUERY_PARAMS = new Set([
  "g_st",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "hl",
  "gl",
  "entry",
  "coh",
  "g_ep",
  "skid",
  "sa",
  "ved",
  "source",
]);

const SHORT_GOOGLE_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "share.google",
  "g.co",
]);

const GOOGLE_MAPS_HOST_RE = /^maps\.google\.[a-z.]{2,}$/i;
const GOOGLE_MAIN_HOST_RE = /^(?:www\.)?google\.[a-z.]{2,}$/i;

export function isGoogleReviewCategoryName(name: string | null | undefined): boolean {
  const clean = (name ?? "").trim().toLowerCase();
  if (!clean) return false;
  return clean.includes("google review") || clean.includes("ulasan google");
}

function parseSafeHttpsUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_GOOGLE_REVIEW_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  return url;
}

export function isShortGoogleReviewUrl(raw: string): boolean {
  const url = parseSafeHttpsUrl(raw);
  if (!url) return false;
  return SHORT_GOOGLE_HOSTS.has(url.hostname.toLowerCase());
}

export function isAllowedGoogleReviewUrl(raw: string): boolean {
  const url = parseSafeHttpsUrl(raw);
  if (!url) return false;

  const host = url.hostname.toLowerCase();
  const path = url.pathname || "/";

  if (host === "maps.app.goo.gl") {
    return path.length > 1;
  }
  if (host === "goo.gl") {
    return path.startsWith("/maps/") && path.length > "/maps/".length;
  }
  if (host === "share.google") {
    return path.length > 1;
  }
  if (host === "g.co") {
    return (
      (path.startsWith("/kgs/") && path.length > "/kgs/".length) ||
      (path.startsWith("/maps/") && path.length > "/maps/".length)
    );
  }
  if (GOOGLE_MAPS_HOST_RE.test(host)) {
    return path.startsWith("/maps") || url.searchParams.has("cid") || url.searchParams.has("q");
  }
  if (GOOGLE_MAIN_HOST_RE.test(host)) {
    return path.startsWith("/maps");
  }
  return false;
}

export function validateGoogleReviewUrl(
  raw: string | null | undefined,
): { valid: true; value: string } | { valid: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { valid: false, error: "Link Google Review wajib diisi" };
  }
  if (trimmed.length > MAX_GOOGLE_REVIEW_URL_LENGTH) {
    return {
      valid: false,
      error: `Link Google Review maksimal ${MAX_GOOGLE_REVIEW_URL_LENGTH} karakter`,
    };
  }
  if (!isAllowedGoogleReviewUrl(trimmed)) {
    return {
      valid: false,
      error:
        "Gunakan link ulasan Google Maps yang valid (HTTPS, mis. maps.app.goo.gl, google.com/maps, atau share.google)",
    };
  }
  return { valid: true, value: trimmed };
}

export function extractContinueUrlFromConsent(rawUrl: string): string | null {
  const url = parseSafeHttpsUrl(rawUrl);
  if (!url) return null;
  if (!/^consent\.google\.[a-z.]{2,}$/i.test(url.hostname)) return null;
  const target = url.searchParams.get("continue");
  if (!target) return null;
  return isAllowedGoogleReviewUrl(target) ? target : null;
}

function extractCanonicalReviewToken(rawUrl: string): string | null {
  let decoded = rawUrl;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    decoded = rawUrl;
  }
  // Format ulasan Google Maps umumnya membawa token seperti ChZDSUhN... atau Ci9D... setelah !1s
  const match = /!1s((?:Ch[a-zA-Z0-9_-]{8,}|Ci[a-zA-Z0-9_-]{8,}))(?:!|&|\?|$)/.exec(
    decoded,
  );
  if (match?.[1]) return match[1];
  const paramMatch = /[?&]review_id=([a-zA-Z0-9_-]{8,})(?:&|$)/.exec(decoded);
  if (paramMatch?.[1]) return paramMatch[1];
  return null;
}

function normalizeSingleUrl(raw: string): string {
  const url = parseSafeHttpsUrl(raw);
  if (!url) return raw.trim();

  const token = extractCanonicalReviewToken(url.toString());
  if (token) return `gmap-review:${token}`;

  const host = url.hostname.toLowerCase();
  const normalizedPath = url.pathname.replace(/\/+$/, "") || "/";

  const keptParams = Array.from(url.searchParams.entries())
    .filter(([key]) => !VOLATILE_QUERY_PARAMS.has(key.toLowerCase()))
    .sort(([a, av], [b, bv]) => (a === b ? av.localeCompare(bv) : a.localeCompare(b)));

  const search = new URLSearchParams(keptParams).toString();
  return `https://${host}${normalizedPath}${search ? `?${search}` : ""}`;
}

export function normalizeGoogleReviewUrl(
  originalUrl: string,
  resolvedUrl?: string | null,
): string {
  if (resolvedUrl) {
    const trimmedResolved = resolvedUrl.trim();
    if (
      trimmedResolved &&
      !/^https:\/\/consent\.google\./i.test(trimmedResolved) &&
      isAllowedGoogleReviewUrl(trimmedResolved)
    ) {
      return normalizeSingleUrl(trimmedResolved);
    }
  }
  return normalizeSingleUrl(originalUrl);
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function extractMetaContent(html: string, keys: string[]): string | null {
  const keySet = new Set(keys.map((k) => k.toLowerCase()));
  const metaTagRe = /<meta\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = metaTagRe.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = /(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const contentMatch = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const key = (nameMatch?.[1] ?? nameMatch?.[2] ?? "").trim().toLowerCase();
    if (!keySet.has(key)) continue;
    const rawContent = contentMatch?.[1] ?? contentMatch?.[2] ?? "";
    const decoded = decodeHtmlEntities(rawContent).replace(/\s+/g, " ").trim();
    if (decoded) return decoded;
  }
  return null;
}

function isGenericMapsBoilerplate(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes("find local businesses, view maps") ||
    lower.includes("get driving directions in google maps") ||
    lower.includes("temukan bisnis lokal") ||
    lower.includes("mencari bisnis lokal") ||
    lower.includes("melihat rute di google maps") ||
    (lower.includes("melihat peta") && lower.includes("google maps")) ||
    lower.includes("lihat peta dan dapatkan petunjuk arah") ||
    lower === "google maps" ||
    lower === "google review" ||
    lower === "ulasan google"
  );
}

function parseTitleInfo(title: string | null): {
  place_name: string | null;
  reviewer_name: string | null;
} {
  if (!title || isGenericMapsBoilerplate(title)) {
    return { place_name: null, reviewer_name: null };
  }
  // English: "Google review of <Place> by <Reviewer>"
  const en = /^Google review of\s+(.+?)\s+by\s+(.+?)(?:\s*[-·|]\s*Google Maps)?$/i.exec(
    title,
  );
  if (en) {
    return {
      place_name: en[1].trim() || null,
      reviewer_name: en[2].trim() || null,
    };
  }
  // Indonesian: "Ulasan Google untuk/mengenai/tentang <Place> oleh <Reviewer>"
  const id =
    /^Ulasan Google (?:untuk|mengenai|tentang)\s+(.+?)\s+oleh\s+(.+?)(?:\s*[-·|]\s*Google Maps)?$/i.exec(
      title,
    );
  if (id) {
    return {
      place_name: id[1].trim() || null,
      reviewer_name: id[2].trim() || null,
    };
  }
  // Indonesian place-only: "Ulasan Google untuk/mengenai/tentang <Place>"
  const idPlaceOnly =
    /^Ulasan Google (?:untuk|mengenai|tentang)\s+(.+?)(?:\s*[-·|]\s*Google Maps)?$/i.exec(
      title,
    );
  if (idPlaceOnly) {
    return {
      place_name: idPlaceOnly[1].trim() || null,
      reviewer_name: null,
    };
  }
  // Generic fallback: "<Reviewer> review of <Place>"
  const cleaned = title.replace(/\s*[-·|]\s*Google Maps$/i, "").trim();
  return {
    place_name: cleaned || null,
    reviewer_name: null,
  };
}

function parseRatingAndComment(description: string | null): {
  rating: number | null;
  comment: string | null;
} {
  if (!description || isGenericMapsBoilerplate(description)) {
    return { rating: null, comment: null };
  }

  let rating: number | null = null;
  let rest = description.trim();

  const filledStars = (rest.match(/★/g) ?? []).length;
  const emptyStars = (rest.match(/☆/g) ?? []).length;
  if (filledStars >= 1 && filledStars <= 5 && filledStars + emptyStars <= 6) {
    rating = filledStars;
    rest = rest.replace(/^[★☆\s·•|\-:]+/, "").trim();
  } else {
    const numRating = /^([1-5])(?:\.0)?\s*(?:\/\s*5|stars?|bintang)\b[\s·•|\-:]*/i.exec(
      rest,
    );
    if (numRating) {
      rating = Number(numRating[1]);
      rest = rest.slice(numRating[0].length).trim();
    }
  }

  rest = rest.replace(/^["“”']+/, "").replace(/["“”']+$/, "").trim();
  if (!rest || isGenericMapsBoilerplate(rest)) {
    return { rating, comment: null };
  }
  return { rating, comment: rest };
}

export function parseGoogleReviewHtmlMetadata(
  html: string,
  resolvedUrl: string | null,
): GoogleReviewSnapshot {
  const ogTitle = extractMetaContent(html, ["og:title", "twitter:title"]);
  const ogDesc = extractMetaContent(html, [
    "og:description",
    "twitter:description",
    "description",
  ]);
  const { place_name, reviewer_name } = parseTitleInfo(ogTitle);
  const { rating, comment } = parseRatingAndComment(ogDesc);

  const hasMeta = Boolean(reviewer_name || rating !== null || comment || place_name);
  return {
    reviewer_name: reviewer_name
      ? reviewer_name.slice(0, MAX_GOOGLE_REVIEW_NAME_LENGTH)
      : null,
    rating,
    comment: comment ? comment.slice(0, MAX_GOOGLE_REVIEW_COMMENT_LENGTH) : null,
    place_name: place_name
      ? place_name.slice(0, MAX_GOOGLE_REVIEW_PLACE_LENGTH)
      : null,
    resolved_url:
      resolvedUrl && isAllowedGoogleReviewUrl(resolvedUrl) ? resolvedUrl : null,
    fetched_at: new Date().toISOString(),
    source: hasMeta ? "auto" : "manual",
  };
}

export function sanitizeGoogleReviewSnapshot(
  raw: Partial<GoogleReviewSnapshot> | null | undefined,
): GoogleReviewSnapshot | null {
  if (!raw || typeof raw !== "object") return null;

  const reviewer =
    typeof raw.reviewer_name === "string"
      ? raw.reviewer_name.trim().slice(0, MAX_GOOGLE_REVIEW_NAME_LENGTH) || null
      : null;
  const place =
    typeof raw.place_name === "string"
      ? raw.place_name.trim().slice(0, MAX_GOOGLE_REVIEW_PLACE_LENGTH) || null
      : null;
  const comment =
    typeof raw.comment === "string"
      ? raw.comment.trim().slice(0, MAX_GOOGLE_REVIEW_COMMENT_LENGTH) || null
      : null;
  const rawRating = raw.rating;
  const rating =
    typeof rawRating === "number" && Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : null;
  const resolvedUrl =
    typeof raw.resolved_url === "string" &&
    raw.resolved_url.length <= MAX_GOOGLE_REVIEW_URL_LENGTH &&
    isAllowedGoogleReviewUrl(raw.resolved_url)
      ? raw.resolved_url.trim()
      : null;
  const fetchedAt =
    typeof raw.fetched_at === "string" && raw.fetched_at.trim()
      ? raw.fetched_at.trim().slice(0, 64)
      : null;
  const source: GoogleReviewSnapshot["source"] =
    raw.source === "auto" || raw.source === "hybrid" || raw.source === "manual"
      ? raw.source
      : "manual";

  if (!reviewer && !place && !comment && rating === null && !resolvedUrl) {
    return null;
  }

  return {
    reviewer_name: reviewer,
    rating,
    comment,
    place_name: place,
    resolved_url: resolvedUrl,
    fetched_at: fetchedAt,
    source,
  };
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let received = 0;
  let result = "";
  try {
    while (received < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      received += value.byteLength;
      result += decoder.decode(value, { stream: true });
      if (received >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    result += decoder.decode();
    return result;
  } finally {
    reader.releaseLock();
  }
}

export async function resolveGoogleReviewUrlServer(
  initialUrl: string,
  options?: { timeoutMs?: number; fetchHtml?: boolean },
): Promise<{ resolvedUrl: string | null; html: string; blocked: boolean }> {
  if (!isAllowedGoogleReviewUrl(initialUrl)) {
    return { resolvedUrl: null, html: "", blocked: true };
  }

  const timeoutMs = options?.timeoutMs ?? 5000;
  const fetchHtml = options?.fetchHtml ?? true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let currentUrl = initialUrl;
  let resolvedUrl: string | null = initialUrl;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location || hop === MAX_REDIRECT_HOPS) {
          return { resolvedUrl, html: "", blocked: true };
        }
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return { resolvedUrl, html: "", blocked: true };
        }
        const consentTarget = extractContinueUrlFromConsent(nextUrl);
        if (consentTarget) {
          currentUrl = consentTarget;
          resolvedUrl = consentTarget;
          continue;
        }
        if (!isAllowedGoogleReviewUrl(nextUrl)) {
          return { resolvedUrl, html: "", blocked: true };
        }
        currentUrl = nextUrl;
        resolvedUrl = nextUrl;
        continue;
      }

      if (!res.ok) {
        return { resolvedUrl, html: "", blocked: true };
      }

      if (!fetchHtml) {
        return { resolvedUrl, html: "", blocked: false };
      }

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (contentType && !contentType.includes("text/html")) {
        return { resolvedUrl, html: "", blocked: true };
      }

      const html = await readLimitedText(res, MAX_HTML_BYTES);
      return { resolvedUrl, html, blocked: false };
    }
    return { resolvedUrl, html: "", blocked: true };
  } catch {
    return { resolvedUrl, html: "", blocked: true };
  } finally {
    clearTimeout(timer);
  }
}
