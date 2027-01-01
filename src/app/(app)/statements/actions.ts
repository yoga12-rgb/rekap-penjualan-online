"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireProfile, type Profile } from "@/lib/auth";
import { isValidDateKey } from "@/lib/date";
import {
  isShortGoogleReviewUrl,
  normalizeGoogleReviewUrl,
  resolveGoogleReviewUrlServer,
  sanitizeGoogleReviewSnapshot,
  validateGoogleReviewUrl,
  type GoogleReviewSnapshot,
} from "@/lib/googleReview";
import { invalidateMasterTags, MASTER_CACHE_TAGS } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  mapStatementCategoryToDisposalType,
  normalizeNameKey,
  validateSignatureDataUrl,
  type DisposalMovementType,
} from "./statementData";

const BUCKET_NAME = "product-statement-evidence";
const UuidSchema = z.string().uuid("ID tidak valid");

const ItemInputSchema = z.object({
  product_variant_id: z
    .string()
    .uuid("Produk master tidak valid")
    .nullable()
    .optional(),
  product_name: z
    .string()
    .trim()
    .min(1, "Nama produk wajib diisi")
    .max(150, "Nama produk maksimal 150 karakter"),
  qty: z.coerce
    .number()
    .int("Jumlah produk harus bilangan bulat")
    .min(1, "Jumlah produk minimal 1")
    .max(9999, "Jumlah produk maksimal 9999"),
});

const GoogleReviewSnapshotSchema = z
  .object({
    reviewer_name: z.string().nullable().optional(),
    rating: z.coerce.number().nullable().optional(),
    comment: z.string().nullable().optional(),
    place_name: z.string().nullable().optional(),
    resolved_url: z.string().nullable().optional(),
    fetched_at: z.string().nullable().optional(),
    source: z.enum(["auto", "hybrid", "manual"]).optional(),
  })
  .nullable()
  .optional();

const StatementInputSchema = z.object({
  outlet_id: z.string().uuid("Outlet wajib dipilih").optional().or(z.literal("")),
  statement_date: z
    .string()
    .trim()
    .refine(isValidDateKey, "Tanggal surat tidak valid"),
  cashier_id: z
    .string()
    .uuid("ID kasir tidak valid")
    .nullable()
    .optional()
    .or(z.literal("")),
  cashier_name: z
    .string()
    .trim()
    .min(2, "Nama kasir minimal 2 karakter")
    .max(100, "Nama kasir maksimal 100 karakter"),
  division: z
    .string()
    .trim()
    .min(2, "Divisi wajib diisi")
    .max(100, "Divisi maksimal 100 karakter"),
  category_id: z
    .string()
    .uuid("Kategori tidak valid")
    .nullable()
    .optional()
    .or(z.literal("")),
  description: z
    .string()
    .trim()
    .min(3, "Keterangan minimal 3 karakter")
    .max(2000, "Keterangan maksimal 2000 karakter"),
  items: z
    .array(ItemInputSchema)
    .min(1, "Tambahkan minimal 1 produk")
    .max(30, "Maksimal 30 item produk per surat"),
  cashier_signature_data: z.string().optional().nullable(),
  google_review_url: z.string().optional().nullable(),
  google_review_snapshot: GoogleReviewSnapshotSchema,
});

const ApproveInputSchema = z.object({
  spv_name: z
    .string()
    .trim()
    .min(2, "Nama SPV minimal 2 karakter")
    .max(100, "Nama SPV maksimal 100 karakter"),
  use_saved_signature: z.boolean().default(false),
  signature_data: z.string().optional().nullable(),
  save_as_default: z.boolean().default(false),
  spv_notes: z.string().trim().max(500, "Catatan SPV maksimal 500 karakter").optional(),
  stock_disposal_mode: z.enum(["available", "skip"]).default("available"),
});

const RejectInputSchema = z.object({
  spv_name: z
    .string()
    .trim()
    .min(2, "Nama SPV minimal 2 karakter")
    .max(100, "Nama SPV maksimal 100 karakter"),
  spv_notes: z
    .string()
    .trim()
    .min(3, "Alasan penolakan minimal 3 karakter")
    .max(500, "Catatan SPV maksimal 500 karakter"),
});

const SpvProfileSchema = z.object({
  signer_name: z
    .string()
    .trim()
    .min(2, "Nama penanda tangan minimal 2 karakter")
    .max(100, "Nama penanda tangan maksimal 100 karakter"),
  signature_data: z.string().min(1, "Tanda tangan wajib digambar"),
});

const CategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter")
    .max(80, "Nama kategori maksimal 80 karakter"),
  description: z
    .string()
    .trim()
    .max(200, "Keterangan maksimal 200 karakter")
    .optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Format warna hex tidak valid")
    .default("#64748b"),
  sort_order: z.coerce
    .number()
    .int("Urutan harus bilangan bulat")
    .min(0, "Urutan minimal 0")
    .max(9999, "Urutan terlalu besar")
    .default(0),
});

function resolveOutletId(rawOutletId: string | undefined, profile: Profile) {
  if (profile.role === "kasir") {
    if (!profile.outlet_id) {
      return { error: "Akun kasir belum dihubungkan ke outlet" } as const;
    }
    return { outletId: profile.outlet_id } as const;
  }
  const parsed = z.string().uuid("Outlet wajib dipilih").safeParse(rawOutletId ?? "");
  if (!parsed.success) {
    return { error: "Outlet wajib dipilih" } as const;
  }
  return { outletId: parsed.data } as const;
}

async function resolveItemSnapshots(
  supabase: Awaited<ReturnType<typeof createClient>>,
  items: Array<z.infer<typeof ItemInputSchema>>,
) {
  const variantIds = Array.from(
    new Set(
      items
        .map((it) => it.product_variant_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const variantMap = new Map<string, { name: string; hpp: number }>();
  if (variantIds.length > 0) {
    const { data, error } = await supabase
      .from("product_variants")
      .select("id, name, hpp")
      .in("id", variantIds);
    if (error) {
      return { error: error.message } as const;
    }
    for (const row of (data ?? []) as Array<{ id: string; name: string; hpp: number | null }>) {
      variantMap.set(row.id, {
        name: row.name,
        hpp: Number.isFinite(Number(row.hpp)) && Number(row.hpp) >= 0 ? Number(row.hpp) : 0,
      });
    }
  }

  return {
    rows: items.map((item, idx) => {
      const matched = item.product_variant_id
        ? variantMap.get(item.product_variant_id)
        : undefined;
      return {
        product_variant_id: matched ? item.product_variant_id : null,
        product_name: item.product_name.trim(),
        qty: item.qty,
        // Snapshot HPP selalu dihitung di server agar tidak dapat dimanipulasi client.
        unit_hpp: matched ? matched.hpp : 0,
        sort_order: idx,
      };
    }),
  } as const;
}

async function resolveStatementCashier(
  supabase: Awaited<ReturnType<typeof createClient>>,
  outletId: string,
  rawCashierId: string | null | undefined,
  rawCashierName: string,
): Promise<{ cashierId: string | null; cashierName: string }> {
  const cleanName = rawCashierName.trim();
  const key = normalizeNameKey(cleanName);
  const candidateId = rawCashierId ? rawCashierId.trim() : "";

  if (candidateId && UuidSchema.safeParse(candidateId).success) {
    const { data: byId } = await supabase
      .from("bundling_cashiers")
      .select("id, name")
      .eq("id", candidateId)
      .eq("outlet_id", outletId)
      .maybeSingle();
    if (byId && normalizeNameKey(String(byId.name ?? "")) === key) {
      return { cashierId: byId.id as string, cashierName: String(byId.name) };
    }
  }

  const { data: outletCashiers } = await supabase
    .from("bundling_cashiers")
    .select("id, name")
    .eq("outlet_id", outletId);

  const matched = ((outletCashiers ?? []) as Array<{ id: string; name: string }>).find(
    (row) => normalizeNameKey(row.name ?? "") === key,
  );
  if (matched) {
    return { cashierId: matched.id, cashierName: matched.name };
  }
  return { cashierId: null, cashierName: cleanName };
}

async function resolveStatementGoogleReview(
  rawUrl: string | null | undefined,
  rawSnapshot: Partial<GoogleReviewSnapshot> | null | undefined,
  excludeStatementId?: string,
): Promise<
  | {
      url: string | null;
      normalizedUrl: string | null;
      snapshot: GoogleReviewSnapshot | null;
    }
  | { error: string }
> {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) {
    return { url: null, normalizedUrl: null, snapshot: null };
  }

  const validated = validateGoogleReviewUrl(trimmed);
  if (!validated.valid) {
    return { error: validated.error };
  }

  let snapshot = sanitizeGoogleReviewSnapshot(rawSnapshot);
  let resolvedUrl = snapshot?.resolved_url ?? null;

  if (!resolvedUrl && isShortGoogleReviewUrl(validated.value)) {
    const expanded = await resolveGoogleReviewUrlServer(validated.value, {
      timeoutMs: 3000,
      fetchHtml: false,
    });
    if (expanded.resolvedUrl) {
      resolvedUrl = expanded.resolvedUrl;
      if (snapshot) {
        snapshot = sanitizeGoogleReviewSnapshot({
          ...snapshot,
          resolved_url: expanded.resolvedUrl,
        });
      }
    }
  }

  const normalizedUrl = normalizeGoogleReviewUrl(validated.value, resolvedUrl);

  const admin = createAdminClient();
  let dupQuery = admin
    .from("product_statements")
    .select("id, statement_number")
    .eq("google_review_normalized_url", normalizedUrl)
    .neq("status", "rejected")
    .limit(1);

  if (excludeStatementId) {
    dupQuery = dupQuery.neq("id", excludeStatementId);
  }

  const { data: dupRow, error: dupError } = await dupQuery.maybeSingle();
  if (dupError) {
    return { error: dupError.message };
  }
  if (dupRow) {
    return {
      error: `Link Google Review ini sudah pernah digunakan pada berita acara ${dupRow.statement_number}`,
    };
  }

  return {
    url: validated.value,
    normalizedUrl,
    snapshot,
  };
}

export async function createProductStatement(rawInput: {
  outlet_id?: string;
  statement_date: string;
  cashier_id?: string | null;
  cashier_name: string;
  division: string;
  category_id?: string | null;
  description: string;
  items: Array<{
    product_variant_id?: string | null;
    product_name: string;
    qty: number;
  }>;
  cashier_signature_data: string;
  google_review_url?: string | null;
  google_review_snapshot?: Partial<GoogleReviewSnapshot> | null;
}) {
  const profile = await requireProfile();
  const parsed = StatementInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data surat tidak valid" };
  }

  const outletResult = resolveOutletId(parsed.data.outlet_id, profile);
  if ("error" in outletResult) {
    return { error: outletResult.error };
  }

  const sig = validateSignatureDataUrl(parsed.data.cashier_signature_data);
  if (!sig.valid) {
    return { error: sig.error };
  }

  const supabase = await createClient();
  const [itemSnapshots, resolvedCashier, googleReview] = await Promise.all([
    resolveItemSnapshots(supabase, parsed.data.items),
    resolveStatementCashier(
      supabase,
      outletResult.outletId,
      parsed.data.cashier_id,
      parsed.data.cashier_name,
    ),
    resolveStatementGoogleReview(
      parsed.data.google_review_url,
      parsed.data.google_review_snapshot,
    ),
  ]);
  if ("error" in itemSnapshots) {
    return { error: itemSnapshots.error };
  }
  if ("error" in googleReview) {
    return { error: googleReview.error };
  }

  const categoryId = parsed.data.category_id ? parsed.data.category_id : null;

  const { data: created, error: createError } = await supabase
    .from("product_statements")
    .insert({
      outlet_id: outletResult.outletId,
      statement_date: parsed.data.statement_date,
      cashier_id: resolvedCashier.cashierId,
      cashier_name: resolvedCashier.cashierName,
      division: parsed.data.division,
      category_id: categoryId,
      description: parsed.data.description,
      status: "pending_spv",
      cashier_signature_data: sig.value,
      cashier_signed_at: new Date().toISOString(),
      google_review_url: googleReview.url,
      google_review_normalized_url: googleReview.normalizedUrl,
      google_review_snapshot: googleReview.snapshot,
      created_by: profile.id,
    })
    .select("id, statement_number")
    .single();

  if (createError || !created) {
    if (createError?.code === "23505" && googleReview.normalizedUrl) {
      return {
        error: "Link Google Review ini sudah pernah digunakan pada berita acara lain",
      };
    }
    return { error: createError?.message ?? "Gagal membuat surat pernyataan" };
  }

  const { error: itemsError } = await supabase
    .from("product_statement_items")
    .insert(
      itemSnapshots.rows.map((row) => ({
        ...row,
        statement_id: created.id,
      })),
    );

  if (itemsError) {
    // Rollback header surat jika insert item gagal.
    await supabase.from("product_statements").delete().eq("id", created.id);
    return { error: `Gagal menyimpan daftar produk: ${itemsError.message}` };
  }

  revalidatePath("/statements");
  invalidateMasterTags(MASTER_CACHE_TAGS.pendingStatements);
  return {
    ok: true,
    id: created.id as string,
    statementNumber: created.statement_number as string,
  };
}

export async function updateProductStatement(
  id: string,
  rawInput: {
    outlet_id?: string;
    statement_date: string;
    cashier_id?: string | null;
    cashier_name: string;
    division: string;
    category_id?: string | null;
    description: string;
    items: Array<{
      product_variant_id?: string | null;
      product_name: string;
      qty: number;
    }>;
    cashier_signature_data?: string | null;
    google_review_url?: string | null;
    google_review_snapshot?: Partial<GoogleReviewSnapshot> | null;
  },
) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID surat pernyataan tidak valid" };
  }

  const parsed = StatementInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data surat tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("product_statements")
    .select("id, outlet_id, status")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Surat pernyataan tidak ditemukan" };

  if (profile.role !== "super_admin") {
    if (existing.outlet_id !== profile.outlet_id) {
      return { error: "Tidak dapat mengubah surat outlet lain" };
    }
    if (existing.status !== "pending_spv") {
      return { error: "Surat yang sudah diproses SPV tidak dapat diubah oleh kasir" };
    }
  }

  const outletResult =
    profile.role === "super_admin"
      ? resolveOutletId(parsed.data.outlet_id || existing.outlet_id, profile)
      : ({ outletId: existing.outlet_id as string } as const);
  if ("error" in outletResult) {
    return { error: outletResult.error };
  }

  const [itemSnapshots, resolvedCashier, googleReview] = await Promise.all([
    resolveItemSnapshots(supabase, parsed.data.items),
    resolveStatementCashier(
      supabase,
      outletResult.outletId,
      parsed.data.cashier_id,
      parsed.data.cashier_name,
    ),
    resolveStatementGoogleReview(
      parsed.data.google_review_url,
      parsed.data.google_review_snapshot,
      id,
    ),
  ]);
  if ("error" in itemSnapshots) {
    return { error: itemSnapshots.error };
  }
  if ("error" in googleReview) {
    return { error: googleReview.error };
  }

  const updatePayload: Record<string, unknown> = {
    outlet_id: outletResult.outletId,
    statement_date: parsed.data.statement_date,
    cashier_id: resolvedCashier.cashierId,
    cashier_name: resolvedCashier.cashierName,
    division: parsed.data.division,
    category_id: parsed.data.category_id ? parsed.data.category_id : null,
    description: parsed.data.description,
    google_review_url: googleReview.url,
    google_review_normalized_url: googleReview.normalizedUrl,
    google_review_snapshot: googleReview.snapshot,
  };

  if (parsed.data.cashier_signature_data) {
    const sig = validateSignatureDataUrl(parsed.data.cashier_signature_data);
    if (!sig.valid) {
      return { error: sig.error };
    }
    updatePayload.cashier_signature_data = sig.value;
    updatePayload.cashier_signed_at = new Date().toISOString();
  }

  const { error: updateError } = await supabase
    .from("product_statements")
    .update(updatePayload)
    .eq("id", id);
  if (updateError) {
    if (updateError.code === "23505" && googleReview.normalizedUrl) {
      return {
        error: "Link Google Review ini sudah pernah digunakan pada berita acara lain",
      };
    }
    return { error: updateError.message };
  }

  const { error: deleteItemsError } = await supabase
    .from("product_statement_items")
    .delete()
    .eq("statement_id", id);
  if (deleteItemsError) return { error: deleteItemsError.message };

  const { error: insertItemsError } = await supabase
    .from("product_statement_items")
    .insert(
      itemSnapshots.rows.map((row) => ({
        ...row,
        statement_id: id,
      })),
    );
  if (insertItemsError) {
    return { error: `Gagal memperbarui item produk: ${insertItemsError.message}` };
  }

  revalidatePath("/statements");
  revalidatePath(`/statements/${id}/print`);
  return { ok: true };
}

export async function deleteProductStatement(id: string) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID surat pernyataan tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("product_statements")
    .select("id, outlet_id, status")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Surat pernyataan tidak ditemukan" };

  if (profile.role !== "super_admin") {
    if (existing.outlet_id !== profile.outlet_id) {
      return { error: "Tidak dapat menghapus surat outlet lain" };
    }
    if (existing.status !== "pending_spv") {
      return { error: "Surat yang sudah diproses SPV tidak dapat dihapus oleh kasir" };
    }
  }

  const { data: photos } = await supabase
    .from("product_statement_photos")
    .select("storage_path")
    .eq("statement_id", id);
  const storagePaths = ((photos ?? []) as Array<{ storage_path: string }>)
    .map((p) => p.storage_path)
    .filter(Boolean);

  const { error: deleteError } = await supabase
    .from("product_statements")
    .delete()
    .eq("id", id);
  if (deleteError) return { error: deleteError.message };

  // Pembersihan file storage bersifat non-fatal jika file sudah hilang.
  if (storagePaths.length > 0) {
    try {
      const admin = createAdminClient();
      await admin.storage.from(BUCKET_NAME).remove(storagePaths);
    } catch {
      // Abaikan error pembersihan storage
    }
  }

  revalidatePath("/statements");
  invalidateMasterTags(MASTER_CACHE_TAGS.pendingStatements);
  return { ok: true };
}

export async function deleteStatementPhoto(photoId: string) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(photoId).success) {
    return { error: "ID foto tidak valid" };
  }

  const supabase = await createClient();
  const { data: photo, error: readError } = await supabase
    .from("product_statement_photos")
    .select("id, statement_id, storage_path")
    .eq("id", photoId)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!photo) return { error: "Foto bukti tidak ditemukan" };

  if (profile.role !== "super_admin") {
    const { data: statement } = await supabase
      .from("product_statements")
      .select("outlet_id, status")
      .eq("id", photo.statement_id)
      .maybeSingle();
    if (
      !statement ||
      statement.outlet_id !== profile.outlet_id ||
      statement.status !== "pending_spv"
    ) {
      return { error: "Foto tidak dapat dihapus karena surat sudah diproses SPV" };
    }
  }

  const { error: deleteError } = await supabase
    .from("product_statement_photos")
    .delete()
    .eq("id", photoId);
  if (deleteError) return { error: deleteError.message };

  try {
    const admin = createAdminClient();
    await admin.storage.from(BUCKET_NAME).remove([photo.storage_path]);
  } catch {
    // Non-fatal
  }

  revalidatePath("/statements");
  revalidatePath(`/statements/${photo.statement_id}/print`);
  return { ok: true };
}

export type StatementDisposalPreviewItem = {
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  needed: number;
  available: number;
  shortage: number;
};

export type StatementDisposalPreview = {
  movementType: DisposalMovementType;
  items: StatementDisposalPreviewItem[];
  unmappedCount: number;
  hasShortage: boolean;
  error?: string;
};

export async function previewStatementStockDisposalAction(
  statementId: string,
): Promise<StatementDisposalPreview> {
  await requireAdmin();
  if (!UuidSchema.safeParse(statementId).success) {
    return {
      movementType: "adjustment_out",
      items: [],
      unmappedCount: 0,
      hasShortage: false,
      error: "ID surat pernyataan tidak valid",
    };
  }

  const supabase = await createClient();
  const { data: stmt, error: stmtErr } = await supabase
    .from("product_statements")
    .select(
      "id, outlet_id, category_id, product_statement_categories(name), product_statement_items(product_variant_id, qty)",
    )
    .eq("id", statementId)
    .maybeSingle();

  if (stmtErr || !stmt) {
    return {
      movementType: "adjustment_out",
      items: [],
      unmappedCount: 0,
      hasShortage: false,
      error: stmtErr?.message ?? "Surat pernyataan tidak ditemukan",
    };
  }

  const rawCat = (stmt as Record<string, unknown>).product_statement_categories as
    | { name?: string | null }
    | Array<{ name?: string | null }>
    | null;
  const catName = Array.isArray(rawCat) ? rawCat[0]?.name : rawCat?.name;
  const movementType = mapStatementCategoryToDisposalType(catName);

  const rawItems = Array.isArray(
    (stmt as Record<string, unknown>).product_statement_items,
  )
    ? ((stmt as Record<string, unknown>).product_statement_items as Array<{
        product_variant_id: string | null;
        qty: number;
      }>)
    : [];

  const variantIds = Array.from(
    new Set(
      rawItems
        .map((it) => it.product_variant_id)
        .filter((v): v is string => Boolean(v)),
    ),
  );
  if (variantIds.length === 0) {
    return {
      movementType,
      items: [],
      unmappedCount: rawItems.length,
      hasShortage: false,
    };
  }

  const { data: invProducts, error: invErr } = await supabase
    .from("inv_products")
    .select("id, sku, name, unit, variant_id")
    .in("variant_id", variantIds)
    .eq("is_active", true);

  if (invErr) {
    return {
      movementType,
      items: [],
      unmappedCount: 0,
      hasShortage: false,
      error: invErr.message,
    };
  }

  const invByVariant = new Map<
    string,
    { id: string; sku: string; name: string; unit: string }
  >();
  for (const p of (invProducts ?? []) as Array<Record<string, unknown>>) {
    if (p.variant_id) {
      invByVariant.set(String(p.variant_id), {
        id: String(p.id),
        sku: String(p.sku),
        name: String(p.name),
        unit: String(p.unit ?? "pcs"),
      });
    }
  }

  const neededByProd = new Map<
    string,
    { meta: { id: string; sku: string; name: string; unit: string }; qty: number }
  >();
  let unmappedCount = 0;
  for (const it of rawItems) {
    const mapped = it.product_variant_id
      ? invByVariant.get(it.product_variant_id)
      : undefined;
    if (!mapped) {
      unmappedCount += 1;
      continue;
    }
    const existing = neededByProd.get(mapped.id);
    if (existing) {
      existing.qty += Number(it.qty ?? 0);
    } else {
      neededByProd.set(mapped.id, { meta: mapped, qty: Number(it.qty ?? 0) });
    }
  }

  const prodIds = Array.from(neededByProd.keys());
  if (prodIds.length === 0) {
    return {
      movementType,
      items: [],
      unmappedCount,
      hasShortage: false,
    };
  }

  const { data: stockRows, error: stockErr } = await supabase
    .from("v_inv_stock_per_location")
    .select("product_id, total_qty")
    .eq("location_id", String((stmt as Record<string, unknown>).outlet_id))
    .in("product_id", prodIds);

  if (stockErr) {
    return {
      movementType,
      items: [],
      unmappedCount,
      hasShortage: false,
      error: stockErr.message,
    };
  }

  const availMap = new Map<string, number>();
  for (const r of (stockRows ?? []) as Array<Record<string, unknown>>) {
    availMap.set(String(r.product_id), Number(r.total_qty ?? 0));
  }

  const items: StatementDisposalPreviewItem[] = prodIds.map((pid) => {
    const entry = neededByProd.get(pid)!;
    const available = availMap.get(pid) ?? 0;
    const shortage = Math.max(0, entry.qty - available);
    return {
      productId: pid,
      sku: entry.meta.sku,
      productName: entry.meta.name,
      unit: entry.meta.unit,
      needed: entry.qty,
      available,
      shortage,
    };
  });

  return {
    movementType,
    items,
    unmappedCount,
    hasShortage: items.some((it) => it.shortage > 0),
  };
}

export async function approveProductStatement(
  id: string,
  rawInput: {
    spv_name: string;
    use_saved_signature?: boolean;
    signature_data?: string | null;
    save_as_default?: boolean;
    spv_notes?: string;
    stock_disposal_mode?: "available" | "skip";
  },
) {
  const profile = await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID surat pernyataan tidak valid" };
  }

  const parsed = ApproveInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data persetujuan tidak valid" };
  }

  const supabase = await createClient();
  let finalSignatureData = "";

  if (parsed.data.use_saved_signature) {
    const { data: savedProfile, error: savedError } = await supabase
      .from("spv_signature_profiles")
      .select("signature_data")
      .eq("user_id", profile.id)
      .maybeSingle();
    if (savedError) return { error: savedError.message };
    if (!savedProfile?.signature_data) {
      return { error: "Belum ada tanda tangan SPV yang tersimpan" };
    }
    finalSignatureData = savedProfile.signature_data;
  } else {
    const sig = validateSignatureDataUrl(parsed.data.signature_data);
    if (!sig.valid) {
      return { error: sig.error };
    }
    finalSignatureData = sig.value;
  }

  if (parsed.data.save_as_default && !parsed.data.use_saved_signature) {
    const { error: saveProfileError } = await supabase
      .from("spv_signature_profiles")
      .upsert(
        {
          user_id: profile.id,
          signer_name: parsed.data.spv_name,
          signature_data: finalSignatureData,
        },
        { onConflict: "user_id" },
      );
    if (saveProfileError) {
      return { error: `Gagal menyimpan TTD default: ${saveProfileError.message}` };
    }
  }

  const { error: updateError } = await supabase
    .from("product_statements")
    .update({
      status: "approved",
      spv_user_id: profile.id,
      spv_name: parsed.data.spv_name,
      spv_signature_data: finalSignatureData,
      spv_signed_at: new Date().toISOString(),
      spv_notes: parsed.data.spv_notes || null,
    })
    .eq("id", id);

  if (updateError) return { error: updateError.message };

  let stockDisposal: Record<string, unknown> | null = null;
  let stockDisposalError: string | undefined;
  try {
    const { data: dispData, error: dispErr } = await supabase.rpc(
      "fn_inv_apply_statement_disposal",
      {
        p_statement_id: id,
        p_mode: parsed.data.stock_disposal_mode,
      },
    );
    if (dispErr) {
      stockDisposalError = dispErr.message;
    } else {
      stockDisposal = (dispData ?? null) as Record<string, unknown> | null;
      revalidatePath("/inventory");
      revalidatePath("/inventory/stock");
      revalidatePath("/inventory/eod");
      revalidatePath("/inventory/matrix");
      revalidatePath("/inventory/activity");
      revalidatePath("/dashboard");
    }
  } catch (err) {
    stockDisposalError = err instanceof Error ? err.message : String(err);
  }

  revalidatePath("/statements");
  revalidatePath(`/statements/${id}/print`);
  invalidateMasterTags(MASTER_CACHE_TAGS.pendingStatements);
  return {
    ok: true,
    stockDisposal,
    ...(stockDisposalError ? { stockDisposalError } : {}),
  };
}

export async function rejectProductStatement(
  id: string,
  rawInput: { spv_name: string; spv_notes: string },
) {
  const profile = await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID surat pernyataan tidak valid" };
  }

  const parsed = RejectInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Alasan penolakan wajib diisi" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("product_statements")
    .update({
      status: "rejected",
      spv_user_id: profile.id,
      spv_name: parsed.data.spv_name,
      spv_signature_data: null,
      spv_signed_at: null,
      spv_notes: parsed.data.spv_notes,
    })
    .eq("id", id);

  if (error) return { error: error.message };

  revalidatePath("/statements");
  revalidatePath(`/statements/${id}/print`);
  invalidateMasterTags(MASTER_CACHE_TAGS.pendingStatements);
  return { ok: true };
}

export async function reopenProductStatement(id: string) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID surat pernyataan tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("product_statements")
    .update({
      status: "pending_spv",
      spv_user_id: null,
      spv_name: null,
      spv_signature_data: null,
      spv_signed_at: null,
      spv_notes: null,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return {
        error:
          "Tidak dapat membuka kembali surat karena link Google Review sudah digunakan pada berita acara aktif lain",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/statements");
  revalidatePath(`/statements/${id}/print`);
  invalidateMasterTags(MASTER_CACHE_TAGS.pendingStatements);
  return { ok: true };
}

export async function saveSpvSignatureProfile(rawInput: {
  signer_name: string;
  signature_data: string;
}) {
  const profile = await requireAdmin();
  const parsed = SpvProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tanda tangan tidak valid" };
  }

  const sig = validateSignatureDataUrl(parsed.data.signature_data);
  if (!sig.valid) {
    return { error: sig.error };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("spv_signature_profiles")
    .upsert(
      {
        user_id: profile.id,
        signer_name: parsed.data.signer_name,
        signature_data: sig.value,
      },
      { onConflict: "user_id" },
    );

  if (error) return { error: error.message };

  revalidatePath("/statements");
  return { ok: true };
}

export async function deleteSpvSignatureProfile() {
  const profile = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("spv_signature_profiles")
    .delete()
    .eq("user_id", profile.id);

  if (error) return { error: error.message };

  revalidatePath("/statements");
  return { ok: true };
}

export async function createStatementCategory(formData: FormData) {
  await requireAdmin();
  const parsed = CategorySchema.safeParse({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    color: String(formData.get("color") ?? "#64748b"),
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data kategori tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("product_statement_categories").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
    color: parsed.data.color,
    sort_order: parsed.data.sort_order,
  });
  if (error) {
    if (error.code === "23505") {
      return { error: "Nama kategori ini sudah ada" };
    }
    return { error: error.message };
  }

  invalidateMasterTags(MASTER_CACHE_TAGS.statementCategories);
  revalidatePath("/statements");
  return { ok: true };
}

export async function updateStatementCategory(id: string, formData: FormData) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID kategori tidak valid" };
  }

  const parsed = CategorySchema.safeParse({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    color: String(formData.get("color") ?? "#64748b"),
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data kategori tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("product_statement_categories")
    .select("id, is_active")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "Kategori tidak ditemukan" };

  const rawActive = formData.get("is_active");
  const isActive =
    rawActive === null ? existing.is_active : String(rawActive) === "true";

  const { error } = await supabase
    .from("product_statement_categories")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      color: parsed.data.color,
      sort_order: parsed.data.sort_order,
      is_active: isActive,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama kategori ini sudah ada" };
    }
    return { error: error.message };
  }

  invalidateMasterTags(MASTER_CACHE_TAGS.statementCategories);
  revalidatePath("/statements");
  return { ok: true };
}

export async function deleteStatementCategory(id: string) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID kategori tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("product_statement_categories")
    .delete()
    .eq("id", id);
  if (error) return { error: error.message };

  invalidateMasterTags(MASTER_CACHE_TAGS.statementCategories);
  revalidatePath("/statements");
  return { ok: true };
}
