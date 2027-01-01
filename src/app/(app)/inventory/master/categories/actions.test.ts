import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const revalidatePathMock = vi.fn();
const invalidateMasterTagsMock = vi.fn();
const insertMock = vi.fn(async () => ({ error: null }));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  MASTER_CACHE_TAGS: {
    invCategories: "masters:inv-categories",
    invProducts: "masters:inv-products",
  },
  invalidateMasterTags: invalidateMasterTagsMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({ insert: insertMock }),
  })),
}));

function fd(entries: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) form.set(k, v);
  return form;
}

describe("inventory/master/categories/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({ id: "u-admin", role: "super_admin" });
  });

  it("validates code/color format and inserts valid category with cache invalidation", async () => {
    const { createInvCategory } = await import("./actions");

    const badCode = await createInvCategory(
      fd({ code: "bad code!", name: "Test", color: "#2563eb", sort_order: "1" }),
    );
    expect("error" in badCode).toBe(true);
    expect(insertMock).not.toHaveBeenCalled();

    const okRes = await createInvCategory(
      fd({
        code: "AG",
        name: "Abon Gulung",
        color: "#f59e0b",
        sort_order: "1",
        is_active: "true",
      }),
    );
    expect(okRes).toEqual({ ok: true });
    expect(insertMock).toHaveBeenCalledWith({
      code: "ag",
      name: "Abon Gulung",
      color: "#f59e0b",
      sort_order: 1,
      is_active: true,
    });
    expect(invalidateMasterTagsMock).toHaveBeenCalledWith(
      "masters:inv-categories",
      "masters:inv-products",
    );
  });
});
