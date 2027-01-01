import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import {
  getCachedActiveInventoryLocations,
  getCachedInvProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { firstParam } from "@/lib/date";
import { uuidParam } from "@/lib/utils";
import type { InvActiveBatchRow } from "../../inventoryData";
import { NewTransferClient } from "./NewTransferClient";

export const dynamic = "force-dynamic";

function getRequestNowMs(): number {
  return Date.now();
}

export default async function NewTransferPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  await requireInventoryPageAccess(profile);
  const initialFromId = uuidParam(firstParam(sp.from));
  const initialToId = uuidParam(firstParam(sp.to));
  const initialProductId = uuidParam(firstParam(sp.product));
  const rawQty = Number(firstParam(sp.qty));
  const initialQty =
    Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 0;
  const initialNowMs = getRequestNowMs();
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const supabase = await createClient();

  const [locationsRes, productsRes] = await Promise.all([
    getCachedActiveInventoryLocations(),
    getCachedInvProducts(),
  ]);

  const allowedFromLocations = isAdmin
    ? locationsRes.data
    : locationsRes.data.filter((l) => l.id === myOutletId);

  let batchesQuery = supabase
    .from("inv_stock_batches")
    .select(
      "id, product_id, location_id, produced_at, expires_at, initial_qty, remaining_qty, notes",
    )
    .gt("remaining_qty", 0)
    .order("expires_at", { ascending: true, nullsFirst: false })
    .order("produced_at", { ascending: true })
    .limit(3000);

  if (allowedFromLocations.length > 0) {
    batchesQuery = batchesQuery.in(
      "location_id",
      allowedFromLocations.map((l) => l.id),
    );
  }

  const batchesRes =
    allowedFromLocations.length === 0
      ? { data: [], error: null }
      : await batchesQuery;

  const batches = ((batchesRes.data ?? []) as Array<Record<string, unknown>>).map(
    (b) => ({
      id: String(b.id),
      product_id: String(b.product_id),
      location_id: String(b.location_id),
      produced_at: String(b.produced_at),
      expires_at: b.expires_at ? String(b.expires_at) : null,
      initial_qty: Number(b.initial_qty ?? 0),
      remaining_qty: Number(b.remaining_qty ?? 0),
      notes: b.notes ? String(b.notes) : null,
    }),
  ) as InvActiveBatchRow[];

  return (
    <NewTransferClient
      isAdmin={isAdmin}
      myOutletId={myOutletId}
      initialFromId={initialFromId}
      initialToId={initialToId}
      initialProductId={initialProductId}
      initialQty={initialQty}
      initialNowMs={initialNowMs}
      locations={locationsRes.data}
      allowedFromLocations={allowedFromLocations}
      products={productsRes.data.filter((p) => p.is_active)}
      batches={batches}
      loadError={batchesRes.error?.message ?? null}
    />
  );
}
