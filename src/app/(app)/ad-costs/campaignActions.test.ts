import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

const OUTLET_A = "11111111-1111-4111-8111-111111111111";
const OUTLET_B = "22222222-2222-4222-8222-222222222222";
const MERCHANT_ID = "33333333-3333-4333-8333-333333333333";
const CAMPAIGN_ID = "44444444-4444-4444-8444-444444444444";

describe("campaignActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forces kasir outlet_id to profile.outlet_id when creating a campaign", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_A,
    });
    const singleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: CAMPAIGN_ID }, error: null });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    createClientMock.mockResolvedValueOnce({
      from: vi.fn().mockReturnValue({ insert: insertMock }),
    });

    const { createMerchantCampaign } = await import("./campaignActions");
    const res = await createMerchantCampaign({
      outlet_id: OUTLET_B,
      food_merchant_id: MERCHANT_ID,
      entry_type: "active_campaign",
      title: "Diskon Makan Siang",
      promo_category: "discount",
      promo_scheme: "Diskon 30%",
      start_date: "2026-12-29",
      end_date: "2027-01-05",
      offer_deadline: null,
      status: "active",
      notes: "Subsidi 50%",
    });

    expect(res).toEqual({ ok: true, id: CAMPAIGN_ID });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        outlet_id: OUTLET_A,
        created_by: "u-kasir",
        updated_by: "u-kasir",
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/ad-costs");
  });

  it("rejects reversed start_date and end_date", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    const { createMerchantCampaign } = await import("./campaignActions");
    const res = await createMerchantCampaign({
      outlet_id: OUTLET_A,
      food_merchant_id: MERCHANT_ID,
      entry_type: "active_campaign",
      title: "Promo Salah Tanggal",
      promo_category: "discount",
      promo_scheme: "",
      start_date: "2027-01-10",
      end_date: "2027-01-01",
      offer_deadline: null,
      status: "active",
      notes: "",
    });
    expect("error" in res && res.error).toContain("Tanggal mulai");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects status that does not match entry_type", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    const { createMerchantCampaign } = await import("./campaignActions");
    const res = await createMerchantCampaign({
      outlet_id: OUTLET_A,
      food_merchant_id: MERCHANT_ID,
      entry_type: "platform_offer",
      title: "Penawaran GoBiz",
      promo_category: "voucher",
      promo_scheme: "",
      start_date: null,
      end_date: null,
      offer_deadline: "2027-01-05",
      status: "active",
      notes: "",
    });
    expect("error" in res && Boolean(res.error)).toBe(true);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects invalid UUID on updateMerchantCampaignStatus and deleteMerchantCampaign", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    const { updateMerchantCampaignStatus, deleteMerchantCampaign } =
      await import("./campaignActions");

    const r1 = await updateMerchantCampaignStatus("bad-id", "ended");
    expect("error" in r1 && Boolean(r1.error)).toBe(true);

    const r2 = await deleteMerchantCampaign("bad-id");
    expect("error" in r2 && Boolean(r2.error)).toBe(true);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("syncs screenshot outlet_id when super_admin moves a campaign to another outlet", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });

    const readMaybeSingle = vi.fn().mockResolvedValueOnce({
      data: { id: CAMPAIGN_ID, outlet_id: OUTLET_A, entry_type: "active_campaign" },
      error: null,
    });
    const updateMaybeSingle = vi.fn().mockResolvedValueOnce({
      data: { id: CAMPAIGN_ID },
      error: null,
    });
    const fromMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ maybeSingle: readMaybeSingle }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({ maybeSingle: updateMaybeSingle }),
        }),
      }),
    });
    createClientMock.mockResolvedValueOnce({ from: fromMock });

    const syncEqMock = vi.fn().mockResolvedValueOnce({ error: null });
    const syncUpdateMock = vi.fn().mockReturnValue({ eq: syncEqMock });
    const adminFromMock = vi.fn().mockReturnValue({ update: syncUpdateMock });
    createAdminClientMock.mockReturnValueOnce({ from: adminFromMock });

    const { updateMerchantCampaign } = await import("./campaignActions");
    const res = await updateMerchantCampaign(CAMPAIGN_ID, {
      outlet_id: OUTLET_B,
      food_merchant_id: MERCHANT_ID,
      entry_type: "active_campaign",
      title: "Pindah Outlet",
      promo_category: "discount",
      promo_scheme: null,
      start_date: null,
      end_date: null,
      offer_deadline: null,
      status: "active",
      notes: null,
    });

    expect(res).toEqual({ ok: true });
    expect(adminFromMock).toHaveBeenCalledWith("merchant_campaign_screenshots");
    expect(syncUpdateMock).toHaveBeenCalledWith({ outlet_id: OUTLET_B });
    expect(syncEqMock).toHaveBeenCalledWith("campaign_id", CAMPAIGN_ID);
    expect(revalidatePathMock).toHaveBeenCalledWith("/ad-costs");
  });

  it("rejects updateMerchantCampaign when row is missing or entry_type changes", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });

    createClientMock.mockResolvedValueOnce({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
          }),
        }),
      }),
    });

    const { updateMerchantCampaign } = await import("./campaignActions");
    const baseInput = {
      outlet_id: OUTLET_A,
      food_merchant_id: MERCHANT_ID,
      entry_type: "active_campaign" as const,
      title: "Campaign Uji",
      promo_category: "discount" as const,
      promo_scheme: null,
      start_date: null,
      end_date: null,
      offer_deadline: null,
      status: "active" as const,
      notes: null,
    };

    const missingRes = await updateMerchantCampaign(CAMPAIGN_ID, baseInput);
    expect("error" in missingRes && missingRes.error).toContain("tidak ditemukan");

    createClientMock.mockResolvedValueOnce({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValueOnce({
              data: { id: CAMPAIGN_ID, outlet_id: OUTLET_A, entry_type: "platform_offer" },
              error: null,
            }),
          }),
        }),
      }),
    });

    const typeChangeRes = await updateMerchantCampaign(CAMPAIGN_ID, baseInput);
    expect("error" in typeChangeRes && typeChangeRes.error).toContain("Jenis data");
  });

  it("aborts deleteMerchantCampaign on screenshot query error and rejects 0-row delete", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });

    const deleteSpy = vi.fn();
    createClientMock.mockResolvedValueOnce({
      from: vi.fn((table: string) => {
        if (table === "merchant_campaign_screenshots") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValueOnce({
                data: null,
                error: { message: "gagal baca foto" },
              }),
            }),
          };
        }
        return { delete: deleteSpy };
      }),
    });

    const { deleteMerchantCampaign } = await import("./campaignActions");
    const errRes = await deleteMerchantCampaign(CAMPAIGN_ID);
    expect("error" in errRes && errRes.error).toContain("gagal baca foto");
    expect(deleteSpy).not.toHaveBeenCalled();

    createClientMock.mockResolvedValueOnce({
      from: vi.fn((table: string) => {
        if (table === "merchant_campaign_screenshots") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValueOnce({
                data: [{ storage_path: "o-1/c-1/a.jpg" }],
                error: null,
              }),
            }),
          };
        }
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
              }),
            }),
          }),
        };
      }),
    });

    const notFoundRes = await deleteMerchantCampaign(CAMPAIGN_ID);
    expect("error" in notFoundRes && notFoundRes.error).toContain("tidak ditemukan");
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });
});
