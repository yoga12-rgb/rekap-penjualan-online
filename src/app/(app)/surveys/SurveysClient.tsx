"use client";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import {
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageSquareText,
  PencilLine,
  Plus,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { Combobox } from "@/components/ui/Combobox";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  EXTENDED_DATE_PRESETS,
  isDateRangeInvalid,
} from "@/lib/filterPresets";
import { cn } from "@/lib/utils";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";
import { createSurveyResponse } from "./actions";
import {
  SURVEY_CHART_COLORS,
  getSurveyReportDefaultRange,
  getSurveyReportPresetRange,
  hasActiveSurveyReportFilter,
  isSurveyReportPresetActive,
} from "./surveyReportData";

import type {
  OutletCount,
  SurveyReportData,
  SurveyReportDatePreset,
  SurveyReportFilter,
  SurveyReportTab,
} from "./surveyReportData";

const SurveyPieChart = dynamic(
  () => import("./SurveyPieChart").then((m) => m.SurveyPieChart),
  {
    ssr: false,
    loading: () => (
      <Skeleton className="h-[236px] w-full rounded-xl sm:h-72 lg:h-80" />
    ),
  },
);

type Role = "super_admin" | "kasir";
type Tab = SurveyReportTab;
type Option = { id: string; name: string };
type Question = {
  id: string;
  question_text: string;
  is_active: boolean;
  sort_order: number;
};
type Answer = {
  id: string;
  label: string;
  is_active: boolean;
  sort_order: number;
};
type AnswerLink = {
  question_id: string;
  answer_id: string;
  is_active: boolean;
  sort_order: number;
  survey_answers: Answer | null;
};
type SurveyFilter = SurveyReportFilter;
type DatePreset = SurveyReportDatePreset;
type FilterKey = "from" | "to" | "outlet";

function formatPercent(value: number) {
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

export function SurveysClient({
  role,
  myOutletId,
  questions,
  answerLinks,
  outlets,
  reportData,
  reportLoadError,
  outletCounts,
  filter,
}: {
  role: Role;
  myOutletId: string | null;
  questions: Question[];
  answerLinks: AnswerLink[];
  outlets: Option[];
  reportData: SurveyReportData;
  reportLoadError: string | null;
  outletCounts: OutletCount[];
  filter: SurveyFilter;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filterPending, startFilterTransition] = useTransition();
  const [visibleTab, setVisibleTab] = useState<Tab>(filter.tab);
  const [draftFilter, setDraftFilter] = useState<SurveyFilter>({
    tab: filter.tab,
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
  });

  useEffect(() => {
    setVisibleTab(filter.tab);
    setDraftFilter({
      tab: filter.tab,
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
    });
  }, [filter.tab, filter.from, filter.to, filter.outlet]);

  const outletName =
    outlets.find((outlet) => outlet.id === (myOutletId || filter.outlet))
      ?.name ?? "";
  const answersByQuestion = useMemo(() => {
    const map = new Map<string, Answer[]>();
    for (const link of answerLinks) {
      const answer = link.survey_answers;
      if (!answer?.is_active || !link.is_active) continue;
      const list = map.get(link.question_id) ?? [];
      list.push({ ...answer, sort_order: link.sort_order });
      map.set(link.question_id, list);
    }
    for (const [questionId, list] of map.entries()) {
      list.sort(
        (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label),
      );
      map.set(questionId, list);
    }
    return map;
  }, [answerLinks]);

  const buildParams = useCallback(
    (nextFilter: SurveyFilter) => {
      const next = new URLSearchParams();
      copyPersistentUrlParams(searchParams, next);
      next.set("tab", nextFilter.tab);
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
      setScopedFilterParams("surveys", next, {
        tab: nextFilter.tab,
        from: nextFilter.from,
        to: nextFilter.to,
        outlet: nextFilter.outlet,
      });
      return next;
    },
    [searchParams],
  );

  const navigate = useCallback(
    (nextFilter: SurveyFilter) => {
      const next = buildParams(nextFilter);
      setVisibleTab(nextFilter.tab);
      startFilterTransition(() => router.push(`/surveys${queryString(next)}`));
    },
    [buildParams, router],
  );

  const setTab = useCallback(
    (tab: Tab) => {
      const nextFilter = { ...filter, tab };
      setDraftFilter(nextFilter);
      navigate(nextFilter);
    },
    [filter, navigate],
  );

  const setDraftParam = useCallback((key: FilterKey, value: string) => {
    setDraftFilter((current) => ({ ...current, [key]: value }));
  }, []);

  const applyFilter = useCallback(
    (nextFilter = draftFilter) => {
      navigate({ ...nextFilter, tab: "report" });
    },
    [draftFilter, navigate],
  );

  const clearFilter = useCallback(() => {
    const defaultRange = getSurveyReportDefaultRange();
    const reset: SurveyFilter = {
      tab: "report",
      from: defaultRange.from,
      to: defaultRange.to,
      outlet: "",
    };
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("surveys", next);
    setScopedFilterParams("surveys", next, {
      tab: reset.tab,
      from: reset.from,
      to: reset.to,
      outlet: reset.outlet,
    });
    setDraftFilter(reset);
    setVisibleTab(reset.tab);
    startFilterTransition(() => router.push(`/surveys${queryString(next)}`));
  }, [router, searchParams]);

  const setRangePreset = useCallback(
    (preset: DatePreset) => {
      const range = getSurveyReportPresetRange(preset);
      const nextFilter = { ...filter, ...range, tab: "report" as const };
      setDraftFilter(nextFilter);
      applyFilter(nextFilter);
    },
    [filter, applyFilter],
  );

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;
  const hasActiveFilter = hasActiveSurveyReportFilter(filter);
  const isInitialReportLoading =
    filterPending && visibleTab === "report" && filter.tab !== "report";
  const isInitialInputLoading =
    filterPending && visibleTab === "input" && !questions.length;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Survey Customer
            </h1>
            <p
              className="mt-0.5 text-xs sm:text-sm"
              style={{ color: "var(--muted)" }}
            >
              Catat respon pelanggan secara cepat per outlet dan pantau rekap
              hasil survey.
            </p>
          </div>
          <RefreshButton />
        </div>
        <div
          role="tablist"
          aria-label="Menu Survey Customer"
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
        >
          <TabButton
            active={visibleTab === "input"}
            icon={<ClipboardList size={16} aria-hidden="true" />}
            label="Input"
            onClick={() => setTab("input")}
          />
          <TabButton
            active={visibleTab === "report"}
            icon={<BarChart3 size={16} aria-hidden="true" />}
            label="Laporan"
            onClick={() => setTab("report")}
          />
        </div>
      </div>

      {visibleTab === "input" ? (
        <SurveyInput
          role={role}
          myOutletId={myOutletId}
          outletName={outletName}
          outlets={outlets}
          questions={questions}
          answersByQuestion={answersByQuestion}
          isInitialLoading={isInitialInputLoading}
        />
      ) : (
        <SurveyReport
          role={role}
          outlets={outlets}
          filter={filter}
          draftFilter={draftFilter}
          setDraftParam={setDraftParam}
          applyFilter={() => applyFilter()}
          onApplyPatch={(patch) => {
            const nextFilter = { ...filter, ...patch, tab: "report" as const };
            setDraftFilter(nextFilter);
            applyFilter(nextFilter);
          }}
          clearFilter={clearFilter}
          setRangePreset={setRangePreset}
          filterPending={filterPending}
          hasDraftChanges={hasDraftChanges}
          hasActiveFilter={hasActiveFilter}
          reportData={reportData}
          reportLoadError={reportLoadError}
          outletCounts={outletCounts}
          isInitialLoading={isInitialReportLoading}
          rangeWasReversed={filter.rangeWasReversed}
        />
      )}
      <BackToTop />
    </div>
  );
}

const TabButton = memo(function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 sm:flex-none",
        active
          ? "bg-brand text-white"
          : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300",
      )}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
});

const SurveyInput = memo(function SurveyInput({
  role,
  myOutletId,
  outletName,
  outlets,
  questions,
  answersByQuestion,
  isInitialLoading,
}: {
  role: Role;
  myOutletId: string | null;
  outletName: string;
  outlets: Option[];
  questions: Question[];
  answersByQuestion: Map<string, Answer[]>;
  isInitialLoading: boolean;
}) {
  const [outletId, setOutletId] = useState(
    role === "kasir" ? (myOutletId ?? "") : (outlets[0]?.id ?? ""),
  );

  useEffect(() => {
    if (role === "kasir") setOutletId(myOutletId ?? "");
  }, [myOutletId, role]);

  const handleOutletChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => setOutletId(e.target.value),
    [],
  );

  const missingOutlet = role === "kasir" && !myOutletId;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-3">
        <div className="card p-4">
          <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
            <div className="min-w-0">
              <label htmlFor="survey-input-outlet" className="label mb-1 block">
                Outlet
              </label>
              {role === "super_admin" ? (
                <select
                  id="survey-input-outlet"
                  className="input"
                  value={outletId}
                  onChange={handleOutletChange}
                >
                  {outlets.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="survey-input-outlet"
                  className="input"
                  disabled
                  value={outletName || "(belum diassign)"}
                />
              )}
            </div>
            <div className="rounded-xl bg-slate-50/90 px-3.5 py-2.5 text-xs sm:text-sm dark:bg-slate-800/45">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Input cepat
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                Pilih satu jawaban pada pertanyaan, lalu simpan respon.
              </div>
            </div>
          </div>
        </div>

        {missingOutlet && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
            Akun kasir ini belum diassign ke outlet.
          </div>
        )}

        {isInitialLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            {!questions.length && (
              <EmptyState
                icon={MessageSquareText}
                title="Belum ada pertanyaan aktif"
                description="Super admin perlu mengaktifkan pertanyaan survey terlebih dahulu."
              />
            )}

            {questions.map((question, idx) => (
              <SurveyQuestionCard
                key={question.id}
                index={idx}
                question={question}
                answers={answersByQuestion.get(question.id) ?? []}
                outletId={outletId}
                disabled={!outletId || missingOutlet}
              />
            ))}
          </>
        )}
      </div>

      <aside className="card p-4 text-sm lg:sticky lg:top-20 lg:self-start">
        <div className="mb-3 flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
          <CheckCircle2
            size={17}
            className="text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          Checklist
        </div>
        <ul className="space-y-2.5 text-slate-600 dark:text-slate-300">
          <li className="flex items-start gap-2">
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <span>Pertanyaan dan jawaban yang tampil hanya yang aktif.</span>
          </li>
          <li className="flex items-start gap-2">
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <span>
              Jawaban Lainnya tersimpan sebagai teks bebas dan tampil di
              laporan.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <span>Respon tidak dikaitkan ke transaksi.</span>
          </li>
        </ul>
      </aside>
    </div>
  );
});

const SurveyQuestionCard = memo(function SurveyQuestionCard({
  index,
  question,
  answers,
  outletId,
  disabled,
}: {
  index: number;
  question: Question;
  answers: Answer[];
  outletId: string;
  disabled: boolean;
}) {
  const [selected, setSelected] = useState("");
  const [otherText, setOtherText] = useState("");
  const [savedCount, setSavedCount] = useState(0);
  const [pending, start] = useTransition();
  const isOther = selected === "__other";
  const canSubmit =
    !disabled && !pending && Boolean(selected) && (!isOther || Boolean(otherText.trim()));

  const selectedLabel = isOther
    ? otherText.trim()
      ? `Lainnya (${otherText.trim()})`
      : "Lainnya"
    : answers.find((answer) => answer.id === selected)?.label ?? "";

  const submit = useCallback(() => {
    if (!selected || (isOther && !otherText.trim())) return;
    const fd = new FormData();
    fd.set("question_id", question.id);
    fd.set("outlet_id", outletId);
    if (isOther) fd.set("other_text", otherText);
    else fd.set("answer_id", selected);

    start(async () => {
      const res = await createSurveyResponse(fd);
      if ((res as any)?.error) {
        toast((res as any).error, "error");
      } else {
        toast("Survey tersimpan", "success");
        setSavedCount((count) => count + 1);
        setSelected("");
        setOtherText("");
      }
    });
  }, [question.id, outletId, isOther, otherText, selected]);

  const handleSelect = useCallback((id: string) => setSelected(id), []);
  const handleClear = useCallback(() => {
    setSelected("");
    setOtherText("");
  }, []);
  const handleOtherText = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setOtherText(e.target.value),
    [],
  );

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div
            className="text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--muted)" }}
          >
            Pertanyaan {index + 1}
          </div>
          <h2 className="mt-1 text-base sm:text-lg font-bold leading-snug text-slate-950 dark:text-slate-50">
            {question.question_text}
          </h2>
        </div>

        {selected ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-red-400"
              aria-hidden="true"
            />
            1 pilihan dipilih
          </span>
        ) : savedCount > 0 ? (
          <span
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-300"
            role="status"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            Tersimpan sesi ini: {savedCount}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {!answers.length && (
          <div
            className="col-span-2 rounded-xl bg-slate-50/90 p-3 text-sm text-slate-600 dark:bg-slate-800/45 dark:text-slate-300 sm:col-span-3 lg:col-span-4"
          >
            Belum ada template jawaban untuk pertanyaan ini. Gunakan Lainnya
            atau minta admin mengatur jawaban.
          </div>
        )}
        {answers.map((answer) => {
          const isSelected = selected === answer.id;
          return (
            <button
              key={answer.id}
              type="button"
              disabled={disabled || pending}
              aria-pressed={isSelected}
              className={cn(
                "group flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold leading-snug transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:cursor-not-allowed disabled:opacity-50",
                isSelected
                  ? "border-brand bg-brand text-white ring-2 ring-brand/25 dark:border-red-500 dark:bg-brand dark:text-white dark:ring-red-500/35"
                  : "border-slate-300/90 bg-slate-50 text-slate-900 hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800",
              )}
              onClick={() => handleSelect(answer.id)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-colors",
                  isSelected
                    ? "bg-white/25 text-white"
                    : "border-2 border-slate-400 dark:border-slate-500",
                )}
              >
                {isSelected && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1 break-words">{answer.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled || pending}
          aria-pressed={isOther}
          className={cn(
            "group flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold leading-snug transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:cursor-not-allowed disabled:opacity-50",
            isOther
              ? "border-brand bg-brand text-white ring-2 ring-brand/25 dark:border-red-500 dark:bg-brand dark:text-white dark:ring-red-500/35"
              : "border-dashed border-slate-300 bg-transparent text-slate-700 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800/35 dark:text-slate-200 dark:hover:bg-slate-800/70",
          )}
          onClick={() => handleSelect("__other")}
        >
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-colors",
              isOther ? "bg-white/25 text-white" : "text-slate-500 dark:text-slate-400",
            )}
          >
            {isOther ? (
              <Check size={12} strokeWidth={3} />
            ) : (
              <PencilLine size={15} />
            )}
          </span>
          <span className="min-w-0 flex-1">Lainnya</span>
        </button>
      </div>

      {isOther && (
        <div className="mt-3 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
          <label
            htmlFor={`survey-other-${question.id}`}
            className="label mb-1 block"
          >
            Jawaban lainnya
          </label>
          <input
            id={`survey-other-${question.id}`}
            className="input"
            value={otherText}
            onChange={handleOtherText}
            onKeyDown={(e) => {
              if (e.key === "Enter" && canSubmit) {
                e.preventDefault();
                submit();
              }
            }}
            maxLength={200}
            placeholder="Contoh: event komunitas"
          />
        </div>
      )}

      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="min-w-0 text-xs sm:text-sm">
          {selected ? (
            <span className="text-slate-600 dark:text-slate-300">
              Pilihan:{" "}
              <strong className="font-semibold text-slate-950 dark:text-white break-words">
                {selectedLabel}
              </strong>
            </span>
          ) : (
            <span style={{ color: "var(--muted)" }}>
              Pilih salah satu jawaban di atas.
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {selected && (
            <button
              type="button"
              className="btn-ghost h-10 px-3 text-xs sm:text-sm"
              disabled={pending}
              onClick={handleClear}
            >
              Batal
            </button>
          )}
          <button
            type="button"
            className="btn-primary h-10 min-w-[8.5rem]"
            disabled={!canSubmit}
            onClick={submit}
          >
            {pending ? (
              <Loader2 size={16} className="motion-safe:animate-spin" />
            ) : (
              <Plus size={16} />
            )}
            {pending ? "Menyimpan..." : "Simpan Respon"}
          </button>
        </div>
      </div>
    </div>
  );
});

const SurveyReport = memo(function SurveyReport({
  role,
  outlets,
  filter,
  draftFilter,
  setDraftParam,
  applyFilter,
  onApplyPatch,
  clearFilter,
  setRangePreset,
  filterPending,
  hasDraftChanges,
  hasActiveFilter,
  reportData,
  reportLoadError,
  outletCounts,
  isInitialLoading,
  rangeWasReversed,
}: {
  role: Role;
  outlets: Option[];
  filter: SurveyFilter;
  draftFilter: SurveyFilter;
  setDraftParam: (key: FilterKey, value: string) => void;
  applyFilter: () => void;
  onApplyPatch: (patch: Partial<SurveyFilter>) => void;
  clearFilter: () => void;
  setRangePreset: (preset: DatePreset) => void;
  filterPending: boolean;
  hasDraftChanges: boolean;
  hasActiveFilter: boolean;
  reportData: SurveyReportData;
  reportLoadError: string | null;
  outletCounts: OutletCount[];
  isInitialLoading: boolean;
  rangeWasReversed?: boolean;
}) {
  const { groups, totalResponses } = reportData;
  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: o.id, label: o.name })),
    [outlets],
  );
  const activeChips: ActiveFilterChip[] = useMemo(() => {
    if (role !== "super_admin" || !filter.outlet) return [];
    return [
      {
        key: "outlet",
        label: "Outlet",
        value: outlets.find((o) => o.id === filter.outlet)?.name ?? "Terpilih",
        onRemove: () => onApplyPatch({ outlet: "" }),
      },
    ];
  }, [role, filter.outlet, outlets, onApplyPatch]);

  return (
    <div className="space-y-4">
      <FilterBar
        title="Filter Laporan"
        from={filter.from}
        to={filter.to}
        presets={EXTENDED_DATE_PRESETS}
        isPresetActive={(preset) => isSurveyReportPresetActive(filter, preset)}
        onSelectPreset={setRangePreset}
        activeChips={activeChips}
        hasDraftChanges={hasDraftChanges}
        showReset={hasActiveFilter || hasDraftChanges}
        loading={filterPending}
        applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
        onApply={applyFilter}
        onReset={clearFilter}
        extraHeaderBadge={
          rangeWasReversed ? (
            <span className="badge">Rentang tanggal disesuaikan</span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => setDraftParam("from", val)}
            onToChange={(val) => setDraftParam("to", val)}
          />
          {role === "super_admin" && (
            <div>
              <label htmlFor="survey-report-outlet" className="label">Outlet</label>
              <Combobox
                id="survey-report-outlet"
                options={outletOptions}
                value={draftFilter.outlet}
                onChange={(v) => setDraftParam("outlet", v)}
                placeholder="Semua Outlet"
                clearable
              />
            </div>
          )}
        </div>
      </FilterBar>

      {reportLoadError && (
        <div
          className="rounded-xl border px-3 py-2 text-sm font-semibold text-red-700 dark:text-red-200"
          style={{
            borderColor: "color-mix(in oklab, #dc2626 45%, var(--border))",
            backgroundColor: "color-mix(in oklab, #dc2626 10%, var(--card))",
          }}
        >
          {reportLoadError}
        </div>
      )}

      {isInitialLoading ? (
        <div
          className="space-y-4"
          role="status"
          aria-label="Memuat laporan survey"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="card p-4 space-y-3" aria-hidden="true">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-56 max-w-full rounded-lg" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="grid gap-3 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center">
                <Skeleton className="h-[236px] w-full rounded-xl sm:h-72" />
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, j) => (
                    <div key={j} className="space-y-1.5">
                      <Skeleton className="h-4 w-3/4 rounded-lg" />
                      <Skeleton className="h-2 w-full rounded-full" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {outletCounts.length > 0 && (
            <OutletCountCard outletCounts={outletCounts} />
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <ReportStat
              label="Total Respon"
              value={totalResponses.toLocaleString("id-ID")}
            />
            <ReportStat
              label="Pertanyaan Terjawab"
              value={groups.length.toLocaleString("id-ID")}
            />
            <ReportStat
              label="Periode"
              value={`${filter.from} - ${filter.to}`}
              compact
            />
          </div>

          {!groups.length && (
            <EmptyState
              icon={BarChart3}
              title="Belum ada respon"
              description="Ubah filter tanggal atau mulai input survey terlebih dahulu."
            />
          )}
        </>
      )}

      {!isInitialLoading &&
        groups.map((group) => (
          <div key={group.question} className="card min-w-0 p-4 sm:p-5">
            <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--muted)" }}
                >
                  Pertanyaan
                </div>
                <h2 className="mt-0.5 text-sm font-bold leading-snug text-slate-950 dark:text-slate-50 sm:text-base">
                  {group.question}
                </h2>
              </div>
              <span className="badge tabular-nums font-semibold">
                {group.total.toLocaleString("id-ID")} respon
              </span>
            </div>

            <div className="grid min-w-0 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center xl:grid-cols-[20rem_minmax(0,1fr)]">
              <SurveyPieChart answers={group.answers} total={group.total} />
              <div className="min-w-0 space-y-3">
                {group.answers.map((answer, index) => {
                  const percent = group.total
                    ? (answer.count / group.total) * 100
                    : 0;
                  return (
                    <div key={answer.label} className="min-w-0">
                      <div className="mb-1 grid min-w-0 gap-1 text-sm sm:flex sm:items-center sm:justify-between sm:gap-3">
                        <span className="flex min-w-0 items-start gap-2">
                          <span
                            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                SURVEY_CHART_COLORS[
                                  index % SURVEY_CHART_COLORS.length
                                ],
                            }}
                          />
                          <span className="min-w-0 break-words font-semibold leading-snug text-slate-900 dark:text-slate-100 sm:truncate">
                            {answer.label}
                          </span>
                        </span>
                        <span className="pl-[18px] text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300 sm:shrink-0 sm:pl-0 sm:text-sm">
                          {answer.count.toLocaleString("id-ID")} -{" "}
                          {formatPercent(percent)}
                        </span>
                      </div>
                      <div className="h-2 min-w-0 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(percent, answer.count ? 2 : 0)}%`,
                            backgroundColor:
                              SURVEY_CHART_COLORS[
                                index % SURVEY_CHART_COLORS.length
                              ],
                          }}
                        />
                      </div>
                      {!!answer.examples.length && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {answer.examples.map((example) => (
                            <span
                              key={example}
                              className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {example}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
    </div>
  );
});

const ReportStat = memo(function ReportStat({
  label,
  value,
  compact = false,
}: {
  label: string;
  value: string;
  compact?: boolean;
}) {
  return (
    <div className="card p-4">
      <div
        className="text-xs font-semibold uppercase tracking-wide"
        style={{ color: "var(--muted)" }}
      >
        {label}
      </div>
      <div
        className={cn(
          "mt-1 font-extrabold tabular-nums text-slate-950 dark:text-white",
          compact ? "text-sm" : "text-xl sm:text-2xl",
        )}
      >
        {value}
      </div>
    </div>
  );
});

const OutletCountCard = memo(function OutletCountCard({
  outletCounts,
}: {
  outletCounts: OutletCount[];
}) {
  const maxCount = Math.max(
    1,
    ...outletCounts.map((oc) => oc.count),
  );

  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
        <BarChart3
          size={17}
          className="text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        Respon per Outlet
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {outletCounts.map((oc) => {
          const ratio = Math.min(100, (oc.count / maxCount) * 100);
          return (
            <div
              key={oc.outletId}
              className="rounded-xl bg-slate-50/90 px-3 py-2.5 dark:bg-slate-800/45 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                  {oc.outletName}
                </span>
                <span className="shrink-0 font-bold tabular-nums text-slate-950 dark:text-white">
                  {oc.count.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-700/70">
                <div
                  className="h-full rounded-full bg-brand/75 dark:bg-red-400/80"
                  style={{ width: `${Math.max(ratio, oc.count ? 4 : 0)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
