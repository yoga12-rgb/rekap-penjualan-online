"use server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { revalidatePath } from "next/cache";
import { isUUID } from "@/lib/utils";

const HEX = /^#[0-9a-fA-F]{6}$/;

function parsePayload(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const colorRaw = String(formData.get("color") ?? "").trim();
  const color = HEX.test(colorRaw) ? colorRaw.toLowerCase() : null;
  return { name, color };
}

export async function createMerchant(formData: FormData) {
  await requireAdmin();
  const { name, color } = parsePayload(formData);
  if (!name) return { error: "Nama wajib diisi" };
  const supabase = await createClient();
  const { error } = await supabase.from("food_merchants").insert({ name, color });
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.merchants);
  revalidatePath("/masters/merchants");
  revalidatePath("/outlet-admin");
  return { ok: true };
}

export async function updateMerchant(id: string, formData: FormData) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID merchant tidak valid" };
  const { name, color } = parsePayload(formData);
  if (!name) return { error: "Nama wajib diisi" };
  const supabase = await createClient();
  const { error } = await supabase.from("food_merchants").update({ name, color }).eq("id", id);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.merchants);
  revalidatePath("/masters/merchants");
  revalidatePath("/outlet-admin");
  return { ok: true };
}

export async function deleteMerchant(id: string) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID merchant tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("food_merchants").delete().eq("id", id);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.merchants, MASTER_CACHE_TAGS.productPrices);
  revalidatePath("/masters/merchants");
  revalidatePath("/outlet-admin");
  return { ok: true };
}
