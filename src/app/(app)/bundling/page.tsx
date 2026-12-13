import { requireProfile } from "@/lib/auth";
import { firstParam, isValidDateKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";
import { uuidParam } from "@/lib/utils";
import { BundlingClient } from "./BundlingClient";
import {
  EMPTY_BUNDLING_REPORT,
  getBundlingDefaultRange,
  normalizeBundlingTab,
  type BundlingCashier,
  type BundlingPackage,
  type BundlingReportData,
  type BundlingSale,
} from "./bundlingData";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const MAX_SALE_ROWS = 2000;

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  pkg?: string | string[];
  bd_tab?: string | string[];
  bd_from?: string | string[];
  bd_to?: string | string[];
  bd_outlet?: string | string[];
  bd_pkg?: string | string[];
};

type OutletOption = { id: string; name: string };

function normalizeReportRpc(raw: unknown): BundlingReportData {
  if (!raw || typeof raw !== "object") {
    return EMPTY_BUNDLING_REPORT;
  }
  const payload = raw as Partial<BundlingReportData>;
  return {
    summary: {
      ...EMPTY_BUNDLING_REPORT.summary,
      ...(payload.summary ?? {}),
    },
    byCashier: Array.isArray(payload.byCashier) ? payload.byCashier : [],
    byOutlet: Array.isArray(payload.byOutlet) ? payload.byOutlet : [],
    byPackage: Array.isArray(payload.byPackage) ? payload.byPackage : [],
  };
}

export default async function BundlingPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const supabase = await createClient();

  const activeTab = normalizeBundlingTab(
    firstParam(params.tab) || firstParam(params.bd_tab),
    profile.role,
  );
  const defaultRange = getBundlingDefaultRange();
  const rawFrom = firstParam(params.from) || firstParam(params.bd_from);
  const rawTo = firstParam(params.to) || firstParam(params.bd_to);
  let from = isValidDateKey(rawFrom) ? rawFrom : defaultRange.from;
  let to = isValidDateKey(rawTo) ? rawTo : defaultRange.to;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(firstParam(params.outlet) || firstParam(params.bd_outlet))
      : "";
  const pkg = uuidParam(firstParam(params.pkg) || firstParam(params.bd_pkg));

  let outletsQuery = supabase.from("outlets").select("id,name").order("name");
  if (profile.role === "kasir") {
    outletsQuery = profile.outlet_id
      ? outletsQuery.eq("id", profile.outlet_id)
      : outletsQuery.is("id", null);
  }

  const packagesQuery = supabase
    .from("bundling_packages")
    .select("id,name,description,discount_amount,is_active,sort_order,created_at")
    .order("is_active", { ascending: false })
    .order("sort_order")
    .order("name");

  if (activeTab === "report") {
    const [
      { data: outlets, error: outletsError },
      { data: packages, error: packagesError },
      { data: rpcData, error: rpcError },
    ] = await Promise.all([
      outletsQuery,
      packagesQuery,
      (supabase as any).rpc("get_bundling_report", {
        p_from: from,
        p_to: to,
        p_outlet: outlet || null,
        p_package: pkg || null,
      }),
    ]);

    return (
      <BundlingClient
        role={profile.role}
        myOutletId={profile.outlet_id}
        outlets={(outlets ?? []) as OutletOption[]}
        packages={(packages ?? []) as unknown as BundlingPackage[]}
        cashiers={[]}
        sales={[]}
        report={normalizeReportRpc(rpcData)}
        loadError={
          rpcError?.message ??
          packagesError?.message ??
          outletsError?.message ??
          null
        }
        filter={{ tab: activeTab, from, to, outlet, pkg, rangeWasReversed }}
      />
    );
  }

  let cashiersQuery = supabase
    .from("bundling_cashiers")
    .select("id,outlet_id,name,profile_id,is_active,created_at,outlets(name)")
    .order("is_active", { ascending: false })
    .order("name");

  if (profile.role === "kasir") {
    cashiersQuery = profile.outlet_id
      ? cashiersQuery.eq("outlet_id", profile.outlet_id)
      : cashiersQuery.is("outlet_id", null);
  }

  async function fetchSales(): Promise<{
    rows: BundlingSale[];
    error: string | null;
  }> {
    if (activeTab !== "input") {
      return { rows: [], error: null };
    }
    const collected: BundlingSale[] = [];
    for (let offset = 0; offset < MAX_SALE_ROWS; offset += PAGE_SIZE) {
      let query = supabase
        .from("bundling_sales")
        .select(
          "id,outlet_id,cashier_id,package_id,qty,discount_per_package,total_discount,note,sold_at,sale_date,created_at,outlets(name),bundling_cashiers(name),bundling_packages(name,discount_amount)",
        )
        .gte("sale_date", from)
        .lte("sale_date", to)
        .order("sold_at", { ascending: false })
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
      if (pkg) {
        query = query.eq("package_id", pkg);
      }

      const { data, error } = await query;
      if (error) {
        return { rows: collected, error: error.message };
      }
      const pageRows = (data ?? []) as unknown as BundlingSale[];
      collected.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }
    return { rows: collected, error: null };
  }

  const [
    { data: outlets, error: outletsError },
    { data: packages, error: packagesError },
    { data: cashiers, error: cashiersError },
    salesResult,
  ] = await Promise.all([
    outletsQuery,
    packagesQuery,
    cashiersQuery,
    fetchSales(),
  ]);

  const loadError =
    salesResult.error ??
    cashiersError?.message ??
    packagesError?.message ??
    outletsError?.message ??
    null;

  return (
    <BundlingClient
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={(outlets ?? []) as OutletOption[]}
      packages={(packages ?? []) as unknown as BundlingPackage[]}
      cashiers={(cashiers ?? []) as unknown as BundlingCashier[]}
      sales={salesResult.rows}
      report={EMPTY_BUNDLING_REPORT}
      loadError={loadError}
      filter={{ tab: activeTab, from, to, outlet, pkg, rangeWasReversed }}
    />
  );
}
