import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { firstParam } from "@/lib/date";
import {
  getCachedAllLocations,
  getCachedInvProducts,
} from "@/lib/mastersCache";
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

function getRequestNowMs(): number {
  return Date.now();
}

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
  await requireInventoryPageAccess(profile);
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
      "id, code, from_location_id, to_location_id, mode, status, notes, courier_name, delivery_session, delivery_method, shipping_cost, created_at, shipped_at, received_at, inv_transfer_items(product_id, quantity, received_qty)",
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

  const [listRes, locationsRes, productsRes, incomingCountRes, outgoingCountRes] =
    await Promise.all([
      listQuery,
      getCachedAllLocations(),
      getCachedInvProducts(),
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
  const productMap = new Map(productsRes.data.map((p) => [p.id, p]));

  const rows: TransferListItem[] = (
    (listRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => {
    const fromLocId = String(r.from_location_id);
    const toLocId = String(r.to_location_id);
    const fromLoc = locationMap.get(fromLocId);
    const toLoc = locationMap.get(toLocId);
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
      fromLocationId: fromLocId,
      toLocationId: toLocId,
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
      courierName: r.courier_name ? String(r.courier_name) : null,
      deliverySession:
        r.delivery_session === "morning" || r.delivery_session === "afternoon"
          ? r.delivery_session
          : null,
      deliveryMethod:
        r.delivery_method === "internal_ops" ||
        r.delivery_method === "third_party"
          ? r.delivery_method
          : null,
      shippingCost: Number(r.shipping_cost ?? 0),
      shippedAt: r.shipped_at ? String(r.shipped_at) : null,
      itemCount: itemsRaw.length,
      totalQty,
      totalLoss,
      createdAt: String(r.created_at),
      items: itemsRaw.map((it) => {
        const pid = String(it.product_id);
        const p = productMap.get(pid);
        return {
          productId: pid,
          sku: p?.sku ?? "-",
          productName: p?.name ?? "Produk",
          unit: p?.unit ?? "pcs",
          quantity: Number(it.quantity ?? 0),
        };
      }),
    };
  });

  return (
    <TransfersClient
      isAdmin={isAdmin}
      myOutletId={myOutletId}
      initialNowMs={getRequestNowMs()}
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
