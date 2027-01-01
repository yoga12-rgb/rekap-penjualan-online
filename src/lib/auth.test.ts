import { beforeEach, describe, expect, it, vi } from "vitest";

const maybeSingleMock = vi.fn();
const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
const selectMock = vi.fn(() => ({ eq: eqMock }));
const fromMock = vi.fn(() => ({ select: selectMock }));
const getUserMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  from: fromMock,
  auth: { getUser: getUserMock },
}));
const getVerifiedUserIdFromClientMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/supabase/jwks", () => ({
  getVerifiedUserIdFromClient: getVerifiedUserIdFromClientMock,
}));

describe("auth helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getVerifiedUserId delegates to getVerifiedUserIdFromClient without calling auth.getUser", async () => {
    getVerifiedUserIdFromClientMock.mockResolvedValueOnce("uid-1");
    const { getVerifiedUserId } = await import("./auth");

    const userId = await getVerifiedUserId();

    expect(userId).toBe("uid-1");
    expect(getVerifiedUserIdFromClientMock).toHaveBeenCalledTimes(1);
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("getProfile returns null without querying profiles when unauthenticated", async () => {
    getVerifiedUserIdFromClientMock.mockResolvedValueOnce(null);
    const { getProfile } = await import("./auth");

    const profile = await getProfile();

    expect(profile).toBeNull();
    expect(fromMock).not.toHaveBeenCalled();
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("getProfile queries profiles by verified userId and normalizes location_type", async () => {
    const sampleProfile = {
      id: "uid-2",
      full_name: "Kasir Satu",
      role: "kasir",
      outlet_id: "out-1",
      is_active: true,
      outlets: { location_type: "outlet" },
    };
    getVerifiedUserIdFromClientMock.mockResolvedValueOnce("uid-2");
    maybeSingleMock.mockResolvedValueOnce({ data: sampleProfile });
    const { getProfile, isCentralKitchenProfile } = await import("./auth");

    const profile = await getProfile();

    expect(profile).toEqual({
      id: "uid-2",
      full_name: "Kasir Satu",
      role: "kasir",
      outlet_id: "out-1",
      is_active: true,
      location_type: "outlet",
    });
    expect(fromMock).toHaveBeenCalledWith("profiles");
    expect(selectMock).toHaveBeenCalledWith(
      "id, full_name, role, outlet_id, is_active, outlets(location_type)",
    );
    expect(eqMock).toHaveBeenCalledWith("id", "uid-2");
    expect(getUserMock).not.toHaveBeenCalled();
    expect(isCentralKitchenProfile(profile!)).toBe(false);
    expect(
      isCentralKitchenProfile({ role: "kasir", location_type: "central_kitchen" }),
    ).toBe(true);
    expect(
      isCentralKitchenProfile({ role: "super_admin", location_type: "central_kitchen" }),
    ).toBe(false);
  });

  it("getProfile returns null when profile is deactivated", async () => {
    getVerifiedUserIdFromClientMock.mockResolvedValueOnce("uid-3");
    maybeSingleMock.mockResolvedValueOnce({
      data: {
        id: "uid-3",
        full_name: "Nonaktif",
        role: "kasir",
        outlet_id: "out-1",
        is_active: false,
        outlets: [{ location_type: "central_kitchen" }],
      },
    });
    const { getProfile } = await import("./auth");

    const profile = await getProfile();
    expect(profile).toBeNull();
  });
});
