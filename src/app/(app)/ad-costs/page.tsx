import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import {
  getCachedMerchantOptions,
  getCachedOutletsForProfile,
} from "@/lib/mastersCache";
import { AdCostsClient } from "./AdCostsClient";
import {
  normalizeAdCostsTab,
  type MerchantCampaign,
} from "./campaignData";
import {
  todayWIBKey,
  daysAgoWIBKey,
  firstParam,
  isValidDateKey,
} from "@/lib/date";
import { uuidParam } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const MAX_AD_COST_ROWS = 5000;
const MAX_CAMPAIGN_ROWS = 500;

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  merchant?: string | string[];
  ad_tab?: string | string[];
  ad_from?: string | string[];
  ad_to?: string | string[];
  ad_outlet?: string | string[];
  ad_merchant?: string | string[];
};

export default async function AdCostsPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const supabase = await createClient();

  const activeTab = normalizeAdCostsTab(
    firstParam(params.tab) || firstParam(params.ad_tab),
  );
  const todayWib = todayWIBKey();

  const rawFrom = firstParam(params.from) || firstParam(params.ad_from);
  const rawTo = firstParam(params.to) || firstParam(params.ad_to);
  let from = isValidDateKey(rawFrom) ? rawFrom : daysAgoWIBKey(29);
  let to = isValidDateKey(rawTo) ? rawTo : todayWib;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(firstParam(params.outlet) || firstParam(params.ad_outlet))
      : "";
  const merchant = uuidParam(
    firstParam(params.merchant) || firstParam(params.ad_merchant),
  );

  function buildRowsQuery(offset: number) {
    let query = supabase
      .from("daily_ad_costs")
      .select(
        "id,cost_date,outlet_id,food_merchant_id,amount,note,created_at,outlets(name),food_merchants(name,color)",
      )
      .gte("cost_date", from)
      .lte("cost_date", to)
      .order("cost_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (profile.role === "kasir") {
      query = profile.outlet_id
        ? query.eq("outlet_id", profile.outlet_id)
        : query.is("outlet_id", null);
    }
    if (outlet) query = query.eq("outlet_id", outlet);
    if (merchant) query = query.eq("food_merchant_id", merchant);
    return query;
  }

  async function fetchAllAdCosts(): Promise<{
    rows: unknown[];
    error: string | null;
  }> {
    const collected: unknown[] = [];
    for (let offset = 0; offset < MAX_AD_COST_ROWS; offset += PAGE_SIZE) {
      const { data, error } = await buildRowsQuery(offset);
      if (error) {
        return { rows: collected, error: error.message };
      }
      if (!data?.length) break;
      collected.push(...data);
      if (data.length < PAGE_SIZE) break;
    }
    return { rows: collected, error: null };
  }

  async function fetchCampaigns(): Promise<{
    rows: MerchantCampaign[];
    error: string | null;
  }> {
    const entryType =
      activeTab === "offers" ? "platform_offer" : "active_campaign";
    let query = supabase
      .from("merchant_campaigns")
      .select(
        "id,outlet_id,food_merchant_id,entry_type,title,promo_category,promo_scheme,start_date,end_date,offer_deadline,status,notes,created_by,updated_by,created_at,updated_at,outlets(name),food_merchants(name,color),merchant_campaign_screenshots(id,campaign_id,file_name,mime_type,file_size,caption,created_at)",
      )
      .eq("entry_type", entryType)
      .order("updated_at", { ascending: false })
      .limit(MAX_CAMPAIGN_ROWS);

    if (profile.role === "kasir") {
      query = profile.outlet_id
        ? query.eq("outlet_id", profile.outlet_id)
        : query.is("outlet_id", null);
    }
    const { data, error } = await query;
    if (error) {
      return { rows: [], error: error.message };
    }
    return { rows: (data ?? []) as unknown as MerchantCampaign[], error: null };
  }

  const [{ data: outlets }, { data: merchants }, adCostsResult, campaignsResult] =
    await Promise.all([
      getCachedOutletsForProfile(profile),
      getCachedMerchantOptions(),
      activeTab === "costs"
        ? fetchAllAdCosts()
        : Promise.resolve({ rows: [] as unknown[], error: null }),
      activeTab === "costs"
        ? Promise.resolve({ rows: [] as MerchantCampaign[], error: null })
        : fetchCampaigns(),
    ]);

  return (
    <AdCostsClient
      activeTab={activeTab}
      todayWib={todayWib}
      rows={adCostsResult.rows as any}
      campaigns={campaignsResult.rows}
      campaignsError={campaignsResult.error}
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={outlets ?? []}
      merchants={(merchants ?? []) as any}
      filter={{ from, to, outlet, merchant, rangeWasReversed }}
      loadError={adCostsResult.error}
    />
  );
}
