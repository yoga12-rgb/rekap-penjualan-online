"use server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const Schema = z.object({
  name: z.string().min(1),
  base_price: z.coerce.number().nonnegative(),
  hpp: z.coerce.number().nonnegative().default(0)
});

const PriceSchema = z.object({
  food_merchant_id: z.string().uuid(),
  price: z.coerce.number().nonnegative().nullable()
});
const BulkProductSchema = z.object({
  id: z.string().uuid(),
  hpp: z.coerce.number().nonnegative(),
  base_price: z.coerce.number().nonnegative()
});
const BulkPriceSchema = z.object({
  product_variant_id: z.string().uuid(),
  food_merchant_id: z.string().uuid(),
  price: z.coerce.number().nonnegative().nullable()
});
const BulkSaveSchema = z
  .object({
    products: z.array(BulkProductSchema).max(200).default([]),
    prices: z.array(BulkPriceSchema).max(1500).default([])
  })
  .refine((data) => data.products.length > 0 || data.prices.length > 0, {
    message: "Tidak ada perubahan untuk disimpan"
  });
const IdSchema = z.string().uuid();
const CHUNK_SIZE = 20;

export async function createProduct(formData: FormData) {
  await requireAdmin();
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Data tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("product_variants").insert(parsed.data);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.products, MASTER_CACHE_TAGS.productPrices);
  revalidatePath("/masters/products");
  revalidatePath("/transactions");
  return { ok: true };
}
export async function updateProduct(id: string, formData: FormData) {
  await requireAdmin();
  const idResult = IdSchema.safeParse(id);
  if (!idResult.success) return { error: "ID produk tidak valid" };
  const parsed = Schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Data tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("product_variants").update(parsed.data).eq("id", idResult.data);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.products, MASTER_CACHE_TAGS.productPrices);
  revalidatePath("/masters/products");
  revalidatePath("/transactions");
  return { ok: true };
}

export async function updateProductPrices(productId: string, payload: unknown) {
  await requireAdmin();
  const idResult = IdSchema.safeParse(productId);
  if (!idResult.success) return { error: "ID produk tidak valid" };
  const parsed = z.array(PriceSchema).safeParse(payload);
  if (!parsed.success) return { error: "Data harga tidak valid" };

  const supabase = await createClient();
  const deleteIds = parsed.data
    .filter((item) => item.price == null)
    .map((item) => item.food_merchant_id);
  const upsertRows = parsed.data
    .filter((item): item is { food_merchant_id: string; price: number } => item.price != null)
    .map((item) => ({
      product_variant_id: idResult.data,
      food_merchant_id: item.food_merchant_id,
      price: item.price
    }));

  if (upsertRows.length) {
    const { error } = await supabase
      .from("product_variant_prices")
      .upsert(upsertRows, { onConflict: "product_variant_id,food_merchant_id" });
    if (error) return { error: error.message };
  }

  if (deleteIds.length) {
    const { error } = await supabase
      .from("product_variant_prices")
      .delete()
      .eq("product_variant_id", idResult.data)
      .in("food_merchant_id", deleteIds);
    if (error) return { error: error.message };
  }

  invalidateMasterTags(MASTER_CACHE_TAGS.productPrices);
  revalidatePath("/masters/products");
  revalidatePath("/transactions");
  return { ok: true };
}

export async function bulkSaveProductCatalog(rawPayload: unknown) {
  await requireAdmin();
  const parsed = BulkSaveSchema.safeParse(rawPayload);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return {
      error:
        firstIssue === "Tidak ada perubahan untuk disimpan"
          ? firstIssue
          : "Data perubahan produk atau harga tidak valid"
    };
  }

  const { products, prices } = parsed.data;
  const supabase = await createClient();

  for (let i = 0; i < products.length; i += CHUNK_SIZE) {
    const chunk = products.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map((item) =>
        supabase
          .from("product_variants")
          .update({ hpp: item.hpp, base_price: item.base_price })
          .eq("id", item.id)
      )
    );
    const failed = results.find((res) => res.error);
    if (failed?.error) return { error: failed.error.message };
  }

  // Deduplikasi pasangan (product_variant_id, food_merchant_id); entri terakhir menang.
  const priceEntries = new Map<
    string,
    { product_variant_id: string; food_merchant_id: string; price: number | null }
  >();
  for (const item of prices) {
    priceEntries.set(`${item.product_variant_id}:${item.food_merchant_id}`, item);
  }

  const upsertRows: Array<{
    product_variant_id: string;
    food_merchant_id: string;
    price: number;
  }> = [];
  const deleteByProduct = new Map<string, string[]>();

  for (const item of priceEntries.values()) {
    if (item.price == null) {
      const existing = deleteByProduct.get(item.product_variant_id) ?? [];
      existing.push(item.food_merchant_id);
      deleteByProduct.set(item.product_variant_id, existing);
    } else {
      upsertRows.push({
        product_variant_id: item.product_variant_id,
        food_merchant_id: item.food_merchant_id,
        price: item.price
      });
    }
  }

  if (upsertRows.length > 0) {
    const { error } = await supabase
      .from("product_variant_prices")
      .upsert(upsertRows, { onConflict: "product_variant_id,food_merchant_id" });
    if (error) return { error: error.message };
  }

  const deleteEntries = Array.from(deleteByProduct.entries());
  for (let i = 0; i < deleteEntries.length; i += CHUNK_SIZE) {
    const chunk = deleteEntries.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map(([productId, merchantIds]) =>
        supabase
          .from("product_variant_prices")
          .delete()
          .eq("product_variant_id", productId)
          .in("food_merchant_id", merchantIds)
      )
    );
    const failed = results.find((res) => res.error);
    if (failed?.error) return { error: failed.error.message };
  }

  if (products.length > 0) {
    invalidateMasterTags(MASTER_CACHE_TAGS.products, MASTER_CACHE_TAGS.productPrices);
  } else {
    invalidateMasterTags(MASTER_CACHE_TAGS.productPrices);
  }
  revalidatePath("/masters/products");
  revalidatePath("/transactions");
  if (products.length > 0) {
    revalidatePath("/dashboard");
  }

  return {
    ok: true as const,
    updatedProducts: products.length,
    updatedPrices: priceEntries.size
  };
}

export async function deleteProduct(id: string) {
  await requireAdmin();
  const idResult = IdSchema.safeParse(id);
  if (!idResult.success) return { error: "ID produk tidak valid" };
  const supabase = await createClient();
  const { error } = await supabase.from("product_variants").delete().eq("id", idResult.data);
  if (error) return { error: error.message };
  invalidateMasterTags(MASTER_CACHE_TAGS.products, MASTER_CACHE_TAGS.productPrices);
  revalidatePath("/masters/products");
  revalidatePath("/transactions");
  return { ok: true };
}
