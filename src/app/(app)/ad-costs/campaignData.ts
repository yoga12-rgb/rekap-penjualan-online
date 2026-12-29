export type AdCostsTab = "costs" | "campaigns" | "offers";

export type CampaignEntryType = "active_campaign" | "platform_offer";

export type CampaignPromoCategory =
  | "discount"
  | "free_delivery"
  | "flash_sale"
  | "ads"
  | "voucher"
  | "other";

export type ActiveCampaignStatus = "active" | "scheduled" | "paused" | "ended";
export type PlatformOfferStatus = "available" | "joined" | "missed";
export type CampaignStatus = ActiveCampaignStatus | PlatformOfferStatus;

export type EffectiveCampaignState =
  | CampaignStatus
  | "ending_soon"
  | "expired_auto";

export type CampaignStatusFilter = "all" | EffectiveCampaignState;

export type MerchantCampaignScreenshot = {
  id: string;
  campaign_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  caption: string | null;
  created_at: string;
};

export type MerchantCampaign = {
  id: string;
  outlet_id: string;
  food_merchant_id: string;
  entry_type: CampaignEntryType;
  title: string;
  promo_category: CampaignPromoCategory;
  promo_scheme: string | null;
  start_date: string | null;
  end_date: string | null;
  offer_deadline: string | null;
  status: CampaignStatus;
  notes: string | null;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  outlets?: { name: string } | null;
  food_merchants?: { name: string; color: string | null } | null;
  merchant_campaign_screenshots?: MerchantCampaignScreenshot[];
};

export type CampaignPrefill = {
  outlet_id: string;
  food_merchant_id: string;
  title: string;
  promo_category: CampaignPromoCategory;
  promo_scheme: string;
  notes: string;
};

export type CampaignSummary = {
  total: number;
  activeOrAvailable: number;
  endingSoon: number;
  needsUpdate: number;
  joinedOrEnded: number;
  coveredOutlets: number;
};

export const MAX_CAMPAIGN_SCREENSHOTS = 3;
export const ENDING_SOON_DAYS = 3;

export const PROMO_CATEGORY_OPTIONS: Array<{
  value: CampaignPromoCategory;
  label: string;
}> = [
  { value: "discount", label: "Diskon Menu" },
  { value: "free_delivery", label: "Gratis Ongkir" },
  { value: "flash_sale", label: "Flash Sale" },
  { value: "voucher", label: "Voucher" },
  { value: "ads", label: "Iklan / Boost" },
  { value: "other", label: "Lainnya" },
];

export const PROMO_CATEGORY_LABELS: Record<CampaignPromoCategory, string> = {
  discount: "Diskon Menu",
  free_delivery: "Gratis Ongkir",
  flash_sale: "Flash Sale",
  ads: "Iklan / Boost",
  voucher: "Voucher",
  other: "Lainnya",
};

export const ACTIVE_CAMPAIGN_STATUS_OPTIONS: Array<{
  value: ActiveCampaignStatus;
  label: string;
}> = [
  { value: "active", label: "Aktif" },
  { value: "scheduled", label: "Terjadwal" },
  { value: "paused", label: "Dijeda" },
  { value: "ended", label: "Berakhir" },
];

export const PLATFORM_OFFER_STATUS_OPTIONS: Array<{
  value: PlatformOfferStatus;
  label: string;
}> = [
  { value: "available", label: "Tersedia" },
  { value: "joined", label: "Sudah Diikuti" },
  { value: "missed", label: "Terlewat" },
];

export function normalizeAdCostsTab(raw?: string | null): AdCostsTab {
  if (raw === "costs" || raw === "campaigns" || raw === "offers") {
    return raw;
  }
  return "costs";
}

export function campaignScreenshotUrl(photoId: string): string {
  return `/api/campaigns/screenshots/${encodeURIComponent(photoId)}`;
}

function parseDateKeyUtcMs(dateKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

export function getDaysRemaining(
  dateKey: string | null | undefined,
  todayWib: string,
): number | null {
  if (!dateKey) return null;
  const targetMs = parseDateKeyUtcMs(dateKey);
  const todayMs = parseDateKeyUtcMs(todayWib);
  if (targetMs === null || todayMs === null) return null;
  return Math.round((targetMs - todayMs) / 86_400_000);
}

export function getEffectiveCampaignState(
  campaign: Pick<
    MerchantCampaign,
    "entry_type" | "status" | "end_date" | "offer_deadline"
  >,
  todayWib: string,
): EffectiveCampaignState {
  if (campaign.entry_type === "active_campaign" && campaign.status === "active") {
    const remaining = getDaysRemaining(campaign.end_date, todayWib);
    if (remaining !== null) {
      if (remaining < 0) return "expired_auto";
      if (remaining <= ENDING_SOON_DAYS) return "ending_soon";
    }
    return "active";
  }

  if (
    campaign.entry_type === "platform_offer" &&
    campaign.status === "available"
  ) {
    const remaining = getDaysRemaining(campaign.offer_deadline, todayWib);
    if (remaining !== null) {
      if (remaining < 0) return "expired_auto";
      if (remaining <= ENDING_SOON_DAYS) return "ending_soon";
    }
    return "available";
  }

  return campaign.status;
}

export function filterCampaigns(
  items: MerchantCampaign[],
  {
    outletId,
    merchantId,
    status,
    query,
  }: {
    outletId: string;
    merchantId: string;
    status: CampaignStatusFilter;
    query: string;
  },
  todayWib: string,
): MerchantCampaign[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (outletId && item.outlet_id !== outletId) return false;
    if (merchantId && item.food_merchant_id !== merchantId) return false;
    if (status !== "all") {
      const effective = getEffectiveCampaignState(item, todayWib);
      if (effective !== status) return false;
    }
    if (!q) return true;
    const haystack = [
      item.title,
      item.promo_scheme ?? "",
      item.notes ?? "",
      item.outlets?.name ?? "",
      item.food_merchants?.name ?? "",
      PROMO_CATEGORY_LABELS[item.promo_category] ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function summarizeCampaigns(
  items: MerchantCampaign[],
  entryType: CampaignEntryType,
  todayWib: string,
): CampaignSummary {
  let activeOrAvailable = 0;
  let endingSoon = 0;
  let needsUpdate = 0;
  let joinedOrEnded = 0;
  const covered = new Set<string>();

  for (const item of items) {
    const effective = getEffectiveCampaignState(item, todayWib);
    if (entryType === "active_campaign") {
      if (effective === "active" || effective === "ending_soon") {
        activeOrAvailable += 1;
        covered.add(item.outlet_id);
      }
      if (effective === "ending_soon") endingSoon += 1;
      if (effective === "expired_auto") needsUpdate += 1;
      if (effective === "ended") joinedOrEnded += 1;
    } else {
      if (effective === "available" || effective === "ending_soon") {
        activeOrAvailable += 1;
        covered.add(item.outlet_id);
      }
      if (effective === "ending_soon") endingSoon += 1;
      if (effective === "expired_auto") needsUpdate += 1;
      if (effective === "joined") {
        joinedOrEnded += 1;
        covered.add(item.outlet_id);
      }
    }
  }

  return {
    total: items.length,
    activeOrAvailable,
    endingSoon,
    needsUpdate,
    joinedOrEnded,
    coveredOutlets: covered.size,
  };
}
