"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseWibDateTimeToIso } from "../inventoryData";

const RawItemSchema = z.object({
  location_id: z.string().uuid("Lokasi tidak valid"),
  product_id: z.string().uuid("Produk tidak valid"),
  quantity: z.coerce
    .number()
    .int("Kuantitas harus bilangan bulat")
    .min(1, "Kuantitas minimal 1")
    .max(999_999),
  produced_at: z.string().trim().optional().nullable(),
  expires_at: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const BatchSchema = z
  .array(RawItemSchema)
  .min(1, "Minimal 1 item stok awal wajib diisi")
  .max(200, "Maksimal 200 baris per simpan");

export async function recordInitialStockBatch(
  items: Array<{
    location_id: string;
    product_id: string;
    quantity: number | string;
    produced_at?: string | null;
    expires_at?: string | null;
    notes?: string | null;
  }>,
) {
  await requireAdmin();
  const parsed = BatchSchema.safeParse(items);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data stok awal tidak valid",
    };
  }

  const rpcItems: Array<{
    location_id: string;
    product_id: string;
    quantity: number;
    produced_at: string | null;
    expires_at: string | null;
    notes: string | null;
  }> = [];

  for (let i = 0; i < parsed.data.length; i += 1) {
    const item = parsed.data[i];
    const producedIso = item.produced_at
      ? parseWibDateTimeToIso(item.produced_at)
      : null;
    if (item.produced_at && !producedIso) {
      return { error: `Baris #${i + 1}: tanggal produksi tidak valid` };
    }
    const expiresIso = item.expires_at
      ? parseWibDateTimeToIso(item.expires_at)
      : null;
    if (item.expires_at && !expiresIso) {
      return { error: `Baris #${i + 1}: tanggal kedaluwarsa tidak valid` };
    }
    rpcItems.push({
      location_id: item.location_id,
      product_id: item.product_id,
      quantity: item.quantity,
      produced_at: producedIso,
      expires_at: expiresIso,
      notes: item.notes?.trim() || null,
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "fn_inv_initial_stock_entry_batch",
    { p_items: rpcItems },
  );
  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/initial-stock");
  return { ok: true, count: Number(data ?? rpcItems.length) };
}
