import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  MAX_EXPORT_HEADERS,
  MAX_EXPORT_ROWS,
  sanitizeDownloadFilename,
  sanitizeExcelCell,
} from "@/lib/exportSecurity";

export const dynamic = "force-dynamic";

const CellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const ExportBodySchema = z.object({
  headers: z
    .array(CellSchema)
    .min(1, "Header export wajib diisi")
    .max(MAX_EXPORT_HEADERS, `Maksimal ${MAX_EXPORT_HEADERS} kolom`),
  rows: z
    .array(
      z
        .array(CellSchema)
        .max(MAX_EXPORT_HEADERS, `Maksimal ${MAX_EXPORT_HEADERS} kolom per baris`),
    )
    .max(MAX_EXPORT_ROWS, `Maksimal ${MAX_EXPORT_ROWS.toLocaleString("id-ID")} baris`),
  filename: z.string().max(160).optional(),
});

export async function POST(request: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body tidak valid" },
      { status: 400 },
    );
  }

  const parsed = ExportBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Payload export tidak valid" },
      { status: 400 },
    );
  }

  const headers = parsed.data.headers.map(sanitizeExcelCell);
  const rows = parsed.data.rows.map((row) => row.map(sanitizeExcelCell));
  const filename = sanitizeDownloadFilename(
    parsed.data.filename,
    "dashboard_export",
    ".xlsx",
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Rajaklana Ops";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Data", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFB91C1C" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.height = 22;

  for (const row of rows) {
    const excelRow = sheet.addRow(row);
    excelRow.alignment = { vertical: "top", wrapText: true };
  }

  sheet.columns = headers.map((header) => ({
    width: Math.max(14, Math.min(40, String(header).length + 4)),
  }));

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: Math.max(1, headers.length) },
  };

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const bodyBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

  return new NextResponse(bodyBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}