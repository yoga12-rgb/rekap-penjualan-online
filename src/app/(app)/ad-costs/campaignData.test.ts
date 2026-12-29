import { describe, expect, it } from "vitest";
import {
  campaignScreenshotUrl,
  filterCampaigns,
  getDaysRemaining,
  getEffectiveCampaignState,
  normalizeAdCostsTab,
  summarizeCampaigns,
  type MerchantCampaign,
} from "./campaignData";

function makeCampaign(
  overrides: Partial<MerchantCampaign> = {},
): MerchantCampaign {
  return {
    id: "c-1",
    outlet_id: "o-1",
    food_merchant_id: "m-1",
    entry_type: "active_campaign",
    title: "Promo Flash Sale Siang",
    promo_category: "flash_sale",
    promo_scheme: "Diskon 30% maks 15rb",
    start_date: "2026-12-25",
    end_date: "2027-01-05",
    offer_deadline: null,
    status: "active",
    notes: "Subsidi platform 50%",
    created_by: "u-1",
    updated_by: null,
    created_at: "2026-12-25T05:00:00Z",
    updated_at: "2026-12-28T05:00:00Z",
    outlets: { name: "Sawangan" },
    food_merchants: { name: "GoFood", color: "#00aa13" },
    merchant_campaign_screenshots: [],
    ...overrides,
  };
}

describe("normalizeAdCostsTab", () => {
  it("defaults to costs and accepts campaigns or offers", () => {
    expect(normalizeAdCostsTab(undefined)).toBe("costs");
    expect(normalizeAdCostsTab(null)).toBe("costs");
    expect(normalizeAdCostsTab("invalid")).toBe("costs");
    expect(normalizeAdCostsTab("costs")).toBe("costs");
    expect(normalizeAdCostsTab("campaigns")).toBe("campaigns");
    expect(normalizeAdCostsTab("offers")).toBe("offers");
  });
});

describe("campaignScreenshotUrl", () => {
  it("encodes photoId into the private proxy route", () => {
    expect(campaignScreenshotUrl("abc-123")).toBe(
      "/api/campaigns/screenshots/abc-123",
    );
    expect(campaignScreenshotUrl("a/b c")).toBe(
      "/api/campaigns/screenshots/a%2Fb%20c",
    );
  });
});

describe("getDaysRemaining", () => {
  it("computes positive, zero, negative, and null day deltas", () => {
    expect(getDaysRemaining("2027-01-01", "2026-12-29")).toBe(3);
    expect(getDaysRemaining("2026-12-29", "2026-12-29")).toBe(0);
    expect(getDaysRemaining("2026-12-27", "2026-12-29")).toBe(-2);
    expect(getDaysRemaining(null, "2026-12-29")).toBeNull();
    expect(getDaysRemaining("", "2026-12-29")).toBeNull();
  });
});

describe("getEffectiveCampaignState", () => {
  const today = "2026-12-29";

  it("marks active campaigns past end_date as expired_auto and within 3 days as ending_soon", () => {
    expect(
      getEffectiveCampaignState(
        makeCampaign({ status: "active", end_date: "2026-12-28" }),
        today,
      ),
    ).toBe("expired_auto");
    expect(
      getEffectiveCampaignState(
        makeCampaign({ status: "active", end_date: "2026-12-29" }),
        today,
      ),
    ).toBe("ending_soon");
    expect(
      getEffectiveCampaignState(
        makeCampaign({ status: "active", end_date: "2027-01-01" }),
        today,
      ),
    ).toBe("ending_soon");
    expect(
      getEffectiveCampaignState(
        makeCampaign({ status: "active", end_date: "2027-01-02" }),
        today,
      ),
    ).toBe("active");
    expect(
      getEffectiveCampaignState(
        makeCampaign({ status: "paused", end_date: "2026-12-20" }),
        today,
      ),
    ).toBe("paused");
  });

  it("marks available platform offers past deadline as expired_auto and within 3 days as ending_soon", () => {
    expect(
      getEffectiveCampaignState(
        makeCampaign({
          entry_type: "platform_offer",
          status: "available",
          offer_deadline: "2026-12-28",
        }),
        today,
      ),
    ).toBe("expired_auto");
    expect(
      getEffectiveCampaignState(
        makeCampaign({
          entry_type: "platform_offer",
          status: "available",
          offer_deadline: "2026-12-31",
        }),
        today,
      ),
    ).toBe("ending_soon");
    expect(
      getEffectiveCampaignState(
        makeCampaign({
          entry_type: "platform_offer",
          status: "available",
          offer_deadline: "2027-01-10",
        }),
        today,
      ),
    ).toBe("available");
    expect(
      getEffectiveCampaignState(
        makeCampaign({
          entry_type: "platform_offer",
          status: "joined",
          offer_deadline: "2026-12-20",
        }),
        today,
      ),
    ).toBe("joined");
  });
});

describe("filterCampaigns & summarizeCampaigns", () => {
  const today = "2026-12-29";
  const items: MerchantCampaign[] = [
    makeCampaign({
      id: "c1",
      outlet_id: "o-1",
      food_merchant_id: "m-go",
      status: "active",
      end_date: "2027-01-10",
      title: "Diskon Makan Siang",
      promo_scheme: "30% maks 15rb",
      outlets: { name: "Sawangan" },
      food_merchants: { name: "GoFood", color: "#00aa13" },
    }),
    makeCampaign({
      id: "c2",
      outlet_id: "o-2",
      food_merchant_id: "m-gr",
      status: "active",
      end_date: "2026-12-30",
      title: "Gratis Ongkir Akhir Tahun",
      promo_scheme: "Subsidi 10rb",
      outlets: { name: "Dago" },
      food_merchants: { name: "GrabFood", color: "#00b14f" },
    }),
    makeCampaign({
      id: "c3",
      outlet_id: "o-1",
      food_merchant_id: "m-go",
      status: "active",
      end_date: "2026-12-27",
      title: "Flash Sale Natal",
      notes: "Perlu dimatikan di aplikasi",
      outlets: { name: "Sawangan" },
      food_merchants: { name: "GoFood", color: "#00aa13" },
    }),
    makeCampaign({
      id: "c4",
      outlet_id: "o-1",
      food_merchant_id: "m-sp",
      status: "ended",
      end_date: "2026-12-20",
      title: "Voucher November",
      outlets: { name: "Sawangan" },
      food_merchants: { name: "ShopeeFood", color: "#ee4d2d" },
    }),
  ];

  it("filters by outlet, merchant, effective status, and search query", () => {
    expect(
      filterCampaigns(
        items,
        { outletId: "o-1", merchantId: "", status: "all", query: "" },
        today,
      ).map((c) => c.id),
    ).toEqual(["c1", "c3", "c4"]);

    expect(
      filterCampaigns(
        items,
        { outletId: "", merchantId: "m-go", status: "expired_auto", query: "" },
        today,
      ).map((c) => c.id),
    ).toEqual(["c3"]);

    expect(
      filterCampaigns(
        items,
        { outletId: "", merchantId: "", status: "ending_soon", query: "" },
        today,
      ).map((c) => c.id),
    ).toEqual(["c2"]);

    expect(
      filterCampaigns(
        items,
        { outletId: "", merchantId: "", status: "all", query: "DIMATIKAN" },
        today,
      ).map((c) => c.id),
    ).toEqual(["c3"]);

    expect(
      filterCampaigns(
        items,
        { outletId: "", merchantId: "", status: "all", query: "grabfood" },
        today,
      ).map((c) => c.id),
    ).toEqual(["c2"]);
  });

  it("summarizes counts accurately for active campaigns", () => {
    expect(summarizeCampaigns(items, "active_campaign", today)).toEqual({
      total: 4,
      activeOrAvailable: 2,
      endingSoon: 1,
      needsUpdate: 1,
      joinedOrEnded: 1,
      coveredOutlets: 2,
    });
  });

  it("summarizes counts accurately for platform offers", () => {
    const offers: MerchantCampaign[] = [
      makeCampaign({
        id: "of1",
        outlet_id: "o-1",
        entry_type: "platform_offer",
        status: "available",
        offer_deadline: "2027-01-10",
      }),
      makeCampaign({
        id: "of2",
        outlet_id: "o-2",
        entry_type: "platform_offer",
        status: "available",
        offer_deadline: "2026-12-30",
      }),
      makeCampaign({
        id: "of3",
        outlet_id: "o-1",
        entry_type: "platform_offer",
        status: "available",
        offer_deadline: "2026-12-27",
      }),
      makeCampaign({
        id: "of4",
        outlet_id: "o-1",
        entry_type: "platform_offer",
        status: "joined",
        offer_deadline: null,
      }),
    ];

    expect(summarizeCampaigns(offers, "platform_offer", today)).toEqual({
      total: 4,
      activeOrAvailable: 2,
      endingSoon: 1,
      needsUpdate: 1,
      joinedOrEnded: 1,
      coveredOutlets: 2,
    });
  });
});
