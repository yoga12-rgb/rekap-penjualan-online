import { WIB_OFFSET } from "@/lib/date";

export type EodSoldItem = {
  product_id: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
};

export type EodStockBatchSummary = {
  date: string;
  qty: number;
};

export type EodStockItem = {
  product_id: string;
  sku: string;
  name: string;
  unit: string;
  total: number;
  batches: EodStockBatchSummary[];
};

export type EodDisposalCategory =
  | "expired"
  | "compliment"
  | "tester"
  | "damage"
  | "adjustment";

export type EodDisposalItem = {
  product_id: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
};

export type EodReportData = {
  sold: EodSoldItem[];
  disposal: Partial<Record<EodDisposalCategory, EodDisposalItem[]>>;
  stock_now: EodStockItem[];
};

export type EodTransferLine = {
  code: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit: string;
  from_name: string;
  to_name: string;
  status: string;
};

const DISPOSAL_ORDER: EodDisposalCategory[] = [
  "expired",
  "compliment",
  "tester",
  "damage",
];

export const DISPOSAL_LABEL: Record<EodDisposalCategory, string> = {
  expired: "Expired",
  compliment: "Compliment",
  tester: "Tester",
  damage: "Rusak",
  adjustment: "Adjustment",
};

const DISPOSAL_EMOJI: Record<EodDisposalCategory, string> = {
  expired: "❌",
  compliment: "🎁",
  tester: "🧪",
  damage: "🗑️",
  adjustment: "🔧",
};

export function formatEodDateLong(dateKey: string): string {
  const dt = new Date(`${dateKey}T00:00:00${WIB_OFFSET}`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dt);
}

function formatBatchShortDate(dateKey: string): string {
  const dt = new Date(`${dateKey}T00:00:00${WIB_OFFSET}`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
  }).format(dt);
}

function formatQty(value: number): string {
  return Number(value || 0).toLocaleString("id-ID");
}

export function buildEodWhatsAppText({
  outletName,
  dateKey,
  report,
  transfers,
  includeTransfers,
  productSortMap,
}: {
  outletName: string;
  dateKey: string;
  report: EodReportData;
  transfers: EodTransferLine[];
  includeTransfers: boolean;
  productSortMap: Map<string, number>;
}): string {
  const compareBySortOrder = (
    a: { product_id?: string | null; name?: string; product_name?: string },
    b: { product_id?: string | null; name?: string; product_name?: string },
  ) => {
    const sortA = a.product_id ? (productSortMap.get(a.product_id) ?? 999) : 999;
    const sortB = b.product_id ? (productSortMap.get(b.product_id) ?? 999) : 999;
    if (sortA !== sortB) return sortA - sortB;
    return (a.name ?? a.product_name ?? "").localeCompare(
      b.name ?? b.product_name ?? "",
      "id",
    );
  };

  const sortedSold = [...report.sold].sort(compareBySortOrder);
  const sortedStock = [...report.stock_now].sort(compareBySortOrder);

  const soldLines =
    sortedSold.length > 0
      ? sortedSold
          .map((s) => `✅ ${s.name} : ${formatQty(s.quantity)} ${s.unit}`)
          .join("\n")
      : "Tidak ada transaksi.";

  const totalsByUnit = new Map<string, number>();
  for (const s of sortedSold) {
    totalsByUnit.set(s.unit, (totalsByUnit.get(s.unit) ?? 0) + s.quantity);
  }
  const totalSummary =
    totalsByUnit.size > 0
      ? Array.from(totalsByUnit.entries())
          .map(([unit, qty]) => `${formatQty(qty)} ${unit}`)
          .join(", ")
      : "0 pcs";

  const stockLines =
    sortedStock.length > 0
      ? sortedStock
          .map((s) => {
            const head = `✅ ${s.name} : ${formatQty(s.total)} ${s.unit}`;
            const sub = s.batches
              .map(
                (b) =>
                  `  Tanggal ${formatBatchShortDate(b.date)} : ${formatQty(b.qty)} ${s.unit}`,
              )
              .join("\n");
            return [head, sub].filter(Boolean).join("\n");
          })
          .join("\n")
      : "Stok kosong.";

  const disposalEntries = DISPOSAL_ORDER.flatMap<
    [EodDisposalCategory, EodDisposalItem[]]
  >((cat) => {
    const items = report.disposal?.[cat];
    return items && items.length > 0
      ? [[cat, [...items].sort(compareBySortOrder)]]
      : [];
  });

  const disposalLines =
    disposalEntries.length > 0
      ? disposalEntries
          .map(([cat, items]) => {
            const head = `${DISPOSAL_EMOJI[cat]} ${DISPOSAL_LABEL[cat]}`;
            const sub = items
              .map((i) => `  ✅ ${i.name} : ${formatQty(i.quantity)} ${i.unit}`)
              .join("\n");
            return [head, sub].filter(Boolean).join("\n");
          })
          .join("\n")
      : null;

  const sortedTransfers = [...transfers].sort(compareBySortOrder);
  const transferLines =
    includeTransfers && sortedTransfers.length > 0
      ? sortedTransfers
          .map(
            (t) =>
              `✅ ${t.product_name} : ${formatQty(t.quantity)} ${t.unit} (${t.from_name} → ${t.to_name})`,
          )
          .join("\n")
      : null;

  const sections: string[] = [
    `Laporan Stock Abon Gulung Outlet ${outletName}`,
    formatEodDateLong(dateKey),
    "",
    "STOCK TERJUAL:",
    soldLines,
    "",
    `Total : (${totalSummary})`,
    "",
    "✨ STOCK UPDATE:",
    stockLines,
  ];

  if (disposalLines) {
    sections.push("", "Disposal :", disposalLines);
  }
  if (transferLines) {
    sections.push("", "Transfer stock :", transferLines);
  }

  return sections.join("\n");
}
