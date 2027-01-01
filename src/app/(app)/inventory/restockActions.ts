"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { isValidDateKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";

const CreateRestockSchema = z.object({
  outlet_id: z.string().uuid("Pilih outlet pemohon"),
  product_id: z.string().uuid("Pilih produk"),
  requested_qty: z.coerce
    .number()
    .int("Qty harus bilangan bulat")
    .min(1, "Qty minimal 1")
    .max(9999, "Qty terlalu besar"),
  needed_date: z
    .string()
    .trim()
    .refine((v) => isValidDateKey(v), "Tanggal kebutuhan tidak valid"),
  needed_session: z.enum(["morning", "afternoon"]).default("morning"),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function createRestockRequestAction(
  input: z.input<typeof CreateRestockSchema>,
): Promise<{ ok?: true; id?: string; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (isCentralKitchenProfile(profile)) {
    return {
      error: "Akun Produksi tidak dapat membuat permintaan restock.",
    };
  }
  const parsed = CreateRestockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Data permintaan stok tidak valid.",
    };
  }

  const effectiveOutletId =
    profile.role === "super_admin"
      ? parsed.data.outlet_id
      : profile.outlet_id;
  if (!effectiveOutletId) {
    return { error: "Akun belum dihubungkan ke outlet." };
  }

  const supabase = await createClient();
  const { data: outletRow, error: outletErr } = await supabase
    .from("outlets")
    .select("id, location_type, is_active")
    .eq("id", effectiveOutletId)
    .maybeSingle();
  if (outletErr) return { error: outletErr.message };
  const outlet = outletRow as {
    location_type?: string | null;
    is_active?: boolean | null;
  } | null;
  if (!outlet || !outlet.is_active || outlet.location_type !== "outlet") {
    return {
      error: "Permintaan restock hanya berlaku untuk outlet retail aktif.",
    };
  }

  const { data, error } = await supabase
    .from("inv_restock_requests")
    .insert({
      outlet_id: effectiveOutletId,
      product_id: parsed.data.product_id,
      requested_qty: parsed.data.requested_qty,
      needed_date: parsed.data.needed_date,
      needed_session: parsed.data.needed_session,
      notes: parsed.data.notes?.trim() || null,
      status: "open",
      requested_by: profile.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  revalidatePath("/inventory");
  revalidatePath("/inventory/production");
  return { ok: true, id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function updateRestockRequestStatusAction(
  requestId: string,
  status: "fulfilled" | "cancelled",
): Promise<{ ok?: true; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { error: lockedErr };
  if (!z.string().uuid().safeParse(requestId).success) {
    return { error: "ID permintaan tidak valid." };
  }
  const isAdmin = profile.role === "super_admin";
  const isPro = isCentralKitchenProfile(profile);
  if (status === "fulfilled" && !isAdmin && !isPro) {
    return {
      error: "Hanya Super Admin atau Central Kitchen yang dapat menandai selesai.",
    };
  }

  const supabase = await createClient();
  const payload =
    status === "fulfilled"
      ? {
          status: "fulfilled",
          fulfilled_by: profile.id,
          fulfilled_at: new Date().toISOString(),
        }
      : { status: "cancelled" };

  let query = supabase
    .from("inv_restock_requests")
    .update(payload)
    .eq("id", requestId)
    .eq("status", "open");
  if (!isAdmin && !isPro && profile.outlet_id) {
    query = query.eq("outlet_id", profile.outlet_id);
  }

  const { data: updatedRows, error } = await query.select("id");
  if (error) return { error: error.message };
  if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
    return { error: "Permintaan sudah diproses atau tidak dapat diubah." };
  }

  revalidatePath("/inventory");
  revalidatePath("/inventory/production");
  return { ok: true };
}
