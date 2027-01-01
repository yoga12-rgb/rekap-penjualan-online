"use server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const CreateSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password minimal 8 karakter"),
  full_name: z.string().min(1),
  role: z.enum(["super_admin", "kasir"]),
  outlet_id: z
    .string()
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
const IdSchema = z.string().uuid();

export async function createUser(formData: FormData) {
  await requireAdmin();
  const parsed = CreateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid" };
  const { email, password, full_name, role, outlet_id } = parsed.data;
  if (role === "kasir" && !outlet_id)
    return { error: "Kasir harus diassign ke outlet" };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });
  if (error || !data.user)
    return { error: error?.message ?? "Gagal membuat user" };

  const { error: pErr } = await admin.from("profiles").upsert({
    id: data.user.id,
    full_name,
    role,
    outlet_id: outlet_id ?? null,
    is_active: true,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: pErr.message };
  }

  revalidatePath("/masters/users");
  return { ok: true };
}

const UpdateSchema = z.object({
  full_name: z.string().min(1),
  role: z.enum(["super_admin", "kasir"]),
  outlet_id: z
    .string()
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  password: z
    .literal("")
    .or(z.string().min(8, "Password minimal 8 karakter"))
    .optional(),
});

export async function updateUser(id: string, formData: FormData) {
  const adminProfile = await requireAdmin();
  const idResult = IdSchema.safeParse(id);
  if (!idResult.success) return { error: "ID user tidak valid" };
  const parsed = UpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid" };
  const { full_name, role, outlet_id, password } = parsed.data;
  if (idResult.data === adminProfile.id && role !== "super_admin") {
    return { error: "Tidak dapat menurunkan role akun Anda sendiri" };
  }
  if (role === "kasir" && !outlet_id)
    return { error: "Kasir harus diassign ke outlet" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name, role, outlet_id: outlet_id ?? null })
    .eq("id", idResult.data);
  if (error) return { error: error.message };

  if (password) {
    const admin = createAdminClient();
    const { error: pwErr } = await admin.auth.admin.updateUserById(
      idResult.data,
      { password },
    );
    if (pwErr) return { error: pwErr.message };
  }
  revalidatePath("/masters/users");
  return { ok: true };
}

export async function toggleUserActive(id: string, isActive: boolean) {
  const adminProfile = await requireAdmin();
  const idResult = IdSchema.safeParse(id);
  if (!idResult.success) return { error: "ID user tidak valid" };
  if (idResult.data === adminProfile.id && !isActive) {
    return { error: "Tidak dapat menonaktifkan akun Anda sendiri" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", idResult.data);
  if (error) return { error: error.message };

  const admin = createAdminClient();
  const { error: banErr } = await admin.auth.admin.updateUserById(
    idResult.data,
    { ban_duration: isActive ? "none" : "876000h" },
  );
  if (banErr) return { error: banErr.message };

  revalidatePath("/masters/users");
  return { ok: true };
}

export async function deleteUser(id: string) {
  const adminProfile = await requireAdmin();
  const idResult = IdSchema.safeParse(id);
  if (!idResult.success) return { error: "ID user tidak valid" };
  if (idResult.data === adminProfile.id) {
    return { error: "Tidak dapat menghapus akun Anda sendiri" };
  }
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(idResult.data);
  if (error) return { error: error.message };
  revalidatePath("/masters/users");
  return { ok: true };
}
