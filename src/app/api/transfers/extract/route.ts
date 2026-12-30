import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import {
  detectImageMimeFromBytes,
  type DetectedImageMime,
} from "@/lib/imageMagicBytes";
import { todayWIBKey } from "@/lib/date";
import {
  buildTransferExtractionMessages,
  parseTransferExtractionResponse,
  transferExtractRateLimiter,
  type TransferBankOption,
} from "@/lib/transferExtract";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const BUCKET_NAME = "transfer-proof-files";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_RAW_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const UuidSchema = z.string().uuid();

const RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String(err.name) : "";
  return name === "AbortError" || name === "TimeoutError";
}

function logExtractEvent(
  level: "info" | "warn",
  payload: Record<string, unknown>,
) {
  const line = JSON.stringify({ event: "transfer_extract", ...payload });
  if (level === "info") console.info(line);
  else console.warn(line);
}

type ValidatedImage = {
  mime: DetectedImageMime;
  bytes: Uint8Array;
  base64: string;
  sha256: string;
};

async function validateUploadedFile(
  file: File,
  label: string,
): Promise<{ ok: true; img: ValidatedImage } | { ok: false; error: string }> {
  const claimedMime = (file.type || "").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(claimedMime)) {
    return {
      ok: false,
      error: `Format ${label} "${file.name}" harus JPG, PNG, atau WebP`,
    };
  }
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `Ukuran ${label} "${file.name}" harus di bawah 5 MB`,
    };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: `Isi file ${label} "${file.name}" bukan gambar JPG, PNG, atau WebP yang valid`,
    };
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    ok: true,
    img: {
      mime: detectedMime,
      bytes,
      base64: Buffer.from(bytes).toString("base64"),
      sha256,
    },
  };
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Fitur baca otomatis belum aktif karena DEEPSEEK_API_KEY belum diatur di server.",
      },
      { status: 503 },
    );
  }

  const rateLimit = transferExtractRateLimiter.check(profile.id);
  if (!rateLimit.allowed) {
    logExtractEvent("warn", {
      outcome: "rate_limited",
      retryAfterSeconds: rateLimit.retryAfterSeconds,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(
      {
        error:
          "Terlalu banyak permintaan baca otomatis. Tunggu sebentar lalu coba lagi atau isi form secara manual.",
      },
      {
        status: 429,
        headers: {
          ...RESPONSE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Payload form tidak valid" },
      { status: 400 },
    );
  }

  const rawTransferFile = formData.get("transfer_file");
  const rawReceiptFile = formData.get("receipt_file");
  const rawShippingFile = formData.get("shipping_file");
  const transferFile = rawTransferFile instanceof File ? rawTransferFile : null;
  const receiptFile = rawReceiptFile instanceof File ? rawReceiptFile : null;
  const shippingFile = rawShippingFile instanceof File ? rawShippingFile : null;

  const existingTransferId = String(
    formData.get("existing_transfer_file_id") ?? "",
  ).trim();
  const existingReceiptId = String(
    formData.get("existing_receipt_file_id") ?? "",
  ).trim();
  const existingShippingId = String(
    formData.get("existing_shipping_file_id") ?? "",
  ).trim();
  const excludeProofId = String(
    formData.get("exclude_proof_id") ?? "",
  ).trim();

  if (existingTransferId && !UuidSchema.safeParse(existingTransferId).success) {
    return NextResponse.json(
      { error: "ID foto bukti transfer tidak valid" },
      { status: 400 },
    );
  }
  if (existingReceiptId && !UuidSchema.safeParse(existingReceiptId).success) {
    return NextResponse.json(
      { error: "ID foto struk POS tidak valid" },
      { status: 400 },
    );
  }
  if (existingShippingId && !UuidSchema.safeParse(existingShippingId).success) {
    return NextResponse.json(
      { error: "ID foto struk ekspedisi tidak valid" },
      { status: 400 },
    );
  }
  if (excludeProofId && !UuidSchema.safeParse(excludeProofId).success) {
    return NextResponse.json(
      { error: "ID transaksi transfer tidak valid" },
      { status: 400 },
    );
  }

  const hasTransfer = Boolean(transferFile || existingTransferId);
  const hasReceipt = Boolean(receiptFile || existingReceiptId);
  const hasShipping = Boolean(shippingFile || existingShippingId);
  if (!hasTransfer && !hasReceipt && !hasShipping) {
    return NextResponse.json(
      {
        error:
          "Pilih minimal 1 foto (Bukti Transfer, Struk POS, atau Struk Ekspedisi)",
      },
      { status: 400 },
    );
  }

  let transferImage: ValidatedImage | null = null;
  let receiptImage: ValidatedImage | null = null;
  let shippingImage: ValidatedImage | null = null;
  let totalRawBytes = 0;

  if (transferFile) {
    const validated = await validateUploadedFile(transferFile, "bukti transfer");
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    transferImage = validated.img;
    totalRawBytes += validated.img.bytes.byteLength;
  }

  if (receiptFile) {
    const validated = await validateUploadedFile(receiptFile, "struk POS");
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    receiptImage = validated.img;
    totalRawBytes += validated.img.bytes.byteLength;
  }

  if (shippingFile) {
    const validated = await validateUploadedFile(
      shippingFile,
      "struk ekspedisi",
    );
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    shippingImage = validated.img;
    totalRawBytes += validated.img.bytes.byteLength;
  }

  if (totalRawBytes > MAX_TOTAL_RAW_BYTES) {
    return NextResponse.json(
      {
        error:
          "Total ukuran foto melebihi batas 6 MB. Gunakan gambar hasil kompresi.",
      },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const existingIds = [
    ...(!transferFile && existingTransferId ? [existingTransferId] : []),
    ...(!receiptFile && existingReceiptId ? [existingReceiptId] : []),
    ...(!shippingFile && existingShippingId ? [existingShippingId] : []),
  ];

  const admin = createAdminClient();

  if (existingIds.length > 0) {
    const { data: rows, error: rowsError } = await supabase
      .from("transfer_proof_files")
      .select("id, storage_path, file_kind, file_sha256")
      .in("id", existingIds);

    if (rowsError) {
      return NextResponse.json({ error: rowsError.message }, { status: 500 });
    }
    if (!rows || rows.length < existingIds.length) {
      return NextResponse.json(
        { error: "Sebagian foto tersimpan tidak ditemukan" },
        { status: 404 },
      );
    }

    const rowMap = new Map(rows.map((r) => [String(r.id), r]));
    const downloads = await Promise.all(
      existingIds.map(async (id) => {
        const meta = rowMap.get(id);
        if (!meta) {
          return {
            ok: false as const,
            status: 404,
            error: "Foto tersimpan tidak ditemukan",
          };
        }
        const { data: blob, error: dlErr } = await admin.storage
          .from(BUCKET_NAME)
          .download(String(meta.storage_path));
        if (dlErr || !blob) {
          return {
            ok: false as const,
            status: 404,
            error: "Gagal mengunduh foto tersimpan",
          };
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (bytes.byteLength <= 0 || bytes.byteLength > MAX_FILE_BYTES) {
          return {
            ok: false as const,
            status: 400,
            error: "Ukuran foto tersimpan melebihi batas 5 MB",
          };
        }
        const mime = detectImageMimeFromBytes(bytes);
        if (!mime) {
          return {
            ok: false as const,
            status: 400,
            error: "File foto tersimpan bukan gambar yang valid",
          };
        }
        return {
          ok: true as const,
          id,
          img: {
            mime,
            bytes,
            base64: Buffer.from(bytes).toString("base64"),
            sha256:
              String(meta.file_sha256 ?? "") ||
              createHash("sha256").update(bytes).digest("hex"),
          },
        };
      }),
    );

    for (const item of downloads) {
      if (!item.ok) {
        return NextResponse.json(
          { error: item.error },
          { status: item.status },
        );
      }
      totalRawBytes += item.img.bytes.byteLength;
      if (totalRawBytes > MAX_TOTAL_RAW_BYTES) {
        return NextResponse.json(
          {
            error:
              "Total ukuran foto melebihi batas 6 MB. Gunakan gambar hasil kompresi.",
          },
          { status: 400 },
        );
      }
      if (item.id === existingTransferId && !transferImage) {
        transferImage = item.img;
      }
      if (item.id === existingReceiptId && !receiptImage) {
        receiptImage = item.img;
      }
      if (item.id === existingShippingId && !shippingImage) {
        shippingImage = item.img;
      }
    }
  }

  const { data: bankRows } = await supabase
    .from("transfer_bank_accounts")
    .select("id, label, bank_name, account_number, account_holder")
    .eq("is_active", true)
    .order("label");

  const bankAccounts: TransferBankOption[] = (bankRows ?? []).map((b) => ({
    id: String(b.id),
    label: String(b.label),
    bank_name: String(b.bank_name),
    account_number: String(b.account_number),
    account_holder: String(b.account_holder),
  }));

  const model = process.env.DEEPSEEK_VISION_MODEL?.trim() || "deepseek-flash";
  const baseUrl = (
    process.env.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com"
  ).replace(/\/+$/, "");

  const messages = buildTransferExtractionMessages({
    todayWib: todayWIBKey(),
    bankAccounts,
    transferImage,
    receiptImage,
    shippingImage,
  });

  const imageCount =
    (transferImage ? 1 : 0) +
    (receiptImage ? 1 : 0) +
    (shippingImage ? 1 : 0);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        max_tokens: 2500,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(35_000),
    });
  } catch (err: unknown) {
    if (isTimeoutError(err)) {
      logExtractEvent("warn", {
        outcome: "timeout",
        model,
        imageCount,
        durationMs: Date.now() - startedAt,
      });
      return NextResponse.json(
        {
          error:
            "Waktu baca foto habis. Coba lagi dengan gambar yang lebih jelas atau isi form secara manual.",
        },
        { status: 504 },
      );
    }
    logExtractEvent("warn", {
      outcome: "network_error",
      model,
      imageCount,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(
      {
        error:
          "Gagal terhubung ke layanan DeepSeek. Coba lagi beberapa saat atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  if (!upstreamRes.ok) {
    logExtractEvent("warn", {
      outcome: "upstream_error",
      model,
      imageCount,
      upstreamStatus: upstreamRes.status,
      durationMs: Date.now() - startedAt,
    });
    if (upstreamRes.status === 400) {
      return NextResponse.json(
        {
          error:
            "Gambar atau format permintaan ditolak oleh DeepSeek. Coba foto yang lebih jelas atau isi manual.",
        },
        { status: 502 },
      );
    }
    if (upstreamRes.status === 401 || upstreamRes.status === 403) {
      return NextResponse.json(
        {
          error:
            "DEEPSEEK_API_KEY tidak valid atau tidak memiliki izin akses. Periksa pengaturan di server.",
        },
        { status: 502 },
      );
    }
    if (upstreamRes.status === 402) {
      return NextResponse.json(
        {
          error:
            "Saldo atau kuota akun DeepSeek habis. Silakan isi saldo atau lanjutkan input manual.",
        },
        { status: 502 },
      );
    }
    if (upstreamRes.status === 429) {
      return NextResponse.json(
        {
          error:
            "Permintaan ke DeepSeek sedang penuh. Tunggu sebentar lalu coba lagi.",
        },
        { status: 429 },
      );
    }
    return NextResponse.json(
      {
        error:
          "Layanan baca otomatis sedang bermasalah. Coba lagi nanti atau isi manual.",
      },
      { status: 502 },
    );
  }

  let upstreamJson: unknown;
  try {
    upstreamJson = await upstreamRes.json();
  } catch {
    logExtractEvent("warn", {
      outcome: "invalid_upstream_json",
      model,
      imageCount,
      upstreamStatus: upstreamRes.status,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(
      {
        error:
          "Hasil baca foto tidak dapat diproses. Coba lagi atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  const rawContent =
    upstreamJson &&
    typeof upstreamJson === "object" &&
    "choices" in upstreamJson &&
    Array.isArray((upstreamJson as { choices?: unknown[] }).choices)
      ? (
          (upstreamJson as {
            choices: Array<{ message?: { content?: unknown } }>;
          }).choices[0]?.message?.content ?? null
        )
      : null;

  const parsed = parseTransferExtractionResponse(rawContent, bankAccounts);
  if ("error" in parsed) {
    logExtractEvent("warn", {
      outcome: "parse_error",
      model,
      imageCount,
      upstreamStatus: upstreamRes.status,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(
      {
        error:
          "Hasil baca foto tidak dapat diproses. Coba lagi atau isi form secara manual.",
      },
      { status: 502 },
    );
  }

  // Cek duplikat lintas outlet secara aman (hanya boolean flag, tanpa membocorkan data outlet lain)
  let duplicatePhoto = false;
  let duplicateRef = false;
  try {
    if (transferImage?.sha256) {
      let dupPhotoQuery = admin
        .from("transfer_proof_files")
        .select("id")
        .eq("file_kind", "transfer_proof")
        .eq("file_sha256", transferImage.sha256)
        .limit(1);
      if (excludeProofId) {
        dupPhotoQuery = dupPhotoQuery.neq("transfer_proof_id", excludeProofId);
      }
      const { data: dupPhotoRows } = await dupPhotoQuery;
      duplicatePhoto = Boolean(dupPhotoRows && dupPhotoRows.length > 0);
    }

    const refNum = parsed.data.reference_number?.trim();
    if (refNum) {
      let dupRefQuery = admin
        .from("transfer_proofs")
        .select("id")
        .ilike("reference_number", refNum)
        .limit(1);
      if (excludeProofId) {
        dupRefQuery = dupRefQuery.neq("id", excludeProofId);
      }
      const { data: dupRefRows } = await dupRefQuery;
      duplicateRef = Boolean(dupRefRows && dupRefRows.length > 0);
    }
  } catch {
    // Non-fatal: jangan gagalkan ekstraksi jika pengecekan duplikat sementara error
  }

  const hintParts: string[] = [];
  if (duplicatePhoto) {
    hintParts.push("Foto bukti transfer ini pernah diunggah sebelumnya.");
  }
  if (duplicateRef) {
    hintParts.push("Nomor referensi bank ini sudah tercatat pada transaksi lain.");
  }

  const usage =
    upstreamJson &&
    typeof upstreamJson === "object" &&
    "usage" in upstreamJson &&
    upstreamJson.usage &&
    typeof upstreamJson.usage === "object"
      ? (upstreamJson.usage as {
          prompt_tokens?: unknown;
          completion_tokens?: unknown;
          completion_tokens_details?: { reasoning_tokens?: unknown };
        })
      : null;

  logExtractEvent("info", {
    outcome: "ok",
    model,
    imageCount,
    duplicatePhoto,
    duplicateRef,
    upstreamStatus: upstreamRes.status,
    durationMs: Date.now() - startedAt,
    promptTokens:
      typeof usage?.prompt_tokens === "number" ? usage.prompt_tokens : undefined,
    completionTokens:
      typeof usage?.completion_tokens === "number"
        ? usage.completion_tokens
        : undefined,
    reasoningTokens:
      typeof usage?.completion_tokens_details?.reasoning_tokens === "number"
        ? usage.completion_tokens_details.reasoning_tokens
        : undefined,
  });

  return NextResponse.json(
    {
      ok: true,
      extracted: parsed.data,
      duplicateWarning: {
        duplicatePhoto,
        duplicateRef,
        hint: hintParts.length > 0 ? hintParts.join(" ") : null,
      },
      model,
    },
    { status: 200, headers: RESPONSE_HEADERS },
  );
}
