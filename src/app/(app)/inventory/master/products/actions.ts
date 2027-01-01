"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { isUUID } from "@/lib/utils";

const NullableUuidSchema = z
  .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
  .transform((v) => (v ? v : null));

const BoolSchema = z
  .union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("on")])
  .optional()
  .transform((v) =>
    v === undefined ? false : v === true || v === "true" || v === "on",
  );

const ProductSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine(
        (v) => /^[A-Z0-9_-]{2,40}$/.test(v),
        "SKU harus 2-40 karakter (A-Z, 0-9, -, _)",
      ),
    name: z.string().trim().min(1, "Nama produk wajib diisi").max(160),
    unit: z.string().trim().min(1, "Satuan wajib diisi").max(30),
    category_id: NullableUuidSchema,
    variant_id: NullableUuidSchema,
    is_perishable: BoolSchema,
    default_shelf_life_hours: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
      z.number().int().positive("Masa simpan harus > 0 jam").nullable(),
    ),
    expiry_warning_hours: z.coerce.number().int().min(0).max(99999).default(24),
    expiry_discount_percent: z.coerce.number().min(0).max(100).default(0),
    min_stock: z.coerce.number().int().min(0).max(999999).default(0),
    sort_order: z.coerce.number().int().min(0).max(9999).default(0),
    is_active: BoolSchema,
  })
  .superRefine((val, ctx) => {
    if (
      val.is_perishable &&
      (val.default_shelf_life_hours === null ||
        val.default_shelf_life_hours <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["default_shelf_life_hours"],
        message: "Masa simpan (jam) wajib diisi untuk produk perishable",
      });
    }
  });

function revalidateProductPaths() {
  invalidateMasterTags(MASTER_CACHE_TAGS.invProducts);
  revalidatePath("/inventory/master/products");
  revalidatePath("/inventory/initial-stock");
  revalidatePath("/inventory");
}

function parseProductForm(formData: FormData, defaultActive: boolean) {
  return ProductSchema.safeParse({
    sku: String(formData.get("sku") ?? ""),
    name: String(formData.get("name") ?? ""),
    unit: String(formData.get("unit") ?? "box"),
    category_id: String(formData.get("category_id") ?? ""),
    variant_id: String(formData.get("variant_id") ?? ""),
    is_perishable: formData.has("is_perishable")
      ? String(formData.get("is_perishable"))
      : false,
    default_shelf_life_hours: formData.get("default_shelf_life_hours"),
    expiry_warning_hours: formData.get("expiry_warning_hours") ?? 24,
    expiry_discount_percent: formData.get("expiry_discount_percent") ?? 0,
    min_stock: formData.get("min_stock") ?? 0,
    sort_order: formData.get("sort_order") ?? 0,
    is_active: formData.has("is_active")
      ? String(formData.get("is_active"))
      : defaultActive,
  });
}

export async function createInvProduct(formData: FormData) {
  await requireAdmin();
  const parsed = parseProductForm(formData, true);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data produk tidak valid",
    };
  }

  const payload = {
    ...parsed.data,
    default_shelf_life_hours: parsed.data.is_perishable
      ? parsed.data.default_shelf_life_hours
      : null,
  };

  const supabase = await createClient();
  const { error } = await supabase.from("inv_products").insert(payload);
  if (error) return { error: error.message };
  revalidateProductPaths();
  return { ok: true };
}

export async function updateInvProduct(id: string, formData: FormData) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID produk tidak valid" };
  const parsed = parseProductForm(formData, false);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data produk tidak valid",
    };
  }

  const payload = {
    ...parsed.data,
    default_shelf_life_hours: parsed.data.is_perishable
      ? parsed.data.default_shelf_life_hours
      : null,
  };

  const supabase = await createClient();
  const { error } = await supabase
    .from("inv_products")
    .update(payload)
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateProductPaths();
  return { ok: true };
}

export async function toggleInvProductActive(id: string, isActive: boolean) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID produk tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("inv_products")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidateProductPaths();
  return { ok: true };
}

export async function deleteInvProduct(id: string) {
  await requireAdmin();
  if (!isUUID(id)) return { error: "ID produk tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("inv_products").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidateProductPaths();
  return { ok: true };
}
