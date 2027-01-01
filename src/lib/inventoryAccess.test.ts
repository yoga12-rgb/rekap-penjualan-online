import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFlag, mockRequireProfile, mockRedirect } = vi.hoisted(() => ({
  mockFlag: vi.fn<() => Promise<boolean>>(),
  mockRequireProfile: vi.fn(),
  mockRedirect: vi.fn((url: string) => {
    const err = new Error(`NEXT_REDIRECT:${url}`);
    throw err;
  }),
}));

vi.mock("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

vi.mock("@/flags", () => ({
  inventoryModuleFlag: mockFlag,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: mockRequireProfile,
  isCentralKitchenProfile: (p: { role: string; location_type?: string | null }) =>
    p.role === "kasir" && p.location_type === "central_kitchen",
}));

import {
  checkInventoryActionAccess,
  INVENTORY_LOCKED_ERROR,
  isInventoryEnabledForProfile,
  requireInventoryPageAccess,
} from "./inventoryAccess";

const ADMIN = {
  id: "u-admin",
  full_name: "Admin",
  role: "super_admin" as const,
  outlet_id: null,
  location_type: null,
};

const KASIR = {
  id: "u-kasir",
  full_name: "Kasir",
  role: "kasir" as const,
  outlet_id: "11111111-1111-4111-8111-111111111111",
  location_type: "outlet" as const,
};

const PRO = {
  id: "u-pro",
  full_name: "PRO",
  role: "kasir" as const,
  outlet_id: "22222222-2222-4222-8222-222222222222",
  location_type: "central_kitchen" as const,
};

describe("inventoryAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFlag.mockReset();
    mockFlag.mockResolvedValue(false);
    mockRequireProfile.mockResolvedValue(KASIR);
  });

  it("returns false for null profile without calling flag", async () => {
    await expect(isInventoryEnabledForProfile(null)).resolves.toBe(false);
    expect(mockFlag).not.toHaveBeenCalled();
  });

  it("always allows super_admin even when flag is false", async () => {
    mockFlag.mockResolvedValueOnce(false);
    await expect(isInventoryEnabledForProfile(ADMIN)).resolves.toBe(true);
    expect(mockFlag).not.toHaveBeenCalled();
  });

  it("gates kasir and PRO by inventoryModuleFlag and fails closed on errors", async () => {
    mockFlag.mockResolvedValueOnce(false);
    await expect(isInventoryEnabledForProfile(KASIR)).resolves.toBe(false);

    mockFlag.mockResolvedValueOnce(true);
    await expect(isInventoryEnabledForProfile(KASIR)).resolves.toBe(true);

    mockFlag.mockResolvedValueOnce(false);
    await expect(isInventoryEnabledForProfile(PRO)).resolves.toBe(false);

    mockFlag.mockResolvedValueOnce(true);
    await expect(isInventoryEnabledForProfile(PRO)).resolves.toBe(true);

    mockFlag.mockRejectedValueOnce(new Error("OIDC missing"));
    await expect(isInventoryEnabledForProfile(KASIR)).resolves.toBe(false);
  });

  it("redirects locked kasir to /dashboard and locked PRO to /feature-locked", async () => {
    mockFlag.mockResolvedValueOnce(false);
    await expect(requireInventoryPageAccess(KASIR)).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard",
    );

    mockFlag.mockResolvedValueOnce(false);
    await expect(requireInventoryPageAccess(PRO)).rejects.toThrow(
      "NEXT_REDIRECT:/feature-locked",
    );

    mockFlag.mockResolvedValueOnce(true);
    await expect(requireInventoryPageAccess(PRO)).resolves.toEqual(PRO);
  });

  it("returns error string from checkInventoryActionAccess when locked", async () => {
    mockFlag.mockResolvedValueOnce(false);
    await expect(checkInventoryActionAccess(KASIR)).resolves.toBe(
      INVENTORY_LOCKED_ERROR,
    );

    mockFlag.mockResolvedValueOnce(true);
    await expect(checkInventoryActionAccess(KASIR)).resolves.toBeNull();

    await expect(checkInventoryActionAccess(ADMIN)).resolves.toBeNull();
  });
});
