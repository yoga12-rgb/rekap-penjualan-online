import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const createClientMock = vi.fn();
const encryptSecretMock = vi.fn((val: string | null | undefined) =>
  val ? `enc:${val}` : null,
);
const revalidatePathMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/secretCrypto", () => ({
  encryptSecret: encryptSecretMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

const OUTLET_1 = "11111111-1111-4111-8111-111111111111";
const OUTLET_2 = "22222222-2222-4222-8222-222222222222";
const MERCHANT_1 = "aaaa1111-1111-4111-8111-111111111111";
const ACCOUNT_1 = "cccc1111-1111-4111-8111-111111111111";

describe("outlet-admin server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireProfileMock.mockResolvedValue({
      id: "user-kasir-1",
      role: "kasir",
      outlet_id: OUTLET_1,
      full_name: "Kasir 1",
    });
  });

  it("saveOutletProfile validates coordinates pair, radius, unsafe URLs, and kasir outlet scope", async () => {
    const { saveOutletProfile } = await import("./actions");

    const halfCoord = await saveOutletProfile({
      outlet_id: OUTLET_1,
      latitude: -7.54595,
      longitude: null,
      geofence_radius_m: 100,
    });
    expect("error" in halfCoord && Boolean(halfCoord.error)).toBe(true);

    const badRadius = await saveOutletProfile({
      outlet_id: OUTLET_1,
      geofence_radius_m: 5,
    });
    expect("error" in badRadius && Boolean(badRadius.error)).toBe(true);

    const unsafeUrl = await saveOutletProfile({
      outlet_id: OUTLET_1,
      google_maps_url: "javascript:alert(1)",
      geofence_radius_m: 100,
    });
    expect("error" in unsafeUrl && Boolean(unsafeUrl.error)).toBe(true);

    const crossOutlet = await saveOutletProfile({
      outlet_id: OUTLET_2,
      address: "Jl. Lain",
      geofence_radius_m: 100,
    });
    expect("error" in crossOutlet && Boolean(crossOutlet.error)).toBe(true);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("saveOutletProfile upserts valid profile and revalidates /outlet-admin", async () => {
    const upsertCalls: Array<{ payload: Record<string, unknown>; options: unknown }> = [];
    createClientMock.mockResolvedValue({
      from: (table: string) => {
        expect(table).toBe("outlet_profiles");
        return {
          upsert: async (payload: Record<string, unknown>, options: unknown) => {
            upsertCalls.push({ payload, options });
            return { error: null };
          },
        };
      },
    });

    const { saveOutletProfile } = await import("./actions");
    const res = await saveOutletProfile({
      outlet_id: OUTLET_1,
      address: "Jl. Gus Dur No. 12",
      city: "Jombang",
      postal_code: "61419",
      google_maps_url: "https://maps.app.goo.gl/abc",
      latitude: -7.54595,
      longitude: 112.23307,
      geofence_radius_m: 150,
      notes: "Sebelah Alfamart",
    });

    expect(res).toEqual({ ok: true });
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0].options).toEqual({ onConflict: "outlet_id" });
    expect(upsertCalls[0].payload).toMatchObject({
      outlet_id: OUTLET_1,
      address: "Jl. Gus Dur No. 12",
      latitude: -7.54595,
      longitude: 112.23307,
      geofence_radius_m: 150,
      updated_by: "user-kasir-1",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/outlet-admin");
  });

  it("saveMerchantAccount encrypts password on create, preserves on blank update, and clears when requested", async () => {
    const insertCalls: Array<Record<string, unknown>> = [];
    const updateCalls: Array<{ payload: Record<string, unknown>; filters: Array<[string, string]> }> = [];

    createClientMock.mockResolvedValue({
      from: (table: string) => {
        expect(table).toBe("outlet_merchant_accounts");
        return {
          insert: async (payload: Record<string, unknown>) => {
            insertCalls.push(payload);
            return { error: null };
          },
          update: (payload: Record<string, unknown>) => {
            const filters: Array<[string, string]> = [];
            const chain = {
              eq: (col: string, val: string) => {
                filters.push([col, val]);
                return chain;
              },
              then: (resolve: (v: { error: null }) => void) => {
                updateCalls.push({ payload, filters });
                return Promise.resolve({ error: null }).then(resolve);
              },
            };
            return chain;
          },
        };
      },
    });

    const { saveMerchantAccount } = await import("./actions");

    // Cross-outlet denied for kasir
    const denied = await saveMerchantAccount({
      outlet_id: OUTLET_2,
      food_merchant_id: MERCHANT_1,
      merchant_store_name: "Toko Lain",
      status: "active",
    });
    expect("error" in denied && Boolean(denied.error)).toBe(true);

    // Create with password
    const created = await saveMerchantAccount({
      outlet_id: OUTLET_1,
      food_merchant_id: MERCHANT_1,
      merchant_store_name: "Rajaklana Jombang",
      account_email: "gf.jombang@rajaklana.id",
      account_password: "Password123!",
      owner_name: "Yoga",
      bank_name: "BCA",
      bank_account_number: "1234567890",
      bank_account_holder: "Yoga",
      status: "active",
    });
    expect(created).toEqual({ ok: true });
    expect(encryptSecretMock).toHaveBeenCalledWith("Password123!");
    expect(insertCalls[0]).toMatchObject({
      outlet_id: OUTLET_1,
      food_merchant_id: MERCHANT_1,
      account_password_encrypted: "enc:Password123!",
      created_by: "user-kasir-1",
    });

    // Update with blank password & clear_password=false -> omit encrypted field
    const updatedKeep = await saveMerchantAccount({
      id: ACCOUNT_1,
      outlet_id: OUTLET_1,
      food_merchant_id: MERCHANT_1,
      merchant_store_name: "Rajaklana Jombang Updated",
      account_password: "",
      clear_password: false,
      status: "active",
    });
    expect(updatedKeep).toEqual({ ok: true });
    expect("account_password_encrypted" in updateCalls[0].payload).toBe(false);
    expect(updateCalls[0].filters).toEqual([
      ["id", ACCOUNT_1],
      ["outlet_id", OUTLET_1],
    ]);

    // Update with clear_password=true -> set encrypted field to null
    const updatedClear = await saveMerchantAccount({
      id: ACCOUNT_1,
      outlet_id: OUTLET_1,
      food_merchant_id: MERCHANT_1,
      merchant_store_name: "Rajaklana Jombang Updated",
      account_password: "",
      clear_password: true,
      status: "active",
    });
    expect(updatedClear).toEqual({ ok: true });
    expect(updateCalls[1].payload.account_password_encrypted).toBeNull();
  });

  it("deleteMerchantAccount enforces kasir outlet filter and revalidates", async () => {
    const deleteFilters: Array<[string, string]> = [];
    createClientMock.mockResolvedValue({
      from: () => ({
        delete: () => {
          const chain = {
            eq: (col: string, val: string) => {
              deleteFilters.push([col, val]);
              return chain;
            },
            then: (resolve: (v: { error: null }) => void) =>
              Promise.resolve({ error: null }).then(resolve),
          };
          return chain;
        },
      }),
    });

    const { deleteMerchantAccount } = await import("./actions");
    const badId = await deleteMerchantAccount("not-uuid");
    expect("error" in badId && Boolean(badId.error)).toBe(true);

    const ok = await deleteMerchantAccount(ACCOUNT_1);
    expect(ok).toEqual({ ok: true });
    expect(deleteFilters).toEqual([
      ["id", ACCOUNT_1],
      ["outlet_id", OUTLET_1],
    ]);
    expect(revalidatePathMock).toHaveBeenCalledWith("/outlet-admin");
  });
});
