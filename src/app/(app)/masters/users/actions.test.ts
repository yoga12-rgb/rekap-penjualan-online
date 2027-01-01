import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const revalidatePathMock = vi.fn();
const updateEqMock = vi.fn(async () => ({ error: null }));
const deleteUserMock = vi.fn(async () => ({ error: null }));
const updateUserByIdMock = vi.fn(async () => ({ error: null }));
const createUserMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      update: () => ({
        eq: updateEqMock,
      }),
    }),
  })),
  createAdminClient: vi.fn(() => ({
    auth: {
      admin: {
        createUser: createUserMock,
        updateUserById: updateUserByIdMock,
        deleteUser: deleteUserMock,
      },
    },
    from: () => ({
      upsert: vi.fn(async () => ({ error: null })),
    }),
  })),
}));

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const OUTLET_ID = "33333333-3333-4333-8333-333333333333";

function fd(entries: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    form.set(k, v);
  }
  return form;
}

describe("masters/users/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      id: ADMIN_ID,
      role: "super_admin",
      outlet_id: null,
    });
  });

  it("rejects password shorter than 8 chars on createUser", async () => {
    const { createUser } = await import("./actions");
    const res = await createUser(
      fd({
        email: "kasir@rajaklana.id",
        password: "short",
        full_name: "Budi",
        role: "kasir",
        outlet_id: OUTLET_ID,
      }),
    );
    expect(res).toEqual({ error: "Password minimal 8 karakter" });
    expect(createUserMock).not.toHaveBeenCalled();
  });

  it("rejects kasir without outlet on createUser", async () => {
    const { createUser } = await import("./actions");
    const res = await createUser(
      fd({
        email: "kasir@rajaklana.id",
        password: "password123",
        full_name: "Budi",
        role: "kasir",
        outlet_id: "",
      }),
    );
    expect(res).toEqual({ error: "Kasir harus diassign ke outlet" });
    expect(createUserMock).not.toHaveBeenCalled();
  });

  it("blocks admin from demoting own account and allows updating another user", async () => {
    const { updateUser } = await import("./actions");
    const demoteRes = await updateUser(
      ADMIN_ID,
      fd({
        full_name: "Admin",
        role: "kasir",
        outlet_id: OUTLET_ID,
        password: "",
      }),
    );
    expect(demoteRes).toEqual({
      error: "Tidak dapat menurunkan role akun Anda sendiri",
    });
    expect(updateEqMock).not.toHaveBeenCalled();

    const okRes = await updateUser(
      OTHER_USER_ID,
      fd({
        full_name: "Kasir Baru",
        role: "kasir",
        outlet_id: OUTLET_ID,
        password: "",
      }),
    );
    expect(okRes).toEqual({ ok: true });
    expect(updateEqMock).toHaveBeenCalledWith("id", OTHER_USER_ID);
  });

  it("blocks admin from deleting own account and allows deleting another user", async () => {
    const { deleteUser } = await import("./actions");
    expect(await deleteUser(ADMIN_ID)).toEqual({
      error: "Tidak dapat menghapus akun Anda sendiri",
    });
    expect(deleteUserMock).not.toHaveBeenCalled();

    expect(await deleteUser(OTHER_USER_ID)).toEqual({ ok: true });
    expect(deleteUserMock).toHaveBeenCalledWith(OTHER_USER_ID);
  });

  it("blocks admin from deactivating self and bans/unbans other accounts on toggleUserActive", async () => {
    const { toggleUserActive } = await import("./actions");

    expect(await toggleUserActive(ADMIN_ID, false)).toEqual({
      error: "Tidak dapat menonaktifkan akun Anda sendiri",
    });
    expect(updateUserByIdMock).not.toHaveBeenCalled();

    expect(await toggleUserActive(OTHER_USER_ID, false)).toEqual({ ok: true });
    expect(updateUserByIdMock).toHaveBeenCalledWith(OTHER_USER_ID, {
      ban_duration: "876000h",
    });

    expect(await toggleUserActive(OTHER_USER_ID, true)).toEqual({ ok: true });
    expect(updateUserByIdMock).toHaveBeenCalledWith(OTHER_USER_ID, {
      ban_duration: "none",
    });
  });
});
