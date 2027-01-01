import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { getCachedActiveInventoryLocations } from "@/lib/mastersCache";
import { UsersClient } from "./UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const adminProfile = await requireAdmin();
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: profiles }, { data: locations }, { data: usersList }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, role, outlet_id, is_active")
        .order("full_name"),
      getCachedActiveInventoryLocations(),
      admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

  const emailMap = new Map<string, string>(
    ((usersList?.users ?? []) as Array<{ id: string; email?: string }>).map(
      (u) => [u.id, u.email ?? ""],
    ),
  );

  const rows = (profiles ?? []).map((p) => ({
    id: String(p.id),
    full_name: p.full_name ? String(p.full_name) : null,
    role: p.role as "super_admin" | "kasir",
    outlet_id: p.outlet_id ? String(p.outlet_id) : null,
    is_active: p.is_active !== false,
    email: emailMap.get(String(p.id)) ?? null,
  }));

  const outletOptions = locations.map((loc) => ({
    id: loc.id,
    name: loc.name,
    location_type: loc.location_type,
  }));

  return (
    <UsersClient
      currentAdminId={adminProfile.id}
      rows={rows}
      outlets={outletOptions}
    />
  );
}
