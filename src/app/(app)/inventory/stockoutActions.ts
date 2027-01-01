"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { createClient } from "@/lib/supabase/server";
import { parseWibDateTimeToIso } from "./inventoryData";

const ReportStockoutSchema = z.object({
  location_id: z.string().uuid("Pilih outlet"),
  product_id: z.string().uuid("Pilih produk"),
  stocked_out_at: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function reportStockoutAction(
  input: z.input<typeof ReportStockoutSchema>,
): Promise<{ ok?: true; id?: string; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (isCentralKitchenProfile(profile)) {
    return {
      error: "Laporan stok habis hanya berlaku untuk akun outlet retail.",
    };
  }

  const parsed = ReportStockoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Data laporan stok habis tidak valid.",
    };
  }

  const effectiveOutletId =
    profile.role === "super_admin"
      ? parsed.data.location_id
      : profile.outlet_id;
  if (!effectiveOutletId) {
    return { error: "Akun belum dihubungkan ke outlet." };
  }

  let stockedOutIso: string | null = null;
  const rawAt = parsed.data.stocked_out_at?.trim() ?? "";
  if (rawAt) {
    stockedOutIso = parseWibDateTimeToIso(rawAt);
    if (!stockedOutIso) {
      return { error: "Format waktu stok habis tidak valid." };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_report_stockout", {
    p_location_id: effectiveOutletId,
    p_product_id: parsed.data.product_id,
    p_stocked_out_at: stockedOutIso,
    p_notes: parsed.data.notes?.trim() || null,
  });

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/production");
  return { ok: true, id: String(data ?? "") };
}

export async function resolveStockoutAction(
  eventId: string,
): Promise<{ ok?: true; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(eventId).success) {
    return { error: "ID catatan stockout tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_inv_resolve_stockout", {
    p_event_id: eventId,
  });

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/production");
  return { ok: true };
}
