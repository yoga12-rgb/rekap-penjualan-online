export const DEFAULT_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type DraftEnvelope<T> = {
  version: number;
  savedAt: number;
  data: T;
};

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveDraft<T>(
  key: string,
  version: number,
  data: T,
  storage?: Storage,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const envelope: DraftEnvelope<T> = {
      version,
      savedAt: Date.now(),
      data,
    };
    target.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function loadDraft<T>(
  key: string,
  version: number,
  maxAgeMs = DEFAULT_DRAFT_MAX_AGE_MS,
  storage?: Storage,
): { data: T; savedAt: number } | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftEnvelope<T>> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== version ||
      typeof parsed.savedAt !== "number" ||
      !Number.isFinite(parsed.savedAt) ||
      !("data" in parsed)
    ) {
      target.removeItem(key);
      return null;
    }
    if (Date.now() - parsed.savedAt > maxAgeMs) {
      target.removeItem(key);
      return null;
    }
    return { data: parsed.data as T, savedAt: parsed.savedAt };
  } catch {
    try {
      target.removeItem(key);
    } catch {
      // Abaikan error saat membersihkan draft rusak
    }
    return null;
  }
}

export function clearDraft(key: string, storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(key);
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export function isStatementDraftMeaningful(draft: {
  cashierName: string;
  description: string;
  googleReviewUrl: string;
  items: Array<{ product_name: string; qty: number }>;
}): boolean {
  if (draft.cashierName.trim()) return true;
  if (draft.description.trim()) return true;
  if (draft.googleReviewUrl.trim()) return true;
  return draft.items.some(
    (item) => item.product_name.trim().length > 0 || Number(item.qty) > 1,
  );
}

export function isOrderDraftMeaningful(draft: {
  orderNumber: string;
  merchantId: string;
  netIncome: string;
  companyExpense: string;
  items: Array<{
    product_variant_id: string;
    qty: number;
    initial_price: string;
  }>;
}): boolean {
  if (draft.orderNumber.trim()) return true;
  if (draft.merchantId) return true;
  if (draft.netIncome.trim()) return true;
  if (draft.companyExpense.trim()) return true;
  return draft.items.some(
    (item) =>
      Boolean(item.product_variant_id) ||
      Number(item.qty) > 1 ||
      item.initial_price.trim().length > 0,
  );
}

export function isOpnameDraftMeaningful(draft: {
  headerNotes?: string;
  physicalInputs: Record<string, string>;
  noteInputs?: Record<string, string>;
}): boolean {
  if (draft.headerNotes?.trim()) return true;
  if (Object.values(draft.physicalInputs).some((v) => v.trim().length > 0)) {
    return true;
  }
  return Object.values(draft.noteInputs ?? {}).some((v) => v.trim().length > 0);
}

export function isProductionDraftMeaningful(draft: {
  items: Array<{ productId: string; quantity: string }>;
}): boolean {
  return draft.items.some(
    (it) => Boolean(it.productId) || it.quantity.trim().length > 0,
  );
}

export function isInitialStockDraftMeaningful(draft: {
  rows: Array<{ product_id: string; quantity: string; notes: string }>;
}): boolean {
  return draft.rows.some(
    (r) =>
      Boolean(r.product_id) ||
      r.quantity.trim().length > 0 ||
      r.notes.trim().length > 0,
  );
}
