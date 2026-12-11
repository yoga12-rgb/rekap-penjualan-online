import { requireProfile } from "@/lib/auth";
import { firstParam, isValidDateKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";
import { uuidParam } from "@/lib/utils";
import { TikTokClient } from "./TikTokClient";
import {
  EMPTY_TIKTOK_MONITORING,
  getTikTokDefaultRange,
  normalizeTikTokTab,
  type TikTokAccount,
  type TikTokContentLog,
  type TikTokEditor,
  type TikTokMonitoringData,
} from "./tiktokData";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const MAX_LOG_ROWS = 2000;

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  tt_tab?: string | string[];
  tt_from?: string | string[];
  tt_to?: string | string[];
  tt_outlet?: string | string[];
};

type OutletOption = { id: string; name: string };

function normalizeMonitoringRpc(raw: unknown): TikTokMonitoringData {
  if (!raw || typeof raw !== "object") {
    return EMPTY_TIKTOK_MONITORING;
  }
  const payload = raw as Partial<TikTokMonitoringData>;
  return {
    todayWib: typeof payload.todayWib === "string" ? payload.todayWib : "",
    summary: {
      ...EMPTY_TIKTOK_MONITORING.summary,
      ...(payload.summary ?? {}),
    },
    outletRadar: Array.isArray(payload.outletRadar) ? payload.outletRadar : [],
    zeroContentEditors: Array.isArray(payload.zeroContentEditors)
      ? payload.zeroContentEditors
      : [],
    editorLeaderboard: Array.isArray(payload.editorLeaderboard)
      ? payload.editorLeaderboard
      : [],
    outletLeaderboard: Array.isArray(payload.outletLeaderboard)
      ? payload.outletLeaderboard
      : [],
  };
}

export default async function TikTokPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const supabase = await createClient();

  const activeTab = normalizeTikTokTab(
    firstParam(params.tab) || firstParam(params.tt_tab),
    profile.role,
  );
  const defaultRange = getTikTokDefaultRange();
  const rawFrom = firstParam(params.from) || firstParam(params.tt_from);
  const rawTo = firstParam(params.to) || firstParam(params.tt_to);
  let from = isValidDateKey(rawFrom) ? rawFrom : defaultRange.from;
  let to = isValidDateKey(rawTo) ? rawTo : defaultRange.to;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(firstParam(params.outlet) || firstParam(params.tt_outlet))
      : "";

  let outletsQuery = supabase.from("outlets").select("id,name").order("name");
  if (profile.role === "kasir") {
    outletsQuery = profile.outlet_id
      ? outletsQuery.eq("id", profile.outlet_id)
      : outletsQuery.is("id", null);
  }

  if (activeTab === "monitoring") {
    const [{ data: outlets, error: outletsError }, { data: rpcData, error: rpcError }] =
      await Promise.all([
        outletsQuery,
        (supabase as any).rpc("get_tiktok_monitoring", {
          p_from: from,
          p_to: to,
          p_outlet: outlet || null,
        }),
      ]);

    return (
      <TikTokClient
        role={profile.role}
        myOutletId={profile.outlet_id}
        outlets={(outlets ?? []) as OutletOption[]}
        accounts={[]}
        editors={[]}
        logs={[]}
        monitoring={normalizeMonitoringRpc(rpcData)}
        loadError={rpcError?.message ?? outletsError?.message ?? null}
        filter={{ tab: activeTab, from, to, outlet, rangeWasReversed }}
      />
    );
  }

  let accountsQuery = supabase
    .from("tiktok_accounts")
    .select(
      "id,outlet_id,username,display_name,account_url,is_active,created_at,outlets(name)",
    )
    .order("is_active", { ascending: false })
    .order("username");

  let editorsQuery = supabase
    .from("tiktok_editors")
    .select("id,outlet_id,name,profile_id,is_active,created_at,outlets(name)")
    .order("is_active", { ascending: false })
    .order("name");

  if (profile.role === "kasir") {
    accountsQuery = profile.outlet_id
      ? accountsQuery.eq("outlet_id", profile.outlet_id)
      : accountsQuery.is("outlet_id", null);
    editorsQuery = profile.outlet_id
      ? editorsQuery.eq("outlet_id", profile.outlet_id)
      : editorsQuery.is("outlet_id", null);
  }

  async function fetchLogs(): Promise<{
    rows: TikTokContentLog[];
    error: string | null;
  }> {
    if (activeTab !== "logs") {
      return { rows: [], error: null };
    }
    const collected: TikTokContentLog[] = [];
    for (let offset = 0; offset < MAX_LOG_ROWS; offset += PAGE_SIZE) {
      let query = supabase
        .from("tiktok_content_logs")
        .select(
          "id,outlet_id,tiktok_account_id,editor_id,video_url,title,note,uploaded_at,upload_date,created_at,outlets(name),tiktok_accounts(username,display_name,account_url),tiktok_editors(name)",
        )
        .gte("upload_date", from)
        .lte("upload_date", to)
        .order("uploaded_at", { ascending: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (profile.role === "kasir") {
        query = profile.outlet_id
          ? query.eq("outlet_id", profile.outlet_id)
          : query.is("outlet_id", null);
      }
      if (outlet) {
        query = query.eq("outlet_id", outlet);
      }

      const { data, error } = await query;
      if (error) {
        return { rows: collected, error: error.message };
      }
      const pageRows = (data ?? []) as unknown as TikTokContentLog[];
      collected.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }
    return { rows: collected, error: null };
  }

  const [
    { data: outlets, error: outletsError },
    { data: accounts, error: accountsError },
    { data: editors, error: editorsError },
    logsResult,
  ] = await Promise.all([
    outletsQuery,
    accountsQuery,
    editorsQuery,
    fetchLogs(),
  ]);

  const loadError =
    logsResult.error ??
    accountsError?.message ??
    editorsError?.message ??
    outletsError?.message ??
    null;

  return (
    <TikTokClient
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={(outlets ?? []) as OutletOption[]}
      accounts={(accounts ?? []) as unknown as TikTokAccount[]}
      editors={(editors ?? []) as unknown as TikTokEditor[]}
      logs={logsResult.rows}
      monitoring={EMPTY_TIKTOK_MONITORING}
      loadError={loadError}
      filter={{ tab: activeTab, from, to, outlet, rangeWasReversed }}
    />
  );
}
