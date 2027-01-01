import { cache } from "react";
import { redirect } from "next/navigation";
import {
  isCentralKitchenProfile,
  requireProfile,
  type Profile,
} from "@/lib/auth";
import { inventoryModuleFlag } from "@/flags";

export const INVENTORY_LOCKED_ERROR = "Fitur inventaris belum diaktifkan.";

export type InventoryAccessProfile = Pick<
  Profile,
  "id" | "role" | "outlet_id" | "location_type"
>;

export const isInventoryEnabledForProfile = cache(
  async function isInventoryEnabledForProfile(
    profile: InventoryAccessProfile | null,
  ): Promise<boolean> {
    if (!profile) return false;
    if (profile.role === "super_admin") return true;
    try {
      return Boolean(await inventoryModuleFlag());
    } catch {
      return false;
    }
  },
);

export async function requireInventoryPageAccess(
  existingProfile?: Profile,
): Promise<Profile> {
  const profile = existingProfile ?? (await requireProfile());
  const enabled = await isInventoryEnabledForProfile(profile);
  if (!enabled) {
    redirect(isCentralKitchenProfile(profile) ? "/feature-locked" : "/dashboard");
  }
  return profile;
}

export async function checkInventoryActionAccess(
  profile: Profile,
): Promise<string | null> {
  const enabled = await isInventoryEnabledForProfile(profile);
  return enabled ? null : INVENTORY_LOCKED_ERROR;
}
