import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { AdCostsClient } from "./AdCostsClient";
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

type SP = {
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  merchant?: string | string[];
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
  const profile = await requireProfile();
  const supabase = await createClient();
  const params = await searchParams;

  const rawFrom = firstParam(params.from) || firstParam(params.ad_from);
  const rawTo = firstParam(params.to) || firstParam(params.ad_to);
  let from = isValidDateKey(rawFrom) ? rawFrom : daysAgoWIBKey(29);
  let to = isValidDateKey(rawTo) ? rawTo : todayWIBKey();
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

  let outletsQuery = supabase.from("outlets").select("id,name").order("name");
  if (profile.role === "kasir") {
    outletsQuery = profile.outlet_id
      ? outletsQuery.eq("id", profile.outlet_id)
      : outletsQuery.is("id", null);
  }

  const [adCostsResult, { data: outlets }, { data: merchants }] =
    await Promise.all([
      fetchAllAdCosts(),
      outletsQuery,
      supabase.from("food_merchants").select("id,name,color").order("name"),
    ]);

  return (
    <AdCostsClient
      rows={adCostsResult.rows as any}
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={outlets ?? []}
      merchants={(merchants ?? []) as any}
      filter={{ from, to, outlet, merchant, rangeWasReversed }}
      loadError={adCostsResult.error}
    />
  );
}
