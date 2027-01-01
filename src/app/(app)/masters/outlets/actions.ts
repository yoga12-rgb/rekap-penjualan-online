"use server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isUUID } from "@/lib/utils";

const CodeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine(
    (v) => v === "" || /^[A-Z0-9_-]{2,20}$/.test(v),
    "Kode lokasi harus 2-20 karakter (A-Z, 0-9, -, _)",
  )
  .transform((v) => (v === "" ? null : v));

const LocationSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(120),
  code: CodeSchema.optional().default(""),
  location_type: z.enum(["outlet", "central_kitchen"]).default("outlet"),
  is_active: z
    .union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("on")])
    .optional()
    .transform((v) => (v === undefined ? true : v === true || v === "true" || v === "on")),
});

function revalidateLocationPaths() {
  invalidateMasterTags(MASTER_CACHE_TAGS.outlets);
  revalidatePath("/masters/outlets");
  revalidatePath("/masters/users");
  revalidatePath("/outlet-admin");
  revalidatePath("/inventory");
  revalidatePath("/inventory/initial-stock");
}

export async function createOutlet(formData: FormData) {
  await requireAdmin();
  const parsed = LocationSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    code: String(formData.get("code") ?? ""),
    location_type: String(formData.get("location_type") ?? "outlet"),
    is_active: formData.has("is_active")
      ? String(formData.get("is_active"))
      : true,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data lokasi tidak valid" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("outlets").insert({
    name: parsed.data.name,
    code: parsed.data.code,
    location_type: parsed.data.location_type,
    is_active: parsed.data.is_active,
  });
  if (error) return { error: error.message };
  revalidateLocationPaths();
  return { ok: true };
}

export async function updateOutlet(id: string, formData: FormData) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID outlet tidak valid" };
  const parsed = LocationSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    code: String(formData.get("code") ?? ""),
    location_type: String(formData.get("location_type") ?? "outlet"),
    is_active: formData.has("is_active")
      ? String(formData.get("is_active"))
      : false,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data lokasi tidak valid" };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("outlets")
    .update({
      name: parsed.data.name,
      code: parsed.data.code,
      location_type: parsed.data.location_type,
      is_active: parsed.data.is_active,
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateLocationPaths();
  return { ok: true };
}

export async function toggleOutletActive(id: string, isActive: boolean) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID outlet tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("outlets")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateLocationPaths();
  return { ok: true };
}

export async function deleteOutlet(id: string) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID outlet tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("outlets").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidateLocationPaths();
  return { ok: true };
}
