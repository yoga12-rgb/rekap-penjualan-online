import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

const PHOTO_ID = "7d934e2a-22be-414b-a91a-95d8f0c8f112";

function makeReq(photoId: string) {
  return new Request(`http://localhost/api/campaigns/screenshots/${photoId}`);
}

describe("GET /api/campaigns/screenshots/[photoId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");
    const res = await GET(makeReq(PHOTO_ID), {
      params: Promise.resolve({ photoId: PHOTO_ID }),
    });
    expect(res.status).toBe(401);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 400 when photoId is invalid UUID", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "kasir",
      outlet_id: "o-1",
    });
    const { GET } = await import("./route");
    const res = await GET(makeReq("bad-id"), {
      params: Promise.resolve({ photoId: "bad-id" }),
    });
    expect(res.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 404 when screenshot metadata is not found or blocked by RLS", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "kasir",
      outlet_id: "o-1",
    });
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null });
    const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    createClientMock.mockResolvedValueOnce({
      from: vi.fn().mockReturnValue({ select: selectMock }),
    });

    const { GET } = await import("./route");
    const res = await GET(makeReq(PHOTO_ID), {
      params: Promise.resolve({ photoId: PHOTO_ID }),
    });
    expect(res.status).toBe(404);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });
});
