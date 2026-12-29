"use client";
import { memo, useCallback, useMemo, useState, useTransition } from "react";
import { ClipboardList, MessageSquare, Pencil, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import {
  createSurveyAnswer,
  createSurveyQuestion,
  syncQuestionAnswers,
  updateSurveyAnswer,
  updateSurveyQuestion,
} from "./actions";

type Question = {
  id: string;
  question_text: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};
type Answer = {
  id: string;
  label: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};
type QuestionAnswer = {
  question_id: string;
  answer_id: string;
  is_active: boolean;
  sort_order: number;
};
type Editing =
  | { type: "question"; row: Question | null }
  | { type: "answer"; row: Answer | null }
  | null;

type Row = Question | Answer;

export function SurveyMasterClient({
  questions,
  answers,
  questionAnswers,
}: {
  questions: Question[];
  answers: Answer[];
  questionAnswers: QuestionAnswer[];
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [assigning, setAssigning] = useState<Question | null>(null);
  const [pending, start] = useTransition();
  const questionAnswerMap = useMemo(() => {
    const map = new Map<string, QuestionAnswer[]>();
    for (const row of questionAnswers) {
      const list = map.get(row.question_id) ?? [];
      list.push(row);
      map.set(row.question_id, list);
    }
    return map;
  }, [questionAnswers]);

  const onSubmit = useCallback(
    (form: HTMLFormElement) => {
      if (!editing) return;
      const fd = new FormData(form);

      start(async () => {
        const res =
          editing.type === "question"
            ? editing.row
              ? await updateSurveyQuestion(editing.row.id, fd)
              : await createSurveyQuestion(fd)
            : editing.row
              ? await updateSurveyAnswer(editing.row.id, fd)
              : await createSurveyAnswer(fd);

         
        if ((res as any)?.error) {
           
          toast((res as any).error, "error");
        } else {
          toast("Survey tersimpan", "success");
          setEditing(null);
        }
      });
    },
    [editing],
  );

  const toggleQuestion = useCallback((row: Question) => {
    const fd = new FormData();
    fd.set("question_text", row.question_text);
    fd.set("sort_order", String(row.sort_order));
    if (!row.is_active) fd.set("is_active", "on");
    start(async () => {
      const res = await updateSurveyQuestion(row.id, fd);
       
      if ((res as any)?.error)
         
        toast((res as any).error, "error");
      else
        toast(
          row.is_active ? "Pertanyaan dinonaktifkan" : "Pertanyaan diaktifkan",
          "success",
        );
    });
  }, []);

  const toggleAnswer = useCallback((row: Answer) => {
    const fd = new FormData();
    fd.set("label", row.label);
    fd.set("sort_order", String(row.sort_order));
    if (!row.is_active) fd.set("is_active", "on");
    start(async () => {
      const res = await updateSurveyAnswer(row.id, fd);
       
      if ((res as any)?.error)
         
        toast((res as any).error, "error");
      else
        toast(
          row.is_active ? "Jawaban dinonaktifkan" : "Jawaban diaktifkan",
          "success",
        );
    });
  }, []);

  const onAssignSubmit = useCallback(
    (form: HTMLFormElement) => {
      if (!assigning) return;
      const fd = new FormData(form);
      start(async () => {
        const res = await syncQuestionAnswers(assigning.id, fd);
         
        if ((res as any)?.error) {
           
          toast((res as any).error, "error");
        } else {
          toast("Relasi jawaban tersimpan", "success");
          setAssigning(null);
        }
      });
    },
    [assigning],
  );

  const handleOpenAddAnswer = useCallback(
    () => setEditing({ type: "answer", row: null }),
    [],
  );
  const handleOpenAddQuestion = useCallback(
    () => setEditing({ type: "question", row: null }),
    [],
  );
  const handleCloseEditing = useCallback(() => setEditing(null), []);
  const handleCloseAssigning = useCallback(() => setAssigning(null), []);
  const handleEdit = useCallback(
    (row: Row, type: "question" | "answer") =>
       
      setEditing({ type, row: row as any }),
    [],
  );
  const handleAssign = useCallback((row: Question) => setAssigning(row), []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Master Survey</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Kelola daftar pertanyaan survey dan relasi template jawaban global.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-outline"
            onClick={handleOpenAddAnswer}
          >
            <Plus size={16} />
            Jawaban
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleOpenAddQuestion}
          >
            <Plus size={16} />
            Pertanyaan
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <MasterPanel
          icon={<ClipboardList size={18} />}
          title="Pertanyaan"
          description="Kasir melihat pertanyaan aktif beserta jawaban yang sudah direlasikan."
        >
          <MasterTable
            type="question"
            rows={questions}
            pending={pending}
            questionAnswerMap={questionAnswerMap}
            onEdit={handleEdit}
             
            onAssign={handleAssign as any}
             
            onToggle={toggleQuestion as any}
          />
        </MasterPanel>

        <MasterPanel
          icon={<MessageSquare size={18} />}
          title="Template Jawaban Global"
          description="Buat jawaban global, lalu hubungkan ke pertanyaan yang relevan."
        >
          <MasterTable
            type="answer"
            rows={answers}
            pending={pending}
            onEdit={handleEdit}
             
            onToggle={toggleAnswer as any}
          />
        </MasterPanel>
      </div>

      <Modal
        open={!!editing}
        onClose={handleCloseEditing}
        title={
          editing?.type === "question"
            ? editing.row
              ? "Edit Pertanyaan"
              : "Tambah Pertanyaan"
            : editing?.row
              ? "Edit Jawaban"
              : "Tambah Jawaban"
        }
      >
        {editing && (
          <SurveyMasterForm
            editing={editing}
            pending={pending}
            onSubmit={onSubmit}
            onCancel={handleCloseEditing}
          />
        )}
      </Modal>

      <Modal
        open={!!assigning}
        onClose={handleCloseAssigning}
        title="Atur Jawaban Pertanyaan"
        size="lg"
      >
        {assigning && (
          <QuestionAnswersForm
            key={assigning.id}
            question={assigning}
            answers={answers}
            links={questionAnswerMap.get(assigning.id) ?? []}
            pending={pending}
            onSubmit={onAssignSubmit}
            onCancel={handleCloseAssigning}
          />
        )}
      </Modal>
    </div>
  );
}

const MasterPanel = memo(function MasterPanel({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card overflow-hidden">
      <div className="border-b p-4" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center gap-2 font-bold">
          {icon}
          {title}
        </div>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
          {description}
        </p>
      </div>
      {children}
    </section>
  );
});

const MasterTable = memo(function MasterTable({
  type,
  rows,
  pending,
  questionAnswerMap,
  onEdit,
  onAssign,
  onToggle,
}: {
  type: "question" | "answer";
  rows: Row[];
  pending: boolean;
  questionAnswerMap?: Map<string, QuestionAnswer[]>;
   
  onEdit: (row: any, type: "question" | "answer") => void;
   
  onAssign?: (row: any) => void;
   
  onToggle: (row: any) => void;
}) {
  const isQuestionTable = type === "question";

  return (
    <>
      {/* Mobile cards */}
      <div className="divide-y sm:hidden" style={{ borderColor: "var(--border)" }}>
        {rows.map((row) => {
          const text =
            type === "question"
              ? (row as Question).question_text
              : (row as Answer).label;
          const answerCount = isQuestionTable
            ? (questionAnswerMap?.get(row.id) ?? []).length
            : 0;
          return (
            <div
              key={row.id}
              className="p-4 space-y-2.5"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-medium leading-snug">{text}</div>
                  <div
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="tabular-nums">Urutan #{row.sort_order}</span>
                    {isQuestionTable && (
                      <span className="tabular-nums">{answerCount} jawaban</span>
                    )}
                    <StatusBadge active={row.is_active} />
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {isQuestionTable && (
                  <button
                    type="button"
                    className="btn-outline h-8 px-2.5 text-xs"
                    onClick={() => onAssign?.(row)}
                  >
                    Jawaban
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost h-8 px-2.5 text-xs"
                  onClick={() => onEdit(row, type)}
                >
                  <Pencil size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  className={cn(
                    "btn-ghost h-8 px-2.5 text-xs ml-auto",
                    row.is_active
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                  disabled={pending}
                  onClick={() => onToggle(row)}
                >
                  {row.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </div>
            </div>
          );
        })}
        {!rows.length && (
          <div className="p-4">
            <EmptyState
              title="Belum ada data"
              description={
                isQuestionTable
                  ? "Belum ada pertanyaan survey."
                  : "Belum ada template jawaban global."
              }
            />
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block overflow-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{type === "question" ? "Pertanyaan" : "Jawaban"}</th>
              <th className="text-center">Urutan</th>
              {isQuestionTable && <th className="text-center">Jawaban</th>}
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const text =
                type === "question"
                  ? (row as Question).question_text
                  : (row as Answer).label;
              return (
                <MasterTableRow
                  key={row.id}
                  type={type}
                  row={row}
                  text={text}
                  pending={pending}
                  questionAnswerMap={questionAnswerMap}
                  onEdit={onEdit}
                  onAssign={onAssign}
                  onToggle={onToggle}
                />
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={isQuestionTable ? 5 : 4}>
                  <EmptyState
                    title="Belum ada data"
                    description={
                      isQuestionTable
                        ? "Belum ada pertanyaan survey."
                        : "Belum ada template jawaban global."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
});

const MasterTableRow = memo(function MasterTableRow({
  type,
  row,
  text,
  pending,
  questionAnswerMap,
  onEdit,
  onAssign,
  onToggle,
}: {
  type: "question" | "answer";
  row: Row;
  text: string;
  pending: boolean;
  questionAnswerMap?: Map<string, QuestionAnswer[]>;
   
  onEdit: (row: any, type: "question" | "answer") => void;
   
  onAssign?: (row: any) => void;
   
  onToggle: (row: any) => void;
}) {
  const isQuestionTable = type === "question";

  return (
    <tr>
      <td className="min-w-64 font-medium">{text}</td>
      <td className="text-center tabular-nums">{row.sort_order}</td>
      {isQuestionTable && (
        <td className="text-center tabular-nums">
          {(questionAnswerMap?.get(row.id) ?? []).length}
        </td>
      )}
      <td>
        <StatusBadge active={row.is_active} />
      </td>
      <td className="whitespace-nowrap text-right">
        {isQuestionTable && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onAssign?.(row)}
          >
            Jawaban
          </button>
        )}
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onEdit(row, type)}
        >
          <Pencil size={15} />
          Edit
        </button>
        <button
          type="button"
          className={cn(
            "btn-ghost",
            row.is_active
              ? "text-red-600 dark:text-red-400"
              : "text-emerald-700 dark:text-emerald-400",
          )}
          disabled={pending}
          onClick={() => onToggle(row)}
        >
          {row.is_active ? "Nonaktifkan" : "Aktifkan"}
        </button>
      </td>
    </tr>
  );
});

const StatusBadge = memo(function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        active
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-slate-500 dark:text-slate-400",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-slate-400 dark:bg-slate-500",
        )}
        aria-hidden="true"
      />
      {active ? "Aktif" : "Nonaktif"}
    </span>
  );
});

const SurveyMasterForm = memo(function SurveyMasterForm({
  editing,
  pending,
  onSubmit,
  onCancel,
}: {
  editing: Exclude<Editing, null>;
  pending: boolean;
  onSubmit: (form: HTMLFormElement) => void;
  onCancel: () => void;
}) {
  const isQuestion = editing.type === "question";
  const question = isQuestion ? (editing.row as Question | null) : null;
  const answer = !isQuestion ? (editing.row as Answer | null) : null;
  const active = isQuestion
    ? (question?.is_active ?? true)
    : (answer?.is_active ?? true);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e.currentTarget);
      }}
    >
      <div>
        <label htmlFor="survey-content-text" className="label">
          {isQuestion ? "Pertanyaan" : "Jawaban"}
        </label>
        {isQuestion ? (
          <textarea
            id="survey-content-text"
            className="input mt-1 min-h-24"
            name="question_text"
            defaultValue={question?.question_text ?? ""}
            maxLength={300}
            required
          />
        ) : (
          <input
            id="survey-content-text"
            className="input mt-1"
            name="label"
            defaultValue={answer?.label ?? ""}
            maxLength={120}
            required
          />
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="survey-sort-order" className="label">
            Urutan
          </label>
          <input
            id="survey-sort-order"
            className="input mt-1 tabular-nums"
            name="sort_order"
            type="number"
            min={0}
            max={9999}
            step={1}
            defaultValue={
              isQuestion
                ? (question?.sort_order ?? 0)
                : (answer?.sort_order ?? 0)
            }
          />
        </div>
        <div>
          <div className="label">Status</div>
          <label className="mt-1 flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-slate-50/90 px-3 text-sm dark:bg-slate-800/45">
            <input
              type="checkbox"
              name="is_active"
              defaultChecked={active}
              className="h-4 w-4 accent-red-700"
            />
            Aktif
          </label>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button className="btn-primary min-w-28" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
});

const QuestionAnswersForm = memo(function QuestionAnswersForm({
  question,
  answers,
  links,
  pending,
  onSubmit,
  onCancel,
}: {
  question: Question;
  answers: Answer[];
  links: QuestionAnswer[];
  pending: boolean;
  onSubmit: (form: HTMLFormElement) => void;
  onCancel: () => void;
}) {
  const linksByAnswer = useMemo(
    () => new Map(links.map((link) => [link.answer_id, link])),
    [links],
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e.currentTarget);
      }}
    >
      <div className="rounded-xl bg-slate-50/90 p-3 text-sm dark:bg-slate-800/45">
        <div
          className="text-xs font-semibold uppercase"
          style={{ color: "var(--muted)" }}
        >
          Pertanyaan
        </div>
        <div className="mt-0.5 font-semibold">{question.question_text}</div>
      </div>

      <div className="space-y-2">
        {answers.map((answer) => {
          const link = linksByAnswer.get(answer.id);
          const checkId = `map-ans-${question.id}-${answer.id}`;
          const orderId = `map-ord-${question.id}-${answer.id}`;
          return (
            <div
              key={answer.id}
              className="grid gap-2 rounded-xl bg-slate-50/90 p-3 transition-colors hover:bg-slate-100/90 dark:bg-slate-800/45 dark:hover:bg-slate-800/75 sm:grid-cols-[minmax(0,1fr)_7rem] sm:items-center"
            >
              <label
                htmlFor={checkId}
                className="flex min-w-0 cursor-pointer items-start gap-2.5"
              >
                <input
                  id={checkId}
                  type="checkbox"
                  name="answer_id"
                  value={answer.id}
                  defaultChecked={!!link}
                  className="mt-1 h-4 w-4 shrink-0 accent-red-700"
                />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {answer.label}
                  </span>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {answer.is_active
                      ? "Jawaban aktif"
                      : "Jawaban global nonaktif"}
                  </span>
                </span>
              </label>
              <div>
                <label
                  htmlFor={orderId}
                  className="mb-1 block text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  Urutan
                </label>
                <input
                  id={orderId}
                  className="input tabular-nums"
                  name={`sort_order_${answer.id}`}
                  type="number"
                  min={0}
                  max={9999}
                  step={1}
                  defaultValue={link?.sort_order ?? answer.sort_order}
                />
              </div>
            </div>
          );
        })}
        {!answers.length && (
          <EmptyState
            embedded
            title="Belum ada template jawaban"
            description="Buat jawaban global terlebih dahulu."
          />
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button className="btn-primary min-w-32" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan Relasi"}
        </button>
      </div>
    </form>
  );
});
