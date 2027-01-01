"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { createClient } from "@/lib/supabase/server";

const DisposalSchema = z.object({
  product_id: z.string().uuid("Produk tidak valid"),
  location_id: z.string().uuid("Lokasi tidak valid"),
  movement_type: z.enum([
    "expired_out",
    "damage_out",
    "compliment_out",
    "tester_out",
  ]),
  quantity: z.coerce
    .number()
    .int("Kuantitas harus bilangan bulat")
    .min(1, "Kuantitas minimal 1")
    .max(999_999),
  batch_id: z.string().uuid("Batch tidak valid").nullable().optional(),
  notes: z.string().trim().max(500, "Catatan maksimal 500 karakter").nullable().optional(),
});

export type RecordDisposalInput = z.input<typeof DisposalSchema>;

export async function recordDisposalAction(input: RecordDisposalInput) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = DisposalSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data disposal tidak valid",
    };
  }

  const data = parsed.data;
  const isAdmin = profile.role === "super_admin";
  if (!isAdmin && profile.outlet_id !== data.location_id) {
    return { error: "Anda hanya bisa mencatat disposal di lokasi sendiri." };
  }

  const supabase = await createClient();

  if (data.batch_id) {
    const { data: batch, error: batchError } = await supabase
      .from("inv_stock_batches")
      .select("id")
      .eq("id", data.batch_id)
      .eq("product_id", data.product_id)
      .eq("location_id", data.location_id)
      .maybeSingle();

    if (batchError) return { error: batchError.message };
    if (!batch) {
      return { error: "Batch tidak ditemukan pada produk atau lokasi tersebut." };
    }
  }

  const { data: qtyTaken, error } = await supabase.rpc("fn_inv_record_disposal", {
    p_product_id: data.product_id,
    p_location_id: data.location_id,
    p_quantity: data.quantity,
    p_movement_type: data.movement_type,
    p_batch_id: data.batch_id ?? null,
    p_notes: data.notes?.trim() || null,
    p_occurred_at: new Date().toISOString(),
  });

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/inventory/transfers");
  revalidatePath("/dashboard");

  return { ok: true, quantityTaken: Number(qtyTaken ?? data.quantity) };
}
