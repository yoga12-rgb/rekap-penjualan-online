import { describe, expect, it } from "vitest";
import {
  EMPTY_TIKTOK_MONITORING,
  extractTikTokUsernameFromUrl,
  filterTikTokAccounts,
  filterTikTokEditors,
  formatDaysAgoID,
  formatTikTokAccountLinkLabel,
  getTikTokAccountHref,
  getTikTokMonitoringTabCounts,
  getUploadHealthStatus,
  normalizeTikTokManageSubTab,
  normalizeTikTokMonitoringSubTab,
  normalizeTikTokTab,
  normalizeTikTokUsername,
  resolveTikTokKpiAction,
  validateAndNormalizeTikTokAccountUrl,
  validateAndNormalizeTikTokUrl,
} from "./tiktokData";

describe("normalizeTikTokTab", () => {
  it("defaults to recent for all roles and preserves valid tab names", () => {
    expect(normalizeTikTokTab(undefined)).toBe("recent");
    expect(normalizeTikTokTab("recent")).toBe("recent");
    expect(normalizeTikTokTab("monitoring")).toBe("monitoring");
    expect(normalizeTikTokTab("logs")).toBe("logs");
    expect(normalizeTikTokTab("manage")).toBe("manage");
    expect(normalizeTikTokTab("invalid")).toBe("recent");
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

describe("normalizeTikTokMonitoringSubTab", () => {
  it("defaults to radar for missing or invalid values and preserves valid sub-tabs", () => {
    expect(normalizeTikTokMonitoringSubTab(undefined)).toBe("radar");
    expect(normalizeTikTokMonitoringSubTab(null)).toBe("radar");
    expect(normalizeTikTokMonitoringSubTab("unknown")).toBe("radar");
    expect(normalizeTikTokMonitoringSubTab("radar")).toBe("radar");
    expect(normalizeTikTokMonitoringSubTab("zero_content")).toBe("zero_content");
    expect(normalizeTikTokMonitoringSubTab("editor_leaderboard")).toBe("editor_leaderboard");
    expect(normalizeTikTokMonitoringSubTab("outlet_leaderboard")).toBe("outlet_leaderboard");
  });
});

describe("getTikTokMonitoringTabCounts", () => {
  it("counts sub-tab badges and radar alert metrics from monitoring payload", () => {
    const counts = getTikTokMonitoringTabCounts({
      ...EMPTY_TIKTOK_MONITORING,
      summary: {
        ...EMPTY_TIKTOK_MONITORING.summary,
        staleOutlets: 2,
        warningOutlets: 1,
      },
      outletRadar: [
        {
          outletId: "o1",
          outletName: "Sawangan",
          accountCount: 1,
          uploadsInPeriod: 0,
          lastUploadedAt: null,
          lastUploadDate: null,
          daysSinceLastUpload: null,
          status: "stale",
          lastEditorName: null,
          lastAccountUsername: null,
          lastVideoUrl: null,
          accounts: [],
        },
        {
          outletId: "o2",
          outletName: "Dago",
          accountCount: 1,
          uploadsInPeriod: 1,
          lastUploadedAt: null,
          lastUploadDate: null,
          daysSinceLastUpload: 4,
          status: "warning",
          lastEditorName: null,
          lastAccountUsername: null,
          lastVideoUrl: null,
          accounts: [],
        },
      ],
      zeroContentEditors: [
        {
          editorId: "e1",
          editorName: "Budi",
          outletId: "o1",
          outletName: "Sawangan",
          lastUploadedAt: null,
          lastUploadDate: null,
          daysSinceLastUpload: null,
        },
      ],
      editorLeaderboard: [
        {
          editorId: "e2",
          editorName: "Siti",
          outletId: "o2",
          outletName: "Dago",
          isActive: true,
          uploadsInPeriod: 5,
          activeDays: 3,
          accountsContributed: 1,
          lastUploadedAt: null,
          lastUploadDate: null,
        },
      ],
      outletLeaderboard: [
        {
          outletId: "o1",
          outletName: "Sawangan",
          accountCount: 1,
          totalActiveEditors: 2,
          activeEditorsInPeriod: 0,
          uploadsInPeriod: 0,
          activeDays: 0,
          lastUploadedAt: null,
          daysSinceLastUpload: null,
          status: "stale",
        },
        {
          outletId: "o2",
          outletName: "Dago",
          accountCount: 1,
          totalActiveEditors: 2,
          activeEditorsInPeriod: 1,
          uploadsInPeriod: 5,
          activeDays: 3,
          lastUploadedAt: null,
          daysSinceLastUpload: 0,
          status: "active",
        },
        {
          outletId: "o3",
          outletName: "Ciputat",
          accountCount: 1,
          totalActiveEditors: 1,
          activeEditorsInPeriod: 1,
          uploadsInPeriod: 2,
          activeDays: 2,
          lastUploadedAt: null,
          daysSinceLastUpload: 1,
          status: "active",
        },
      ],
    });

    expect(counts).toEqual({
      radarTotal: 2,
      radarStale: 2,
      radarAttention: 3,
      zeroContent: 1,
      editorLeaderboard: 1,
      outletLeaderboard: 3,
    });
  });
});

describe("resolveTikTokKpiAction", () => {
  it("maps total_uploads, active_outlets, and zero_content to their sub-tabs", () => {
    const summary = EMPTY_TIKTOK_MONITORING.summary;
    expect(resolveTikTokKpiAction("total_uploads", summary)).toEqual({
      subTab: "editor_leaderboard",
    });
    expect(resolveTikTokKpiAction("active_outlets", summary)).toEqual({
      subTab: "outlet_leaderboard",
    });
    expect(resolveTikTokKpiAction("zero_content", summary)).toEqual({
      subTab: "zero_content",
    });
  });

  it("picks the most urgent non-empty radar filter for attention_accounts", () => {
    expect(
      resolveTikTokKpiAction("attention_accounts", {
        ...EMPTY_TIKTOK_MONITORING.summary,
        staleOutlets: 2,
        warningOutlets: 1,
      }),
    ).toEqual({ subTab: "radar", radarStatus: "stale" });

    expect(
      resolveTikTokKpiAction("attention_accounts", {
        ...EMPTY_TIKTOK_MONITORING.summary,
        staleOutlets: 0,
        warningOutlets: 2,
      }),
    ).toEqual({ subTab: "radar", radarStatus: "warning" });

    expect(
      resolveTikTokKpiAction("attention_accounts", {
        ...EMPTY_TIKTOK_MONITORING.summary,
        staleOutlets: 0,
        warningOutlets: 0,
        staleAccounts: 1,
      }),
    ).toEqual({ subTab: "radar", radarStatus: "all" });
  });
});

describe("normalizeTikTokManageSubTab", () => {
  it("defaults to accounts for missing or invalid values and preserves valid sub-tabs", () => {
    expect(normalizeTikTokManageSubTab(undefined)).toBe("accounts");
    expect(normalizeTikTokManageSubTab(null)).toBe("accounts");
    expect(normalizeTikTokManageSubTab("invalid")).toBe("accounts");
    expect(normalizeTikTokManageSubTab("accounts")).toBe("accounts");
    expect(normalizeTikTokManageSubTab("editors")).toBe("editors");
  });
});

describe("filterTikTokAccounts", () => {
  const sampleAccounts = [
    {
      id: "a1",
      outlet_id: "o1",
      username: "rajaklana.dago",
      display_name: "Akun Utama Dago",
      account_url: null,
      is_active: true,
      created_at: "2026-12-01T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "a2",
      outlet_id: "o1",
      username: "promo.malam",
      display_name: "Promo Spesial",
      account_url: "https://vt.tiktok.com/ZSyAbCd/",
      is_active: false,
      created_at: "2026-12-02T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "a3",
      outlet_id: "o2",
      username: "rajaklana.sawangan",
      display_name: null,
      account_url: null,
      is_active: true,
      created_at: "2026-12-03T00:00:00Z",
      outlets: { name: "Sawangan" },
    },
  ];

  it("filters by outletId, active/inactive status, and case-insensitive query across username, display_name, and outlet", () => {
    expect(
      filterTikTokAccounts(sampleAccounts, {
        outletId: "o1",
        status: "all",
        query: "",
      }).map((a) => a.id),
    ).toEqual(["a1", "a2"]);

    expect(
      filterTikTokAccounts(sampleAccounts, {
        outletId: "",
        status: "active",
        query: "",
      }).map((a) => a.id),
    ).toEqual(["a1", "a3"]);

    expect(
      filterTikTokAccounts(sampleAccounts, {
        outletId: "",
        status: "inactive",
        query: "spesial",
      }).map((a) => a.id),
    ).toEqual(["a2"]);

    expect(
      filterTikTokAccounts(sampleAccounts, {
        outletId: "",
        status: "all",
        query: "SAWANGAN",
      }).map((a) => a.id),
    ).toEqual(["a3"]);
  });
});

describe("filterTikTokEditors", () => {
  const sampleEditors = [
    {
      id: "e1",
      outlet_id: "o1",
      name: "Rina Sari",
      profile_id: "p1",
      is_active: true,
      created_at: "2026-12-01T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "e2",
      outlet_id: "o1",
      name: "Bagus Pratama",
      profile_id: null,
      is_active: false,
      created_at: "2026-12-02T00:00:00Z",
      outlets: { name: "Dago" },
    },
    {
      id: "e3",
      outlet_id: "o2",
      name: "Dewi Lestari",
      profile_id: null,
      is_active: true,
      created_at: "2026-12-03T00:00:00Z",
      outlets: { name: "Sawangan" },
    },
  ];

  it("filters by outletId, active/inactive status, and case-insensitive query across name and outlet", () => {
    expect(
      filterTikTokEditors(sampleEditors, {
        outletId: "o1",
        status: "all",
        query: "",
      }).map((e) => e.id),
    ).toEqual(["e1", "e2"]);

    expect(
      filterTikTokEditors(sampleEditors, {
        outletId: "",
        status: "active",
        query: "rina",
      }).map((e) => e.id),
    ).toEqual(["e1"]);

    expect(
      filterTikTokEditors(sampleEditors, {
        outletId: "",
        status: "inactive",
        query: "dago",
      }).map((e) => e.id),
    ).toEqual(["e2"]);
  });
});

describe("formatTikTokAccountLinkLabel", () => {
  it("returns null for empty or canonical @username URLs (case-insensitive, ignoring trailing slash)", () => {
    expect(formatTikTokAccountLinkLabel("rajaklana.solo", null)).toBeNull();
    expect(formatTikTokAccountLinkLabel("rajaklana.solo", "   ")).toBeNull();
    expect(
      formatTikTokAccountLinkLabel(
        "rajaklana.solo",
        "https://www.tiktok.com/@Rajaklana.Solo/",
      ),
    ).toBeNull();
  });

  it("returns compact hostname + pathname for shortlinks or custom TikTok URLs", () => {
    expect(
      formatTikTokAccountLinkLabel("rajaklana", "https://vt.tiktok.com/ZSyAbCd/"),
    ).toBe("vt.tiktok.com/ZSyAbCd");
    expect(
      formatTikTokAccountLinkLabel(
        "rajaklana",
        "https://www.tiktok.com/@brand.official?lang=id",
      ),
    ).toBe("www.tiktok.com/@brand.official");
  });
});
