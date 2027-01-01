import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedUserIdFromClient } from "@/lib/supabase/jwks";
import { redirect } from "next/navigation";

export type LocationType = "central_kitchen" | "outlet";

export type Profile = {
  id: string;
  full_name: string | null;
  role: "super_admin" | "kasir";
  outlet_id: string | null;
  is_active?: boolean;
  location_type?: LocationType | null;
};

type RawProfileRow = {
  id: string;
  full_name: string | null;
  role: "super_admin" | "kasir";
  outlet_id: string | null;
  is_active?: boolean | null;
  outlets?:
    | { location_type?: string | null }
    | Array<{ location_type?: string | null }>
    | null;
};

function extractLocationType(
  raw: RawProfileRow["outlets"],
): LocationType | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  const val = row?.location_type;
  if (val === "central_kitchen" || val === "outlet") return val;
  return null;
}

export function isCentralKitchenProfile(
  profile: Pick<Profile, "role" | "location_type">,
): boolean {
  return profile.role === "kasir" && profile.location_type === "central_kitchen";
}

export async function getSessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export const getVerifiedUserId = cache(async function getVerifiedUserId(): Promise<string | null> {
  const supabase = await createClient();
  return getVerifiedUserIdFromClient(supabase);
});

export const getProfile = cache(async function getProfile(): Promise<Profile | null> {
  const userId = await getVerifiedUserId();
  if (!userId) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, role, outlet_id, is_active, outlets(location_type)")
    .eq("id", userId)
    .maybeSingle();

  const row = data as RawProfileRow | null;
  if (!row || row.is_active === false) return null;

  return {
    id: row.id,
    full_name: row.full_name,
    role: row.role,
    outlet_id: row.outlet_id,
    is_active: row.is_active ?? true,
    location_type: extractLocationType(row.outlets),
  };
});

export async function requireProfile(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  return profile;
}

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") redirect("/dashboard");
  return profile;
}

export async function requireProductionAccess(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "super_admin" && !isCentralKitchenProfile(profile)) {
    redirect("/inventory");
  }
  return profile;
}
