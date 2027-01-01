"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { createClient } from "@/lib/supabase/server";

const OpnameItemSchema = z.object({
  product_id: z.string().uuid("Produk tidak valid"),
  physical_qty: z.coerce
    .number()
    .int("Stok fisik harus bilangan bulat")
    .min(0, "Stok fisik minimal 0")
    .max(999_999),
  notes: z.string().trim().max(300).nullable().optional(),
});

const RecordOpnameSchema = z
  .object({
    location_id: z.string().uuid("Pilih lokasi"),
    notes: z.string().trim().max(500).nullable().optional(),
    items: z.array(OpnameItemSchema).min(1, "Isi stok fisik minimal satu produk"),
  })
  .superRefine((val, ctx) => {
    const seen = new Set<string>();
    val.items.forEach((it, idx) => {
      if (seen.has(it.product_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", idx, "product_id"],
          message: "Terdapat produk duplikat dalam satu opname",
        });
      }
      seen.add(it.product_id);
    });
  });

export async function recordStockOpnameAction(
  input: z.input<typeof RecordOpnameSchema>,
) {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  const parsed = RecordOpnameSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Isian stock opname tidak valid.",
    };
  }

  const data = parsed.data;
  if (profile.role !== "super_admin" && profile.outlet_id !== data.location_id) {
    return {
      error: "Anda hanya bisa mencatat stock opname untuk lokasi sendiri.",
    };
  }

  const supabase = await createClient();
  const { data: opnameId, error } = await supabase.rpc(
    "fn_inv_record_stock_opname",
    {
      p_location_id: data.location_id,
      p_items: data.items.map((it) => ({
        product_id: it.product_id,
        physical_qty: it.physical_qty,
        notes: it.notes?.trim() || null,
      })),
      p_notes: data.notes?.trim() || null,
    },
  );

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/sales");
  revalidatePath("/inventory/opname");
  revalidatePath("/inventory/eod");
  revalidatePath("/inventory/matrix");
  revalidatePath("/inventory/activity");
  revalidatePath("/dashboard");

  return {
    ok: true,
    opnameId: String(opnameId ?? ""),
    count: data.items.length,
  };
}

export async function loadOpnameLocationStockAction(locationId: string): Promise<{
  stockMap: Record<string, number>;
  error?: string;
}> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { stockMap: {}, error: lockedErr };
  if (!z.string().uuid().safeParse(locationId).success) {
    return { stockMap: {}, error: "Lokasi tidak valid." };
  }
  if (profile.role !== "super_admin" && profile.outlet_id !== locationId) {
    return { stockMap: {}, error: "Akses lokasi tidak diizinkan." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_inv_stock_per_location")
    .select("product_id, total_qty")
    .eq("location_id", locationId);

  if (error) return { stockMap: {}, error: error.message };

  const stockMap: Record<string, number> = {};
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    stockMap[String(row.product_id)] = Number(row.total_qty ?? 0);
  }
  return { stockMap };
}
