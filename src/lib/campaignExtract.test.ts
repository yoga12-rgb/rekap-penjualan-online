import { describe, expect, it } from "vitest";
import {
  buildCampaignExtractionMessages,
  createSlidingWindowRateLimiter,
  matchMerchantId,
  mergeExtractedCampaignIntoForm,
  normalizeExtractedDate,
  normalizePromoCategory,
  parseCampaignExtractionResponse,
  type MerchantOption,
} from "./campaignExtract";

const MERCHANTS: MerchantOption[] = [
  { id: "m-gofood", name: "GoFood" },
  { id: "m-grabfood", name: "GrabFood" },
  { id: "m-shopeefood", name: "ShopeeFood" },
  { id: "m-tiktok", name: "TikTok Go" },
];

describe("matchMerchantId", () => {
  it("matches merchant names case- and space-insensitively", () => {
    expect(matchMerchantId("GoFood", MERCHANTS)).toBe("m-gofood");
    expect(matchMerchantId("  gofood ", MERCHANTS)).toBe("m-gofood");
    expect(matchMerchantId("Shopee Food", MERCHANTS)).toBe("m-shopeefood");
  });

  it("matches Indonesian merchant app aliases", () => {
    expect(matchMerchantId("GoBiz", MERCHANTS)).toBe("m-gofood");
    expect(matchMerchantId("GrabMerchant", MERCHANTS)).toBe("m-grabfood");
    expect(matchMerchantId("Shopee Partner", MERCHANTS)).toBe("m-shopeefood");
    expect(matchMerchantId("TikTok Shop", MERCHANTS)).toBe("m-tiktok");
    expect(matchMerchantId("TikTok Go", MERCHANTS)).toBe("m-tiktok");
  });

  it("returns null when unmatched or empty", () => {
    expect(matchMerchantId("Aplikasi Tidak Dikenal", MERCHANTS)).toBeNull();
    expect(matchMerchantId("", MERCHANTS)).toBeNull();
    expect(matchMerchantId(null, MERCHANTS)).toBeNull();
    expect(matchMerchantId(undefined, MERCHANTS)).toBeNull();
  });
});

describe("normalizeExtractedDate", () => {
  it("accepts valid YYYY-MM-DD and ISO datetime prefixes", () => {
    expect(normalizeExtractedDate("2026-12-31")).toBe("2026-12-31");
    expect(normalizeExtractedDate("2026-12-31T17:00:00Z")).toBe("2026-12-31");
  });

  it("rejects impossible calendar dates and arbitrary strings", () => {
    expect(normalizeExtractedDate("2026-02-31")).toBeNull();
    expect(normalizeExtractedDate("2026-13-01")).toBeNull();
    expect(normalizeExtractedDate("besok")).toBeNull();
    expect(normalizeExtractedDate("")).toBeNull();
    expect(normalizeExtractedDate(null)).toBeNull();
  });
});

describe("normalizePromoCategory", () => {
  it("accepts canonical enum values and Indonesian labels", () => {
    expect(normalizePromoCategory("discount")).toBe("discount");
    expect(normalizePromoCategory("free_delivery")).toBe("free_delivery");
    expect(normalizePromoCategory("flash_sale")).toBe("flash_sale");
    expect(normalizePromoCategory("voucher")).toBe("voucher");
    expect(normalizePromoCategory("ads")).toBe("ads");
    expect(normalizePromoCategory("other")).toBe("other");

    expect(normalizePromoCategory("Diskon Menu")).toBe("discount");
    expect(normalizePromoCategory("Gratis Ongkir")).toBe("free_delivery");
    expect(normalizePromoCategory("Flash Sale")).toBe("flash_sale");
    expect(normalizePromoCategory("Iklan / Boost")).toBe("ads");
    expect(normalizePromoCategory("Lainnya")).toBe("other");
  });

  it("returns null for unknown values", () => {
    expect(normalizePromoCategory("random_promo")).toBeNull();
    expect(normalizePromoCategory("")).toBeNull();
    expect(normalizePromoCategory(null)).toBeNull();
  });
});

describe("buildCampaignExtractionMessages", () => {
  it("builds OpenAI-compatible multimodal messages with context and data URLs", () => {
    const messages = buildCampaignExtractionMessages({
      entryType: "active_campaign",
      todayWib: "2026-12-29",
      merchants: MERCHANTS,
      images: [
        { mime: "image/jpeg", base64: "abc123" },
        { mime: "image/png", base64: "def456" },
      ],
    });

    expect(messages).toHaveLength(2);
    const [systemMsg, userMsg] = messages;

    expect(systemMsg.role).toBe("system");
    if (systemMsg.role === "system") {
      expect(systemMsg.content).toContain("2026-12-29");
      expect(systemMsg.content).toContain("active_campaign");
      expect(systemMsg.content).toContain("m-gofood");
      expect(systemMsg.content).toContain("GoFood");
      expect(systemMsg.content).toContain("free_delivery");
      expect(systemMsg.content).toContain("flash_sale");
      expect(systemMsg.content.toLowerCase()).toContain("tidak tepercaya");
    }

    expect(userMsg.role).toBe("user");
    expect(Array.isArray(userMsg.content)).toBe(true);
    if (userMsg.role === "user") {
      expect(userMsg.content[0]?.type).toBe("text");
      expect(userMsg.content[1]).toEqual({
        type: "image_url",
        image_url: { url: "data:image/jpeg;base64,abc123" },
      });
      expect(userMsg.content[2]).toEqual({
        type: "image_url",
        image_url: { url: "data:image/png;base64,def456" },
      });
    }
  });
});

describe("parseCampaignExtractionResponse", () => {
  it("parses plain JSON and falls back to alias merchant matching", () => {
    const raw = JSON.stringify({
      merchant_id: "unknown-id",
      merchant_name_detected: "GoBiz",
      title: "Diskon Akhir Tahun 30%",
      promo_category: "Diskon Menu",
      promo_scheme: "Diskon 30% maks 20rb, subsidi platform 50%",
      start_date: "2026-12-25",
      end_date: "2026-12-31",
      offer_deadline: "2026-12-24",
      notes: "Minimal belanja 50rb",
      confidence: "high",
      warning: "",
    });

    const result = parseCampaignExtractionResponse(
      raw,
      "active_campaign",
      MERCHANTS,
    );
    expect("data" in result).toBe(true);
    if ("data" in result) {
      expect(result.data).toEqual({
        merchant_id: "m-gofood",
        merchant_name_detected: "GoBiz",
        title: "Diskon Akhir Tahun 30%",
        promo_category: "discount",
        promo_scheme: "Diskon 30% maks 20rb, subsidi platform 50%",
        start_date: "2026-12-25",
        end_date: "2026-12-31",
        offer_deadline: null,
        notes: "Minimal belanja 50rb",
        confidence: "high",
        warning: null,
      });
    }
  });

  it("parses markdown-fenced JSON for platform_offer and clears active dates", () => {
    const raw = [
      "```json",
      JSON.stringify({
        merchant_id: "m-grabfood",
        merchant_name_detected: "GrabFood",
        title: "Undangan Mega Campaign",
        promo_category: "flash_sale",
        promo_scheme: "Potongan 25%",
        start_date: "2026-12-29",
        end_date: "2027-01-05",
        offer_deadline: "2026-12-30T16:59:00Z",
        notes: "   ",
        confidence: "medium",
        warning: null,
      }),
      "```",
    ].join("\n");

    const result = parseCampaignExtractionResponse(
      raw,
      "platform_offer",
      MERCHANTS,
    );
    expect("data" in result).toBe(true);
    if ("data" in result) {
      expect(result.data.merchant_id).toBe("m-grabfood");
      expect(result.data.start_date).toBeNull();
      expect(result.data.end_date).toBeNull();
      expect(result.data.offer_deadline).toBe("2026-12-30");
      expect(result.data.notes).toBeNull();
      expect(result.data.confidence).toBe("medium");
    }
  });

  it("clears end_date and adds warning when start_date > end_date", () => {
    const raw = JSON.stringify({
      merchant_id: "m-shopeefood",
      title: "Promo Terbalik",
      promo_category: "voucher",
      start_date: "2026-12-31",
      end_date: "2026-12-20",
      confidence: "high",
    });

    const result = parseCampaignExtractionResponse(
      raw,
      "active_campaign",
      MERCHANTS,
    );
    expect("data" in result).toBe(true);
    if ("data" in result) {
      expect(result.data.start_date).toBe("2026-12-31");
      expect(result.data.end_date).toBeNull();
      expect(result.data.warning).toBeTruthy();
    }
  });

  it("truncates overly long fields to schema limits", () => {
    const raw = JSON.stringify({
      title: "A".repeat(220),
      promo_scheme: "B".repeat(360),
      notes: "C".repeat(1200),
      warning: "D".repeat(320),
      confidence: "low",
    });

    const result = parseCampaignExtractionResponse(
      raw,
      "active_campaign",
      MERCHANTS,
    );
    expect("data" in result).toBe(true);
    if ("data" in result) {
      expect(result.data.title).toHaveLength(160);
      expect(result.data.promo_scheme).toHaveLength(300);
      expect(result.data.notes).toHaveLength(1000);
      expect(result.data.warning).toHaveLength(240);
    }
  });

  it("normalizes numeric confidence values from DeepSeek", () => {
    const high = parseCampaignExtractionResponse(
      JSON.stringify({ title: "Promo A", confidence: 0.95 }),
      "active_campaign",
      MERCHANTS,
    );
    const medium = parseCampaignExtractionResponse(
      JSON.stringify({ title: "Promo B", confidence: 0.6 }),
      "active_campaign",
      MERCHANTS,
    );
    const low = parseCampaignExtractionResponse(
      JSON.stringify({ title: "Promo C", confidence: 0.3 }),
      "active_campaign",
      MERCHANTS,
    );

    expect("data" in high && high.data.confidence).toBe("high");
    expect("data" in medium && medium.data.confidence).toBe("medium");
    expect("data" in low && low.data.confidence).toBe("low");
  });

  it("returns clean error on malformed JSON", () => {
    expect(
      parseCampaignExtractionResponse("{broken json", "active_campaign", MERCHANTS),
    ).toHaveProperty("error");
    expect(
      parseCampaignExtractionResponse("[]", "active_campaign", MERCHANTS),
    ).toHaveProperty("error");
    expect(
      parseCampaignExtractionResponse(null, "active_campaign", MERCHANTS),
    ).toHaveProperty("error");
  });
});

describe("mergeExtractedCampaignIntoForm", () => {
  const extracted = {
    merchant_id: "m-gofood",
    merchant_name_detected: "GoFood",
    title: "Flash Sale 40%",
    promo_category: "flash_sale" as const,
    promo_scheme: "Diskon 40% maks 15rb",
    start_date: "2026-12-28",
    end_date: "2027-01-03",
    offer_deadline: null,
    notes: "Berlaku jam 11.00 - 15.00",
    confidence: "high" as const,
    warning: null,
  };

  it("fills all detected fields on a fresh untouched form", () => {
    const result = mergeExtractedCampaignIntoForm({
      current: {
        merchantId: "",
        title: "",
        promoCategory: "discount",
        promoScheme: "",
        startDate: "2026-12-29",
        endDate: "",
        offerDeadline: "",
        notes: "",
      },
      touched: { promoCategory: false, startDate: false },
      extracted,
      entryType: "active_campaign",
      overwriteExisting: false,
    });

    expect(result.next).toEqual({
      merchantId: "m-gofood",
      title: "Flash Sale 40%",
      promoCategory: "flash_sale",
      promoScheme: "Diskon 40% maks 15rb",
      startDate: "2026-12-28",
      endDate: "2027-01-03",
      offerDeadline: "",
      notes: "Berlaku jam 11.00 - 15.00",
    });
    expect(result.skippedLabels).toEqual([]);
    expect(result.filledLabels.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps user-typed title and touched category when overwriteExisting is false", () => {
    const result = mergeExtractedCampaignIntoForm({
      current: {
        merchantId: "",
        title: "Judul Manual Kasir",
        promoCategory: "voucher",
        promoScheme: "",
        startDate: "2026-12-29",
        endDate: "",
        offerDeadline: "",
        notes: "",
      },
      touched: { promoCategory: true, startDate: false },
      extracted,
      entryType: "active_campaign",
      overwriteExisting: false,
    });

    expect(result.next.title).toBe("Judul Manual Kasir");
    expect(result.next.promoCategory).toBe("voucher");
    expect(result.next.merchantId).toBe("m-gofood");
    expect(result.next.promoScheme).toBe("Diskon 40% maks 15rb");
    expect(result.next.startDate).toBe("2026-12-28");
    expect(result.next.endDate).toBe("2027-01-03");
    expect(result.skippedLabels).toContain("Judul");
    expect(result.skippedLabels).toContain("Kategori Promo");
  });

  it("overwrites existing values when overwriteExisting is true", () => {
    const result = mergeExtractedCampaignIntoForm({
      current: {
        merchantId: "m-grabfood",
        title: "Judul Lama",
        promoCategory: "voucher",
        promoScheme: "Skema lama",
        startDate: "2026-12-01",
        endDate: "2026-12-02",
        offerDeadline: "",
        notes: "Catatan lama",
      },
      touched: { promoCategory: true, startDate: true },
      extracted,
      entryType: "active_campaign",
      overwriteExisting: true,
    });

    expect(result.next).toEqual({
      merchantId: "m-gofood",
      title: "Flash Sale 40%",
      promoCategory: "flash_sale",
      promoScheme: "Diskon 40% maks 15rb",
      startDate: "2026-12-28",
      endDate: "2027-01-03",
      offerDeadline: "",
      notes: "Berlaku jam 11.00 - 15.00",
    });
    expect(result.skippedLabels).toEqual([]);
  });
});

describe("buildCampaignExtractionMessages platform_offer hardening", () => {
  it("instructs summarizing promo period inside notes for platform_offer", () => {
    const [systemMsg] = buildCampaignExtractionMessages({
      entryType: "platform_offer",
      todayWib: "2026-12-29",
      merchants: MERCHANTS,
      images: [{ mime: "image/jpeg", base64: "abc123" }],
    });

    expect(systemMsg.role).toBe("system");
    if (systemMsg.role === "system") {
      expect(systemMsg.content).toContain("platform_offer");
      expect(systemMsg.content.toLowerCase()).toContain("notes");
      expect(systemMsg.content.toLowerCase()).toContain("periode");
      expect(systemMsg.content.toLowerCase()).toContain("tidak tepercaya");
    }
  });
});

describe("createSlidingWindowRateLimiter", () => {
  it("allows up to maxRequests, blocks with retryAfterSeconds, recovers after window, and resets", () => {
    const limiter = createSlidingWindowRateLimiter({
      maxRequests: 2,
      windowMs: 60_000,
    });

    expect(limiter.check("u-1", 1_000)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(limiter.check("u-1", 2_000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });

    const blocked = limiter.check("u-1", 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);

    // Other key is independent
    expect(limiter.check("u-2", 3_000).allowed).toBe(true);

    // After window elapses, u-1 is allowed again
    expect(limiter.check("u-1", 61_001).allowed).toBe(true);

    // Reset clears all tracked buckets
    limiter.reset();
    expect(limiter.check("u-1", 61_002).remaining).toBe(1);
  });
});
