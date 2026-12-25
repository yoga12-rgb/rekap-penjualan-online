"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import {
  MobileDateSummary,
  MobileFilterToggle,
} from "@/components/ui/MobileFilterToggle";
import { toast } from "@/components/Toast";
import {
  isoToWIBDisplay,
  isoToWIBLocalInput,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  createTikTokContentLog,
  deleteTikTokContentLog,
  updateTikTokContentLog,
} from "./actions";
import {
  getTikTokAccountHref,
  hasActiveTikTokFilter,
  type TikTokAccount,
  type TikTokContentLog,
  type TikTokDatePreset,
  type TikTokEditor,
  type TikTokFilter,
} from "./tiktokData";

type Option = { id: string; name: string };
const INITIAL_VISIBLE_LOGS = 50;

function PresetButton({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        "btn-outline px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors",
        active &&
          "border-red-700 bg-red-700 text-white hover:bg-red-800 dark:border-red-500 dark:bg-red-600 dark:text-white dark:hover:bg-red-700",
      )}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TikTokLogsTab({
  role,
  myOutletId,
  outlets,
  accounts,
  editors,
  logs,
  loadError,
  filter,
  draftFilter,
  filterPending,
  onDraftChange,
  onApplyFilter,
  onResetFilter,
  onSelectPreset,
  isPresetActive,
  onReload,
  onGoToManage,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  logs: TikTokContentLog[];
  loadError: string | null;
  filter: TikTokFilter;
  draftFilter: TikTokFilter;
  filterPending: boolean;
  onDraftChange: (key: "from" | "to" | "outlet", value: string) => void;
  onApplyFilter: () => void;
  onResetFilter: () => void;
  onSelectPreset: (preset: TikTokDatePreset) => void;
  isPresetActive: (preset: TikTokDatePreset) => boolean;
  onReload: () => void;
  onGoToManage: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const [submitPending, startSubmit] = useTransition();
  const [editPending, startEdit] = useTransition();
  const [deletePending, startDelete] = useTransition();

  // Form input cepat
  const [formOutletId, setFormOutletId] = useState<string>(() =>
    role === "kasir"
      ? myOutletId ?? ""
      : filter.outlet || outlets[0]?.id || "",
  );
  const [accountId, setAccountId] = useState<string>("");
  const [editorId, setEditorId] = useState<string>("");
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [uploadedAt, setUploadedAt] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [note, setNote] = useState<string>("");

  // Filter riwayat client-side
  const [accountFilter, setAccountFilter] = useState<string>("");
  const [editorFilter, setEditorFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_LOGS);

  // Modal edit & konfirmasi hapus
  const [editingLog, setEditingLog] = useState<TikTokContentLog | null>(null);
  const [deletingLog, setDeletingLog] = useState<TikTokContentLog | null>(null);

  useEffect(() => {
    setUploadedAt(isoToWIBLocalInput(new Date().toISOString()));
  }, []);

  useEffect(() => {
    if (role === "kasir") {
      setFormOutletId(myOutletId ?? "");
    } else if (filter.outlet) {
      setFormOutletId(filter.outlet);
    }
  }, [filter.outlet, myOutletId, role]);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_LOGS);
  }, [
    filter.from,
    filter.to,
    filter.outlet,
    accountFilter,
    editorFilter,
    searchQuery,
  ]);

  const activeFormAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) => acc.is_active && (!formOutletId || acc.outlet_id === formOutletId),
      ),
    [accounts, formOutletId],
  );

  const activeFormEditors = useMemo(
    () =>
      editors.filter(
        (ed) => ed.is_active && (!formOutletId || ed.outlet_id === formOutletId),
      ),
    [editors, formOutletId],
  );

  useEffect(() => {
    if (
      accountId &&
      !activeFormAccounts.some((acc) => acc.id === accountId)
    ) {
      setAccountId("");
    } else if (!accountId && activeFormAccounts.length === 1) {
      setAccountId(activeFormAccounts[0].id);
    }
  }, [accountId, activeFormAccounts]);

  useEffect(() => {
    if (editorId && !activeFormEditors.some((ed) => ed.id === editorId)) {
      setEditorId("");
    } else if (!editorId && activeFormEditors.length === 1) {
      setEditorId(activeFormEditors[0].id);
    }
  }, [editorId, activeFormEditors]);

  const filterAccountOptions = useMemo(
    () =>
      accounts.filter(
        (acc) => !draftFilter.outlet || acc.outlet_id === draftFilter.outlet,
      ),
    [accounts, draftFilter.outlet],
  );

  const filterEditorOptions = useMemo(
    () =>
      editors.filter(
        (ed) => !draftFilter.outlet || ed.outlet_id === draftFilter.outlet,
      ),
    [editors, draftFilter.outlet],
  );

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (accountFilter && log.tiktok_account_id !== accountFilter) return false;
      if (editorFilter && log.editor_id !== editorFilter) return false;
      if (q) {
        const hay = [
          log.video_url,
          log.title ?? "",
          log.note ?? "",
          log.tiktok_accounts?.username ?? "",
          log.tiktok_editors?.name ?? "",
          log.outlets?.name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, accountFilter, editorFilter, searchQuery]);

  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleCount),
    [filteredLogs, visibleCount],
  );

  const myOutletName =
    outlets.find((o) => o.id === myOutletId)?.name ?? "Outlet Kasir";

  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet;
  const showReset = hasActiveTikTokFilter(filter) || hasDraftChanges;

  function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    startSubmit(async () => {
      const res = await createTikTokContentLog(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Catatan upload TikTok tersimpan", "success");
      setVideoUrl("");
      setTitle("");
      setNote("");
      setUploadedAt(isoToWIBLocalInput(new Date().toISOString()));
      router.refresh();
    });
  }

  function handleEditSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingLog) return;
    const fd = new FormData(e.currentTarget);
    startEdit(async () => {
      const res = await updateTikTokContentLog(editingLog.id, fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Catatan upload diperbarui", "success");
      setEditingLog(null);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingLog) return;
    startDelete(async () => {
      const res = await deleteTikTokContentLog(deletingLog.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast("Catatan upload dihapus", "success");
      setDeletingLog(null);
      router.refresh();
    });
  }

  const missingAccountsOrEditors =
    Boolean(formOutletId) &&
    (activeFormAccounts.length === 0 || activeFormEditors.length === 0);

  return (
    <div className="space-y-4">
      {/* Form Input Upload Cepat */}
      <form
        onSubmit={handleCreateSubmit}
        className="card p-3 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Plus size={17} />
              Catat Upload Konten TikTok
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
              Isi setelah selesai upload video ke TikTok untuk memperbarui
              status keaktifan outlet &amp; editor.
            </p>
          </div>
          {role === "kasir" && (
            <span className="badge font-semibold">{myOutletName}</span>
          )}
        </div>

        {role === "kasir" && !myOutletId && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            Akun kasir Anda belum terhubung ke outlet mana pun. Hubungi Super
            Admin untuk mengatur outlet.
          </div>
        )}

        {missingAccountsOrEditors && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs sm:text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>
                {activeFormAccounts.length === 0 &&
                activeFormEditors.length === 0
                  ? "Outlet ini belum punya akun TikTok maupun daftar anggota tim aktif."
                  : activeFormAccounts.length === 0
                    ? "Outlet ini belum memiliki akun TikTok aktif."
                    : "Outlet ini belum memiliki daftar anggota tim / editor aktif."}
              </span>
            </div>
            <button
              type="button"
              className="btn-outline h-8 px-2.5 text-xs"
              onClick={onGoToManage}
            >
              Atur di Akun &amp; Tim
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {role === "super_admin" && (
            <div>
              <label className="label" htmlFor={`${baseId}-outlet`}>
                Outlet
              </label>
              <select
                id={`${baseId}-outlet`}
                name="outlet_id"
                className="input"
                value={formOutletId}
                onChange={(e) => setFormOutletId(e.target.value)}
                required
              >
                <option value="">-- pilih outlet --</option>
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="label" htmlFor={`${baseId}-account`}>
              Akun TikTok
            </label>
            <select
              id={`${baseId}-account`}
              name="tiktok_account_id"
              className="input"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              disabled={!formOutletId || activeFormAccounts.length === 0}
              required
            >
              <option value="">-- pilih akun TikTok --</option>
              {activeFormAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  @{acc.username}
                  {acc.display_name ? ` (${acc.display_name})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor={`${baseId}-editor`}>
              Siapa yang Edit
            </label>
            <select
              id={`${baseId}-editor`}
              name="editor_id"
              className="input"
              value={editorId}
              onChange={(e) => setEditorId(e.target.value)}
              disabled={!formOutletId || activeFormEditors.length === 0}
              required
            >
              <option value="">-- pilih editor --</option>
              {activeFormEditors.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="label" htmlFor={`${baseId}-url`}>
              Link Video TikTok
            </label>
            <input
              id={`${baseId}-url`}
              name="video_url"
              type="url"
              className="input"
              placeholder="https://www.tiktok.com/@akun/video/... atau https://vt.tiktok.com/..."
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="label" htmlFor={`${baseId}-uploaded-at`}>
                Tanggal &amp; Jam Upload (WIB)
              </label>
              <button
                type="button"
                className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
                onClick={() =>
                  setUploadedAt(isoToWIBLocalInput(new Date().toISOString()))
                }
              >
                Sekarang
              </button>
            </div>
            <input
              id={`${baseId}-uploaded-at`}
              name="uploaded_at"
              type="datetime-local"
              className="input"
              value={uploadedAt}
              onChange={(e) => setUploadedAt(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor={`${baseId}-title`}>
              Judul / Topik Konten (opsional)
            </label>
            <input
              id={`${baseId}-title`}
              name="title"
              type="text"
              maxLength={150}
              className="input"
              placeholder="Contoh: Promo akhir pekan, Review menu"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor={`${baseId}-note`}>
              Catatan (opsional)
            </label>
            <input
              id={`${baseId}-note`}
              name="note"
              type="text"
              maxLength={300}
              className="input"
              placeholder="Catatan tambahan jika ada"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={
              submitPending ||
              !formOutletId ||
              activeFormAccounts.length === 0 ||
              activeFormEditors.length === 0
            }
          >
            {submitPending ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              "Simpan Catatan Upload"
            )}
          </button>
        </div>
      </form>

      {/* Filter Periode & Riwayat */}
      <div className="card p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MobileFilterToggle
            open={mobileFilterOpen}
            onToggle={() => setMobileFilterOpen((o) => !o)}
            activeCount={[
              Boolean(filter.outlet),
              Boolean(accountFilter),
              Boolean(editorFilter),
              Boolean(searchQuery.trim()),
            ].filter(Boolean).length}
            desktopTitle="Filter Riwayat Upload"
            loading={filterPending}
          />
          <div
            className={cn(
              "flex flex-wrap gap-2",
              !mobileFilterOpen && !hasDraftChanges && "hidden sm:flex",
            )}
          >
            {showReset && (
              <button
                type="button"
                className="btn-ghost h-9 px-3 text-xs sm:text-sm"
                onClick={onResetFilter}
              >
                <X size={14} />
                Reset
              </button>
            )}
            <button
              type="button"
              className="btn-primary h-9 px-3 text-xs sm:text-sm"
              onClick={() => {
                onApplyFilter();
                setMobileFilterOpen(false);
              }}
              disabled={!hasDraftChanges || filterPending}
            >
              Terapkan Filter
            </button>
          </div>
        </div>

        <MobileDateSummary
          open={mobileFilterOpen}
          from={filter.from}
          to={filter.to}
        />

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <PresetButton
            active={isPresetActive("today")}
            onClick={() => onSelectPreset("today")}
          >
            Hari ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("7d")}
            onClick={() => onSelectPreset("7d")}
          >
            7H
          </PresetButton>
          <PresetButton
            active={isPresetActive("30d")}
            onClick={() => onSelectPreset("30d")}
          >
            30H
          </PresetButton>
          <PresetButton
            active={isPresetActive("month")}
            onClick={() => onSelectPreset("month")}
          >
            Bulan ini
          </PresetButton>
          <PresetButton
            active={isPresetActive("lastMonth")}
            onClick={() => onSelectPreset("lastMonth")}
          >
            Bulan lalu
          </PresetButton>
        </div>

        <div className={cn("space-y-2.5", !mobileFilterOpen && "hidden sm:block")}>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <DateRangePicker
              from={draftFilter.from}
              to={draftFilter.to}
              onFromChange={(val) => onDraftChange("from", val)}
              onToChange={(val) => onDraftChange("to", val)}
            />
            {role === "super_admin" && (
              <div>
                <label className="label" htmlFor={`${baseId}-filter-outlet`}>
                  Outlet
                </label>
                <select
                  id={`${baseId}-filter-outlet`}
                  className="input"
                  value={draftFilter.outlet}
                  onChange={(e) => onDraftChange("outlet", e.target.value)}
                >
                  <option value="">Semua outlet</option>
                  {outlets.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div
            className="grid grid-cols-1 gap-2.5 pt-2 border-t sm:grid-cols-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div>
              <label className="label" htmlFor={`${baseId}-filter-account`}>
                Saring Akun TikTok
              </label>
              <select
                id={`${baseId}-filter-account`}
                className="input"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
              >
                <option value="">Semua akun</option>
                {filterAccountOptions.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    @{acc.username}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${baseId}-filter-editor`}>
                Saring Editor
              </label>
              <select
                id={`${baseId}-filter-editor`}
                className="input"
                value={editorFilter}
                onChange={(e) => setEditorFilter(e.target.value)}
              >
                <option value="">Semua editor</option>
                {filterEditorOptions.map((ed) => (
                  <option key={ed.id} value={ed.id}>
                    {ed.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${baseId}-search`}>
                Cari Judul / Link
              </label>
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--muted)" }}
                />
                <input
                  id={`${baseId}-search`}
                  type="search"
                  className="input pl-9"
                  placeholder="Cari judul, editor, link..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {loadError && (
        <ErrorState
          title="Riwayat upload gagal dimuat"
          message={loadError}
          onRetry={onReload}
          retryText="Muat ulang"
        />
      )}

      {!loadError && (
        <div className="card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Riwayat Upload Konten</h2>
            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              Menampilkan {visibleLogs.length} dari {filteredLogs.length} catatan
            </span>
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              title="Belum ada catatan upload"
              description="Catat upload konten TikTok menggunakan form di atas atau ubah rentang filter."
            />
          ) : (
            <>
              {/* Mobile cards */}
              <div className="space-y-2.5 sm:hidden">
                {visibleLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border p-3 space-y-2"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs" style={{ color: "var(--muted)" }}>
                          {isoToWIBDisplay(log.uploaded_at)}
                        </div>
                        <div className="font-bold text-sm truncate">
                          {log.tiktok_accounts?.username ? (
                            <a
                              href={getTikTokAccountHref(
                                log.tiktok_accounts.username,
                                log.tiktok_accounts.account_url,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 hover:underline"
                            >
                              @{log.tiktok_accounts.username}
                              <ExternalLink size={12} className="shrink-0" />
                            </a>
                          ) : (
                            "@-"
                          )}
                        </div>
                        <div className="text-xs flex flex-wrap items-center gap-1.5">
                          <span className="badge">
                            Editor: {log.tiktok_editors?.name ?? "-"}
                          </span>
                          {role === "super_admin" && log.outlets?.name && (
                            <span className="badge">{log.outlets.name}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          className="btn-ghost p-2"
                          aria-label="Edit catatan"
                          onClick={() => setEditingLog(log)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost p-2 text-red-600 dark:text-red-400"
                          aria-label="Hapus catatan"
                          onClick={() => setDeletingLog(log)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    {(log.title || log.note) && (
                      <div className="text-xs space-y-0.5">
                        {log.title && <div className="font-medium">{log.title}</div>}
                        {log.note && (
                          <div style={{ color: "var(--muted)" }}>{log.note}</div>
                        )}
                      </div>
                    )}

                    <a
                      href={log.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline dark:text-red-400 break-all"
                    >
                      Buka Video TikTok
                      <ExternalLink size={12} />
                    </a>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div
                className="hidden sm:block overflow-auto rounded-md border"
                style={{ borderColor: "var(--border)" }}
              >
                <table className="table">
                  <thead>
                    <tr>
                      <th>Waktu Upload</th>
                      {role === "super_admin" && <th>Outlet</th>}
                      <th>Akun TikTok</th>
                      <th>Editor</th>
                      <th>Judul / Catatan</th>
                      <th>Link Video</th>
                      <th className="w-24 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap">
                          {isoToWIBDisplay(log.uploaded_at)}
                        </td>
                        {role === "super_admin" && (
                          <td>{log.outlets?.name ?? "-"}</td>
                        )}
                        <td>
                          <div className="font-semibold">
                            {log.tiktok_accounts?.username ? (
                              <a
                                href={getTikTokAccountHref(
                                  log.tiktok_accounts.username,
                                  log.tiktok_accounts.account_url,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 hover:underline"
                              >
                                @{log.tiktok_accounts.username}
                                <ExternalLink size={12} />
                              </a>
                            ) : (
                              "@-"
                            )}
                          </div>
                          {log.tiktok_accounts?.display_name && (
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {log.tiktok_accounts.display_name}
                            </div>
                          )}
                        </td>
                        <td className="font-medium">
                          {log.tiktok_editors?.name ?? "-"}
                        </td>
                        <td>
                          {log.title && (
                            <div className="font-medium">{log.title}</div>
                          )}
                          {log.note && (
                            <div
                              className="text-xs"
                              style={{ color: "var(--muted)" }}
                            >
                              {log.note}
                            </div>
                          )}
                          {!log.title && !log.note && (
                            <span style={{ color: "var(--muted)" }}>-</span>
                          )}
                        </td>
                        <td>
                          <a
                            href={log.video_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-red-700 hover:underline dark:text-red-400"
                          >
                            Buka Video
                            <ExternalLink size={13} />
                          </a>
                        </td>
                        <td className="text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1"
                              title="Edit catatan"
                              aria-label="Edit catatan"
                              onClick={() => setEditingLog(log)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1 text-red-600 dark:text-red-400"
                              title="Hapus catatan"
                              aria-label="Hapus catatan"
                              onClick={() => setDeletingLog(log)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredLogs.length > visibleLogs.length && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    className="btn-outline text-xs sm:text-sm"
                    onClick={() =>
                      setVisibleCount((prev) => prev + INITIAL_VISIBLE_LOGS)
                    }
                  >
                    Muat {Math.min(50, filteredLogs.length - visibleLogs.length)}{" "}
                    catatan lagi
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal Edit Log */}
      <Modal
        open={Boolean(editingLog)}
        onClose={() => !editPending && setEditingLog(null)}
        title="Edit Catatan Upload TikTok"
        size="lg"
      >
        {editingLog && (
          <EditLogForm
            key={editingLog.id}
            role={role}
            log={editingLog}
            outlets={outlets}
            accounts={accounts}
            editors={editors}
            busy={editPending}
            onSubmit={handleEditSubmit}
            onCancel={() => setEditingLog(null)}
          />
        )}
      </Modal>

      {/* Konfirmasi Hapus Log */}
      <ConfirmDialog
        open={Boolean(deletingLog)}
        onClose={() => setDeletingLog(null)}
        onConfirm={handleConfirmDelete}
        title="Hapus Catatan Upload"
        busy={deletePending}
        message={
          deletingLog && (
            <div className="space-y-1">
              <div className="font-semibold">
                Catatan upload @{deletingLog.tiktok_accounts?.username ?? "-"}{" "}
                oleh {deletingLog.tiktok_editors?.name ?? "-"} akan dihapus.
              </div>
              <div className="text-xs opacity-90">
                Link video akan dapat diinput ulang setelah catatan ini
                dihapus.
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function EditLogForm({
  role,
  log,
  outlets,
  accounts,
  editors,
  busy,
  onSubmit,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  log: TikTokContentLog;
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  busy: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const editId = useId();
  const [outletId, setOutletId] = useState(log.outlet_id);
  const [accountId, setAccountId] = useState(log.tiktok_account_id);
  const [editorId, setEditorId] = useState(log.editor_id);
  const [videoUrl, setVideoUrl] = useState(log.video_url);
  const [uploadedAt, setUploadedAt] = useState(() =>
    isoToWIBLocalInput(log.uploaded_at),
  );
  const [title, setTitle] = useState(log.title ?? "");
  const [note, setNote] = useState(log.note ?? "");

  const availableAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) =>
          acc.outlet_id === outletId &&
          (acc.is_active || acc.id === log.tiktok_account_id),
      ),
    [accounts, log.tiktok_account_id, outletId],
  );

  const availableEditors = useMemo(
    () =>
      editors.filter(
        (ed) =>
          ed.outlet_id === outletId &&
          (ed.is_active || ed.id === log.editor_id),
      ),
    [editors, log.editor_id, outletId],
  );

  function handleOutletChange(nextOutletId: string) {
    setOutletId(nextOutletId);
    const nextAcc = accounts.find(
      (acc) => acc.outlet_id === nextOutletId && acc.is_active,
    );
    const nextEd = editors.find(
      (ed) => ed.outlet_id === nextOutletId && ed.is_active,
    );
    setAccountId(nextAcc?.id ?? "");
    setEditorId(nextEd?.id ?? "");
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {role === "super_admin" && (
        <div>
          <label className="label" htmlFor={`${editId}-outlet`}>
            Outlet
          </label>
          <select
            id={`${editId}-outlet`}
            name="outlet_id"
            className="input"
            value={outletId}
            onChange={(e) => handleOutletChange(e.target.value)}
            required
          >
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${editId}-account`}>
            Akun TikTok
          </label>
          <select
            id={`${editId}-account`}
            name="tiktok_account_id"
            className="input"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          >
            <option value="">-- pilih akun --</option>
            {availableAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                @{acc.username}
                {!acc.is_active ? " (Nonaktif)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor={`${editId}-editor`}>
            Siapa yang Edit
          </label>
          <select
            id={`${editId}-editor`}
            name="editor_id"
            className="input"
            value={editorId}
            onChange={(e) => setEditorId(e.target.value)}
            required
          >
            <option value="">-- pilih editor --</option>
            {availableEditors.map((ed) => (
              <option key={ed.id} value={ed.id}>
                {ed.name}
                {!ed.is_active ? " (Nonaktif)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-url`}>
          Link Video TikTok
        </label>
        <input
          id={`${editId}-url`}
          name="video_url"
          type="url"
          className="input"
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
          required
        />
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-uploaded-at`}>
          Tanggal &amp; Jam Upload (WIB)
        </label>
        <input
          id={`${editId}-uploaded-at`}
          name="uploaded_at"
          type="datetime-local"
          className="input"
          value={uploadedAt}
          onChange={(e) => setUploadedAt(e.target.value)}
          required
        />
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-title`}>
          Judul / Topik Konten (opsional)
        </label>
        <input
          id={`${editId}-title`}
          name="title"
          type="text"
          maxLength={150}
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor={`${editId}-note`}>
          Catatan (opsional)
        </label>
        <input
          id={`${editId}-note`}
          name="note"
          type="text"
          maxLength={300}
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={busy}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </div>
    </form>
  );
}
