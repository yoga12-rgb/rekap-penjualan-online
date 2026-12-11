import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { SurveysClient } from "./SurveysClient";
import {
  firstParam,
  isValidDateKey,
} from "@/lib/date";
import { uuidParam } from "@/lib/utils";
import {
  buildSurveyReportData,
  buildOutletCounts,
  getSurveyReportDefaultRange,
  normalizeSurveyReportTab,
  type OutletCount,
  type SurveyReportData,
  type SurveyReportResponseRow,
} from "./surveyReportData";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const EMPTY_REPORT_DATA: SurveyReportData = { totalResponses: 0, groups: [] };

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  survey_tab?: string | string[];
  survey_from?: string | string[];
  survey_to?: string | string[];
  survey_outlet?: string | string[];
};

type QueryError = { message?: string } | null;
type QueryPage<T> = {
  data: T[] | null;
  error: QueryError;
};
type QueryBuilder<T> = {
  range: (from: number, to: number) => PromiseLike<QueryPage<T>>;
};
type LoadResult<T> = {
  rows: T[];
  error: string | null;
};

type SurveyReportRpcPayload = {
  totalResponses?: number;
  groups?: SurveyReportData["groups"];
  outletCounts?: OutletCount[];
};

function formatLoadError(error: QueryError) {
  return error?.message ?? "Data laporan survey gagal dimuat.";
}

function normalizeRpcReport(raw: unknown): {
  reportData: SurveyReportData;
  outletCounts: OutletCount[];
} {
  if (!raw || typeof raw !== "object") {
    return { reportData: EMPTY_REPORT_DATA, outletCounts: [] };
  }
  const payload = raw as SurveyReportRpcPayload;
  return {
    reportData: {
      totalResponses: Number(payload.totalResponses ?? 0),
      groups: Array.isArray(payload.groups) ? payload.groups : [],
    },
    outletCounts: Array.isArray(payload.outletCounts)
      ? payload.outletCounts
      : [],
  };
}

async function fetchAll<T>(query: QueryBuilder<T>): Promise<LoadResult<T>> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await query.range(from, to);
    if (error) return { rows, error: formatLoadError(error) };

    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, error: null };
  }
}

export default async function SurveysPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const params = await searchParams;

  const activeTab = normalizeSurveyReportTab(
    firstParam(params.tab) || firstParam(params.survey_tab),
  );
  const rawFrom = firstParam(params.from) || firstParam(params.survey_from);
  const rawTo = firstParam(params.to) || firstParam(params.survey_to);
  const defaultRange = getSurveyReportDefaultRange();
  let from = isValidDateKey(rawFrom) ? rawFrom : defaultRange.from;
  let to = isValidDateKey(rawTo) ? rawTo : defaultRange.to;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(firstParam(params.outlet) || firstParam(params.survey_outlet))
      : "";

  let outletsQuery = supabase.from("outlets").select("id,name").order("name");
  if (profile.role === "kasir") {
    outletsQuery = profile.outlet_id
      ? outletsQuery.eq("id", profile.outlet_id)
      : outletsQuery.is("id", null);
  }

  if (activeTab === "report") {
    const [
      { data: outlets },
      { data: rpcData, error: rpcError },
    ] = await Promise.all([
      outletsQuery,
      (supabase as any).rpc("get_survey_report", {
        p_from: from,
        p_to: to,
        p_outlet: outlet || null,
      }),
    ]);

    let reportData: SurveyReportData;
    let outletCounts: OutletCount[];
    let reportLoadError: string | null = null;

    if (!rpcError && rpcData) {
      const normalized = normalizeRpcReport(rpcData);
      reportData = normalized.reportData;
      outletCounts = normalized.outletCounts;
    } else {
      // Fallback bila migration 022 belum dijalankan di Supabase.
      let responsesQuery = supabase
        .from("survey_responses")
        .select(
          "question_id,answer_id,other_text,outlet_id,survey_questions(question_text),survey_answers(label),outlets(name)",
        )
        .gte("response_date", from)
        .lte("response_date", to)
        .order("response_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (profile.role === "kasir") {
        responsesQuery = profile.outlet_id
          ? responsesQuery.eq("outlet_id", profile.outlet_id)
          : responsesQuery.is("outlet_id", null);
      }
      if (outlet) responsesQuery = responsesQuery.eq("outlet_id", outlet);

      const reportRowsResult = await fetchAll<SurveyReportResponseRow>(
        responsesQuery as unknown as QueryBuilder<SurveyReportResponseRow>,
      );
      reportData = buildSurveyReportData(reportRowsResult.rows);
      outletCounts = buildOutletCounts(reportRowsResult.rows);
      reportLoadError = reportRowsResult.error;
    }

    return (
      <SurveysClient
        role={profile.role}
        myOutletId={profile.outlet_id}
        questions={[]}
        answerLinks={[]}
        outlets={(outlets ?? []) as any}
        reportData={reportData}
        reportLoadError={reportLoadError}
        outletCounts={outletCounts}
        filter={{ tab: activeTab, from, to, outlet, rangeWasReversed }}
      />
    );
  }

  const [{ data: questions }, { data: answerLinks }, { data: outlets }] =
    await Promise.all([
      supabase
        .from("survey_questions")
        .select("id,question_text,is_active,sort_order")
        .eq("is_active", true)
        .order("sort_order")
        .order("question_text"),
      supabase
        .from("survey_question_answers")
        .select(
          "question_id,answer_id,is_active,sort_order,survey_answers!inner(id,label,is_active,sort_order)",
        )
        .eq("is_active", true)
        .eq("survey_answers.is_active", true)
        .order("sort_order")
        .order("sort_order", { referencedTable: "survey_answers" }),
      outletsQuery,
    ]);

  return (
    <SurveysClient
      role={profile.role}
      myOutletId={profile.outlet_id}
      questions={(questions ?? []) as any}
      answerLinks={(answerLinks ?? []) as any}
      outlets={(outlets ?? []) as any}
      reportData={EMPTY_REPORT_DATA}
      reportLoadError={null}
      outletCounts={[]}
      filter={{ tab: activeTab, from, to, outlet, rangeWasReversed }}
    />
  );
}
