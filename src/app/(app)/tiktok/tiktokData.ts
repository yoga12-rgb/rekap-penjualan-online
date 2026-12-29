import { daysAgoWIBKey, todayWIBKey } from "@/lib/date";
import {
  getDatePresetRange,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";

export type TikTokTab = "recent" | "monitoring" | "logs" | "manage";
export type TikTokManageSubTab = "accounts" | "editors";
export type TikTokActiveStatusFilter = "all" | "active" | "inactive";
export type TikTokMonitoringSubTab =
  | "radar"
  | "zero_content"
  | "editor_leaderboard"
  | "outlet_leaderboard";
export type UploadHealthStatus = "active" | "warning" | "stale";
export type TikTokRadarStatusFilter = "all" | UploadHealthStatus;
export type TikTokKpiKey =
  | "total_uploads"
  | "active_outlets"
  | "attention_accounts"
  | "zero_content";
export type TikTokDatePreset = StandardDatePresetKey;

export type TikTokMonitoringTabCounts = {
  radarTotal: number;
  radarStale: number;
  radarAttention: number;
  zeroContent: number;
  editorLeaderboard: number;
  outletLeaderboard: number;
};

export type TikTokKpiAction = {
  subTab: TikTokMonitoringSubTab;
  radarStatus?: TikTokRadarStatusFilter;
};

export type TikTokAccount = {
  id: string;
  outlet_id: string;
  username: string;
  display_name: string | null;
  account_url: string | null;
  is_active: boolean;
  created_at: string;
  outlets?: { name: string } | null;
};

export type TikTokEditor = {
  id: string;
  outlet_id: string;
  name: string;
  profile_id: string | null;
  is_active: boolean;
  created_at: string;
  outlets?: { name: string } | null;
};

export type TikTokContentLog = {
  id: string;
  outlet_id: string;
  tiktok_account_id: string;
  editor_id: string;
  video_url: string;
  tiktok_video_id?: string | null;
  tiktok_media_type?: "video" | "photo" | null;
  title: string | null;
  note: string | null;
  uploaded_at: string;
  upload_date: string;
  created_at: string;
  outlets?: { name: string } | null;
  tiktok_accounts?: {
    username: string;
    display_name: string | null;
    account_url?: string | null;
  } | null;
  tiktok_editors?: { name: string } | null;
};

export type TikTokAccountRadarItem = {
  accountId: string;
  username: string;
  displayName: string | null;
  accountUrl: string | null;
  uploadsInPeriod: number;
  lastUploadedAt: string | null;
  lastUploadDate: string | null;
  daysSinceLastUpload: number | null;
  status: UploadHealthStatus;
  lastEditorName: string | null;
  lastVideoUrl: string | null;
};

export type TikTokOutletRadarItem = {
  outletId: string;
  outletName: string;
  accountCount: number;
  uploadsInPeriod: number;
  lastUploadedAt: string | null;
  lastUploadDate: string | null;
  daysSinceLastUpload: number | null;
  status: UploadHealthStatus;
  lastEditorName: string | null;
  lastAccountUsername: string | null;
  lastVideoUrl: string | null;
  accounts: TikTokAccountRadarItem[];
};

export type TikTokZeroContentEditor = {
  editorId: string;
  editorName: string;
  outletId: string;
  outletName: string;
  lastUploadedAt: string | null;
  lastUploadDate: string | null;
  daysSinceLastUpload: number | null;
};

export type TikTokEditorLeaderboardItem = {
  editorId: string;
  editorName: string;
  outletId: string;
  outletName: string;
  isActive: boolean;
  uploadsInPeriod: number;
  activeDays: number;
  accountsContributed: number;
  lastUploadedAt: string | null;
  lastUploadDate: string | null;
};

export type TikTokOutletLeaderboardItem = {
  outletId: string;
  outletName: string;
  accountCount: number;
  totalActiveEditors: number;
  activeEditorsInPeriod: number;
  uploadsInPeriod: number;
  activeDays: number;
  lastUploadedAt: string | null;
  daysSinceLastUpload: number | null;
  status: UploadHealthStatus;
};

export type TikTokMonitoringSummary = {
  totalUploads: number;
  totalOutlets: number;
  activeOutlets: number;
  warningOutlets: number;
  staleOutlets: number;
  totalAccounts: number;
  activeAccounts: number;
  warningAccounts: number;
  staleAccounts: number;
  totalActiveEditors: number;
  zeroContentEditorsCount: number;
};

export type TikTokMonitoringData = {
  todayWib: string;
  summary: TikTokMonitoringSummary;
  outletRadar: TikTokOutletRadarItem[];
  zeroContentEditors: TikTokZeroContentEditor[];
  editorLeaderboard: TikTokEditorLeaderboardItem[];
  outletLeaderboard: TikTokOutletLeaderboardItem[];
};

export type TikTokFilter = {
  tab: TikTokTab;
  from: string;
  to: string;
  outlet: string;
  rangeWasReversed?: boolean;
};

export const EMPTY_TIKTOK_MONITORING: TikTokMonitoringData = {
  todayWib: "",
  summary: {
    totalUploads: 0,
    totalOutlets: 0,
    activeOutlets: 0,
    warningOutlets: 0,
    staleOutlets: 0,
    totalAccounts: 0,
    activeAccounts: 0,
    warningAccounts: 0,
    staleAccounts: 0,
    totalActiveEditors: 0,
    zeroContentEditorsCount: 0,
  },
  outletRadar: [],
  zeroContentEditors: [],
  editorLeaderboard: [],
  outletLeaderboard: [],
};

const TIKTOK_USERNAME_RE = /^[a-z0-9._]{2,24}$/;
const TIKTOK_BARE_HOST_RE = /^(www\.|vt\.|vm\.|m\.)?tiktok\.com(\/|$)/i;

export function normalizeTikTokTab(raw?: string | null): TikTokTab {
  if (
    raw === "recent" ||
    raw === "monitoring" ||
    raw === "logs" ||
    raw === "manage"
  ) {
    return raw;
  }
  return "recent";
}

export function normalizeTikTokMonitoringSubTab(
  raw?: string | null,
): TikTokMonitoringSubTab {
  if (
    raw === "radar" ||
    raw === "zero_content" ||
    raw === "editor_leaderboard" ||
    raw === "outlet_leaderboard"
  ) {
    return raw;
  }
  return "radar";
}

export function normalizeTikTokManageSubTab(
  raw?: string | null,
): TikTokManageSubTab {
  if (raw === "accounts" || raw === "editors") {
    return raw;
  }
  return "accounts";
}

export function filterTikTokAccounts(
  accounts: TikTokAccount[],
  {
    outletId,
    status,
    query,
  }: {
    outletId: string;
    status: TikTokActiveStatusFilter;
    query: string;
  },
): TikTokAccount[] {
  const q = query.trim().toLowerCase();
  return accounts.filter((acc) => {
    if (outletId && acc.outlet_id !== outletId) return false;
    if (status === "active" && !acc.is_active) return false;
    if (status === "inactive" && acc.is_active) return false;
    if (!q) return true;
    const haystack = [
      acc.username,
      acc.display_name ?? "",
      acc.outlets?.name ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterTikTokEditors(
  editors: TikTokEditor[],
  {
    outletId,
    status,
    query,
  }: {
    outletId: string;
    status: TikTokActiveStatusFilter;
    query: string;
  },
): TikTokEditor[] {
  const q = query.trim().toLowerCase();
  return editors.filter((ed) => {
    if (outletId && ed.outlet_id !== outletId) return false;
    if (status === "active" && !ed.is_active) return false;
    if (status === "inactive" && ed.is_active) return false;
    if (!q) return true;
    const haystack = [ed.name, ed.outlets?.name ?? ""].join(" ").toLowerCase();
    return haystack.includes(q);
  });
}

export function formatTikTokAccountLinkLabel(
  username: string,
  accountUrl?: string | null,
): string | null {
  const raw = accountUrl?.trim();
  if (!raw) return null;
  const canonical = `https://www.tiktok.com/@${username}`.toLowerCase();
  try {
    const parsed = new URL(raw);
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    const normalized = `${parsed.protocol}//${parsed.hostname}${cleanPath}`.toLowerCase();
    if (normalized === canonical) return null;
    return `${parsed.hostname}${cleanPath}`;
  } catch {
    return null;
  }
}

export function getTikTokMonitoringTabCounts(
  monitoring: TikTokMonitoringData,
): TikTokMonitoringTabCounts {
  return {
    radarTotal: monitoring.outletRadar.length,
    radarStale: monitoring.summary.staleOutlets,
    radarAttention:
      monitoring.summary.staleOutlets + monitoring.summary.warningOutlets,
    zeroContent: monitoring.zeroContentEditors.length,
    editorLeaderboard: monitoring.editorLeaderboard.length,
    outletLeaderboard: monitoring.outletLeaderboard.length,
  };
}

export function resolveTikTokKpiAction(
  kpi: TikTokKpiKey,
  summary: TikTokMonitoringSummary,
): TikTokKpiAction {
  switch (kpi) {
    case "total_uploads":
      return { subTab: "editor_leaderboard" };
    case "active_outlets":
      return { subTab: "outlet_leaderboard" };
    case "zero_content":
      return { subTab: "zero_content" };
    case "attention_accounts": {
      if (summary.staleOutlets > 0) {
        return { subTab: "radar", radarStatus: "stale" };
      }
      if (summary.warningOutlets > 0) {
        return { subTab: "radar", radarStatus: "warning" };
      }
      return { subTab: "radar", radarStatus: "all" };
    }
  }
}

/**
 * Normalisasi username TikTok: trim, hapus awalan `@`, hapus spasi, lowercase.
 * Mengembalikan string kosong jika format tidak valid (`^[a-z0-9._]{2,24}$`).
 */
export function normalizeTikTokUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "")
    .toLowerCase();
  return TIKTOK_USERNAME_RE.test(cleaned) ? cleaned : "";
}

/**
 * Validasi & normalisasi URL video TikTok.
 * Query & hash dibuang di `normalized` (tetap menjaga case-sensitivity short link `vt.tiktok.com`).
 */
export function validateAndNormalizeTikTokUrl(
  raw: string,
): { url: string; normalized: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: "Link video TikTok wajib diisi" };
  }

  let candidate = trimmed;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    if (!TIKTOK_BARE_HOST_RE.test(candidate)) {
      return {
        error:
          "Masukkan link video TikTok yang valid (contoh: https://www.tiktok.com/... atau https://vt.tiktok.com/...)",
      };
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { error: "Format link video TikTok tidak valid" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "Link video TikTok harus menggunakan http atau https" };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== "tiktok.com" && !hostname.endsWith(".tiktok.com")) {
    return { error: "Link harus berasal dari domain tiktok.com" };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (!cleanPath || cleanPath === "/") {
    return { error: "Link video TikTok harus mengarah ke halaman video, bukan beranda" };
  }

  const url =
    parsed.protocol === "http:"
      ? `https://${parsed.href.slice("http://".length)}`
      : parsed.href;
  const normalized = `https://${hostname}${cleanPath}`;

  return { url, normalized };
}

export function getTikTokAccountHref(
  username: string,
  accountUrl?: string | null,
): string {
  return accountUrl?.trim() || `https://www.tiktok.com/@${username}`;
}

export function validateAndNormalizeTikTokAccountUrl(
  raw: string,
  fallbackUsername: string,
): { url: string } | { error: string } {
  if (!raw.trim()) {
    return { url: `https://www.tiktok.com/@${fallbackUsername}` };
  }
  const res = validateAndNormalizeTikTokUrl(raw);
  if ("error" in res) return { error: res.error };
  return { url: res.normalized };
}

export function extractTikTokUsernameFromUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : TIKTOK_BARE_HOST_RE.test(trimmed)
      ? `https://${trimmed}`
      : "";
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "tiktok.com" && !hostname.endsWith(".tiktok.com")) {
      return "";
    }
    const match = parsed.pathname.match(/^\/@([^/]+)/);
    return match?.[1] ? normalizeTikTokUsername(match[1]) : "";
  } catch {
    return "";
  }
}

export function getUploadHealthStatus(
  daysSinceLastUpload: number | null,
): UploadHealthStatus {
  if (daysSinceLastUpload === null || daysSinceLastUpload > 5) {
    return "stale";
  }
  if (daysSinceLastUpload >= 3) {
    return "warning";
  }
  return "active";
}

export function formatDaysAgoID(days: number | null): string {
  if (days === null) return "Belum pernah";
  if (days <= 0) return "Hari ini";
  if (days === 1) return "Kemarin";
  return `${days} hari lalu`;
}

export function getTikTokDefaultRange() {
  return {
    from: daysAgoWIBKey(29),
    to: todayWIBKey(),
  };
}

export function getTikTokPresetRange(preset: TikTokDatePreset) {
  return getDatePresetRange(preset);
}

export function hasActiveTikTokFilter(
  filter: Pick<TikTokFilter, "from" | "to" | "outlet">,
) {
  const def = getTikTokDefaultRange();
  return (
    filter.from !== def.from ||
    filter.to !== def.to ||
    Boolean(filter.outlet)
  );
}
