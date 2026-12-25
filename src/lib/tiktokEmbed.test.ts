import { describe, expect, it, vi } from "vitest";
import {
  buildTikTokPlayerUrl,
  extractTikTokMediaFromUrl,
  resolveTikTokMediaServer,
  sanitizeTikTokFetchUrl,
} from "./tiktokEmbed";

describe("sanitizeTikTokFetchUrl", () => {
  it("preserves clean vt.tiktok.com short links", () => {
    expect(sanitizeTikTokFetchUrl("https://vt.tiktok.com/ZSteYeEtx/")).toBe(
      "https://vt.tiktok.com/ZSteYeEtx/",
    );
  });

  it("strips copied chat text appended after vt.tiktok.com short code (percent-encoded and raw)", () => {
    expect(
      sanitizeTikTokFetchUrl(
        "https://vt.tiktok.com/ZStJG4D8j/%20Ciputat%20%F0%9F%99%8F%F0%9F%8F%BB",
      ),
    ).toBe("https://vt.tiktok.com/ZStJG4D8j/");

    expect(
      sanitizeTikTokFetchUrl("https://vt.tiktok.com/ZStJG4D8j/ Ciputat"),
    ).toBe("https://vt.tiktok.com/ZStJG4D8j/");
  });

  it("handles vm.tiktok.com and www.tiktok.com/t/ short links", () => {
    expect(sanitizeTikTokFetchUrl("https://vm.tiktok.com/ZM123AbC/")).toBe(
      "https://vm.tiktok.com/ZM123AbC/",
    );
    expect(sanitizeTikTokFetchUrl("https://www.tiktok.com/t/ZT999xyz/")).toBe(
      "https://www.tiktok.com/t/ZT999xyz/",
    );
  });

  it("upgrades http to https and strips fragments", () => {
    expect(
      sanitizeTikTokFetchUrl("http://vt.tiktok.com/ZSteYeEtx/#section"),
    ).toBe("https://vt.tiktok.com/ZSteYeEtx/");
  });

  it("rejects non-TikTok hosts, credentials, and non-443 ports", () => {
    expect(sanitizeTikTokFetchUrl("https://evil.com/vt.tiktok.com/abc")).toBeNull();
    expect(sanitizeTikTokFetchUrl("https://127.0.0.1/video/123")).toBeNull();
    expect(
      sanitizeTikTokFetchUrl("https://user:pass@www.tiktok.com/@a/video/123"),
    ).toBeNull();
    expect(
      sanitizeTikTokFetchUrl("https://www.tiktok.com:8443/@a/video/123"),
    ).toBeNull();
    expect(sanitizeTikTokFetchUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("extractTikTokMediaFromUrl", () => {
  it("extracts video id and mediaType from standard /video/ URLs", () => {
    expect(
      extractTikTokMediaFromUrl(
        "https://www.tiktok.com/@user/video/7723238184062127378?_r=1",
      ),
    ).toEqual({
      videoId: "7723238184062127378",
      mediaType: "video",
    });
  });

  it("extracts photo id and mediaType from /photo/ URLs", () => {
    expect(
      extractTikTokMediaFromUrl(
        "https://www.tiktok.com/@user/photo/7723238184062127378",
      ),
    ).toEqual({
      videoId: "7723238184062127378",
      mediaType: "photo",
    });
  });

  it("extracts video id from legacy m.tiktok.com/v/<id>.html URLs", () => {
    expect(
      extractTikTokMediaFromUrl("https://m.tiktok.com/v/7723238184062127378.html"),
    ).toEqual({
      videoId: "7723238184062127378",
      mediaType: "video",
    });
  });

  it("returns null for short links or non-media URLs", () => {
    expect(
      extractTikTokMediaFromUrl("https://vt.tiktok.com/ZSteYeEtx/"),
    ).toBeNull();
    expect(extractTikTokMediaFromUrl("https://www.tiktok.com/@user")).toBeNull();
    expect(
      extractTikTokMediaFromUrl("https://evil.com/@user/video/7723238184062127378"),
    ).toBeNull();
  });
});

describe("buildTikTokPlayerUrl", () => {
  it("builds official player/v1 URL with expected params and optional autoplay", () => {
    const normal = buildTikTokPlayerUrl("7723238184062127378");
    expect(normal).not.toBeNull();
    const u1 = new URL(normal!);
    expect(u1.origin).toBe("https://www.tiktok.com");
    expect(u1.pathname).toBe("/player/v1/7723238184062127378");
    expect(u1.searchParams.get("music_info")).toBe("1");
    expect(u1.searchParams.get("description")).toBe("1");
    expect(u1.searchParams.get("controls")).toBe("1");
    expect(u1.searchParams.get("rel")).toBe("0");
    expect(u1.searchParams.get("autoplay")).toBeNull();

    const auto = buildTikTokPlayerUrl("7723238184062127378", { autoplay: true });
    const u2 = new URL(auto!);
    expect(u2.searchParams.get("autoplay")).toBe("1");
  });

  it("rejects invalid video IDs", () => {
    expect(buildTikTokPlayerUrl("abc")).toBeNull();
    expect(buildTikTokPlayerUrl("../123")).toBeNull();
    expect(buildTikTokPlayerUrl("")).toBeNull();
  });
});

describe("resolveTikTokMediaServer", () => {
  it("returns full /video/ URLs directly without calling fetch", async () => {
    const fetchMock = vi.fn();
    const res = await resolveTikTokMediaServer(
      "https://www.tiktok.com/@akun/video/7723238184062127378?lang=id",
      fetchMock as unknown as typeof fetch,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res).toEqual({
      videoId: "7723238184062127378",
      mediaType: "video",
      resolvedUrl: "https://www.tiktok.com/@akun/video/7723238184062127378",
    });
  });

  it("resolves vt.tiktok.com 301 redirect to /video/<id> in first hop", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 301,
        headers: {
          location:
            "https://www.tiktok.com/@akun/video/7723238184062127378?_r=1&_t=abc",
        },
      }),
    );

    const res = await resolveTikTokMediaServer(
      "https://vt.tiktok.com/ZSteYeEtx/",
      fetchMock as unknown as typeof fetch,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      videoId: "7723238184062127378",
      mediaType: "video",
      resolvedUrl: "https://www.tiktok.com/@akun/video/7723238184062127378",
    });
  });

  it("resolves redirects to /photo/<id> with mediaType photo", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: {
          location: "https://www.tiktok.com/@akun/photo/7723238184062127378",
        },
      }),
    );

    const res = await resolveTikTokMediaServer(
      "https://vt.tiktok.com/ZPhoto123/",
      fetchMock as unknown as typeof fetch,
    );
    expect(res).toEqual({
      videoId: "7723238184062127378",
      mediaType: "photo",
      resolvedUrl: "https://www.tiktok.com/@akun/photo/7723238184062127378",
    });
  });

  it("blocks redirects to non-TikTok domains (SSRF protection)", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.com/@akun/video/7723238184062127378" },
      }),
    );

    const res = await resolveTikTokMediaServer(
      "https://vt.tiktok.com/ZBadLink/",
      fetchMock as unknown as typeof fetch,
    );
    expect(res).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null safely on network error or timeout", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network timeout");
    });

    const res = await resolveTikTokMediaServer(
      "https://vt.tiktok.com/ZTimeout/",
      fetchMock as unknown as typeof fetch,
    );
    expect(res).toBeNull();
  });
});
