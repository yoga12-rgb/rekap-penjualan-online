import { requireProfile } from "@/lib/auth";
import { firstParam, isValidDateKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";
import { uuidParam } from "@/lib/utils";
import { StatementsClient } from "./StatementsClient";
import {
  EMPTY_STATEMENT_REPORT,
  getStatementDefaultRange,
  normalizeStatementStatus,
  normalizeStatementTab,
  type ProductStatement,
  type SpvSignatureProfile,
  type StatementCashierSuggestion,
  type StatementCategory,
  type StatementOutletOption,
  type StatementProductOption,
  type StatementReportData,
} from "./statementData";

export const dynamic = "force-dynamic";

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  category?: string | string[];
  status?: string | string[];
  st_tab?: string | string[];
  st_from?: string | string[];
  st_to?: string | string[];
  st_outlet?: string | string[];
  st_category?: string | string[];
  st_status?: string | string[];
};

function normalizeReportRpc(raw: unknown): StatementReportData {
  if (!raw || typeof raw !== "object") {
    return EMPTY_STATEMENT_REPORT;
  }
  const payload = raw as Partial<StatementReportData>;
  return {
    summary: {
      ...EMPTY_STATEMENT_REPORT.summary,
      ...(payload.summary ?? {}),
    },
    byOutlet: Array.isArray(payload.byOutlet) ? payload.byOutlet : [],
    byCategory: Array.isArray(payload.byCategory) ? payload.byCategory : [],
    byProduct: Array.isArray(payload.byProduct) ? payload.byProduct : [],
  };
}

export default async function StatementsPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const supabase = await createClient();
  const isAdmin = profile.role === "super_admin";

  const activeTab = normalizeStatementTab(
    firstParam(params.tab) || firstParam(params.st_tab),
    profile.role,
  );
  const defaultRange = getStatementDefaultRange();
  const rawFrom = firstParam(params.from) || firstParam(params.st_from);
  const rawTo = firstParam(params.to) || firstParam(params.st_to);
  let from = isValidDateKey(rawFrom) ? rawFrom : defaultRange.from;
  let to = isValidDateKey(rawTo) ? rawTo : defaultRange.to;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet = isAdmin
    ? uuidParam(firstParam(params.outlet) || firstParam(params.st_outlet))
    : "";
  const category = uuidParam(
    firstParam(params.category) || firstParam(params.st_category),
  );
  const status = normalizeStatementStatus(
    firstParam(params.status) || firstParam(params.st_status),
  );

  let outletsQuery = supabase.from("outlets").select("id,name").order("name");
  if (!isAdmin) {
    outletsQuery = profile.outlet_id
      ? outletsQuery.eq("id", profile.outlet_id)
      : outletsQuery.is("id", null);
  }

  const categoriesQuery = supabase
    .from("product_statement_categories")
    .select("id,name,description,color,is_active,sort_order,created_at")
    .order("is_active", { ascending: false })
    .order("sort_order")
    .order("name");

  const productsQuery = supabase
    .from("product_variants")
    .select("id,name")
    .order("name");

  let cashiersQuery = supabase
    .from("bundling_cashiers")
    .select("id,outlet_id,name")
    .eq("is_active", true)
    .order("name");
  if (!isAdmin) {
    cashiersQuery = profile.outlet_id
      ? cashiersQuery.eq("outlet_id", profile.outlet_id)
      : cashiersQuery.is("outlet_id", null);
  }

  let pendingCountQuery = supabase
    .from("product_statements")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending_spv");
  if (!isAdmin) {
    pendingCountQuery = profile.outlet_id
      ? pendingCountQuery.eq("outlet_id", profile.outlet_id)
      : pendingCountQuery.is("outlet_id", null);
  }

  const spvProfilePromise = isAdmin
    ? supabase
        .from("spv_signature_profiles")
        .select("user_id,signer_name,signature_data,updated_at")
        .eq("user_id", profile.id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const basePromise = Promise.all([
    outletsQuery,
    categoriesQuery,
    productsQuery,
    cashiersQuery,
    pendingCountQuery,
    spvProfilePromise,
  ]);

  if (activeTab === "report") {
    const [
      [
        { data: outlets, error: outletsError },
        { data: categories, error: categoriesError },
        { data: products, error: productsError },
        { data: cashiers },
        { count: pendingCount },
        { data: spvProfile },
      ],
      { data: rpcData, error: rpcError },
    ] = await Promise.all([
      basePromise,
      (supabase as any).rpc("get_product_statement_report", {
        p_from: from,
        p_to: to,
        p_outlet: outlet || null,
        p_category: category || null,
        p_status: status || null,
      }),
    ]);

    return (
      <StatementsClient
        role={profile.role}
        userFullName={profile.full_name ?? "Supervisor"}
        myOutletId={profile.outlet_id}
        outlets={(outlets ?? []) as StatementOutletOption[]}
        categories={(categories ?? []) as unknown as StatementCategory[]}
        products={(products ?? []) as StatementProductOption[]}
        cashierSuggestions={(cashiers ?? []) as StatementCashierSuggestion[]}
        spvProfile={(spvProfile as SpvSignatureProfile | null) ?? null}
        statements={[]}
        report={normalizeReportRpc(rpcData)}
        pendingCount={pendingCount ?? 0}
        loadError={
          rpcError?.message ??
          categoriesError?.message ??
          outletsError?.message ??
          productsError?.message ??
          null
        }
        filter={{
          tab: activeTab,
          from,
          to,
          outlet,
          category,
          status,
          rangeWasReversed,
        }}
      />
    );
  }

  let statementsPromise: Promise<{
    data: ProductStatement[];
    error: string | null;
  }> = Promise.resolve({ data: [], error: null });

  if (activeTab === "list") {
    const itemColumns = isAdmin
      ? "id,statement_id,product_variant_id,product_name,qty,unit_hpp,total_hpp,sort_order"
      : "id,statement_id,product_variant_id,product_name,qty,sort_order";

    let stQuery = supabase
      .from("product_statements")
      .select(
        `id,statement_number,outlet_id,statement_date,cashier_name,division,category_id,description,status,cashier_signature_data,cashier_signed_at,spv_user_id,spv_name,spv_signature_data,spv_signed_at,spv_notes,created_by,created_at,updated_at,outlets(name),product_statement_categories(name,color),product_statement_items(${itemColumns}),product_statement_photos(id,statement_id,file_name,mime_type,file_size,caption,created_at)`,
      )
      .gte("statement_date", from)
      .lte("statement_date", to)
      .order("statement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200);

    if (!isAdmin) {
      stQuery = profile.outlet_id
        ? stQuery.eq("outlet_id", profile.outlet_id)
        : stQuery.is("outlet_id", null);
    }
    if (outlet) stQuery = stQuery.eq("outlet_id", outlet);
    if (category) stQuery = stQuery.eq("category_id", category);
    if (status) stQuery = stQuery.eq("status", status);

    statementsPromise = Promise.resolve(stQuery).then(({ data, error }) => ({
      data: (data ?? []) as unknown as ProductStatement[],
      error: error?.message ?? null,
    }));
  }

  const [
    [
      { data: outlets, error: outletsError },
      { data: categories, error: categoriesError },
      { data: products, error: productsError },
      { data: cashiers },
      { count: pendingCount },
      { data: spvProfile },
    ],
    statementsRes,
  ] = await Promise.all([basePromise, statementsPromise]);

  return (
    <StatementsClient
      role={profile.role}
      userFullName={profile.full_name ?? "Supervisor"}
      myOutletId={profile.outlet_id}
      outlets={(outlets ?? []) as StatementOutletOption[]}
      categories={(categories ?? []) as unknown as StatementCategory[]}
      products={(products ?? []) as StatementProductOption[]}
      cashierSuggestions={(cashiers ?? []) as StatementCashierSuggestion[]}
      spvProfile={(spvProfile as SpvSignatureProfile | null) ?? null}
      statements={statementsRes.data}
      report={EMPTY_STATEMENT_REPORT}
      pendingCount={pendingCount ?? 0}
      loadError={
        statementsRes.error ??
        categoriesError?.message ??
        outletsError?.message ??
        productsError?.message ??
        null
      }
      filter={{
        tab: activeTab,
        from,
        to,
        outlet,
        category,
        status,
        rangeWasReversed,
      }}
    />
  );
}
