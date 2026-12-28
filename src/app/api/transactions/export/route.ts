import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getProfile } from "@/lib/auth";
import {
  MAX_TRANSACTIONS_EXPORT_ROWS,
  sanitizeDownloadFilename,
  sanitizeExcelCell,
} from "@/lib/exportSecurity";
import {
  getCachedMerchantOptions,
  getCachedOutlets,
  getCachedPublicProducts,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import {
  daysAgoWIBKey,
  isoToWIBDisplay,
  isValidDateKey,
  todayWIBKey,
  wibEndOfDay,
  wibStartOfDay,
} from "@/lib/date";
import { uuidParam } from "@/lib/utils";
import type { TransactionRow } from "@/app/(app)/transactions/transactionData";

export const dynamic = "force-dynamic";

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";
const PAGE_SIZE = 1000;
const THIN_CELL_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
  left: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
  right: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
};

function applyDataRowBorder(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.border = THIN_CELL_BORDER;
  });
}

function sanitizeSearchTerm(value: string | null) {
  return (value ?? "").trim().slice(0, 100);
}

function sanitizePostgrestPattern(value: string) {
  return value.replace(/[\\%_,()*]/g, " ").trim();
}

function matchingIds<T extends { id: string; name: string }>(
  items: T[] | null,
  term: string,
) {
  const needle = term.toLowerCase();
  return (items ?? [])
    .filter((item) => item.name.toLowerCase().includes(needle))
    .map((item) => item.id);
}

export async function GET(request: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentProfile = profile;
  const supabase = await createClient();
  const searchParams = new URL(request.url).searchParams;

  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  let from = isValidDateKey(rawFrom) ? rawFrom : daysAgoWIBKey(6);
  let to = isValidDateKey(rawTo) ? rawTo : todayWIBKey();
  if (from > to) [from, to] = [to, from];

  const format = searchParams.get("format") === "flat" ? "flat" : "grouped";
  const filter = {
    from,
    to,
    outlet:
      profile.role === "super_admin"
        ? uuidParam(searchParams.get("outlet") ?? "")
        : "",
    merchant: uuidParam(searchParams.get("merchant") ?? ""),
    variant: uuidParam(searchParams.get("variant") ?? ""),
    q: sanitizeSearchTerm(searchParams.get("q")),
    is_fake:
      searchParams.get("is_fake") || (format === "flat" ? "normal" : "all"),
  };

  let outlets: Array<{ id: string; name: string }> | null = null;
  let merchants: Array<{ id: string; name: string }> | null = null;
  let variants: Array<{ id: string; name: string }> | null = null;

  if (filter.q) {
    const [outletsRes, merchantsRes, variantsRes] = await Promise.all([
      getCachedOutlets(),
      getCachedMerchantOptions(),
      getCachedPublicProducts(),
    ]);
    outlets = outletsRes.data.map((o) => ({ id: o.id, name: o.name }));
    merchants = merchantsRes.data.map((m) => ({ id: m.id, name: m.name }));
    variants = variantsRes.data.map((v) => ({ id: v.id, name: v.name }));
  }

  function buildQuery(offset: number) {
    let query = supabase
      .from("transactions")
      .select(
        "id, order_id, order_number, transaction_date, qty, initial_price, deduction_fee, net_profit, company_expense, total_hpp, is_fake, outlet_id, food_merchant_id, product_variant_id, outlets(name), food_merchants(name,color), product_variants(name)",
      )
      .gte("transaction_date", wibStartOfDay(filter.from))
      .lte("transaction_date", wibEndOfDay(filter.to))
      .order("transaction_date", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (currentProfile.role === "kasir")
      query = currentProfile.outlet_id
        ? query.eq("outlet_id", currentProfile.outlet_id)
        : query.is("outlet_id", null);
    if (filter.outlet) query = query.eq("outlet_id", filter.outlet);
    if (filter.merchant) query = query.eq("food_merchant_id", filter.merchant);
    if (filter.variant) query = query.eq("product_variant_id", filter.variant);
    if (filter.q) {
      const clauses: string[] = [];
      const patternTerm = sanitizePostgrestPattern(filter.q);
      if (patternTerm) clauses.push(`order_number.ilike.%${patternTerm}%`);

      const outletIds = matchingIds(outlets ?? [], filter.q);
      const merchantIds = matchingIds(merchants ?? [], filter.q);
      const variantIds = matchingIds(variants ?? [], filter.q);
      if (outletIds.length) clauses.push(`outlet_id.in.(${outletIds.join(",")})`);
      if (merchantIds.length)
        clauses.push(`food_merchant_id.in.(${merchantIds.join(",")})`);
      if (variantIds.length)
        clauses.push(`product_variant_id.in.(${variantIds.join(",")})`);

      query = clauses.length
        ? query.or(clauses.join(","))
        : query.eq("id", EMPTY_UUID);
    }

    if (filter.is_fake === "fake") query = query.eq("is_fake", true);
    if (filter.is_fake === "normal") query = query.eq("is_fake", false);

    return query;
  }

  const rows: TransactionRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await buildQuery(offset);
    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500 },
      );
    }
    const pageRows = (data ?? []) as unknown as TransactionRow[];
    rows.push(...pageRows);
    if (rows.length > MAX_TRANSACTIONS_EXPORT_ROWS) {
      return NextResponse.json(
        {
          error:
            "Data melebihi batas export (50.000 baris). Perkecil rentang tanggal atau tambahkan filter.",
        },
        { status: 413 },
      );
    }
    if (pageRows.length < PAGE_SIZE) break;
  }

  const sortedRows = rows.sort((a, b) =>
    b.transaction_date.localeCompare(a.transaction_date),
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Rajaklana Ops";
  workbook.created = new Date();

  if (format === "flat") {
    const sheet = workbook.addWorksheet("Detail Transaksi", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    const headers = [
      "Tanggal",
      "NomorPesanan",
      "Outlet",
      "Merchant",
      "Produk",
      "Qty",
      "HargaSatuan",
      "Omset",
      "Potongan",
      "NetProfit",
    ];

    const headerRow = sheet.addRow(headers);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFB91C1C" },
    };
    headerRow.alignment = { vertical: "middle", horizontal: "center" };
    headerRow.height = 22;

    for (const tx of sortedRows) {
      const gross = Number(tx.qty || 0) * Number(tx.initial_price || 0);
      const row = sheet.addRow([
        isoToWIBDisplay(tx.transaction_date),
        sanitizeExcelCell(tx.order_number ?? ""),
        sanitizeExcelCell(tx.outlets?.name ?? ""),
        sanitizeExcelCell(tx.food_merchants?.name ?? ""),
        sanitizeExcelCell(tx.product_variants?.name ?? ""),
        Number(tx.qty || 0),
        Number(tx.initial_price || 0),
        gross,
        Number(tx.deduction_fee || 0),
        Number(tx.net_profit || 0),
      ]);
      row.alignment = { vertical: "top", wrapText: true };
      row.getCell(6).numFmt = "#,##0";
      row.getCell(7).numFmt = "#,##0";
      row.getCell(8).numFmt = "#,##0";
      row.getCell(9).numFmt = "#,##0";
      row.getCell(10).numFmt = "#,##0";
      applyDataRowBorder(row);
    }

    sheet.columns = [
      { width: 22 },
      { width: 28 },
      { width: 20 },
      { width: 16 },
      { width: 42 },
      { width: 10 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
    ];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length },
    };

    const buffer = await workbook.xlsx.writeBuffer();
    const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const filename = sanitizeDownloadFilename(
      `detail_transaksi_${filter.from}_to_${filter.to}`,
      "detail_transaksi",
      ".xlsx",
    );

    return new NextResponse(body, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const sheet = workbook.addWorksheet("Transaksi", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const headers = [
    "Tanggal",
    "No Transaksi",
    "Nama Outlet",
    "Merchant",
    "Produk",
    "QTY",
    "Harga Satuan",
    "Subtotal",
    "Subtotal Transaksi",
    "Potongan Transaksi",
    "Pendapatan Bersih",
    "Status",
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFB91C1C" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.height = 22;

  const orderGroups = new Map<string, TransactionRow[]>();
  for (const tx of sortedRows) {
    const key = tx.order_id ?? tx.id;
    const list = orderGroups.get(key);
    if (list) list.push(tx);
    else orderGroups.set(key, [tx]);
  }

  for (const group of orderGroups.values()) {
    const feeTotal = group.reduce(
      (sum, tx) => sum + Number(tx.deduction_fee || 0),
      0,
    );
    const netTotal = group.reduce(
      (sum, tx) => sum + Number(tx.net_profit || 0),
      0,
    );
    const subtotalTotal = group.reduce(
      (sum, tx) =>
        sum + Number(tx.qty || 0) * Number(tx.initial_price || 0),
      0,
    );
    const startRow = sheet.rowCount + 1;

    group.forEach((tx, index) => {
      const subtotal = Number(tx.qty || 0) * Number(tx.initial_price || 0);
      const row = sheet.addRow([
        index === 0 ? isoToWIBDisplay(tx.transaction_date) : null,
        index === 0 ? sanitizeExcelCell(tx.order_number ?? tx.order_id) : null,
        index === 0 ? sanitizeExcelCell(tx.outlets?.name ?? "") : null,
        index === 0 ? sanitizeExcelCell(tx.food_merchants?.name ?? "") : null,
        sanitizeExcelCell(tx.product_variants?.name ?? "-"),
        Number(tx.qty || 0),
        Number(tx.initial_price || 0),
        subtotal,
        index === 0 ? subtotalTotal : null,
        index === 0 ? feeTotal : null,
        index === 0 ? netTotal : null,
        index === 0 ? (tx.is_fake ? "Fake Order" : "Normal") : null,
      ]);
      row.alignment = { vertical: "top", wrapText: true };
      row.getCell(6).numFmt = "#,##0";
      row.getCell(7).numFmt = "#,##0";
      row.getCell(8).numFmt = "#,##0";
      row.getCell(9).numFmt = "#,##0";
      row.getCell(10).numFmt = "#,##0";
      row.getCell(11).numFmt = "#,##0";
      applyDataRowBorder(row);
    });

    const endRow = sheet.rowCount;
    const mergeColumns = [1, 2, 3, 4, 9, 10, 11, 12];
    for (const column of mergeColumns) {
      sheet.getCell(startRow, column).alignment = {
        vertical: "middle",
        wrapText: true,
      };
      if (endRow > startRow) {
        sheet.mergeCells(startRow, column, endRow, column);
      }
    }
  }

  sheet.columns = [
    { width: 22 },
    { width: 40 },
    { width: 20 },
    { width: 16 },
    { width: 52 },
    { width: 10 },
    { width: 22 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
    { width: 22 },
    { width: 14 },
  ];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const filename = sanitizeDownloadFilename(
    `transaksi_${filter.from}_to_${filter.to}`,
    "transaksi",
    ".xlsx",
  );

  return new NextResponse(body, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}