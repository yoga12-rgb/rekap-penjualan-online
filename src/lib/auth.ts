import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedUserIdFromClient } from "@/lib/supabase/jwks";
import { redirect } from "next/navigation";

export type Profile = {
  id: string;
  full_name: string | null;
  role: "super_admin" | "kasir";
  outlet_id: string | null;
};

export async function getSessionUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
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
    .select("id, full_name, role, outlet_id")
    .eq("id", userId)
    .maybeSingle();
  return data as Profile | null;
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
