export type TikTokMediaType = "video" | "photo";

export type ResolvedTikTokMedia = {
  videoId: string;
  mediaType: TikTokMediaType;
  resolvedUrl: string;
};

export const MAX_TIKTOK_URL_LENGTH = 1000;
const MAX_REDIRECT_HOPS = 5;
const RESOLVE_TIMEOUT_MS = 4000;

const VIDEO_ID_RE = /^\d{5,25}$/;
const SHORT_TIKTOK_HOSTS = new Set(["vt.tiktok.com", "vm.tiktok.com"]);
const STANDARD_MEDIA_PATH_RE = /^\/@[^/]+\/(video|photo)\/(\d{5,25})(?:\/|$)/i;
const LEGACY_MEDIA_PATH_RE = /^\/v\/(\d{5,25})(?:\.html)?(?:\/|$)/i;
const SHORT_CODE_PATH_RE = /^\/([A-Za-z0-9_-]+)(?:\/|$)/;
const T_SHORT_PATH_RE = /^\/t\/([A-Za-z0-9_-]+)(?:\/|$)/;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function isAllowedTikTokHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "tiktok.com" || host.endsWith(".tiktok.com");
}

function parseSafeTikTokUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_TIKTOK_URL_LENGTH) return null;

  // Potong spasi mentah yang kadang ikut tersalin dari chat (contoh: ".../ZStJG4D8j/ Ciputat")
  const firstToken = trimmed.split(/\s+/)[0] ?? "";
  if (!firstToken) return null;

  let candidate = firstToken;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    if (/^(www\.|vt\.|vm\.|m\.)?tiktok\.com(\/|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== "443" && parsed.port !== "80") return null;
  if (!isAllowedTikTokHost(parsed.hostname)) return null;

  parsed.protocol = "https:";
  if (parsed.port === "80" || parsed.port === "443") {
    parsed.port = "";
  }
  parsed.hash = "";
  return parsed;
}

export function sanitizeTikTokFetchUrl(raw: string): string | null {
  const parsed = parseSafeTikTokUrl(raw);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  if (SHORT_TIKTOK_HOSTS.has(host)) {
    const match = parsed.pathname.match(SHORT_CODE_PATH_RE);
    if (!match?.[1]) return null;
    return `https://${host}/${match[1]}/`;
  }

  if (host === "www.tiktok.com" || host === "tiktok.com" || host === "m.tiktok.com") {
    const tMatch = parsed.pathname.match(T_SHORT_PATH_RE);
    if (tMatch?.[1]) {
      return `https://${host}/t/${tMatch[1]}/`;
    }
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (!cleanPath || cleanPath === "/") return null;
  return `https://${host}${cleanPath}${parsed.search}`;
}

export function extractTikTokMediaFromUrl(
  raw: string,
): { videoId: string; mediaType: TikTokMediaType } | null {
  const parsed = parseSafeTikTokUrl(raw);
  if (!parsed) return null;

  const stdMatch = parsed.pathname.match(STANDARD_MEDIA_PATH_RE);
  if (stdMatch?.[1] && stdMatch[2]) {
    return {
      videoId: stdMatch[2],
      mediaType: stdMatch[1].toLowerCase() === "photo" ? "photo" : "video",
    };
  }

  const legacyMatch = parsed.pathname.match(LEGACY_MEDIA_PATH_RE);
  if (legacyMatch?.[1]) {
    return {
      videoId: legacyMatch[1],
      mediaType: "video",
    };
  }

  return null;
}

export function buildTikTokPlayerUrl(
  videoId: string | null | undefined,
  options?: { autoplay?: boolean },
): string | null {
  const cleanId = (videoId ?? "").trim();
  if (!VIDEO_ID_RE.test(cleanId)) return null;

  const url = new URL(`https://www.tiktok.com/player/v1/${cleanId}`);
  url.searchParams.set("music_info", "1");
  url.searchParams.set("description", "1");
  url.searchParams.set("controls", "1");
  url.searchParams.set("rel", "0");
  if (options?.autoplay) {
    url.searchParams.set("autoplay", "1");
  }
  return url.toString();
}

function stripQueryAndHash(raw: string): string {
  const parsed = parseSafeTikTokUrl(raw);
  if (!parsed) return raw.trim();
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return `https://${parsed.hostname.toLowerCase()}${cleanPath}`;
}

export async function resolveTikTokMediaServer(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedTikTokMedia | null> {
  const initialSafeUrl = sanitizeTikTokFetchUrl(rawUrl);
  if (!initialSafeUrl) return null;

  const directMedia = extractTikTokMediaFromUrl(initialSafeUrl);
  if (directMedia) {
    return {
      ...directMedia,
      resolvedUrl: stripQueryAndHash(initialSafeUrl),
    };
  }

  let currentUrl = initialSafeUrl;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    let response: Response;
    try {
      response = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
      });
    } catch {
      return null;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return null;

      let nextAbsolute: string;
      try {
        nextAbsolute = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }

      const nextSafeUrl = sanitizeTikTokFetchUrl(nextAbsolute);
      if (!nextSafeUrl) return null;

      const media = extractTikTokMediaFromUrl(nextSafeUrl);
      if (media) {
        return {
          ...media,
          resolvedUrl: stripQueryAndHash(nextSafeUrl),
        };
      }

      currentUrl = nextSafeUrl;
      continue;
    }

    // Jika respons final tidak redirect, cek apakah final URL mengandung media ID
    if (response.url) {
      const media = extractTikTokMediaFromUrl(response.url);
      if (media) {
        return {
          ...media,
          resolvedUrl: stripQueryAndHash(response.url),
        };
      }
    }
    return null;
  }

  return null;
}
