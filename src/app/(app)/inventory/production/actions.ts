"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireProductionAccess } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { isValidDateKey, wibEndOfDay, wibStartOfDay } from "@/lib/date";
import {
  getCachedAllLocations,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { parseWibDateTimeToIso } from "../inventoryData";
import {
  DEFAULT_KITCHEN_ORDER_CONFIG,
  mergeKitchenOrderConfig,
  type KitchenOrderConfig,
} from "./kitchenOrder";
import type { ForecastInputs, ProductionShift } from "./productionForecast";

const EMPTY_FORECAST_INPUTS: ForecastInputs = {
  sales_by_day: [],
  active_sale_dates: [],
  outlet_stock: [],
  in_transit: [],
  holidays: [],
  baselines: [],
  stockouts: [],
};

export type ProductionHistoryRow = {
  id: string;
  batchId: string;
  movementType: "production_in" | "entry_in";
  occurredAt: string;
  quantity: number;
  initialQty: number;
  remainingQty: number;
  producedAt: string;
  expiresAt: string | null;
  notes: string | null;
  voided: boolean;
  locationId: string;
  locationCode: string | null;
  locationName: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  isPerishable: boolean;
  createdByName: string | null;
};

function revalidateAllProductionPaths() {
  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/production");
  revalidatePath("/inventory/matrix");
  revalidatePath("/inventory/activity");
  revalidatePath("/inventory/opname");
  revalidatePath("/dashboard");
}

const ProductionItemSchema = z.object({
  product_id: z.string().uuid("Produk tidak valid"),
  quantity: z.coerce
    .number()
    .int("Kuantitas harus bilangan bulat")
    .min(1, "Kuantitas minimal 1")
    .max(999_999, "Kuantitas terlalu besar"),
  expires_at: z.string().trim().nullable().optional(),
});

const RecordProductionBatchSchema = z
  .object({
    location_id: z.string().uuid("Pilih lokasi Central Kitchen"),
    produced_at: z.string().trim().min(1, "Waktu produksi wajib diisi"),
    items: z
      .array(ProductionItemSchema)
      .min(1, "Minimal satu item produksi wajib diisi")
      .max(100, "Maksimal 100 baris per simpan"),
  })
  .superRefine((val, ctx) => {
    const seen = new Set<string>();
    val.items.forEach((it, idx) => {
      if (seen.has(it.product_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", idx, "product_id"],
          message: "Terdapat produk duplikat dalam satu batch produksi",
        });
      }
      seen.add(it.product_id);
    });
  });

export async function recordProductionBatchAction(
  input: z.input<typeof RecordProductionBatchSchema>,
): Promise<{ ok?: true; count?: number; error?: string }> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = RecordProductionBatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data produksi tidak valid.",
    };
  }
  if (
    profile.role !== "super_admin" &&
    profile.outlet_id !== parsed.data.location_id
  ) {
    return { error: "Akun produksi hanya dapat mencatat di lokasi sendiri." };
  }

  const producedIso = parseWibDateTimeToIso(parsed.data.produced_at);
  if (!producedIso) {
    return { error: "Format waktu produksi tidak valid." };
  }
  const producedMs = Date.parse(producedIso);

  const rpcItems: Array<{
    product_id: string;
    quantity: number;
    expires_at: string | null;
  }> = [];

  for (let i = 0; i < parsed.data.items.length; i += 1) {
    const item = parsed.data.items[i];
    const rawExp = item.expires_at?.trim() ?? "";
    let expIso: string | null = null;
    if (rawExp) {
      expIso = parseWibDateTimeToIso(rawExp);
      if (!expIso) {
        return { error: `Baris #${i + 1}: format kedaluwarsa tidak valid.` };
      }
      if (Date.parse(expIso) <= producedMs) {
        return {
          error: `Baris #${i + 1}: waktu kedaluwarsa harus setelah waktu produksi.`,
        };
      }
    }
    rpcItems.push({
      product_id: item.product_id,
      quantity: item.quantity,
      expires_at: expIso,
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_record_production_batch", {
    p_location_id: parsed.data.location_id,
    p_produced_at: producedIso,
    p_items: rpcItems,
  });

  if (error) return { error: error.message };

  revalidateAllProductionPaths();
  const count = Array.isArray(data) ? data.length : rpcItems.length;
  return { ok: true, count };
}

const RecordStockEntrySchema = z.object({
  product_id: z.string().uuid("Pilih produk non-perishable"),
  location_id: z.string().uuid("Pilih lokasi tujuan"),
  quantity: z.coerce
    .number()
    .int("Kuantitas harus bilangan bulat")
    .min(1, "Kuantitas minimal 1")
    .max(999_999, "Kuantitas terlalu besar"),
  entered_at: z.string().trim().min(1, "Waktu masuk wajib diisi"),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function recordStockEntryAction(
  input: z.input<typeof RecordStockEntrySchema>,
): Promise<{ ok?: true; batchId?: string; error?: string }> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = RecordStockEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data stok masuk tidak valid.",
    };
  }
  if (
    profile.role !== "super_admin" &&
    profile.outlet_id !== parsed.data.location_id
  ) {
    return { error: "Akun produksi hanya dapat mencatat stok masuk di lokasi sendiri." };
  }

  const enteredIso = parseWibDateTimeToIso(parsed.data.entered_at);
  if (!enteredIso) {
    return { error: "Format waktu masuk tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_record_stock_entry", {
    p_product_id: parsed.data.product_id,
    p_location_id: parsed.data.location_id,
    p_quantity: parsed.data.quantity,
    p_entered_at: enteredIso,
    p_notes: parsed.data.notes?.trim() || null,
  });

  if (error) return { error: error.message };

  revalidateAllProductionPaths();
  return { ok: true, batchId: String(data ?? "") };
}

const EditProductionQtySchema = z.object({
  batch_id: z.string().uuid("Batch tidak valid"),
  new_qty: z.coerce
    .number()
    .int("Kuantitas baru harus bilangan bulat")
    .min(1, "Kuantitas baru minimal 1")
    .max(999_999, "Kuantitas terlalu besar"),
  reason: z.string().trim().max(500).nullable().optional(),
});

export async function editProductionQtyAction(
  input: z.input<typeof EditProductionQtySchema>,
): Promise<{ ok?: true; error?: string }> {
  await requireAdmin();
  const parsed = EditProductionQtySchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Input perubahan qty tidak valid.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_update_production_qty", {
    p_batch_id: parsed.data.batch_id,
    p_new_qty: parsed.data.new_qty,
    p_reason: parsed.data.reason?.trim() || null,
  });

  if (error) return { error: error.message };

  revalidateAllProductionPaths();
  return { ok: true };
}

const VoidProductionSchema = z.object({
  batch_id: z.string().uuid("Batch tidak valid"),
  reason: z.string().trim().max(500).nullable().optional(),
});

export async function voidProductionAction(
  input: z.input<typeof VoidProductionSchema>,
): Promise<{ ok?: true; error?: string }> {
  await requireAdmin();
  const parsed = VoidProductionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Batch pembatalan tidak valid.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_void_production", {
    p_batch_id: parsed.data.batch_id,
    p_reason: parsed.data.reason?.trim() || null,
  });

  if (error) return { error: error.message };

  revalidateAllProductionPaths();
  return { ok: true };
}

const LoadForecastSchema = z.object({
  targetDate: z
    .string()
    .trim()
    .refine((v) => isValidDateKey(v), "Tanggal target tidak valid"),
  shift: z.enum(["morning", "afternoon"]),
  lookbackDays: z.coerce
    .number()
    .int("Lookback harus bilangan bulat")
    .min(7, "Lookback minimal 7 hari")
    .max(180, "Lookback maksimal 180 hari")
    .default(56),
});

export async function loadProductionForecastAction(input: {
  targetDate: string;
  shift: ProductionShift;
  lookbackDays?: number;
}): Promise<{
  inputs: ForecastInputs;
  kitchenConfig: KitchenOrderConfig;
  error?: string;
}> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) {
    return {
      inputs: EMPTY_FORECAST_INPUTS,
      kitchenConfig: { ...DEFAULT_KITCHEN_ORDER_CONFIG },
      error: lockedErr,
    };
  }
  const parsed = LoadForecastSchema.safeParse(input);
  if (!parsed.success) {
    return {
      inputs: EMPTY_FORECAST_INPUTS,
      kitchenConfig: { ...DEFAULT_KITCHEN_ORDER_CONFIG },
      error: parsed.error.issues[0]?.message ?? "Parameter rencana tidak valid.",
    };
  }

  const supabase = await createClient();
  const [rpcRes, cfgRes] = await Promise.all([
    supabase.rpc("fn_inv_production_forecast_inputs", {
      p_target_date: parsed.data.targetDate,
      p_shift: parsed.data.shift,
      p_lookback_days: parsed.data.lookbackDays,
    }),
    supabase
      .from("inv_settings")
      .select("value")
      .eq("key", "production_kitchen_order")
      .maybeSingle(),
  ]);

  const kitchenConfig = cfgRes.data
    ? mergeKitchenOrderConfig(cfgRes.data.value)
    : { ...DEFAULT_KITCHEN_ORDER_CONFIG };

  if (rpcRes.error) {
    return {
      inputs: EMPTY_FORECAST_INPUTS,
      kitchenConfig,
      error: rpcRes.error.message,
    };
  }

  const raw = (rpcRes.data ?? {}) as Partial<ForecastInputs>;
  const inputs: ForecastInputs = {
    sales_by_day: Array.isArray(raw.sales_by_day) ? raw.sales_by_day : [],
    active_sale_dates: Array.isArray(raw.active_sale_dates)
      ? raw.active_sale_dates
      : [],
    outlet_stock: Array.isArray(raw.outlet_stock) ? raw.outlet_stock : [],
    in_transit: Array.isArray(raw.in_transit) ? raw.in_transit : [],
    holidays: Array.isArray(raw.holidays) ? raw.holidays : [],
    baselines: Array.isArray(raw.baselines) ? raw.baselines : [],
    stockouts: Array.isArray(raw.stockouts) ? raw.stockouts : [],
  };

  if (cfgRes.error) {
    return {
      inputs,
      kitchenConfig,
      error: `Gagal memuat pengaturan resep & loyang: ${cfgRes.error.message}`,
    };
  }

  return { inputs, kitchenConfig };
}

const LoadHistorySchema = z.object({
  date: z
    .string()
    .trim()
    .refine((v) => isValidDateKey(v), "Tanggal riwayat tidak valid"),
  locationId: z
    .string()
    .trim()
    .refine(
      (v) => v === "all" || z.string().uuid().safeParse(v).success,
      "Filter lokasi tidak valid",
    )
    .default("all"),
});

export async function loadProductionHistoryAction(input: {
  date: string;
  locationId?: string;
}): Promise<{
  rows: ProductionHistoryRow[];
  error?: string;
}> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { rows: [], error: lockedErr };
  const parsed = LoadHistorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      rows: [],
      error: parsed.error.issues[0]?.message ?? "Filter riwayat tidak valid.",
    };
  }

  const effectiveLocationId =
    profile.role === "super_admin"
      ? parsed.data.locationId
      : (profile.outlet_id ?? parsed.data.locationId);

  const supabase = await createClient();
  let movQuery = supabase
    .from("inv_stock_movements")
    .select(
      "id, batch_id, product_id, location_id, movement_type, quantity, occurred_at, notes, created_by",
    )
    .in("movement_type", ["production_in", "entry_in"])
    .gte("occurred_at", wibStartOfDay(parsed.data.date))
    .lte("occurred_at", wibEndOfDay(parsed.data.date))
    .order("occurred_at", { ascending: false })
    .limit(200);

  if (effectiveLocationId !== "all") {
    movQuery = movQuery.eq("location_id", effectiveLocationId);
  }

  const [movRes, locRes, prodRes] = await Promise.all([
    movQuery,
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (movRes.error) {
    return { rows: [], error: movRes.error.message };
  }

  const movements = (movRes.data ?? []) as Array<Record<string, unknown>>;
  if (movements.length === 0) {
    return { rows: [] };
  }

  const batchIds = Array.from(
    new Set(movements.map((m) => String(m.batch_id))),
  );
  const actorIds = Array.from(
    new Set(
      movements
        .map((m) => (m.created_by ? String(m.created_by) : null))
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const [batchesRes, voidsRes, profilesRes] = await Promise.all([
    supabase
      .from("inv_stock_batches")
      .select("id, initial_qty, remaining_qty, produced_at, expires_at, notes")
      .in("id", batchIds),
    supabase
      .from("inv_stock_movements")
      .select("batch_id")
      .eq("reference_type", "production_void")
      .in("batch_id", batchIds),
    actorIds.length > 0
      ? createAdminClient()
          .from("profiles")
          .select("id, full_name")
          .in("id", actorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const batchMap = new Map<string, Record<string, unknown>>();
  for (const b of (batchesRes.data ?? []) as Array<Record<string, unknown>>) {
    batchMap.set(String(b.id), b);
  }
  const voidedBatchIds = new Set<string>(
    ((voidsRes.data ?? []) as Array<Record<string, unknown>>).map((v) =>
      String(v.batch_id),
    ),
  );
  const actorNameMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    actorNameMap.set(
      String(p.id),
      p.full_name ? String(p.full_name) : "User",
    );
  }

  const locationMap = new Map(locRes.data.map((l) => [l.id, l]));
  const productMap = new Map(prodRes.data.map((p) => [p.id, p]));

  const rows: ProductionHistoryRow[] = movements.map((m) => {
    const batchId = String(m.batch_id);
    const batch = batchMap.get(batchId);
    const loc = locationMap.get(String(m.location_id));
    const prod = productMap.get(String(m.product_id));
    const movementType =
      m.movement_type === "entry_in" ? "entry_in" : "production_in";

    return {
      id: String(m.id),
      batchId,
      movementType,
      occurredAt: String(m.occurred_at),
      quantity: Number(m.quantity ?? 0),
      initialQty: batch
        ? Number(batch.initial_qty ?? m.quantity ?? 0)
        : Number(m.quantity ?? 0),
      remainingQty: batch ? Number(batch.remaining_qty ?? 0) : 0,
      producedAt: batch?.produced_at
        ? String(batch.produced_at)
        : String(m.occurred_at),
      expiresAt: batch?.expires_at ? String(batch.expires_at) : null,
      notes: batch?.notes
        ? String(batch.notes)
        : m.notes
          ? String(m.notes)
          : null,
      voided: voidedBatchIds.has(batchId),
      locationId: String(m.location_id),
      locationCode: loc?.code ?? null,
      locationName: loc?.name ?? "Lokasi",
      productId: String(m.product_id),
      sku: prod?.sku ?? "-",
      productName: prod?.name ?? "Produk",
      unit: prod?.unit ?? "pcs",
      isPerishable: Boolean(prod?.is_perishable),
      createdByName: m.created_by
        ? (actorNameMap.get(String(m.created_by)) ?? null)
        : null,
    };
  });

  return { rows };
}

const SaveHolidaySchema = z.object({
  holiday_date: z
    .string()
    .trim()
    .refine((v) => isValidDateKey(v), "Tanggal hari libur tidak valid"),
  name: z
    .string()
    .trim()
    .min(2, "Nama hari libur minimal 2 karakter")
    .max(120, "Nama hari libur maksimal 120 karakter"),
});

export async function saveNationalHolidayAction(
  input: z.input<typeof SaveHolidaySchema>,
): Promise<{ ok?: true; error?: string }> {
  const profile = await requireAdmin();
  const parsed = SaveHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data hari libur tidak valid.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("inv_national_holidays").upsert(
    {
      holiday_date: parsed.data.holiday_date,
      name: parsed.data.name,
      created_by: profile.id,
    },
    { onConflict: "holiday_date" },
  );

  if (error) return { error: error.message };

  revalidatePath("/inventory/production");
  return { ok: true };
}

export async function deleteNationalHolidayAction(
  holidayDate: string,
): Promise<{ ok?: true; error?: string }> {
  await requireAdmin();
  if (!isValidDateKey(holidayDate)) {
    return { error: "Tanggal hari libur tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("inv_national_holidays")
    .delete()
    .eq("holiday_date", holidayDate);

  if (error) return { error: error.message };

  revalidatePath("/inventory/production");
  return { ok: true };
}

const KitchenOrderConfigSchema = z.object({
  soBottomGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  soTopGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  spBottomGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  spTopGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  aoGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  apGrams: z.coerce.number().min(0, "Minimal 0").max(5000, "Maksimal 5000"),
  boxesPerLoyang: z.coerce
    .number()
    .int("Harus bilangan bulat")
    .min(1, "Minimal 1 box")
    .max(100, "Maksimal 100 box"),
  boluBoxesPerLoyang: z.coerce
    .number()
    .int("Harus bilangan bulat")
    .min(1, "Minimal 1 box")
    .max(100, "Maksimal 100 box"),
  boluLoyangPerRecipe: z.coerce
    .number()
    .int("Harus bilangan bulat")
    .min(1, "Minimal 1 loyang")
    .max(20, "Maksimal 20 loyang"),
  durianBoxesPerRecipe: z.coerce
    .number()
    .int("Harus bilangan bulat")
    .min(1, "Minimal 1 box")
    .max(50, "Maksimal 50 box"),
  morningSharePct: z.coerce
    .number()
    .int("Harus bilangan bulat")
    .min(10, "Minimal 10%")
    .max(90, "Maksimal 90%"),
  noteText: z.string().trim().max(500, "Catatan maksimal 500 karakter"),
});

export async function saveKitchenOrderConfigAction(
  input: z.input<typeof KitchenOrderConfigSchema>,
): Promise<{ ok?: true; config?: KitchenOrderConfig; error?: string }> {
  const profile = await requireAdmin();
  const parsed = KitchenOrderConfigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Pengaturan dapur tidak valid.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("inv_settings").upsert(
    {
      key: "production_kitchen_order",
      value: parsed.data,
      updated_by: profile.id,
    },
    { onConflict: "key" },
  );

  if (error) return { error: error.message };

  revalidatePath("/inventory/production");
  return { ok: true, config: parsed.data };
}

export type BulkTransferCreatedItem = {
  transfer_id: string;
  code: string;
  to_location_id: string;
  item_count: number;
  total_qty: number;
};

const BulkTransferItemSchema = z.object({
  product_id: z.string().uuid("Produk tidak valid"),
  quantity: z.coerce
    .number()
    .int("Kuantitas harus bilangan bulat")
    .min(1, "Kuantitas minimal 1")
    .max(999_999),
});

const BulkTransferDestinationSchema = z.object({
  to_location_id: z.string().uuid("Lokasi tujuan tidak valid"),
  items: z.array(BulkTransferItemSchema).min(1),
});

const CreateBulkTransfersSchema = z.object({
  from_location_id: z.string().uuid("Lokasi asal Central Kitchen wajib dipilih"),
  notes: z.string().trim().max(500).nullable().optional(),
  transfers: z
    .array(BulkTransferDestinationSchema)
    .min(1, "Minimal satu outlet tujuan wajib dipilih")
    .max(50, "Maksimal 50 tujuan transfer sekaligus"),
});

export async function loadCentralKitchenStockSummaryAction(
  fromLocationId: string,
): Promise<{ stockByProduct: Record<string, number>; error?: string }> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { stockByProduct: {}, error: lockedErr };
  if (!z.string().uuid().safeParse(fromLocationId).success) {
    return { stockByProduct: {}, error: "Lokasi Central Kitchen tidak valid." };
  }
  if (
    profile.role !== "super_admin" &&
    profile.outlet_id !== fromLocationId
  ) {
    return {
      stockByProduct: {},
      error: "Akun produksi hanya dapat melihat stok lokasi sendiri.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inv_stock_batches")
    .select("product_id, remaining_qty, expires_at")
    .eq("location_id", fromLocationId)
    .gt("remaining_qty", 0);

  if (error) return { stockByProduct: {}, error: error.message };

  const nowMs = Date.now();
  const stockByProduct: Record<string, number> = {};
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const exp = row.expires_at ? Date.parse(String(row.expires_at)) : null;
    if (exp !== null && Number.isFinite(exp) && exp <= nowMs) continue;
    const pid = String(row.product_id);
    stockByProduct[pid] =
      (stockByProduct[pid] ?? 0) + Number(row.remaining_qty ?? 0);
  }
  return { stockByProduct };
}

export async function createBulkTransfersFromPlanAction(
  input: z.input<typeof CreateBulkTransfersSchema>,
): Promise<{
  ok?: true;
  created?: BulkTransferCreatedItem[];
  error?: string;
}> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = CreateBulkTransfersSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Data transfer massal tidak valid.",
    };
  }

  if (
    profile.role !== "super_admin" &&
    profile.outlet_id !== parsed.data.from_location_id
  ) {
    return {
      error: "Akun produksi hanya dapat mengirim transfer dari lokasi sendiri.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_create_transfers_bulk", {
    p_from_location_id: parsed.data.from_location_id,
    p_notes: parsed.data.notes?.trim() || null,
    p_transfers: parsed.data.transfers,
  });

  if (error) return { error: error.message };

  revalidateAllProductionPaths();
  revalidatePath("/inventory/transfers");

  const payload = (data ?? {}) as { created?: BulkTransferCreatedItem[] };
  return {
    ok: true,
    created: Array.isArray(payload.created) ? payload.created : [],
  };
}

export type PlanVsActualActuals = {
  date: string;
  producedByProduct: Record<string, number>;
  shippedOutByProduct: Record<string, number>;
  proStockByProduct: Record<string, number>;
};

export type WasteValuationReport = {
  total_qty: number;
  total_value: number;
  revenue_total: number;
  waste_pct_of_revenue: number;
  by_category: Array<{
    movement_type: string;
    qty: number;
    value: number;
  }>;
  by_outlet: Array<{
    location_id: string;
    location_code: string | null;
    location_name: string;
    qty: number;
    value: number;
  }>;
  top_products: Array<{
    product_id: string;
    sku: string;
    product_name: string;
    unit: string;
    qty: number;
    unit_hpp: number;
    value: number;
  }>;
};

export type OpenRestockRequestItem = {
  id: string;
  outlet_id: string;
  outlet_label: string;
  product_id: string;
  sku: string;
  product_name: string;
  unit: string;
  requested_qty: number;
  needed_date: string;
  needed_session: "morning" | "afternoon";
  notes: string | null;
  created_at: string;
};

export async function loadProductionPlanVsActualAction(
  date: string,
): Promise<{ actuals: PlanVsActualActuals; error?: string }> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) {
    return {
      actuals: {
        date,
        producedByProduct: {},
        shippedOutByProduct: {},
        proStockByProduct: {},
      },
      error: lockedErr,
    };
  }
  if (!isValidDateKey(date)) {
    return {
      actuals: {
        date,
        producedByProduct: {},
        shippedOutByProduct: {},
        proStockByProduct: {},
      },
      error: "Tanggal tidak valid.",
    };
  }

  const locRes = await getCachedAllLocations();
  const ckIds = locRes.data
    .filter((l) => l.location_type === "central_kitchen")
    .map((l) => l.id);
  if (ckIds.length === 0) {
    return {
      actuals: {
        date,
        producedByProduct: {},
        shippedOutByProduct: {},
        proStockByProduct: {},
      },
    };
  }

  const supabase = await createClient();
  const [movRes, stockRes] = await Promise.all([
    supabase
      .from("inv_stock_movements")
      .select("product_id, movement_type, quantity, reference_type")
      .in("location_id", ckIds)
      .in("movement_type", ["production_in", "transfer_out"])
      .gte("occurred_at", wibStartOfDay(date))
      .lte("occurred_at", wibEndOfDay(date))
      .limit(2000),
    supabase
      .from("inv_stock_batches")
      .select("product_id, remaining_qty, expires_at")
      .in("location_id", ckIds)
      .gt("remaining_qty", 0),
  ]);

  const errorMsg = movRes.error?.message ?? stockRes.error?.message;
  const producedByProduct: Record<string, number> = {};
  const shippedOutByProduct: Record<string, number> = {};
  for (const row of (movRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(row.product_id);
    const qty = Math.abs(Number(row.quantity ?? 0));
    const refType = row.reference_type ? String(row.reference_type) : "";
    if (refType === "production_void") continue;
    if (row.movement_type === "production_in") {
      producedByProduct[pid] = (producedByProduct[pid] ?? 0) + qty;
    } else if (row.movement_type === "transfer_out") {
      shippedOutByProduct[pid] = (shippedOutByProduct[pid] ?? 0) + qty;
    }
  }

  const nowMs = Date.now();
  const proStockByProduct: Record<string, number> = {};
  for (const b of (stockRes.data ?? []) as Array<Record<string, unknown>>) {
    const exp = b.expires_at ? Date.parse(String(b.expires_at)) : null;
    if (exp !== null && Number.isFinite(exp) && exp <= nowMs) continue;
    const pid = String(b.product_id);
    proStockByProduct[pid] =
      (proStockByProduct[pid] ?? 0) + Number(b.remaining_qty ?? 0);
  }

  return {
    actuals: {
      date,
      producedByProduct,
      shippedOutByProduct,
      proStockByProduct,
    },
    ...(errorMsg ? { error: errorMsg } : {}),
  };
}

export async function loadWasteValuationAction(
  fromDate: string,
  toDate: string,
  locationId?: string,
): Promise<{ report: WasteValuationReport | null; error?: string }> {
  await requireAdmin();
  if (!isValidDateKey(fromDate) || !isValidDateKey(toDate) || toDate < fromDate) {
    return { report: null, error: "Rentang tanggal tidak valid." };
  }
  const cleanLoc = locationId?.trim() || null;
  if (cleanLoc && !z.string().uuid().safeParse(cleanLoc).success) {
    return { report: null, error: "Filter lokasi tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_waste_valuation_report", {
    p_from: fromDate,
    p_to: toDate,
    p_location_id: cleanLoc,
  });
  if (error) return { report: null, error: error.message };

  const raw = (data ?? {}) as Partial<WasteValuationReport>;
  return {
    report: {
      total_qty: Number(raw.total_qty ?? 0),
      total_value: Number(raw.total_value ?? 0),
      revenue_total: Number(raw.revenue_total ?? 0),
      waste_pct_of_revenue: Number(raw.waste_pct_of_revenue ?? 0),
      by_category: Array.isArray(raw.by_category) ? raw.by_category : [],
      by_outlet: Array.isArray(raw.by_outlet) ? raw.by_outlet : [],
      top_products: Array.isArray(raw.top_products) ? raw.top_products : [],
    },
  };
}

export async function loadOpenRestockRequestsAction(): Promise<{
  requests: OpenRestockRequestItem[];
  error?: string;
}> {
  const profile = await requireProductionAccess();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { requests: [], error: lockedErr };
  const supabase = await createClient();
  const [reqRes, locRes, prodRes] = await Promise.all([
    supabase
      .from("inv_restock_requests")
      .select(
        "id, outlet_id, product_id, requested_qty, needed_date, needed_session, notes, created_at",
      )
      .eq("status", "open")
      .order("needed_date", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(50),
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (reqRes.error) return { requests: [], error: reqRes.error.message };

  const locMap = new Map(locRes.data.map((l) => [l.id, l]));
  const prodMap = new Map(prodRes.data.map((p) => [p.id, p]));

  const requests: OpenRestockRequestItem[] = (
    (reqRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => {
    const loc = locMap.get(String(r.outlet_id));
    const prod = prodMap.get(String(r.product_id));
    return {
      id: String(r.id),
      outlet_id: String(r.outlet_id),
      outlet_label: loc
        ? loc.code
          ? `${loc.code} · ${loc.name}`
          : loc.name
        : "-",
      product_id: String(r.product_id),
      sku: prod?.sku ?? "-",
      product_name: prod?.name ?? "Produk",
      unit: prod?.unit ?? "pcs",
      requested_qty: Number(r.requested_qty ?? 0),
      needed_date: String(r.needed_date),
      needed_session:
        r.needed_session === "afternoon" ? "afternoon" : "morning",
      notes: r.notes ? String(r.notes) : null,
      created_at: String(r.created_at),
    };
  });

  return { requests };
}

export type QuickWinsAnalyticsReport = {
  stockout: {
    total_events: number;
    open_count: number;
    total_lost_hours: number;
    top_items: Array<{
      location_id: string;
      location_code: string | null;
      location_name: string;
      product_id: string;
      sku: string;
      product_name: string;
      events_count: number;
      lost_hours: number;
    }>;
  };
  sales_mix: {
    regular_qty: number;
    clearance_qty: number;
    clearance_avg_discount: number;
    clearance_tx_count: number;
    preorder_qty: number;
    preorder_tx_count: number;
  };
  shipping: {
    internal_ops_count: number;
    third_party_count: number;
    unspecified_count: number;
    total_shipping_cost: number;
    third_party_avg_cost: number;
    avg_transit_hours: number;
  };
};

export async function loadQuickWinsAnalyticsAction(
  fromDate: string,
  toDate: string,
  locationId?: string,
): Promise<{ report: QuickWinsAnalyticsReport | null; error?: string }> {
  await requireAdmin();
  if (!isValidDateKey(fromDate) || !isValidDateKey(toDate) || toDate < fromDate) {
    return { report: null, error: "Rentang tanggal tidak valid." };
  }
  const cleanLoc = locationId?.trim() || null;
  if (cleanLoc && !z.string().uuid().safeParse(cleanLoc).success) {
    return { report: null, error: "Filter lokasi tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_quick_wins_analytics", {
    p_from: fromDate,
    p_to: toDate,
    p_location_id: cleanLoc,
  });
  if (error) return { report: null, error: error.message };

  const raw = (data ?? {}) as Partial<QuickWinsAnalyticsReport>;
  return {
    report: {
      stockout: {
        total_events: Number(raw.stockout?.total_events ?? 0),
        open_count: Number(raw.stockout?.open_count ?? 0),
        total_lost_hours: Number(raw.stockout?.total_lost_hours ?? 0),
        top_items: Array.isArray(raw.stockout?.top_items)
          ? raw.stockout.top_items
          : [],
      },
      sales_mix: {
        regular_qty: Number(raw.sales_mix?.regular_qty ?? 0),
        clearance_qty: Number(raw.sales_mix?.clearance_qty ?? 0),
        clearance_avg_discount: Number(
          raw.sales_mix?.clearance_avg_discount ?? 0,
        ),
        clearance_tx_count: Number(raw.sales_mix?.clearance_tx_count ?? 0),
        preorder_qty: Number(raw.sales_mix?.preorder_qty ?? 0),
        preorder_tx_count: Number(raw.sales_mix?.preorder_tx_count ?? 0),
      },
      shipping: {
        internal_ops_count: Number(raw.shipping?.internal_ops_count ?? 0),
        third_party_count: Number(raw.shipping?.third_party_count ?? 0),
        unspecified_count: Number(raw.shipping?.unspecified_count ?? 0),
        total_shipping_cost: Number(raw.shipping?.total_shipping_cost ?? 0),
        third_party_avg_cost: Number(raw.shipping?.third_party_avg_cost ?? 0),
        avg_transit_hours: Number(raw.shipping?.avg_transit_hours ?? 0),
      },
    },
  };
}
