"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { createClient } from "@/lib/supabase/server";

const TransferItemSchema = z.object({
  source_batch_id: z.string().uuid("Batch sumber tidak valid"),
  quantity: z.coerce
    .number()
    .int("Qty harus bilangan bulat")
    .min(1, "Qty minimal 1")
    .max(999_999),
});

const CreateTransferSchema = z
  .object({
    from_location_id: z.string().uuid("Pilih lokasi asal"),
    to_location_id: z.string().uuid("Pilih lokasi tujuan"),
    mode: z.enum(["one_way", "two_way"]),
    notes: z.string().trim().max(500).nullable().optional(),
    items: z.array(TransferItemSchema).min(1, "Minimal satu item transfer"),
  })
  .refine((d) => d.from_location_id !== d.to_location_id, {
    message: "Lokasi asal dan tujuan harus berbeda",
  });

const ConfirmItemSchema = z.object({
  item_id: z.string().uuid("ID item tidak valid"),
  received_qty: z.coerce
    .number()
    .int("Qty diterima harus bilangan bulat")
    .min(0, "Qty diterima minimal 0"),
  loss_reason: z.string().trim().max(300).nullable().optional(),
});

function revalidateTransferPaths(transferId?: string) {
  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/inventory/transfers");
  if (transferId) {
    revalidatePath(`/inventory/transfers/${transferId}`);
  }
  revalidatePath("/dashboard");
}

export async function createTransferAction(
  input: z.input<typeof CreateTransferSchema>,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = CreateTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data transfer tidak valid",
    };
  }

  const data = parsed.data;
  const isAdmin = profile.role === "super_admin";

  if (data.mode === "one_way" && !isAdmin) {
    return {
      error: "Hanya Super Admin yang dapat membuat transfer langsung (1-arah).",
    };
  }
  if (!isAdmin && profile.outlet_id !== data.from_location_id) {
    return {
      error: "Anda hanya bisa membuat transfer dari lokasi sendiri.",
    };
  }

  const batchIds = data.items.map((it) => it.source_batch_id);
  if (new Set(batchIds).size !== batchIds.length) {
    return { error: "Terdapat batch sumber duplikat dalam daftar item." };
  }

  const supabase = await createClient();
  const { data: batches, error: batchError } = await supabase
    .from("inv_stock_batches")
    .select("id")
    .eq("location_id", data.from_location_id)
    .in("id", batchIds);

  if (batchError) return { error: batchError.message };
  if ((batches ?? []).length !== batchIds.length) {
    return { error: "Ada batch yang tidak berada di lokasi asal transfer." };
  }

  const { data: transferId, error } = await supabase.rpc(
    "fn_inv_create_transfer",
    {
      p_from_location_id: data.from_location_id,
      p_to_location_id: data.to_location_id,
      p_mode: data.mode,
      p_notes: data.notes?.trim() || null,
      p_items: data.items,
    },
  );

  if (error) return { error: error.message };

  const newId = String(transferId ?? "");
  revalidateTransferPaths(newId);
  return { ok: true, transferId: newId };
}

export async function shipTransferAction(
  transferId: string,
  courierName?: string | null,
  deliverySession?: "morning" | "afternoon" | null,
  deliveryMethod?: "internal_ops" | "third_party" | null,
  shippingCost?: number | null,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(transferId).success) {
    return { error: "ID transfer tidak valid." };
  }
  const safeCost = Math.max(0, Math.round(Number(shippingCost ?? 0) || 0));

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_ship_transfer", {
    p_transfer_id: transferId,
    p_courier_name: courierName?.trim() || null,
    p_delivery_session: deliverySession ?? null,
    p_delivery_method: deliveryMethod ?? null,
    p_shipping_cost: safeCost,
  });
  if (error) return { error: error.message };

  revalidateTransferPaths(transferId);
  revalidatePath("/inventory/production");
  return { ok: true };
}

const BulkShipSchema = z.object({
  transfer_ids: z
    .array(z.string().uuid("ID transfer tidak valid"))
    .min(1, "Pilih minimal satu surat transfer")
    .max(50, "Maksimal 50 surat sekaligus"),
  courier_name: z.string().trim().max(100).nullable().optional(),
  delivery_session: z.enum(["morning", "afternoon"]).nullable().optional(),
  delivery_method: z.enum(["internal_ops", "third_party"]).nullable().optional(),
  shipping_cost: z.coerce.number().min(0, "Ongkir tidak boleh negatif").default(0),
});

export async function bulkShipTransfersAction(
  input: z.input<typeof BulkShipSchema>,
): Promise<{ ok?: true; count?: number; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = BulkShipSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data kirim massal tidak valid.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_ship_transfers_bulk", {
    p_transfer_ids: parsed.data.transfer_ids,
    p_courier_name: parsed.data.courier_name?.trim() || null,
    p_delivery_session: parsed.data.delivery_session ?? null,
    p_delivery_method: parsed.data.delivery_method ?? null,
    p_shipping_cost: Math.round(parsed.data.shipping_cost),
  });

  if (error) return { error: error.message };

  revalidateTransferPaths();
  revalidatePath("/inventory/production");
  return { ok: true, count: Number(data ?? parsed.data.transfer_ids.length) };
}

const UpdateTransferShippingSchema = z.object({
  transfer_id: z.string().uuid("ID transfer tidak valid"),
  delivery_method: z.enum(["internal_ops", "third_party"]).nullable().optional(),
  courier_name: z.string().trim().max(100).nullable().optional(),
  delivery_session: z.enum(["morning", "afternoon"]).nullable().optional(),
  shipping_cost: z.coerce.number().min(0, "Ongkir tidak boleh negatif").default(0),
});

export async function updateTransferShippingAction(
  input: z.input<typeof UpdateTransferShippingSchema>,
): Promise<{ ok?: true; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = UpdateTransferShippingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Data pengiriman tidak valid.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_update_transfer_shipping", {
    p_transfer_id: parsed.data.transfer_id,
    p_delivery_method: parsed.data.delivery_method ?? null,
    p_courier_name: parsed.data.courier_name?.trim() || null,
    p_delivery_session: parsed.data.delivery_session ?? null,
    p_shipping_cost: Math.round(parsed.data.shipping_cost),
  });
  if (error) return { error: error.message };

  revalidateTransferPaths(parsed.data.transfer_id);
  revalidatePath("/inventory/production");
  return { ok: true };
}

export async function confirmTransferAction(
  transferId: string,
  items?: Array<{
    item_id: string;
    received_qty: number;
    loss_reason?: string | null;
  }>,
): Promise<{
  ok?: true;
  error?: string;
  onlineSyncSummary?: {
    total_checked: number;
    synced_count: number;
    partial_count: number;
    still_pending_count: number;
  } | null;
}> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(transferId).success) {
    return { error: "ID transfer tidak valid." };
  }

  let validatedItems: Array<{
    item_id: string;
    received_qty: number;
    loss_reason: string | null;
  }> | null = null;

  if (items && items.length > 0) {
    const parsed = z.array(ConfirmItemSchema).min(1).safeParse(items);
    if (!parsed.success) {
      return {
        error: parsed.error.issues[0]?.message ?? "Item konfirmasi tidak valid",
      };
    }
    validatedItems = parsed.data.map((it) => ({
      item_id: it.item_id,
      received_qty: it.received_qty,
      loss_reason: it.loss_reason?.trim() || null,
    }));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_confirm_transfer", {
    p_transfer_id: transferId,
    p_items: validatedItems,
  });
  if (error) return { error: error.message };

  // Auto-sinkron order online tertunda di outlet tujuan (non-blocking)
  let onlineSyncSummary: {
    total_checked: number;
    synced_count: number;
    partial_count: number;
    still_pending_count: number;
  } | null = null;
  try {
    const { data: trRow } = await supabase
      .from("inv_transfers")
      .select("to_location_id")
      .eq("id", transferId)
      .maybeSingle();
    const toLoc = (trRow as { to_location_id?: string } | null)?.to_location_id;
    if (toLoc) {
      const { data: syncData, error: syncErr } = await supabase.rpc(
        "fn_inv_sync_pending_online_orders_for_outlet",
        { p_outlet_id: toLoc },
      );
      if (!syncErr && syncData && typeof syncData === "object") {
        onlineSyncSummary = syncData as typeof onlineSyncSummary;
        revalidatePath("/transactions");
        revalidatePath("/inventory/eod");
        revalidatePath("/inventory/matrix");
        revalidatePath("/inventory/activity");
      }
    }
  } catch {
    // Non-blocking: kegagalan auto-sync tidak membatalkan konfirmasi terima
  }

  revalidateTransferPaths(transferId);
  return { ok: true, onlineSyncSummary };
}

export async function cancelTransferAction(transferId: string) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(transferId).success) {
    return { error: "ID transfer tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_cancel_transfer", {
    p_transfer_id: transferId,
  });
  if (error) return { error: error.message };

  revalidateTransferPaths(transferId);
  return { ok: true };
}

export async function rejectTransferAction(
  transferId: string,
  reason?: string | null,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(transferId).success) {
    return { error: "ID transfer tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_reject_transfer", {
    p_transfer_id: transferId,
    p_reason: reason?.trim() || null,
  });
  if (error) return { error: error.message };

  revalidateTransferPaths(transferId);
  return { ok: true };
}

export async function updateTransferItemsAction(
  transferId: string,
  items: Array<{ source_batch_id: string; quantity: number }>,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(transferId).success) {
    return { error: "ID transfer tidak valid." };
  }

  const parsed = z
    .array(TransferItemSchema)
    .min(1, "Minimal satu item transfer wajib diisi")
    .safeParse(items);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Item transfer tidak valid",
    };
  }

  const batchIds = parsed.data.map((it) => it.source_batch_id);
  if (new Set(batchIds).size !== batchIds.length) {
    return { error: "Terdapat batch sumber duplikat dalam daftar item." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_update_transfer_items", {
    p_transfer_id: transferId,
    p_items: parsed.data,
  });
  if (error) return { error: error.message };

  revalidateTransferPaths(transferId);
  return { ok: true };
}
