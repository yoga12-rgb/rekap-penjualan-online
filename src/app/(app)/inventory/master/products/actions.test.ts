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

describe("inventory/master/products/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({ id: "u-admin", role: "super_admin" });
  });

  it("requires shelf life hours when perishable and nulls it when non-perishable", async () => {
    const { createInvProduct } = await import("./actions");

    const badPerishable = await createInvProduct(
      fd({
        sku: "so-test",
        name: "Sapi Ori Test",
        unit: "box",
        is_perishable: "true",
        default_shelf_life_hours: "",
      }),
    );
    expect("error" in badPerishable).toBe(true);
    expect(insertMock).not.toHaveBeenCalled();

    const okNonPerishable = await createInvProduct(
      fd({
        sku: "box-test",
        name: "Box Test",
        unit: "box",
        is_perishable: "false",
        default_shelf_life_hours: "72",
        is_active: "true",
      }),
    );
    expect(okNonPerishable).toEqual({ ok: true });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sku: "BOX-TEST",
        is_perishable: false,
        default_shelf_life_hours: null,
        is_active: true,
      }),
    );
    expect(invalidateMasterTagsMock).toHaveBeenCalledWith("masters:inv-products");
  });
});
