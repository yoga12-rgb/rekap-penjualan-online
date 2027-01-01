import { requireProfile } from "@/lib/auth";
import { firstParam } from "@/lib/date";
import { getCachedAllLocations } from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { uuidParam } from "@/lib/utils";
import { TransfersClient, type TransferListItem } from "./TransfersClient";
import {
  isValidTransferStatus,
  parseTransferBox,
  type InvTransferMode,
  type InvTransferStatus,
} from "./transferUtils";

export const dynamic = "force-dynamic";

type SP = {
  box?: string | string[];
  status?: string | string[];
  outlet?: string | string[];
};

export default async function InventoryTransfersPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const canHaveOutletBoxes = Boolean(myOutletId);
  const box = parseTransferBox(firstParam(sp.box), canHaveOutletBoxes, isAdmin);
  const rawStatus = firstParam(sp.status);
  const statusFilter = isValidTransferStatus(rawStatus) ? rawStatus : "";
  const outletFilter = uuidParam(firstParam(sp.outlet));

  const supabase = await createClient();

  let listQuery = supabase
    .from("inv_transfers")
    .select(
      "id, code, from_location_id, to_location_id, mode, status, notes, created_at, shipped_at, received_at, inv_transfer_items(quantity, received_qty)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (box === "incoming" && myOutletId) {
    listQuery = listQuery
      .eq("to_location_id", myOutletId)
      .in("status", ["pending", "in_transit"]);
  } else if (box === "outgoing" && myOutletId) {
    listQuery = listQuery
      .eq("from_location_id", myOutletId)
      .in("status", ["pending", "in_transit"]);
  } else if (box === "history") {
    listQuery = listQuery.in("status", ["received", "rejected", "cancelled"]);
    if (!isAdmin && myOutletId) {
      listQuery = listQuery.or(
        `from_location_id.eq.${myOutletId},to_location_id.eq.${myOutletId}`,
      );
    }
  } else {
    if (!isAdmin && myOutletId) {
      listQuery = listQuery.or(
        `from_location_id.eq.${myOutletId},to_location_id.eq.${myOutletId}`,
      );
    }
    if (statusFilter) {
      listQuery = listQuery.eq("status", statusFilter);
    }
    if (outletFilter) {
      listQuery = listQuery.or(
        `from_location_id.eq.${outletFilter},to_location_id.eq.${outletFilter}`,
      );
    }
  }

  const [listRes, locationsRes, incomingCountRes, outgoingCountRes] =
    await Promise.all([
      listQuery,
      getCachedAllLocations(),
      myOutletId
        ? supabase
            .from("inv_transfers")
            .select("id", { count: "exact", head: true })
            .eq("to_location_id", myOutletId)
            .in("status", ["pending", "in_transit"])
        : Promise.resolve({ count: 0, error: null }),
      myOutletId
        ? supabase
            .from("inv_transfers")
            .select("id", { count: "exact", head: true })
            .eq("from_location_id", myOutletId)
            .in("status", ["pending", "in_transit"])
        : Promise.resolve({ count: 0, error: null }),
    ]);

  const locationMap = new Map(locationsRes.data.map((l) => [l.id, l]));

  const rows: TransferListItem[] = (
    (listRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => {
    const fromLoc = locationMap.get(String(r.from_location_id));
    const toLoc = locationMap.get(String(r.to_location_id));
    const itemsRaw = Array.isArray(r.inv_transfer_items)
      ? (r.inv_transfer_items as Array<Record<string, unknown>>)
      : [];
    const totalQty = itemsRaw.reduce((s, it) => s + Number(it.quantity ?? 0), 0);
    const totalLoss = itemsRaw.reduce((s, it) => {
      if (it.received_qty === null || it.received_qty === undefined) return s;
      return s + Math.max(0, Number(it.quantity ?? 0) - Number(it.received_qty));
    }, 0);
    return {
      id: String(r.id),
      code: String(r.code),
      mode: r.mode === "one_way" ? "one_way" : ("two_way" as InvTransferMode),
      status: String(r.status) as InvTransferStatus,
      fromLabel: fromLoc
        ? fromLoc.code
          ? `${fromLoc.code} · ${fromLoc.name}`
          : fromLoc.name
        : "-",
      toLabel: toLoc
        ? toLoc.code
          ? `${toLoc.code} · ${toLoc.name}`
          : toLoc.name
        : "-",
      itemCount: itemsRaw.length,
      totalQty,
      totalLoss,
      createdAt: String(r.created_at),
    };
  });

  return (
    <TransfersClient
      box={box}
      canHaveOutletBoxes={canHaveOutletBoxes}
      statusFilter={statusFilter}
      outletFilter={outletFilter}
      locations={locationsRes.data}
      rows={rows}
      incomingCount={incomingCountRes.count ?? 0}
      outgoingCount={outgoingCountRes.count ?? 0}
      loadError={listRes.error?.message ?? null}
    />
  );
}
