import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const adminFromMock = vi.fn();
const resolveTikTokMediaServerMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(() => ({ from: adminFromMock })),
}));

vi.mock("@/lib/tiktokEmbed", () => ({
  resolveTikTokMediaServer: resolveTikTokMediaServerMock,
}));

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const ID_3 = "33333333-3333-4333-8333-333333333333";

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/tiktok/resolve-embed", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/tiktok/resolve-embed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminFromMock.mockReset();
    resolveTikTokMediaServerMock.mockReset();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(makeRequest({ logIds: [ID_1] }));
    expect(res.status).toBe(401);
    expect(adminFromMock).not.toHaveBeenCalled();
  });

  it("allows authenticated kasir to resolve cached embeds across outlets", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "user-kasir",
      full_name: "Kasir",
      role: "kasir",
      outlet_id: ID_1,
    });

    const selectChain = {
      select: vi.fn(),
      in: vi.fn(async () => ({
        data: [
          {
            id: ID_2,
            video_url: "https://vt.tiktok.com/ZKasirOk/",
            tiktok_video_id: "7723238184062127378",
            tiktok_media_type: "video",
          },
        ],
        error: null,
      })),
    };
    selectChain.select.mockReturnValue(selectChain);
    adminFromMock.mockReturnValueOnce(selectChain);

    const { POST } = await import("./route");
    const res = await POST(makeRequest({ logIds: [ID_2] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      results: {
        [ID_2]: { videoId: "7723238184062127378", mediaType: "video" },
      },
    });
  });

  it("returns 403 when user has unrecognized role", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-other",
      full_name: "Other",
      role: "viewer",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const res = await POST(makeRequest({ logIds: [ID_1] }));
    expect(res.status).toBe(403);
    expect(adminFromMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid payload or more than 6 IDs", async () => {
    getProfileMock.mockResolvedValue({
      id: "admin-1",
      full_name: "Admin",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const badRes = await POST(makeRequest({ logIds: ["not-a-uuid"] }));
    expect(badRes.status).toBe(400);

    const tooManyIds = Array.from({ length: 7 }, (_, i) =>
      `11111111-1111-4111-8111-11111111110${i}`,
    );
    const overRes = await POST(makeRequest({ logIds: tooManyIds }));
    expect(overRes.status).toBe(400);
  });

  it("returns cached DB video IDs without calling resolver", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "admin-1",
      full_name: "Admin",
      role: "super_admin",
      outlet_id: null,
    });

    const selectChain = {
      select: vi.fn(),
      in: vi.fn(async () => ({
        data: [
          {
            id: ID_1,
            video_url: "https://vt.tiktok.com/ZCached/",
            tiktok_video_id: "7723238184062127378",
            tiktok_media_type: "video",
          },
        ],
        error: null,
      })),
    };
    selectChain.select.mockReturnValue(selectChain);
    adminFromMock.mockReturnValueOnce(selectChain);

    const { POST } = await import("./route");
    const res = await POST(makeRequest({ logIds: [ID_1] }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(resolveTikTokMediaServerMock).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({
      results: {
        [ID_1]: { videoId: "7723238184062127378", mediaType: "video" },
      },
    });
  });

  it("resolves cache misses, persists successful hits to DB, and returns null on failure", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "admin-1",
      full_name: "Admin",
      role: "super_admin",
      outlet_id: null,
    });

    const selectChain = {
      select: vi.fn(),
      in: vi.fn(async () => ({
        data: [
          {
            id: ID_2,
            video_url: "https://vt.tiktok.com/ZMissOk/",
            tiktok_video_id: null,
            tiktok_media_type: null,
          },
          {
            id: ID_3,
            video_url: "https://vt.tiktok.com/ZMissFail/",
            tiktok_video_id: null,
            tiktok_media_type: null,
          },
        ],
        error: null,
      })),
    };
    selectChain.select.mockReturnValue(selectChain);

    const updateEqMock = vi.fn(async () => ({ error: null }));
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));
    adminFromMock
      .mockReturnValueOnce(selectChain)
      .mockReturnValueOnce({ update: updateMock });

    resolveTikTokMediaServerMock
      .mockResolvedValueOnce({
        videoId: "7723188566083259666",
        mediaType: "photo",
        resolvedUrl: "https://www.tiktok.com/@akun/photo/7723188566083259666",
      })
      .mockResolvedValueOnce(null);

    const { POST } = await import("./route");
    const res = await POST(makeRequest({ logIds: [ID_2, ID_3] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      results: {
        [ID_2]: { videoId: "7723188566083259666", mediaType: "photo" },
        [ID_3]: { videoId: null, mediaType: null },
      },
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({
      tiktok_video_id: "7723188566083259666",
      tiktok_media_type: "photo",
    });
    expect(updateEqMock).toHaveBeenCalledWith("id", ID_2);
  });
});
