import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { getCachedOutlets } from "@/lib/mastersCache";
import { UsersClient } from "./UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  await requireAdmin();
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: profiles }, { data: outlets }, { data: usersList }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, role, outlet_id")
        .order("full_name"),
      getCachedOutlets().then((res) => ({
        data: res.data.map((outlet) => ({ id: outlet.id, name: outlet.name })),
        error: res.error,
      })),
      admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

  const emailMap = new Map<string, string>(
    (usersList?.users ?? []).map((u: any) => [u.id, u.email ?? ""])
  );

  const rows = (profiles ?? []).map((p: any) => ({
    ...p,
    email: emailMap.get(p.id) ?? null
  }));

  return <UsersClient rows={rows as any} outlets={(outlets ?? []) as any} />;
}
