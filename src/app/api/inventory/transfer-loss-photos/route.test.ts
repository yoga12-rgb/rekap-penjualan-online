import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const isInvEnabledMock = vi.fn(async () => true);

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/inventoryAccess", () => ({
  INVENTORY_LOCKED_ERROR: "Fitur inventaris belum diaktifkan.",
  isInventoryEnabledForProfile: isInvEnabledMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: vi.fn(),
}));

const TR_ID = "11111111-1111-4111-8111-111111111111";
const LOC_ID = "22222222-2222-4222-8222-222222222222";

describe("POST /api/inventory/transfer-loss-photos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isInvEnabledMock.mockResolvedValue(true);
  });

  it("returns 403 for kasir when inventory feature flag is off", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: LOC_ID,
    });
    isInvEnabledMock.mockResolvedValueOnce(false);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/inventory/transfer-loss-photos", {
        method: "POST",
      }),
    );
    expect(res.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/inventory/transfer-loss-photos", {
        method: "POST",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects upload when transfer already has 5 evidence photos", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    createClientMock.mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "inv_transfers") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { from_location_id: LOC_ID, to_location_id: LOC_ID },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: async () => ({ count: 5, error: null }),
          }),
        };
      },
    });

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const fd = new FormData();
    fd.append("transfer_id", TR_ID);
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/inventory/transfer-loss-photos", {
        method: "POST",
        body: fd,
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("Maksimal 5 foto");
  });
});
