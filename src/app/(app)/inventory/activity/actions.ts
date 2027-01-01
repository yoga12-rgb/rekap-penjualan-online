"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { isValidDateKey, wibEndOfDay, wibStartOfDay } from "@/lib/date";
import { getCachedAllLocations, getCachedInvProducts } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  INV_MOVEMENT_TYPES,
  type ActivityRow,
  type InvMovementType,
} from "./activityUtils";

const PAGE_SIZE = 50;

export async function loadInventoryActivityAction(params: {
  dateKey?: string | null;
  locationId?: string | null;
  movementType?: string | null;
  page?: number;
}): Promise<{ rows: ActivityRow[]; hasMore: boolean; error?: string }> {
  await requireAdmin();

  const page = Math.max(0, Math.trunc(params.page ?? 0));
  const from = page * PAGE_SIZE;
  const to = from + PAGE_SIZE; // fetch +1 to detect hasMore

  const supabase = await createClient();
  let query = supabase
    .from("inv_stock_movements")
    .select(
      "id, occurred_at, movement_type, quantity, product_id, location_id, reference_type, notes, created_by",
    )
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (params.dateKey && params.dateKey.trim() !== "") {
    if (!isValidDateKey(params.dateKey)) {
      return { rows: [], hasMore: false, error: "Format tanggal tidak valid." };
    }
    query = query
      .gte("occurred_at", wibStartOfDay(params.dateKey))
      .lte("occurred_at", wibEndOfDay(params.dateKey));
  }

  if (
    params.locationId &&
    z.string().uuid().safeParse(params.locationId).success
  ) {
    query = query.eq("location_id", params.locationId);
  }

  if (
    params.movementType &&
    INV_MOVEMENT_TYPES.includes(params.movementType as InvMovementType)
  ) {
    query = query.eq("movement_type", params.movementType);
  }

  const [movRes, locationsRes, productsRes] = await Promise.all([
    query,
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (movRes.error) {
    return { rows: [], hasMore: false, error: movRes.error.message };
  }

  const rawAll = (movRes.data ?? []) as Array<Record<string, unknown>>;
  const hasMore = rawAll.length > PAGE_SIZE;
  const slice = hasMore ? rawAll.slice(0, PAGE_SIZE) : rawAll;

  const actorIds = Array.from(
    new Set(
      slice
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

  const locMap = new Map(locationsRes.data.map((l) => [l.id, l]));
  const prodMap = new Map(productsRes.data.map((p) => [p.id, p]));

  const rows: ActivityRow[] = slice.map((r) => {
    const prod = prodMap.get(String(r.product_id));
    const loc = locMap.get(String(r.location_id));
    return {
      id: String(r.id),
      occurred_at: String(r.occurred_at),
      movement_type: String(r.movement_type) as InvMovementType,
      quantity: Number(r.quantity ?? 0),
      sku: prod?.sku ?? "-",
      product_name: prod?.name ?? "Produk",
      unit: prod?.unit ?? "pcs",
      location_label: loc
        ? loc.code
          ? `${loc.code} · ${loc.name}`
          : loc.name
        : "-",
      reference_type: r.reference_type ? String(r.reference_type) : null,
      notes: r.notes ? String(r.notes) : null,
      actor_name: r.created_by
        ? (actorMap.get(String(r.created_by)) ?? null)
        : null,
    };
  });

  return { rows, hasMore };
}
