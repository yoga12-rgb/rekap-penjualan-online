const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;
const ALLOWED_INPUT_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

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
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal mengompresi gambar"));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Kompres foto bukti di browser sebelum diunggah:
 * resize sisi terpanjang ke maks 1280px lalu export JPEG kualitas 0.78.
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

  const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung pemrosesan gambar");
  }

  // Isi latar putih agar PNG transparan menjadi rapi saat diexport JPEG.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const blob = await canvasToBlob(canvas, "image/jpeg", JPEG_QUALITY);
  const baseName = file.name.replace(/\.[^.]+$/, "").trim() || "bukti";
  return new File([blob], `${baseName}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}
