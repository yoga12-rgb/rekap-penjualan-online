/**
 * Warna brand per Food Merchant dengan jaminan kontras WCAG AA di light & dark mode.
 *
 * Urutan resolusi:
 *  1. `customHex` (warna kustom tersimpan di DB) — diutamakan
 *  2. PRESETS (regex match nama: gofood/grab/shopee)
 *  3. Palet fallback berbasis hash nama
 */

export type MerchantTheme = {
  bg: string;
  fg: string;
  ring: string;
  soft: string;
  softFg: string;
  dot: string;
  darkSoft: string;
  darkSoftFg: string;
  darkRing: string;
  darkDot: string;
};

type Rgb = { r: number; g: number; b: number };

const LIGHT_SURFACE: Rgb = { r: 255, g: 255, b: 255 };
const LIGHT_TARGET: Rgb = { r: 15, g: 23, b: 42 }; // #0f172a
const DARK_SURFACE: Rgb = { r: 17, g: 24, b: 39 }; // #111827 (--card dark)
const DARK_TARGET: Rgb = { r: 248, g: 250, b: 252 }; // #f8fafc

function hashIdx(s: string, mod: number) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % mod;
}

/** Konversi hex (#rrggbb) -> {r,g,b} */
function hexToRgb(hex: string): Rgb | null {
  const m = /^#?([a-f\d]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mixRgb(a: Rgb, b: Rgb, weightA: number): Rgb {
  const w = Math.max(0, Math.min(1, weightA));
  return {
    r: a.r * w + b.r * (1 - w),
    g: a.g * w + b.g * (1 - w),
    b: a.b * w + b.b * (1 - w),
  };
}

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * channelToLinear(rgb.r) +
    0.7152 * channelToLinear(rgb.g) +
    0.0722 * channelToLinear(rgb.b)
  );
}

function contrastRatioRgb(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Hitung rasio kontras WCAG 2.1 antara dua warna hex (#rrggbb). */
export function contrastRatio(hexA: string, hexB: string): number {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 1;
  return contrastRatioRgb(rgbA, rgbB);
}

/** Pilih warna teks (putih, #0f172a, atau #000000 untuk mid-tone sempit) agar kontras >= 4.5. */
function pickFg(bgHex: string): string {
  const whiteRatio = contrastRatio(bgHex, "#ffffff");
  const darkRatio = contrastRatio(bgHex, "#0f172a");
  if (Math.max(whiteRatio, darkRatio) >= 4.5) {
    return darkRatio > whiteRatio ? "#0f172a" : "#ffffff";
  }
  const blackRatio = contrastRatio(bgHex, "#000000");
  return blackRatio > whiteRatio ? "#000000" : "#ffffff";
}

function ensureContrast(
  colorRgb: Rgb,
  surfaceRgb: Rgb,
  targetRgb: Rgb,
  minRatio: number,
): string {
  if (contrastRatioRgb(colorRgb, surfaceRgb) >= minRatio) {
    return rgbToHex(colorRgb);
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const candidate = mixRgb(targetRgb, colorRgb, mid);
    if (contrastRatioRgb(candidate, surfaceRgb) >= minRatio) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return rgbToHex(mixRgb(targetRgb, colorRgb, hi));
}

/** Bangun theme adaptif light & dark dari 1 warna hex brand. */
function themeFromHex(hex: string): MerchantTheme {
  const normalizedHex = hex.toLowerCase();
  const rgb = hexToRgb(normalizedHex) ?? { r: 79, g: 70, b: 229 };

  const softRgb = mixRgb(rgb, LIGHT_SURFACE, 0.14);
  const ringRgb = mixRgb(rgb, LIGHT_SURFACE, 0.32);
  const darkSoftRgb = mixRgb(rgb, DARK_SURFACE, 0.22);
  const darkRingRgb = mixRgb(rgb, DARK_SURFACE, 0.44);

  const soft = rgbToHex(softRgb);
  const ring = rgbToHex(ringRgb);
  const darkSoft = rgbToHex(darkSoftRgb);
  const darkRing = rgbToHex(darkRingRgb);
  const softSurface = hexToRgb(soft) ?? softRgb;
  const darkSoftSurface = hexToRgb(darkSoft) ?? darkSoftRgb;

  return {
    bg: normalizedHex,
    fg: pickFg(normalizedHex),
    soft,
    ring,
    softFg: ensureContrast(rgb, softSurface, LIGHT_TARGET, 5.5),
    dot: ensureContrast(rgb, softSurface, LIGHT_TARGET, 3.2),
    darkSoft,
    darkRing,
    darkSoftFg: ensureContrast(rgb, darkSoftSurface, DARK_TARGET, 6.0),
    darkDot: ensureContrast(rgb, darkSoftSurface, DARK_TARGET, 3.5),
  };
}

const PRESETS: { match: RegExp; theme: MerchantTheme }[] = [
  {
    match: /gofood|go-food|gojek/i,
    theme: themeFromHex("#e11d2a"),
  },
  {
    match: /grabfood|grab-food|grab/i,
    theme: themeFromHex("#00b14f"),
  },
  {
    match: /shopee/i,
    theme: themeFromHex("#ee4d2d"),
  },
];

const FALLBACK_PALETTE: MerchantTheme[] = [
  themeFromHex("#4f46e5"),
  themeFromHex("#0ea5e9"),
  themeFromHex("#a855f7"),
  themeFromHex("#f59e0b"),
  themeFromHex("#14b8a6"),
  themeFromHex("#ec4899"),
];

export function getMerchantTheme(
  name: string | null | undefined,
  customHex?: string | null,
): MerchantTheme {
  if (customHex && /^#[0-9a-fA-F]{6}$/.test(customHex)) {
    return themeFromHex(customHex);
  }
  if (!name) return FALLBACK_PALETTE[0];
  for (const p of PRESETS) if (p.match.test(name)) return p.theme;
  return FALLBACK_PALETTE[hashIdx(name, FALLBACK_PALETTE.length)];
}

/** Util: dapatkan hex bg yang akan dipakai (untuk inisialisasi color picker) */
export function resolvedHex(
  name: string | null | undefined,
  customHex?: string | null,
) {
  return getMerchantTheme(name, customHex).bg;
}
