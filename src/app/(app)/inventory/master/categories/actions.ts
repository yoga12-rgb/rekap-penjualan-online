"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { isUUID } from "@/lib/utils";

const CategorySchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{1,40}$/, "Kode hanya boleh huruf kecil, angka, -, _"),
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(100),
  color: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine(
      (v) => v === null || /^#[0-9a-fA-F]{6}$/.test(v),
      "Format warna harus hex (#rrggbb)",
    ),
  sort_order: z.coerce.number().int().min(0).max(9999).default(0),
  is_active: z
    .union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("on")])
    .optional()
    .transform((v) =>
      v === undefined ? true : v === true || v === "true" || v === "on",
    ),
});

function revalidateCategoryPaths() {
  invalidateMasterTags(
    MASTER_CACHE_TAGS.invCategories,
    MASTER_CACHE_TAGS.invProducts,
  );
  revalidatePath("/inventory/master/categories");
  revalidatePath("/inventory/master/products");
  revalidatePath("/inventory");
}

export async function createInvCategory(formData: FormData) {
  await requireAdmin();
  const parsed = CategorySchema.safeParse({
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    color: String(formData.get("color") ?? ""),
    sort_order: formData.get("sort_order") ?? 0,
    is_active: formData.has("is_active")
      ? String(formData.get("is_active"))
      : true,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data kategori tidak valid",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("inv_categories").insert(parsed.data);
  if (error) return { error: error.message };
  revalidateCategoryPaths();
  return { ok: true };
}

export async function updateInvCategory(id: string, formData: FormData) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID kategori tidak valid" };
  const parsed = CategorySchema.safeParse({
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    color: String(formData.get("color") ?? ""),
    sort_order: formData.get("sort_order") ?? 0,
    is_active: formData.has("is_active")
      ? String(formData.get("is_active"))
      : false,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data kategori tidak valid",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("inv_categories")
    .update(parsed.data)
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateCategoryPaths();
  return { ok: true };
}

export async function toggleInvCategoryActive(id: string, isActive: boolean) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID kategori tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("inv_categories")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateCategoryPaths();
  return { ok: true };
}

export async function deleteInvCategory(id: string) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID kategori tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("inv_categories").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidateCategoryPaths();
  return { ok: true };
}
