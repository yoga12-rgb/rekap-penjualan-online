import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const removeMock = vi.fn(async () => ({ error: null }));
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
  createAdminClient: () => ({
    storage: { from: () => ({ remove: removeMock }) },
  }),
}));

const PHOTO_ID = "11111111-1111-4111-8111-111111111111";

describe("/api/inventory/transfer-loss-photos/[photoId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isInvEnabledMock.mockResolvedValue(true);
  });

  it("returns 403 for GET and DELETE when inventory feature flag is off", async () => {
    const { GET, DELETE } = await import("./route");

    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "loc-1",
    });
    isInvEnabledMock.mockResolvedValueOnce(false);
    const getRes = await GET(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(getRes.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();

    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "loc-1",
    });
    isInvEnabledMock.mockResolvedValueOnce(false);
    const delRes = await DELETE(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(delRes.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated for GET and DELETE", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET, DELETE } = await import("./route");
    const getRes = await GET(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(getRes.status).toBe(401);

    getProfileMock.mockResolvedValueOnce(null);
    const delRes = await DELETE(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(delRes.status).toBe(401);
  });

  it("blocks non-owner delete with 403 and lets owner delete cleanly", async () => {
    const deleteEqMock = vi.fn(async () => ({ error: null }));
    createClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: PHOTO_ID,
                storage_path: "tr/proof.webp",
                uploaded_by: "u-owner",
              },
              error: null,
            }),
          }),
        }),
        delete: () => ({ eq: deleteEqMock }),
      }),
    });

    const { DELETE } = await import("./route");

    getProfileMock.mockResolvedValueOnce({
      id: "u-other",
      role: "kasir",
      outlet_id: "loc-1",
    });
    const forbiddenRes = await DELETE(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(forbiddenRes.status).toBe(403);
    expect(removeMock).not.toHaveBeenCalled();

    getProfileMock.mockResolvedValueOnce({
      id: "u-owner",
      role: "kasir",
      outlet_id: "loc-1",
    });
    const okRes = await DELETE(
      new Request(`http://localhost/api/inventory/transfer-loss-photos/${PHOTO_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ photoId: PHOTO_ID }) },
    );
    expect(okRes.status).toBe(200);
    expect(removeMock).toHaveBeenCalledWith(["tr/proof.webp"]);
  });
});
