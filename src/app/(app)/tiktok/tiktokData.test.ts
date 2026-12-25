import { describe, expect, it } from "vitest";
import {
  extractTikTokUsernameFromUrl,
  formatDaysAgoID,
  getTikTokAccountHref,
  getUploadHealthStatus,
  normalizeTikTokTab,
  normalizeTikTokUsername,
  validateAndNormalizeTikTokAccountUrl,
  validateAndNormalizeTikTokUrl,
} from "./tiktokData";

describe("normalizeTikTokTab", () => {
  it("defaults based on user role and restricts recent tab to super_admin", () => {
    expect(normalizeTikTokTab(undefined, "super_admin")).toBe("recent");
    expect(normalizeTikTokTab("recent", "super_admin")).toBe("recent");
    expect(normalizeTikTokTab("monitoring", "super_admin")).toBe("monitoring");
    expect(normalizeTikTokTab("recent", "kasir")).toBe("logs");
    expect(normalizeTikTokTab(undefined, "kasir")).toBe("logs");
    expect(normalizeTikTokTab("invalid", "kasir")).toBe("logs");
    expect(normalizeTikTokTab("manage", "kasir")).toBe("manage");
  });
});

describe("normalizeTikTokUsername", () => {
  it("strips leading @, spaces, and lowercases valid usernames", () => {
    expect(normalizeTikTokUsername("  @@Rajaklana.Solo_01 ")).toBe(
      "rajaklana.solo_01",
    );
  });

  it("returns empty string for invalid or too-short usernames", () => {
    expect(normalizeTikTokUsername("a")).toBe("");
    expect(normalizeTikTokUsername("bad/user")).toBe("");
    expect(normalizeTikTokUsername("")).toBe("");
  });
});

describe("validateAndNormalizeTikTokUrl", () => {
  it("strips tracking query/hash on full TikTok URLs", () => {
    const res = validateAndNormalizeTikTokUrl(
      "https://www.tiktok.com/@rajaklana/video/7445566778899?is_from_webapp=1&sender_device=pc#top",
    );
    expect(res).toEqual({
      url: "https://www.tiktok.com/@rajaklana/video/7445566778899?is_from_webapp=1&sender_device=pc#top",
      normalized: "https://www.tiktok.com/@rajaklana/video/7445566778899",
    });
  });

  it("preserves pathname case for vt.tiktok.com short links and upgrades http/bare links", () => {
    const res = validateAndNormalizeTikTokUrl("vt.tiktok.com/ZSyAbCdEf/");
    expect(res).toEqual({
      url: "https://vt.tiktok.com/ZSyAbCdEf/",
      normalized: "https://vt.tiktok.com/ZSyAbCdEf",
    });
  });

  it("rejects non-TikTok URLs and root paths", () => {
    expect("error" in validateAndNormalizeTikTokUrl("https://instagram.com/p/123")).toBe(true);
    expect("error" in validateAndNormalizeTikTokUrl("https://www.tiktok.com/")).toBe(true);
    expect("error" in validateAndNormalizeTikTokUrl("")).toBe(true);
  });
});

describe("getUploadHealthStatus", () => {
  it("classifies active, warning, and stale thresholds", () => {
    expect(getUploadHealthStatus(0)).toBe("active");
    expect(getUploadHealthStatus(2)).toBe("active");
    expect(getUploadHealthStatus(3)).toBe("warning");
    expect(getUploadHealthStatus(5)).toBe("warning");
    expect(getUploadHealthStatus(6)).toBe("stale");
    expect(getUploadHealthStatus(null)).toBe("stale");
  });
});

describe("formatDaysAgoID", () => {
  it("formats WIB day differences consistently", () => {
    expect(formatDaysAgoID(null)).toBe("Belum pernah");
    expect(formatDaysAgoID(0)).toBe("Hari ini");
    expect(formatDaysAgoID(1)).toBe("Kemarin");
    expect(formatDaysAgoID(4)).toBe("4 hari lalu");
  });
});

describe("TikTok account URL helpers", () => {
  it("falls back to canonical @username URL when account_url is blank", () => {
    expect(validateAndNormalizeTikTokAccountUrl("   ", "rajaklana.solo")).toEqual({
      url: "https://www.tiktok.com/@rajaklana.solo",
    });
  });

  it("normalizes full profile URLs and preserves vt.tiktok.com short links", () => {
    expect(
      validateAndNormalizeTikTokAccountUrl(
        "https://www.tiktok.com/@rajaklana.solo?is_from_webapp=1",
        "rajaklana.solo",
      ),
    ).toEqual({ url: "https://www.tiktok.com/@rajaklana.solo" });

    expect(
      validateAndNormalizeTikTokAccountUrl("vt.tiktok.com/ZSyAbCdEf/", "rajaklana"),
    ).toEqual({ url: "https://vt.tiktok.com/ZSyAbCdEf" });
  });

  it("rejects non-TikTok URLs for account links", () => {
    expect(
      "error" in validateAndNormalizeTikTokAccountUrl("https://instagram.com/abc", "abc"),
    ).toBe(true);
  });

  it("returns saved accountUrl or falls back to username URL in getTikTokAccountHref", () => {
    expect(getTikTokAccountHref("rajaklana", "https://vt.tiktok.com/ZSyAbCd")).toBe(
      "https://vt.tiktok.com/ZSyAbCd",
    );
    expect(getTikTokAccountHref("rajaklana", null)).toBe(
      "https://www.tiktok.com/@rajaklana",
    );
  });

  it("extracts username from TikTok profile URLs", () => {
    expect(
      extractTikTokUsernameFromUrl("https://www.tiktok.com/@Rajaklana.Solo?lang=id"),
    ).toBe("rajaklana.solo");
    expect(extractTikTokUsernameFromUrl("https://vt.tiktok.com/ZSyAbCd")).toBe("");
  });
});
