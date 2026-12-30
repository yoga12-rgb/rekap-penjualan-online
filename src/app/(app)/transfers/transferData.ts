export type TransferTab = "list" | "recap" | "accounts";
export type TransferOrderSource = "pos" | "whatsapp";
export type TransferStatus = "pending" | "verified" | "issue";
export type TransferFileKind =
  | "transfer_proof"
  | "pos_receipt"
  | "shipping_receipt";

export type TransferReceiptItem = {
  name: string;
  qty: number;
  unit_price: number;
  subtotal: number;
};

export type TransferBankAccount = {
  id: string;
  label: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  outlet_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  outlets?: { name: string } | null;
};

export type TransferProofFile = {
  id: string;
  transfer_proof_id: string;
  file_kind: TransferFileKind;
  file_name: string;
  mime_type: string;
  file_size: number;
  file_sha256: string;
  created_at: string;
};

export type TransferProofRecord = {
  id: string;
  outlet_id: string;
  bank_account_id: string | null;
  order_source: TransferOrderSource;
  transfer_date: string;
  transfer_time: string | null;
  transfer_amount: number;
  order_amount: number;
  shipping_fee: number;
  actual_shipping_fee: number | null;
  courier_name: string | null;
  tracking_number: string | null;
  sender_name: string | null;
  sender_bank: string | null;
  reference_number: string | null;
  receipt_number: string | null;
  receipt_items: TransferReceiptItem[];
  notes: string | null;
  status: TransferStatus;
  verification_note: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  outlets?: { name: string } | null;
  transfer_bank_accounts?: {
    id: string;
    label: string;
    bank_name: string;
    account_number: string;
    account_holder: string;
  } | null;
  transfer_proof_files?: TransferProofFile[];
};

export type TransferMatchState =
  | "no_receipt_total"
  | "matched"
  | "underpaid"
  | "overpaid";

export type TransferMatchSummary = {
  state: TransferMatchState;
  expectedTotal: number;
  difference: number;
};

export type TransferShippingDiffState =
  | "no_actual_shipping"
  | "matched"
  | "surplus"
  | "shortfall";

export type TransferShippingDiffSummary = {
  state: TransferShippingDiffState;
  customerShipping: number;
  actualShipping: number | null;
  difference: number;
};

export type TransferSummaryStats = {
  totalCount: number;
  pendingCount: number;
  verifiedCount: number;
  issueCount: number;
  totalTransferAmount: number;
  totalOrderAmount: number;
  totalShippingFee: number;
  totalActualShippingFee: number;
  actualShippingCount: number;
  shippingDifferenceTotal: number;
  mismatchCount: number;
};

export type TransferDailyRecapRow = {
  key: string;
  date: string;
  outletId: string;
  outletName: string;
  count: number;
  totalOrderAmount: number;
  totalShippingFee: number;
  totalActualShippingFee: number;
  actualShippingCount: number;
  shippingDifferenceTotal: number;
  totalTransferAmount: number;
  verifiedCount: number;
  pendingCount: number;
  issueCount: number;
};

export type TransferBankRecapRow = {
  key: string;
  bankAccountId: string | null;
  label: string;
  bankName: string;
  accountNumber: string;
  count: number;
  totalTransferAmount: number;
  verifiedAmount: number;
  pendingAmount: number;
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  pending: "Menunggu Cek",
  verified: "Cocok",
  issue: "Bermasalah",
};

export const TRANSFER_SOURCE_LABELS: Record<TransferOrderSource, string> = {
  pos: "POS Kasir",
  whatsapp: "Order WhatsApp",
};

export const TRANSFER_FILE_KIND_LABELS: Record<TransferFileKind, string> = {
  transfer_proof: "Bukti Transfer",
  pos_receipt: "Struk POS",
  shipping_receipt: "Struk Ekspedisi",
};

export function normalizeTransfersTab(
  raw: string | null | undefined,
  isAdmin: boolean,
): TransferTab {
  if (raw === "recap") return "recap";
  if (raw === "accounts" && isAdmin) return "accounts";
  return "list";
}

export function transferFileUrl(fileId: string): string {
  return `/api/transfers/files/${encodeURIComponent(fileId)}`;
}

export function getTransferMatch(row: {
  transfer_amount: number;
  order_amount: number;
  shipping_fee: number;
}): TransferMatchSummary {
  const transfer = Number(row.transfer_amount) || 0;
  const order = Number(row.order_amount) || 0;
  const shipping = Number(row.shipping_fee) || 0;
  if (order <= 0) {
    return { state: "no_receipt_total", expectedTotal: 0, difference: 0 };
  }
  const expectedTotal = order + shipping;
  const difference = transfer - expectedTotal;
  if (difference === 0) {
    return { state: "matched", expectedTotal, difference: 0 };
  }
  return {
    state: difference < 0 ? "underpaid" : "overpaid",
    expectedTotal,
    difference,
  };
}

export function getShippingDifference(row: {
  shipping_fee: number;
  actual_shipping_fee?: number | null;
}): TransferShippingDiffSummary {
  const customerShipping = Number(row.shipping_fee) || 0;
  if (
    row.actual_shipping_fee === null ||
    row.actual_shipping_fee === undefined
  ) {
    return {
      state: "no_actual_shipping",
      customerShipping,
      actualShipping: null,
      difference: 0,
    };
  }
  const actualShipping = Number(row.actual_shipping_fee) || 0;
  const difference = customerShipping - actualShipping;
  if (difference === 0) {
    return { state: "matched", customerShipping, actualShipping, difference: 0 };
  }
  return {
    state: difference > 0 ? "surplus" : "shortfall",
    customerShipping,
    actualShipping,
    difference,
  };
}

export function summarizeTransferProofs(
  rows: Array<{
    transfer_amount: number;
    order_amount: number;
    shipping_fee: number;
    actual_shipping_fee?: number | null;
    status: TransferStatus;
  }>,
): TransferSummaryStats {
  let pendingCount = 0;
  let verifiedCount = 0;
  let issueCount = 0;
  let totalTransferAmount = 0;
  let totalOrderAmount = 0;
  let totalShippingFee = 0;
  let totalActualShippingFee = 0;
  let actualShippingCount = 0;
  let shippingDifferenceTotal = 0;
  let mismatchCount = 0;

  for (const row of rows) {
    if (row.status === "verified") verifiedCount += 1;
    else if (row.status === "issue") issueCount += 1;
    else pendingCount += 1;

    totalTransferAmount += Number(row.transfer_amount) || 0;
    totalOrderAmount += Number(row.order_amount) || 0;
    const customerShipping = Number(row.shipping_fee) || 0;
    totalShippingFee += customerShipping;

    if (
      row.actual_shipping_fee !== null &&
      row.actual_shipping_fee !== undefined
    ) {
      const actualShipping = Number(row.actual_shipping_fee) || 0;
      totalActualShippingFee += actualShipping;
      actualShippingCount += 1;
      shippingDifferenceTotal += customerShipping - actualShipping;
    }

    const match = getTransferMatch(row);
    if (match.state === "underpaid" || match.state === "overpaid") {
      mismatchCount += 1;
    }
  }

  return {
    totalCount: rows.length,
    pendingCount,
    verifiedCount,
    issueCount,
    totalTransferAmount,
    totalOrderAmount,
    totalShippingFee,
    totalActualShippingFee,
    actualShippingCount,
    shippingDifferenceTotal,
    mismatchCount,
  };
}

export function buildDailyRecap(
  rows: TransferProofRecord[],
): TransferDailyRecapRow[] {
  const map = new Map<string, TransferDailyRecapRow>();

  for (const row of rows) {
    const outletName = row.outlets?.name ?? "-";
    const key = `${row.transfer_date}::${row.outlet_id}`;
    const existing = map.get(key) ?? {
      key,
      date: row.transfer_date,
      outletId: row.outlet_id,
      outletName,
      count: 0,
      totalOrderAmount: 0,
      totalShippingFee: 0,
      totalActualShippingFee: 0,
      actualShippingCount: 0,
      shippingDifferenceTotal: 0,
      totalTransferAmount: 0,
      verifiedCount: 0,
      pendingCount: 0,
      issueCount: 0,
    };

    const customerShipping = Number(row.shipping_fee) || 0;
    existing.count += 1;
    existing.totalOrderAmount += Number(row.order_amount) || 0;
    existing.totalShippingFee += customerShipping;
    if (
      row.actual_shipping_fee !== null &&
      row.actual_shipping_fee !== undefined
    ) {
      const actualShipping = Number(row.actual_shipping_fee) || 0;
      existing.totalActualShippingFee += actualShipping;
      existing.actualShippingCount += 1;
      existing.shippingDifferenceTotal += customerShipping - actualShipping;
    }
    existing.totalTransferAmount += Number(row.transfer_amount) || 0;
    if (row.status === "verified") existing.verifiedCount += 1;
    else if (row.status === "issue") existing.issueCount += 1;
    else existing.pendingCount += 1;

    map.set(key, existing);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.outletName.localeCompare(b.outletName, "id");
  });
}

export function buildBankRecap(
  rows: TransferProofRecord[],
): TransferBankRecapRow[] {
  const map = new Map<string, TransferBankRecapRow>();

  for (const row of rows) {
    const key = row.bank_account_id ?? "__unassigned__";
    const bank = row.transfer_bank_accounts;
    const existing = map.get(key) ?? {
      key,
      bankAccountId: row.bank_account_id,
      label: bank?.label ?? "Belum dipilih",
      bankName: bank?.bank_name ?? "-",
      accountNumber: bank?.account_number ?? "-",
      count: 0,
      totalTransferAmount: 0,
      verifiedAmount: 0,
      pendingAmount: 0,
    };

    const amount = Number(row.transfer_amount) || 0;
    existing.count += 1;
    existing.totalTransferAmount += amount;
    if (row.status === "verified") existing.verifiedAmount += amount;
    else existing.pendingAmount += amount;

    map.set(key, existing);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.totalTransferAmount - a.totalTransferAmount,
  );
}

export function filterTransferProofs(
  rows: TransferProofRecord[],
  {
    status,
    source,
    bankAccountId,
    query,
  }: {
    status: "all" | TransferStatus;
    source: "all" | TransferOrderSource;
    bankAccountId: string;
    query: string;
  },
): TransferProofRecord[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (status !== "all" && row.status !== status) return false;
    if (source !== "all" && row.order_source !== source) return false;
    if (bankAccountId && row.bank_account_id !== bankAccountId) return false;
    if (!q) return true;

    const itemNames = Array.isArray(row.receipt_items)
      ? row.receipt_items.map((it) => it.name).join(" ")
      : "";
    const haystack = [
      row.receipt_number ?? "",
      row.reference_number ?? "",
      row.courier_name ?? "",
      row.tracking_number ?? "",
      row.sender_name ?? "",
      row.sender_bank ?? "",
      row.notes ?? "",
      row.verification_note ?? "",
      row.outlets?.name ?? "",
      row.transfer_bank_accounts?.label ?? "",
      row.transfer_bank_accounts?.bank_name ?? "",
      row.transfer_bank_accounts?.account_number ?? "",
      itemNames,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function getReceiptItemDiscount(
  item: Pick<TransferReceiptItem, "qty" | "unit_price" | "subtotal">,
): number {
  const qty = Math.max(1, Math.round(item.qty || 1));
  const unitPrice = Math.max(0, Math.round(item.unit_price || 0));
  const subtotal = Math.max(0, Math.round(item.subtotal || 0));
  if (unitPrice <= 0) return 0;
  const gross = qty * unitPrice;
  return gross > subtotal ? gross - subtotal : 0;
}

export function updateReceiptItemRow<T extends TransferReceiptItem>(
  item: T,
  patch: Partial<TransferReceiptItem>,
): T {
  const next: T = { ...item, ...patch };
  next.qty = Math.max(1, Math.round(next.qty || 1));
  next.unit_price = Math.max(0, Math.round(next.unit_price || 0));
  if (patch.subtotal !== undefined) {
    next.subtotal = Math.max(0, Math.round(patch.subtotal || 0));
  } else if (patch.qty !== undefined || patch.unit_price !== undefined) {
    next.subtotal = Math.max(0, next.qty * next.unit_price);
  } else {
    next.subtotal = Math.max(0, Math.round(next.subtotal || 0));
  }
  return next;
}
