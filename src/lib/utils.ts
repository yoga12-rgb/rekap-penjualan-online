import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const numberIdFormatter = new Intl.NumberFormat("id-ID");

export function formatIDR(n: number) {
  return idrFormatter.format(Number.isFinite(n) ? n : 0);
}

export function formatNumberID(n: number) {
  return numberIdFormatter.format(Number.isFinite(n) ? n : 0);
}

export function toISODateInput(d: Date) {
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isUUID(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function uuidParam(value: string) {
  return isUUID(value) ? value : "";
}

/**
 * Generate UUID v4 yang aman di semua konteks (termasuk HTTP non-HTTPS).
 * Fallback: crypto.randomUUID() → manual Math.random().
 */
export function generateUUID(): string {
  try {
    return crypto.randomUUID();
  } catch {
    // Fallback untuk non-secure context (HTTP)
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
}
