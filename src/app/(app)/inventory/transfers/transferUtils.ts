export type InvTransferStatus =
  | "pending"
  | "in_transit"
  | "received"
  | "cancelled"
  | "rejected";

export type InvTransferMode = "one_way" | "two_way";

export type InvTransferBoxKey = "incoming" | "outgoing" | "history" | "all";

export const TRANSFER_STATUS_LABEL: Record<InvTransferStatus, string> = {
  pending: "Menunggu Konfirmasi",
  in_transit: "Dalam Perjalanan",
  received: "Diterima",
  cancelled: "Dibatalkan",
  rejected: "Ditolak",
};

export const TRANSFER_MODE_LABEL: Record<InvTransferMode, string> = {
  one_way: "Langsung (1-Arah)",
  two_way: "Konfirmasi (2-Arah)",
};

export function getTransferStatusClass(status: InvTransferStatus): {
  dotClass: string;
  pillClass: string;
} {
  switch (status) {
    case "pending":
      return {
        dotClass: "bg-amber-500",
        pillClass:
          "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
      };
    case "in_transit":
      return {
        dotClass: "bg-sky-500",
        pillClass:
          "bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
      };
    case "received":
      return {
        dotClass: "bg-emerald-500",
        pillClass:
          "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
      };
    case "rejected":
      return {
        dotClass: "bg-red-500",
        pillClass:
          "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
      };
    case "cancelled":
    default:
      return {
        dotClass: "bg-slate-400",
        pillClass:
          "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
      };
  }
}

export function isValidTransferStatus(raw: string): raw is InvTransferStatus {
  return (
    raw === "pending" ||
    raw === "in_transit" ||
    raw === "received" ||
    raw === "cancelled" ||
    raw === "rejected"
  );
}

export function parseTransferBox(
  raw: string,
  canHaveOutletBoxes: boolean,
  isAdmin: boolean,
): InvTransferBoxKey {
  const defaultBox: InvTransferBoxKey =
    !isAdmin && canHaveOutletBoxes ? "incoming" : "all";
  if (
    raw === "incoming" ||
    raw === "outgoing" ||
    raw === "history" ||
    raw === "all"
  ) {
    if (!canHaveOutletBoxes && (raw === "incoming" || raw === "outgoing")) {
      return defaultBox;
    }
    return raw;
  }
  return defaultBox;
}

export type PartialReceiveDraft = {
  receivedQty: string;
  lossReason: string;
};

export type PartialReceiveValidationResult = {
  error: string | null;
  totalReceived: number;
  totalLoss: number;
  payload: Array<{
    item_id: string;
    received_qty: number;
    loss_reason: string | null;
  }>;
};

export function validatePartialReceiveItems(
  items: Array<{ id: string; quantity: number; productName: string }>,
  drafts: Record<string, PartialReceiveDraft>,
): PartialReceiveValidationResult {
  let totalReceived = 0;
  let totalLoss = 0;
  const payload: PartialReceiveValidationResult["payload"] = [];

  for (const item of items) {
    const draft = drafts[item.id] ?? {
      receivedQty: String(item.quantity),
      lossReason: "",
    };
    const rawQty = draft.receivedQty.trim();
    if (!/^\d+$/.test(rawQty)) {
      return {
        error: `Qty diterima untuk ${item.productName} harus bilangan bulat >= 0.`,
        totalReceived: 0,
        totalLoss: 0,
        payload: [],
      };
    }
    const received = Number(rawQty);
    if (received < 0 || received > item.quantity) {
      return {
        error: `Qty diterima untuk ${item.productName} harus antara 0 dan ${item.quantity}.`,
        totalReceived: 0,
        totalLoss: 0,
        payload: [],
      };
    }
    const loss = item.quantity - received;
    const reason = draft.lossReason.trim();
    if (loss > 0 && !reason) {
      return {
        error: `Alasan susut wajib diisi untuk ${item.productName} (selisih ${loss} unit).`,
        totalReceived: 0,
        totalLoss: 0,
        payload: [],
      };
    }

    totalReceived += received;
    totalLoss += loss;
    payload.push({
      item_id: item.id,
      received_qty: received,
      loss_reason: loss > 0 ? reason : null,
    });
  }

  return { error: null, totalReceived, totalLoss, payload };
}

export const DELIVERY_SESSION_LABELS: Record<"morning" | "afternoon", string> =
  {
    morning: "Sesi Pagi",
    afternoon: "Sesi Sore",
  };

export type InvDeliveryMethod = "internal_ops" | "third_party";

export const DELIVERY_METHOD_LABELS: Record<InvDeliveryMethod, string> = {
  internal_ops: "Tim Operasional",
  third_party: "Jasa Kirim",
};

export function splitShippingCostEqually(
  totalCost: number,
  count: number,
): number[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const rounded = Math.max(0, Math.round(Number.isFinite(totalCost) ? totalCost : 0));
  if (rounded <= 0) return Array.from({ length: count }, () => 0);
  const base = Math.floor(rounded / count);
  const rem = rounded - base * count;
  return Array.from({ length: count }, (_, idx) => (idx === 0 ? base + rem : base));
}

export function isDelayedInTransit(
  status: InvTransferStatus,
  shippedAt: string | null | undefined,
  nowMs: number,
  thresholdHours = 3,
): boolean {
  if (status !== "in_transit" || !shippedAt) return false;
  const shippedMs = Date.parse(shippedAt);
  if (!Number.isFinite(shippedMs)) return false;
  return nowMs - shippedMs >= thresholdHours * 60 * 60 * 1000;
}

export function formatTransitDurationHours(
  shippedAt: string | null | undefined,
  nowMs: number,
): string {
  if (!shippedAt) return "-";
  const shippedMs = Date.parse(shippedAt);
  if (!Number.isFinite(shippedMs) || nowMs < shippedMs) return "< 1 jam";
  const hours = (nowMs - shippedMs) / (60 * 60 * 1000);
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} mnt`;
  if (hours >= 48) return `${Math.floor(hours / 24)} hari`;
  return `${Math.floor(hours)} jam`;
}

export type PackingListTransferInput = {
  code: string;
  toLabel: string;
  courierName?: string | null;
  deliverySession?: "morning" | "afternoon" | null;
  items: Array<{
    productId: string;
    sku: string;
    productName: string;
    unit: string;
    quantity: number;
  }>;
};

export function buildCourierPackingListText(params: {
  courierName?: string | null;
  deliverySession?: "morning" | "afternoon" | null;
  deliveryMethod?: InvDeliveryMethod | null;
  shippingCost?: number | null;
  transfers: ReadonlyArray<PackingListTransferInput>;
}): string {
  const agg = new Map<
    string,
    { sku: string; productName: string; unit: string; qty: number }
  >();
  for (const tr of params.transfers) {
    for (const it of tr.items) {
      const prev = agg.get(it.productId);
      if (prev) prev.qty += it.quantity;
      else {
        agg.set(it.productId, {
          sku: it.sku,
          productName: it.productName,
          unit: it.unit,
          qty: it.quantity,
        });
      }
    }
  }

  const lines: string[] = ["*SURAT JALAN / PACKING LIST KURIR*"];
  if (params.deliveryMethod) {
    lines.push(`Metode: ${DELIVERY_METHOD_LABELS[params.deliveryMethod]}`);
  }
  if (params.courierName?.trim()) {
    lines.push(`Kurir: *${params.courierName.trim()}*`);
  }
  if (params.deliverySession) {
    lines.push(`Sesi: ${DELIVERY_SESSION_LABELS[params.deliverySession]}`);
  }
  if (
    typeof params.shippingCost === "number" &&
    Number.isFinite(params.shippingCost) &&
    params.shippingCost > 0
  ) {
    lines.push(
      `Ongkir: Rp ${Math.round(params.shippingCost).toLocaleString("id-ID")}`,
    );
  }
  lines.push(`Total Surat: ${params.transfers.length} outlet`, "");
  lines.push("*REKAP MUATAN GABUNGAN*");

  const combined = Array.from(agg.values()).sort((a, b) =>
    a.sku.localeCompare(b.sku, "id"),
  );
  if (combined.length === 0) {
    lines.push("- Belum ada item.");
  } else {
    for (const row of combined) {
      lines.push(`- ${row.sku} ${row.productName}: *${row.qty} ${row.unit}*`);
    }
  }

  lines.push("", "*RINCIAN PER OUTLET*");
  for (const tr of params.transfers) {
    lines.push(`*${tr.toLabel}* (${tr.code})`);
    for (const it of tr.items) {
      lines.push(`  - ${it.sku} ${it.productName}: ${it.quantity} ${it.unit}`);
    }
  }

  return lines.join("\n");
}

export function isBatchExpired(
  expiresAt: string | null | undefined,
  nowMs: number,
): boolean {
  if (!expiresAt) return false;
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return false;
  return expMs <= nowMs;
}

export function buildFefoTransferDraftForProduct(
  batches: ReadonlyArray<{
    id: string;
    location_id: string;
    product_id: string;
    remaining_qty: number;
    produced_at: string;
    expires_at: string | null;
  }>,
  locationId: string,
  productId: string,
  desiredQty: number,
  nowMs: number,
): Array<{ source_batch_id: string; quantity: number }> {
  if (!locationId || !productId || !Number.isFinite(desiredQty) || desiredQty < 1) {
    return [];
  }

  const eligible = batches
    .filter(
      (b) =>
        b.location_id === locationId &&
        b.product_id === productId &&
        b.remaining_qty > 0 &&
        !isBatchExpired(b.expires_at, nowMs),
    )
    .sort((a, b) => {
      const aExp = a.expires_at ? Date.parse(a.expires_at) : Number.POSITIVE_INFINITY;
      const bExp = b.expires_at ? Date.parse(b.expires_at) : Number.POSITIVE_INFINITY;
      if (aExp !== bExp) return aExp - bExp;
      const aProd = Date.parse(a.produced_at);
      const bProd = Date.parse(b.produced_at);
      if (aProd !== bProd) return aProd - bProd;
      return a.id.localeCompare(b.id);
    });

  let left = Math.floor(desiredQty);
  const draft: Array<{ source_batch_id: string; quantity: number }> = [];
  for (const b of eligible) {
    if (left <= 0) break;
    const take = Math.min(left, b.remaining_qty);
    if (take > 0) {
      draft.push({ source_batch_id: b.id, quantity: take });
      left -= take;
    }
  }
  return draft;
}
