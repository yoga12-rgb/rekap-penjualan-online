"use server";

import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import { isValidDateKey } from "@/lib/date";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type {
  InvMatrixRow,
  MatrixCellKind,
  MatrixDrilldownItem,
} from "./matrixUtils";

const ALLOWED_KINDS = new Set<string>([
  "in",
  "transfer_in",
  "transfer_out",
  "transfer_loss",
  "sold",
  "disposal",
  "adjustment_out",
]);

function mapMatrixRow(r: Record<string, unknown>): InvMatrixRow {
  return {
    product_id: String(r.product_id),
    sku: String(r.sku),
    product_name: String(r.product_name),
    unit: String(r.unit),
    is_perishable: Boolean(r.is_perishable),
    location_id: String(r.location_id),
    location_code: r.location_code ? String(r.location_code) : null,
    location_name: String(r.location_name),
    opening: Number(r.opening ?? 0),
    produced_in: Number(r.produced_in ?? 0),
    entered_in: Number(r.entered_in ?? 0),
    transfer_in: Number(r.transfer_in ?? 0),
    transfer_out: Number(r.transfer_out ?? 0),
    sold: Number(r.sold ?? 0),
    expired_out: Number(r.expired_out ?? 0),
    damage_out: Number(r.damage_out ?? 0),
    adjustment_in: Number(r.adjustment_in ?? 0),
    adjustment_out: Number(r.adjustment_out ?? 0),
    closing: Number(r.closing ?? 0),
    compliment_out: Number(r.compliment_out ?? 0),
    tester_out: Number(r.tester_out ?? 0),
    transfer_loss: Number(r.transfer_loss ?? 0),
  };
}

export async function loadInventoryMatrixAction(
  dateKey: string,
  locationId?: string | null,
): Promise<{ rows: InvMatrixRow[]; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { rows: [], error: lockedErr };
  if (!isValidDateKey(dateKey)) {
    return { rows: [], error: "Format tanggal tidak valid." };
  }

  let effectiveLocationId: string | null = null;
  if (profile.role === "super_admin") {
    effectiveLocationId =
      locationId && z.string().uuid().safeParse(locationId).success
        ? locationId
        : null;
  } else {
    if (!profile.outlet_id) return { rows: [] };
    effectiveLocationId = profile.outlet_id;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_matrix", {
    p_date: dateKey,
    p_location_id: effectiveLocationId,
  });

  if (error) return { rows: [], error: error.message };

  return {
    rows: ((data ?? []) as Array<Record<string, unknown>>).map(mapMatrixRow),
  };
}

export async function loadMatrixCellDrilldownAction(
  productId: string,
  locationId: string,
  dateKey: string,
  kind: MatrixCellKind,
): Promise<{ items: MatrixDrilldownItem[]; error?: string }> {
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { items: [], error: lockedErr };
  if (
    !z.string().uuid().safeParse(productId).success ||
    !z.string().uuid().safeParse(locationId).success
  ) {
    return { items: [], error: "Parameter rincian tidak valid." };
  }
  if (!isValidDateKey(dateKey)) {
    return { items: [], error: "Tanggal tidak valid." };
  }
  if (!ALLOWED_KINDS.has(kind)) {
    return { items: [], error: "Jenis rincian tidak didukung." };
  }
  if (profile.role !== "super_admin" && profile.outlet_id !== locationId) {
    return { items: [], error: "Akses lokasi tidak diizinkan." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_inv_matrix_cell", {
    p_product_id: productId,
    p_location_id: locationId,
    p_date: dateKey,
    p_kind: kind,
  });

  if (error) return { items: [], error: error.message };

  const rawRows = (data ?? []) as Array<Record<string, unknown>>;
  const actorIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.created_by ? String(r.created_by) : null))
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const actorMap = new Map<string, string>();
  if (actorIds.length > 0) {
    const admin = createAdminClient();
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);
    for (const p of (profiles ?? []) as Array<Record<string, unknown>>) {
      actorMap.set(String(p.id), p.full_name ? String(p.full_name) : "User");
    }
  }

  return {
    items: rawRows.map((r) => ({
      movement_id: String(r.movement_id),
      occurred_at: String(r.occurred_at),
      movement_type: String(r.movement_type),
      quantity: Number(r.quantity ?? 0),
      batch_id: r.batch_id ? String(r.batch_id) : null,
      produced_at: r.produced_at ? String(r.produced_at) : null,
      reference_type: r.reference_type ? String(r.reference_type) : null,
      notes: r.notes ? String(r.notes) : null,
      actor_name: r.created_by
        ? (actorMap.get(String(r.created_by)) ?? null)
        : null,
    })),
  };
}
