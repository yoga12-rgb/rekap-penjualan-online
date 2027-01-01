import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

describe("POST /api/inventory/transfer-loss-photos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
