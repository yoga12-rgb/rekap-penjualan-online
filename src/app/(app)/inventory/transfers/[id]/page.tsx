import { notFound } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { requireInventoryPageAccess } from "@/lib/inventoryAccess";
import { getCachedAllLocations, getCachedInvProducts } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { InvActiveBatchRow } from "../../inventoryData";
import type { InvTransferMode, InvTransferStatus } from "../transferUtils";
import {
  TransferDetailClient,
  type TransferDetailData,
} from "./TransferDetailClient";

export const dynamic = "force-dynamic";

function getRequestNowMs(): number {
  return Date.now();
}

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [profile, { id }] = await Promise.all([requireProfile(), params]);
  await requireInventoryPageAccess(profile);
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const [transferRes, locationsRes, productsRes] = await Promise.all([
    supabase
      .from("inv_transfers")
      .select(
        "id, code, from_location_id, to_location_id, mode, status, notes, courier_name, delivery_session, delivery_method, shipping_cost, created_by, confirmed_by, created_at, shipped_at, received_at, inv_transfer_items(id, source_batch_id, product_id, quantity, received_qty, loss_reason, destination_batch_id)",
      )
      .eq("id", id)
      .maybeSingle(),
    getCachedAllLocations(),
    getCachedInvProducts(),
  ]);

  if (transferRes.error || !transferRes.data) {
    notFound();
  }

  const raw = transferRes.data as Record<string, unknown>;
  const rawItems = Array.isArray(raw.inv_transfer_items)
    ? (raw.inv_transfer_items as Array<Record<string, unknown>>)
    : [];

  const fromLocationId = String(raw.from_location_id);
  const toLocationId = String(raw.to_location_id);
  const isAdmin = profile.role === "super_admin";
  const myOutletId = profile.outlet_id;
  const canSend = myOutletId === fromLocationId;
  const canReceive = myOutletId === toLocationId;
  const status = String(raw.status) as InvTransferStatus;

  const actorIds = Array.from(
    new Set(
      [
        raw.created_by ? String(raw.created_by) : null,
        raw.confirmed_by ? String(raw.confirmed_by) : null,
      ].filter((v): v is string => Boolean(v)),
    ),
  );
  const sourceBatchIds = Array.from(
    new Set(rawItems.map((it) => String(it.source_batch_id))),
  );

  const [actorProfilesRes, sourceBatchesRes, editableBatchesRes, lossPhotosRes] =
    await Promise.all([
      actorIds.length > 0
        ? createAdminClient()
            .from("profiles")
            .select("id, full_name")
            .in("id", actorIds)
        : Promise.resolve({ data: [] }),
      sourceBatchIds.length > 0
        ? supabase
            .from("inv_stock_batches")
            .select("id, produced_at, expires_at")
            .in("id", sourceBatchIds)
        : Promise.resolve({ data: [] }),
      status === "pending" && (canSend || isAdmin)
        ? supabase
            .from("inv_stock_batches")
            .select(
              "id, product_id, location_id, produced_at, expires_at, initial_qty, remaining_qty, notes",
            )
            .eq("location_id", fromLocationId)
            .order("expires_at", { ascending: true, nullsFirst: false })
            .limit(1000)
        : Promise.resolve({ data: [] }),
      supabase
        .from("inv_transfer_loss_photos")
        .select("id, file_name, mime_type, file_size, caption, uploaded_by, created_at")
        .eq("transfer_id", id)
        .order("created_at", { ascending: true }),
    ]);

  const actorNameMap = new Map<string, string>();
  for (const p of (actorProfilesRes.data ?? []) as Array<Record<string, unknown>>) {
    actorNameMap.set(String(p.id), p.full_name ? String(p.full_name) : "User");
  }

  const batchMetaMap = new Map<
    string,
    { produced_at: string; expires_at: string | null }
  >();
  for (const b of (sourceBatchesRes.data ?? []) as Array<Record<string, unknown>>) {
    batchMetaMap.set(String(b.id), {
      produced_at: String(b.produced_at),
      expires_at: b.expires_at ? String(b.expires_at) : null,
    });
  }

  const locationMap = new Map(locationsRes.data.map((l) => [l.id, l]));
  const productMap = new Map(productsRes.data.map((p) => [p.id, p]));
  const fromLoc = locationMap.get(fromLocationId);
  const toLoc = locationMap.get(toLocationId);

  const detail: TransferDetailData = {
    id: String(raw.id),
    code: String(raw.code),
    fromLocationId,
    toLocationId,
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
    mode: raw.mode === "one_way" ? "one_way" : ("two_way" as InvTransferMode),
    status,
    notes: raw.notes ? String(raw.notes) : null,
    courierName: raw.courier_name ? String(raw.courier_name) : null,
    deliverySession:
      raw.delivery_session === "morning" || raw.delivery_session === "afternoon"
        ? raw.delivery_session
        : null,
    deliveryMethod:
      raw.delivery_method === "internal_ops" ||
      raw.delivery_method === "third_party"
        ? raw.delivery_method
        : null,
    shippingCost: Number(raw.shipping_cost ?? 0),
    lossPhotos: ((lossPhotosRes.data ?? []) as Array<Record<string, unknown>>).map(
      (p) => ({
        id: String(p.id),
        fileName: String(p.file_name),
        mimeType: String(p.mime_type),
        fileSize: Number(p.file_size ?? 0),
        caption: p.caption ? String(p.caption) : null,
        uploadedBy: p.uploaded_by ? String(p.uploaded_by) : null,
        createdAt: String(p.created_at),
      }),
    ),
    createdByName: raw.created_by
      ? (actorNameMap.get(String(raw.created_by)) ?? null)
      : null,
    confirmedByName: raw.confirmed_by
      ? (actorNameMap.get(String(raw.confirmed_by)) ?? null)
      : null,
    createdAt: String(raw.created_at),
    shippedAt: raw.shipped_at ? String(raw.shipped_at) : null,
    receivedAt: raw.received_at ? String(raw.received_at) : null,
    items: rawItems.map((it) => {
      const pid = String(it.product_id);
      const srcId = String(it.source_batch_id);
      const prod = productMap.get(pid);
      const src = batchMetaMap.get(srcId);
      return {
        id: String(it.id),
        sourceBatchId: srcId,
        productId: pid,
        sku: prod?.sku ?? "-",
        productName: prod?.name ?? "Produk",
        unit: prod?.unit ?? "pcs",
        isPerishable: Boolean(prod?.is_perishable),
        quantity: Number(it.quantity ?? 0),
        receivedQty:
          it.received_qty === null || it.received_qty === undefined
            ? null
            : Number(it.received_qty),
        lossReason: it.loss_reason ? String(it.loss_reason) : null,
        hasDestinationBatch: Boolean(it.destination_batch_id),
        sourceProducedAt: src?.produced_at ?? null,
        sourceExpiresAt: src?.expires_at ?? null,
      };
    }),
  };

  const editableBatches: InvActiveBatchRow[] = (
    (editableBatchesRes.data ?? []) as Array<Record<string, unknown>>
  ).map((b) => ({
    id: String(b.id),
    product_id: String(b.product_id),
    location_id: String(b.location_id),
    produced_at: String(b.produced_at),
    expires_at: b.expires_at ? String(b.expires_at) : null,
    initial_qty: Number(b.initial_qty ?? 0),
    remaining_qty: Number(b.remaining_qty ?? 0),
    notes: b.notes ? String(b.notes) : null,
  }));

  return (
    <TransferDetailClient
      detail={detail}
      currentUserId={profile.id}
      initialNowMs={getRequestNowMs()}
      isAdmin={isAdmin}
      canSend={canSend}
      canReceive={canReceive}
      editableBatches={editableBatches}
      products={productsRes.data.filter((p) => p.is_active)}
    />
  );
}
