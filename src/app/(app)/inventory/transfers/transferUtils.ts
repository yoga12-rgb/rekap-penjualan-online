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
