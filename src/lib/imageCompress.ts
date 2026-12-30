export const TARGET_COMPRESSED_BYTES = 140 * 1024;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;
const ALLOWED_INPUT_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export type CompressionStep = {
  maxDimension: number;
  quality: number;
};

export type EncodedCandidate = {
  blob: Blob;
  mime: "image/webp" | "image/jpeg";
};

export const COMPRESSION_STEPS: readonly CompressionStep[] = [
  { maxDimension: 1280, quality: 0.74 },
  { maxDimension: 1280, quality: 0.58 },
  { maxDimension: 1120, quality: 0.5 },
  { maxDimension: 1024, quality: 0.44 },
];

export function computeTargetDimensions(
  srcW: number,
  srcH: number,
  maxDimension: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

export async function runAdaptiveCompression(
  encode: (
    step: CompressionStep,
    preferredMime: "image/webp" | "image/jpeg",
  ) => Promise<Blob | null>,
  options?: {
    steps?: readonly CompressionStep[];
    targetBytes?: number;
  },
): Promise<EncodedCandidate> {
  const steps = options?.steps ?? COMPRESSION_STEPS;
  const targetBytes = options?.targetBytes ?? TARGET_COMPRESSED_BYTES;
  let preferWebp = true;
  let best: EncodedCandidate | null = null;

  for (const step of steps) {
    let candidate: EncodedCandidate | null = null;

    if (preferWebp) {
      const webpBlob = await encode(step, "image/webp");
      if (webpBlob && webpBlob.type === "image/webp") {
        candidate = { blob: webpBlob, mime: "image/webp" };
      } else {
        preferWebp = false;
      }
    }

    if (!candidate) {
      const jpegBlob = await encode(step, "image/jpeg");
      if (jpegBlob && jpegBlob.size > 0) {
        candidate = { blob: jpegBlob, mime: "image/jpeg" };
      }
    }

    if (candidate) {
      if (!best || candidate.blob.size < best.blob.size) {
        best = candidate;
      }
      if (best.blob.size <= targetBytes) {
        return best;
      }
    }
  }

  if (!best) {
    throw new Error("Gagal mengompresi gambar");
  }
  return best;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("File gambar tidak dapat dibaca"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Kompres foto bukti di browser secara adaptif sebelum diunggah:
 * utamakan WebP (fallback otomatis ke JPEG) dan turunkan kualitas/dimensi
 * bertahap hingga <= 140 KB dengan sisi terpanjang minimal 1024px.
 */
export async function compressEvidenceImage(file: File): Promise<File> {
  const mime = (file.type || "").toLowerCase();
  if (!ALLOWED_INPUT_TYPES.has(mime)) {
    throw new Error("Format foto harus JPG, PNG, atau WebP");
  }
  if (file.size <= 0) {
    throw new Error("File foto kosong");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Ukuran foto mentah maksimal 15 MB");
  }

  const img = await loadImage(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error("Dimensi foto tidak valid");
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung pemrosesan gambar");
  }

  let currentW = 0;
  let currentH = 0;

  const result = await runAdaptiveCompression(async (step, preferredMime) => {
    const { width, height } = computeTargetDimensions(
      srcW,
      srcH,
      step.maxDimension,
    );
    if (width !== currentW || height !== currentH) {
      canvas.width = width;
      canvas.height = height;
      // Isi latar putih agar PNG transparan rapi saat dikonversi.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      currentW = width;
      currentH = height;
    }
    return canvasToBlob(canvas, preferredMime, step.quality);
  });

  const ext = result.mime === "image/webp" ? "webp" : "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "").trim() || "bukti";
  return new File([result.blob], `${baseName}.${ext}`, {
    type: result.mime,
    lastModified: Date.now(),
  });
}
