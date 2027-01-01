import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

describe("GET /api/inventory/transfer-loss-photos/[photoId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/inventory/transfer-loss-photos/123"),
      { params: Promise.resolve({ photoId: "123" }) },
    );
    expect(res.status).toBe(401);
  });
});
