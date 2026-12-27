"use server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { revalidatePath } from "next/cache";
import { isUUID } from "@/lib/utils";

export async function createOutlet(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nama wajib diisi" };
  const supabase = await createClient();
  const { error } = await supabase.from("outlets").insert({ name });
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.outlets);
  revalidatePath("/masters/outlets");
  revalidatePath("/outlet-admin");
  return { ok: true };
}

export async function updateOutlet(id: string, formData: FormData) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID outlet tidak valid" };
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nama wajib diisi" };
  const supabase = await createClient();
  const { error } = await supabase.from("outlets").update({ name }).eq("id", id);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.outlets);
  revalidatePath("/masters/outlets");
  revalidatePath("/outlet-admin");
  return { ok: true };
}

export async function deleteOutlet(id: string) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID outlet tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("outlets").delete().eq("id", id);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.outlets);
  revalidatePath("/masters/outlets");
  revalidatePath("/outlet-admin");
  return { ok: true };
}
