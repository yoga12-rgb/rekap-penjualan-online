"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { isValidDateKey, wibEndOfDay, wibStartOfDay } from "@/lib/date";
import { getCachedAllLocations, getCachedInvProducts } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { parseWibDateTimeToIso } from "../inventoryData";
import type { SaleHistoryRow } from "./salesUtils";

const SaleItemSchema = z.object({
  product_id: z.string().uuid("Produk tidak valid"),
  quantity: z.coerce
    .number()
    .int("Qty harus bilangan bulat")
    .min(1, "Qty minimal 1")
    .max(999_999),
  override_batch_id: z.string().uuid("Batch tidak valid").nullable().optional(),
  discount_percent: z.coerce.number().min(0).max(100).optional(),
});

const CreateSaleSchema = z.object({
  location_id: z.string().uuid("Pilih outlet"),
  occurred_at: z.string().trim().min(1, "Waktu transaksi wajib diisi"),
  notes: z.string().trim().max(500).nullable().optional(),
  sale_type: z
    .enum(["regular", "preorder_corporate", "clearance"])
    .default("regular"),
  discount_percent: z.coerce.number().min(0).max(100).default(0),
  items: z.array(SaleItemSchema).min(1, "Minimal satu item penjualan"),
});

export type CreateInventorySaleInput = z.input<typeof CreateSaleSchema>;

export async function createInventorySaleAction(input: CreateInventorySaleInput) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (isCentralKitchenProfile(profile)) {
    return { error: "Akun Produksi (Central Kitchen) tidak dapat mencatat penjualan." };
  }

  const parsed = CreateSaleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data penjualan stok tidak valid",
    };
  }

  const data = parsed.data;
  if (profile.role !== "super_admin" && profile.outlet_id !== data.location_id) {
    return { error: "Anda hanya bisa mencatat penjualan di outlet sendiri." };
  }

  const occurredIso = parseWibDateTimeToIso(data.occurred_at);
  if (!occurredIso) {
    return { error: "Format tanggal/waktu transaksi tidak valid." };
  }

  const supabase = await createClient();
  const { data: saleId, error } = await supabase.rpc("fn_inv_record_sale", {
    p_location_id: data.location_id,
    p_occurred_at: occurredIso,
    p_notes: data.notes?.trim() || null,
    p_sale_type: data.sale_type,
    p_discount_percent:
      data.sale_type === "clearance" ? data.discount_percent : 0,
    p_items: data.items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
      override_batch_id: item.override_batch_id ?? null,
      ...(data.sale_type === "clearance" && item.discount_percent !== undefined
        ? { discount_percent: item.discount_percent }
        : {}),
    })),
  });

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/dashboard");

  return { ok: true, saleId: String(saleId ?? "") };
}

export async function voidInventorySaleAction(
  saleId: string,
  reason: string | null,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(saleId).success) {
    return { error: "ID transaksi tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_void_sale", {
    p_sale_id: saleId,
    p_reason: reason?.trim() || null,
  });

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/dashboard");

  return { ok: true };
}

export async function loadSalesHistoryAction(
  dateKey: string,
  outletId?: string | null,
): Promise<{ rows: SaleHistoryRow[]; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { rows: [], error: lockedErr };
  if (isCentralKitchenProfile(profile)) {
    return { rows: [], error: "Akses riwayat penjualan hanya untuk outlet retail." };
  }
  if (!isValidDateKey(dateKey)) {
    return { rows: [], error: "Format tanggal tidak valid." };
  }

  const supabase = await createClient();
  let query = supabase
    .from("inv_sales")
    .select(
      "id, location_id, occurred_at, notes, sale_type, discount_percent, created_by, voided_at, voided_by, void_reason, inv_sale_items(product_id, quantity)",
    )
    .gte("occurred_at", wibStartOfDay(dateKey))
    .lte("occurred_at", wibEndOfDay(dateKey))
    .order("occurred_at", { ascending: false })
    .limit(200);

  if (profile.role === "super_admin" && outletId && z.string().uuid().safeParse(outletId).success) {
    query = query.eq("location_id", outletId);
  }

  const [salesRes, locationsRes, productsRes] = await Promise.all([
    query,
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (salesRes.error) {
    return { rows: [], error: salesRes.error.message };
  }

  const rawRows = (salesRes.data ?? []) as Array<Record<string, unknown>>;
  const actorIds = Array.from(
    new Set(
      rawRows
        .flatMap((r) => [
          r.created_by ? String(r.created_by) : null,
          r.voided_by ? String(r.voided_by) : null,
        ])
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const actorNameMap = new Map<string, string>();
  if (actorIds.length > 0) {
    const admin = createAdminClient();
    const { data: profilesData } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);
    for (const p of (profilesData ?? []) as Array<Record<string, unknown>>) {
      actorNameMap.set(String(p.id), p.full_name ? String(p.full_name) : "User");
    }
  }

  const locationMap = new Map(locationsRes.data.map((l) => [l.id, l]));
  const productMap = new Map(productsRes.data.map((p) => [p.id, p]));

  const rows: SaleHistoryRow[] = rawRows.map((r) => {
    const loc = locationMap.get(String(r.location_id));
    const itemsRaw = Array.isArray(r.inv_sale_items)
      ? (r.inv_sale_items as Array<Record<string, unknown>>)
      : [];
    const createdBy = r.created_by ? String(r.created_by) : null;
    const voidedBy = r.voided_by ? String(r.voided_by) : null;
    return {
      id: String(r.id),
      location_id: String(r.location_id),
      location_name: loc?.name ?? "Outlet",
      location_code: loc?.code ?? null,
      occurred_at: String(r.occurred_at),
      notes: r.notes ? String(r.notes) : null,
      sale_type:
        r.sale_type === "preorder_corporate" || r.sale_type === "clearance"
          ? r.sale_type
          : "regular",
      discount_percent: Number(r.discount_percent ?? 0),
      created_by: createdBy,
      created_by_name: createdBy ? (actorNameMap.get(createdBy) ?? null) : null,
      voided_at: r.voided_at ? String(r.voided_at) : null,
      voided_by_name: voidedBy ? (actorNameMap.get(voidedBy) ?? null) : null,
      void_reason: r.void_reason ? String(r.void_reason) : null,
      items: itemsRaw.map((it) => {
        const pid = String(it.product_id);
        const prod = productMap.get(pid);
        return {
          product_id: pid,
          product_name: prod?.name ?? "Produk",
          unit: prod?.unit ?? "pcs",
          quantity: Number(it.quantity ?? 0),
        };
      }),
    };
  });

  return { rows };
}
