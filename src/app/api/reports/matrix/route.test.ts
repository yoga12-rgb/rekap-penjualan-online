import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const rpcMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  rpc: rpcMock,
}));

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

describe("GET /api/reports/matrix", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/reports/matrix?from=2026-12-01&to=2026-12-07"),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 for kasir role", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "o-1",
    });
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/reports/matrix?from=2026-12-01&to=2026-12-07"),
    );
    expect(res.status).toBe(403);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid dates or disallowed group_by", async () => {
    getProfileMock.mockResolvedValue({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    const { GET } = await import("./route");

    const badDateRes = await GET(
      new Request("http://localhost/api/reports/matrix?from=invalid&to=2026-12-07"),
    );
    expect(badDateRes.status).toBe(400);

    const badGroupRes = await GET(
      new Request(
        "http://localhost/api/reports/matrix?from=2026-12-01&to=2026-12-07&group_by=year",
      ),
    );
    expect(badGroupRes.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("auto-swaps reversed dates and returns data with no-store headers", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    rpcMock.mockResolvedValueOnce({
      data: [{ outlet: "Sawangan", total: 100000 }],
      error: null,
    });

    const { GET } = await import("./route");
    const res = await GET(
      new Request(
        "http://localhost/api/reports/matrix?from=2026-12-10&to=2026-12-01&group_by=week",
      ),
    );
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith("get_revenue_matrix", {
      p_from: "2026-12-01",
      p_to: "2026-12-10",
      p_group_by: "week",
      p_outlet: null,
      p_merchant: null,
    });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await res.json()).toEqual([{ outlet: "Sawangan", total: 100000 }]);
  });
});
