import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const rangeMock = vi.fn(async () => ({ data: [], error: null }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  getCachedAllLocations: vi.fn(async () => ({ data: [], error: null })),
  getCachedInvProducts: vi.fn(async () => ({ data: [], error: null })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({
        order: () => ({
          order: () => ({
            range: rangeMock,
          }),
        }),
      }),
    }),
  })),
  createAdminClient: vi.fn(() => ({})),
}));

describe("inventory/activity/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({ id: "u-admin", role: "super_admin" });
  });

  it("enforces admin guard and rejects malformed dateKey", async () => {
    const { loadInventoryActivityAction } = await import("./actions");

    const bad = await loadInventoryActivityAction({ dateKey: "not-a-date" });
    expect(bad.error).toBeTruthy();

    const ok = await loadInventoryActivityAction({});
    expect(requireAdminMock).toHaveBeenCalledTimes(2);
    expect(ok).toEqual({ rows: [], hasMore: false });
  });
});
