export type MerchantAccountStatus =
  | "active"
  | "pending"
  | "suspended"
  | "inactive";

export type OutletAdminOption = {
  id: string;
  name: string;
};

export type OutletAdminMerchantOption = {
  id: string;
  name: string;
  color: string | null;
};

export type OutletProfileRow = {
  outlet_id: string;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  notes: string | null;
  updated_at: string;
};

/** View aman untuk client: ciphertext password tidak pernah dikirim ke browser. */
export type OutletMerchantAccountView = {
  id: string;
  outlet_id: string;
  food_merchant_id: string;
  merchant_store_name: string;
  merchant_store_id: string | null;
  account_email: string | null;
  has_password: boolean;
  registered_phone: string | null;
  owner_name: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  store_url: string | null;
  status: MerchantAccountStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type OutletAdminSummary = {
  hasAddress: boolean;
  hasGeofence: boolean;
  accountCount: number;
  coveredMerchantIds: string[];
  missingMerchants: OutletAdminMerchantOption[];
};

export const DEFAULT_GEOFENCE_RADIUS_M = 100;
export const MIN_GEOFENCE_RADIUS_M = 10;
export const MAX_GEOFENCE_RADIUS_M = 5000;

export const MERCHANT_ACCOUNT_STATUS_META: Record<
  MerchantAccountStatus,
  { label: string; badgeClass: string }
> = {
  active: {
    label: "Aktif",
    badgeClass:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  pending: {
    label: "Verifikasi",
    badgeClass:
      "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  suspended: {
    label: "Ditangguhkan",
    badgeClass:
      "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  },
  inactive: {
    label: "Nonaktif",
    badgeClass:
      "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Mengekstrak koordinat `latitude, longitude` dari teks koordinat mentah
 * atau URL Google Maps (memprioritaskan pin `!3d..!4d..` di atas viewport `@lat,lng`).
 */
export function parseCoordinatesFromInput(
  raw: string,
): { latitude: number; longitude: number } | null {
  const input = raw.trim();
  if (!input) return null;

  // Prioritas 1: pin eksak Google Maps (!3d<lat>!4d<lng>)
  const pinMatch = input.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  // Prioritas 2: parameter ?q=lat,lng atau ?ll=lat,lng atau ?center=lat,lng
  const queryMatch = input.match(
    /[?&](?:q|ll|center|query)=(-?\d+(?:\.\d+)?)(?:%2C|,|\s)+(-?\d+(?:\.\d+)?)/i,
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  // Prioritas 3: segmen viewport @lat,lng
  const atMatch = input.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  // Prioritas 4: pasangan koordinat mentah "-7.54595, 112.23307" atau spasi
  const rawMatch = input.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (rawMatch) {
    const lat = Number(rawMatch[1]);
    const lng = Number(rawMatch[2]);
    if (isValidLatLng(lat, lng)) return { latitude: lat, longitude: lng };
  }

  return null;
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const EARTH_RADIUS_M = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

export function isWithinGeofence(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
): boolean {
  return calculateDistanceMeters(lat, lng, centerLat, centerLng) <= radiusMeters;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export function maskBankAccountNumber(raw: string | null | undefined): string {
  if (!raw) return "";
  const compact = raw.replace(/[\s-]/g, "");
  if (!compact) return "";
  if (compact.length <= 4) return "•".repeat(compact.length);
  const maskedCount = Math.min(compact.length - 4, 8);
  return `${"•".repeat(maskedCount)} ${compact.slice(-4)}`;
}

export function normalizeHttpUrl(
  raw: string | null | undefined,
): { url: string } | { error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { url: "" };

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  let candidate = trimmed;
  if (!hasScheme) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
      return { error: "Format URL tidak valid" };
    }
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { error: "Format URL tidak valid" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "URL harus menggunakan http:// atau https://" };
  }

  return { url: parsed.href };
}

export function computeOutletAdminSummary(
  profile: OutletProfileRow | null | undefined,
  accounts: OutletMerchantAccountView[],
  merchants: OutletAdminMerchantOption[],
): OutletAdminSummary {
  const hasAddress = Boolean(profile?.address?.trim());
  const hasGeofence =
    profile?.latitude != null && profile?.longitude != null;

  const coveredSet = new Set(accounts.map((acc) => acc.food_merchant_id));
  const coveredMerchantIds = merchants
    .filter((m) => coveredSet.has(m.id))
    .map((m) => m.id);
  const missingMerchants = merchants.filter((m) => !coveredSet.has(m.id));

  return {
    hasAddress,
    hasGeofence,
    accountCount: accounts.length,
    coveredMerchantIds,
    missingMerchants,
  };
}

export type MerchantAccountFormSnapshot = {
  foodMerchantId: string;
  storeName: string;
  storeId: string;
  email: string;
  password: string;
  clearPassword: boolean;
  phone: string;
  ownerName: string;
  bankName: string;
  bankNumber: string;
  bankHolder: string;
  storeUrl: string;
  status: MerchantAccountStatus;
  notes: string;
};

export function isMerchantAccountFormDirty(
  initial: MerchantAccountFormSnapshot,
  current: MerchantAccountFormSnapshot,
): boolean {
  return (
    initial.foodMerchantId !== current.foodMerchantId ||
    initial.storeName !== current.storeName ||
    initial.storeId !== current.storeId ||
    initial.email !== current.email ||
    initial.password !== current.password ||
    initial.clearPassword !== current.clearPassword ||
    initial.phone !== current.phone ||
    initial.ownerName !== current.ownerName ||
    initial.bankName !== current.bankName ||
    initial.bankNumber !== current.bankNumber ||
    initial.bankHolder !== current.bankHolder ||
    initial.storeUrl !== current.storeUrl ||
    initial.status !== current.status ||
    initial.notes !== current.notes
  );
}
