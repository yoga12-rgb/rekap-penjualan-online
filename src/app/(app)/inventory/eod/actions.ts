"use server";

import { z } from "zod";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { checkInventoryActionAccess } from "@/lib/inventoryAccess";
import {
  isoToWIBDateKey,
  isValidDateKey,
  wibEndOfDay,
  wibStartOfDay,
} from "@/lib/date";
import { getCachedAllLocations, getCachedInvProducts } from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import type { EodReportData, EodTransferLine } from "./eodUtils";

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export async function loadEodReportAction(
  locationId: string,
  dateKey: string,
): Promise<{
  report: EodReportData;
  transfers: EodTransferLine[];
  error?: string;
}> {
  const empty: EodReportData = { sold: [], disposal: {}, stock_now: [] };
  const profile = await requireProfile();
  const lockedErr = await checkInventoryActionAccess(profile);
  if (lockedErr) return { report: empty, transfers: [], error: lockedErr };
  if (isCentralKitchenProfile(profile)) {
    return {
      report: empty,
      transfers: [],
      error: "Laporan EOD / WA hanya tersedia untuk outlet retail.",
    };
  }
  if (!z.string().uuid().safeParse(locationId).success) {
    return { report: empty, transfers: [], error: "Outlet tidak valid." };
  }
  if (!isValidDateKey(dateKey)) {
    return { report: empty, transfers: [], error: "Format tanggal tidak valid." };
  }
  if (profile.role !== "super_admin" && profile.outlet_id !== locationId) {
    return {
      report: empty,
      transfers: [],
      error: "Anda hanya bisa melihat laporan outlet sendiri.",
    };
  }

  const lookbackDate = shiftDateKey(dateKey, -7);
  const supabase = await createClient();
  const [rpcRes, transfersRes, locationsRes, productsRes] = await Promise.all([
    supabase.rpc("fn_inv_eod_report", {
      p_location_id: locationId,
      p_date: dateKey,
    }),
    supabase
      .from("inv_transfers")
      .select(
        "code, from_location_id, to_location_id, status, created_at, shipped_at, received_at, inv_transfer_items(product_id, quantity, received_qty)",
      )
      .in("status", ["in_transit", "received"])
      .or(`from_location_id.eq.${locationId},to_location_id.eq.${locationId}`)
      .gte("created_at", wibStartOfDay(lookbackDate))
      .lte("created_at", wibEndOfDay(dateKey))
      .order("created_at", { ascending: true })
      .limit(200),
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (rpcRes.error) {
    return { report: empty, transfers: [], error: rpcRes.error.message };
  }

  const rawReport = (rpcRes.data ?? {}) as Partial<EodReportData>;
  const report: EodReportData = {
    sold: Array.isArray(rawReport.sold) ? rawReport.sold : [],
    disposal:
      rawReport.disposal && typeof rawReport.disposal === "object"
        ? rawReport.disposal
        : {},
    stock_now: Array.isArray(rawReport.stock_now) ? rawReport.stock_now : [],
  };

  const locMap = new Map(locationsRes.data.map((l) => [l.id, l]));
  const prodMap = new Map(productsRes.data.map((p) => [p.id, p]));

  const transfers: EodTransferLine[] = [];
  for (const t of (transfersRes.data ?? []) as Array<Record<string, unknown>>) {
    const effectiveTs = String(t.received_at ?? t.shipped_at ?? t.created_at ?? "");
    if (!effectiveTs || isoToWIBDateKey(effectiveTs) !== dateKey) continue;
    const fromLoc = locMap.get(String(t.from_location_id));
    const toLoc = locMap.get(String(t.to_location_id));
    const items = Array.isArray(t.inv_transfer_items)
      ? (t.inv_transfer_items as Array<Record<string, unknown>>)
      : [];
    for (const it of items) {
      const pid = String(it.product_id);
      const prod = prodMap.get(pid);
      const qty =
        it.received_qty !== null && it.received_qty !== undefined
          ? Number(it.received_qty)
          : Number(it.quantity ?? 0);
      if (qty <= 0) continue;
      transfers.push({
        code: String(t.code),
        product_id: pid,
        product_name: prod?.name ?? "Produk",
        quantity: qty,
        unit: prod?.unit ?? "pcs",
        from_name: fromLoc?.name ?? "-",
        to_name: toLoc?.name ?? "-",
        status: String(t.status),
      });
    }
  }

  return { report, transfers };
}
