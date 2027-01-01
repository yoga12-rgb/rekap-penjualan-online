"use server";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import {
  checkInventoryActionAccess,
  isInventoryEnabledForProfile,
} from "@/lib/inventoryAccess";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isValidTransactionTimestamp, wibLocalToIso } from "@/lib/date";
import { generateUUID } from "@/lib/utils";
import { splitFeeProportional } from "./transactionFormUtils";
import type { OrderSyncStatusRecord } from "./transactionData";

export type OrderSyncRpcResult = {
  status: OrderSyncStatusRecord["status"] | "voided";
  inv_sale_id?: string | null;
  deducted_count?: number;
  missing_items?: OrderSyncStatusRecord["missing_items"];
};

function revalidateInventoryAfterOrderSync() {
  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/inventory/eod");
  revalidatePath("/inventory/matrix");
  revalidatePath("/inventory/activity");
  revalidatePath("/inventory/production");
}

async function runOnlineOrderStockSync(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orderId: string,
): Promise<{
  stockSync: OrderSyncRpcResult | null;
  stockSyncError?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("fn_inv_sync_online_order", {
      p_order_id: orderId,
    });
    if (error) {
      return { stockSync: null, stockSyncError: error.message };
    }
    revalidateInventoryAfterOrderSync();
    return { stockSync: (data ?? null) as OrderSyncRpcResult | null };
  } catch (err) {
    return {
      stockSync: null,
      stockSyncError: err instanceof Error ? err.message : String(err),
    };
  }
}

const ItemSchema = z.object({
  id: z.string().uuid().optional(),
  product_variant_id: z.string().uuid(),
  qty: z.coerce.number().int().positive(),
  initial_price: z.coerce.number().nonnegative(),
});

const OrderSchema = z.object({
  outlet_id: z.string().uuid(),
  order_number: z.string().trim().max(80).optional(),
  food_merchant_id: z.string().uuid(),
  transaction_date: z
    .string()
    .trim()
    .min(1, "Tanggal transaksi wajib diisi")
    .refine(
      isValidTransactionTimestamp,
      "Tanggal transaksi tidak valid (pastikan tahun antara 2020–2100)",
    ),
  deduction_fee: z.coerce.number().nonnegative(),
  is_fake: z.boolean().default(false),
  is_preorder: z.boolean().default(false),
  company_expense: z.coerce.number().nonnegative().default(0),
  items: z
    .array(ItemSchema)
    .min(1, "Minimal 1 item transaksi")
    .max(100, "Maksimal 100 item per transaksi"),
});

const UpdateOrderSchema = OrderSchema.extend({
  order_id: z.string().uuid(),
});

export async function createOrder(payload: unknown) {
  const profile = await requireProfile();
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);
  const supabase = await createClient();

  const parsed = OrderSchema.safeParse(payload);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid" };

  let outlet_id = parsed.data.outlet_id;
  if (profile.role === "kasir") {
    if (!profile.outlet_id)
      return { error: "Profil kasir belum diassign ke outlet" };
    outlet_id = profile.outlet_id;
  }

  const { items, food_merchant_id, transaction_date, deduction_fee, is_fake, is_preorder, company_expense } =
    parsed.data;
  const order_number = parsed.data.order_number?.trim() || null;
  const grosses = items.map((it) => ({ gross: it.qty * it.initial_price }));
  const totalGross = grosses.reduce((sum, item) => sum + item.gross, 0);
  if (deduction_fee > totalGross) {
    return { error: "Potongan/komisi tidak boleh melebihi total omset" };
  }
  const netTotal = totalGross - deduction_fee;
  if (is_fake && (company_expense || 0) < netTotal) {
    return {
      error: "Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih",
    };
  }
  const fees = splitFeeProportional(grosses, deduction_fee);
  const companyExpenses = splitFeeProportional(grosses, company_expense || 0);

  const variantIds = items.map(it => it.product_variant_id);
  const { data: variants } = await supabase.from('product_variants').select('id, hpp').in('id', variantIds);
  const hppMap = new Map(variants?.map(v => [v.id, v.hpp]) || []);

  const order_id = generateUUID();
  const tx_iso = wibLocalToIso(transaction_date);

  const rows = items.map((it, i) => ({
    order_id,
    order_number,
    outlet_id,
    food_merchant_id,
    transaction_date: tx_iso,
    product_variant_id: it.product_variant_id,
    qty: it.qty,
    initial_price: it.initial_price,
    deduction_fee: fees[i],
    is_fake,
    is_preorder: inventoryEnabled && !is_fake ? is_preorder : false,
    company_expense: companyExpenses[i],
    total_hpp: is_fake ? 0 : (hppMap.get(it.product_variant_id) || 0) * it.qty,
    created_by: profile.id,
  }));

  const { error } = await supabase.from("transactions").insert(rows);
  if (error) return { error: error.message };

  const syncRes: {
    stockSync?: OrderSyncRpcResult | null;
    stockSyncError?: string;
  } = inventoryEnabled
    ? await runOnlineOrderStockSync(supabase, order_id)
    : {};

  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return { ok: true, orderId: order_id, ...syncRes };
}

export async function updateOrder(payload: unknown) {
  const profile = await requireProfile();
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);
  const supabase = await createClient();

  const parsed = UpdateOrderSchema.safeParse(payload);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid" };

  const { order_id, items, food_merchant_id, transaction_date, deduction_fee, is_fake, is_preorder, company_expense } =
    parsed.data;
  const order_number = parsed.data.order_number?.trim() || null;
  const grosses = items.map((it) => ({ gross: it.qty * it.initial_price }));
  const totalGross = grosses.reduce((sum, item) => sum + item.gross, 0);
  if (deduction_fee > totalGross) {
    return { error: "Potongan/komisi tidak boleh melebihi total omset" };
  }
  const netTotal = totalGross - deduction_fee;
  if (is_fake && (company_expense || 0) < netTotal) {
    return {
      error: "Pengeluaran perusahaan tidak boleh lebih kecil dari pendapatan bersih",
    };
  }

  const variantIds = [...new Set(items.map((it) => it.product_variant_id))];
  const [
    { data: existingRows, error: readError },
    { data: variants, error: variantsError },
  ] = await Promise.all([
    supabase.from("transactions").select("id").eq("order_id", order_id),
    supabase.from("product_variants").select("id, hpp").in("id", variantIds),
  ]);
  if (readError) return { error: readError.message };
  if (variantsError) return { error: variantsError.message };
  if (!existingRows?.length) return { error: "Transaksi tidak ditemukan" };

  let outlet_id = parsed.data.outlet_id;
  if (profile.role === "kasir") {
    if (!profile.outlet_id)
      return { error: "Profil kasir belum diassign ke outlet" };
    outlet_id = profile.outlet_id;
  }

  const fees = splitFeeProportional(grosses, deduction_fee);
  const companyExpenses = splitFeeProportional(grosses, company_expense || 0);
  const tx_iso = wibLocalToIso(transaction_date);
  const existingIds = new Set(existingRows.map((row) => row.id));
  const keptIds = new Set(items.map((item) => item.id).filter(Boolean));
  const hppMap = new Map(variants?.map((v) => [v.id, v.hpp]) || []);

  const toUpdate: Array<{ id: string; row: Record<string, unknown> }> = [];
  const toInsert: Array<Record<string, unknown>> = [];

  for (const [i, item] of items.entries()) {
    const baseRow = {
      order_id,
      order_number,
      outlet_id,
      food_merchant_id,
      transaction_date: tx_iso,
      product_variant_id: item.product_variant_id,
      qty: item.qty,
      initial_price: item.initial_price,
      deduction_fee: fees[i],
      is_fake,
      company_expense: companyExpenses[i],
      total_hpp: is_fake ? 0 : (hppMap.get(item.product_variant_id) || 0) * item.qty,
    };

    if (item.id && existingIds.has(item.id)) {
      const updateRow = inventoryEnabled
        ? { ...baseRow, is_preorder: is_fake ? false : is_preorder }
        : is_fake
          ? { ...baseRow, is_preorder: false }
          : baseRow;
      toUpdate.push({ id: item.id, row: updateRow });
    } else {
      toInsert.push({
        ...baseRow,
        is_preorder: inventoryEnabled && !is_fake ? is_preorder : false,
        created_by: profile.id,
      });
    }
  }

  const removedIds = [...existingIds].filter((id) => !keptIds.has(id));

  const writePromises: Array<PromiseLike<{ error: { message: string } | null }>> = [
    ...toUpdate.map(({ id, row }) =>
      supabase.from("transactions").update(row).eq("id", id),
    ),
  ];

  if (toInsert.length) {
    writePromises.push(supabase.from("transactions").insert(toInsert));
  }

  const writeResults = await Promise.all(writePromises);
  const failedWrite = writeResults.find((res) => res.error);
  if (failedWrite?.error) return { error: failedWrite.error.message };

  if (removedIds.length) {
    const { error: deleteError } = await supabase
      .from("transactions")
      .delete()
      .in("id", removedIds);
    if (deleteError) return { error: deleteError.message };
  }

  const syncRes: {
    stockSync?: OrderSyncRpcResult | null;
    stockSyncError?: string;
  } = inventoryEnabled
    ? await runOnlineOrderStockSync(supabase, order_id)
    : {};

  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return { ok: true, orderId: order_id, ...syncRes };
}

export async function deleteOrder(orderId: string) {
  const profile = await requireProfile();
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);

  // Validasi format UUID
  const uuidResult = z.string().uuid().safeParse(orderId);
  if (!uuidResult.success) return { error: "ID transaksi tidak valid" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("order_id", orderId);
  if (error) return { error: error.message };

  let stockVoidError: string | undefined;
  if (inventoryEnabled) {
    try {
      const { error: voidErr } = await supabase.rpc(
        "fn_inv_void_online_order_stock",
        {
          p_order_id: orderId,
          p_reason: "Transaksi online dihapus",
        },
      );
      if (voidErr) {
        stockVoidError = voidErr.message;
      } else {
        revalidateInventoryAfterOrderSync();
      }
    } catch (err) {
      stockVoidError = err instanceof Error ? err.message : String(err);
    }
  }

  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return stockVoidError ? { ok: true, stockVoidError } : { ok: true };
}

export async function syncOnlineOrderStockAction(orderId: string) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const uuidResult = z.string().uuid().safeParse(orderId);
  if (!uuidResult.success) return { error: "ID transaksi tidak valid" };

  const supabase = await createClient();
  const syncRes = await runOnlineOrderStockSync(supabase, orderId);
  if (syncRes.stockSyncError) {
    return { error: syncRes.stockSyncError };
  }

  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return { ok: true, stockSync: syncRes.stockSync };
}
