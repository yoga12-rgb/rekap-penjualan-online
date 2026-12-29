"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import {
  createTikTokAccount,
  createTikTokEditor,
  deleteTikTokAccount,
  deleteTikTokEditor,
  importEditorsFromProfiles,
  toggleTikTokAccountActive,
  toggleTikTokEditorActive,
  updateTikTokAccount,
  updateTikTokEditor,
} from "./actions";
import {
  extractTikTokUsernameFromUrl,
  filterTikTokAccounts,
  filterTikTokEditors,
  formatTikTokAccountLinkLabel,
  getTikTokAccountHref,
  type TikTokAccount,
  type TikTokActiveStatusFilter,
  type TikTokEditor,
  type TikTokManageSubTab,
} from "./tiktokData";

type Option = { id: string; name: string };

const MANAGE_SUB_TAB_ORDER: readonly TikTokManageSubTab[] = [
  "accounts",
  "editors",
];

function ActiveStatusDot({ active }: { active: boolean }) {
  if (active) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
          aria-hidden
        />
        Aktif
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
      style={{ color: "var(--muted)" }}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500"
        aria-hidden
      />
      Nonaktif
    </span>
  );
}

function StatusFilterPill({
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
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        active
          ? "border-brand bg-brand text-white hover:bg-brand/90"
          : "border-[color:var(--border)] bg-transparent text-[color:var(--fg)] hover:bg-[color:var(--hover)]",
      )}
    >
      {children}
    </button>
  );
}

function ManageSubTabBar({
  baseId,
  activeTab,
  accountCount,
  editorCount,
  onChange,
}: {
  baseId: string;
  activeTab: TikTokManageSubTab;
  accountCount: number;
  editorCount: number;
  onChange: (next: TikTokManageSubTab) => void;
}) {
  const tabRefs = useRef<
    Partial<Record<TikTokManageSubTab, HTMLButtonElement | null>>
  >({});

  const items: Array<{
    key: TikTokManageSubTab;
    label: string;
    icon: typeof Video;
    count: number;
  }> = [
    { key: "accounts", label: "Akun TikTok", icon: Video, count: accountCount },
    {
      key: "editors",
      label: "Anggota Tim / Editor",
      icon: Users,
      count: editorCount,
    },
  ];

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % MANAGE_SUB_TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + MANAGE_SUB_TAB_ORDER.length) %
        MANAGE_SUB_TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MANAGE_SUB_TAB_ORDER.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const targetKey = MANAGE_SUB_TAB_ORDER[nextIndex];
    onChange(targetKey);
    tabRefs.current[targetKey]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Bagian Akun dan Tim TikTok"
      className="flex items-center gap-1 overflow-x-auto border-b px-2 pt-1.5 sm:px-4"
      style={{ borderColor: "var(--border)" }}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              tabRefs.current[item.key] = el;
            }}
            id={`${baseId}-tab-${item.key}`}
            type="button"
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            aria-controls={`${baseId}-panel-${item.key}`}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60",
              active
                ? "border-brand text-slate-950 dark:border-red-400 dark:text-white"
                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            <Icon size={15} className="shrink-0" aria-hidden />
            <span>{item.label}</span>
            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {item.count.toLocaleString("id-ID")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ManageFilterToolbar({
  role,
  outlets,
  outletFilter,
  onOutletFilterChange,
  searchQuery,
  onSearchQueryChange,
  searchPlaceholder,
  statusFilter,
  onStatusFilterChange,
  totalCount,
  activeCount,
  inactiveCount,
}: {
  role: "super_admin" | "kasir";
  outlets: Option[];
  outletFilter: string;
  onOutletFilterChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  searchPlaceholder: string;
  statusFilter: TikTokActiveStatusFilter;
  onStatusFilterChange: (value: TikTokActiveStatusFilter) => void;
  totalCount: number;
  activeCount: number;
  inactiveCount: number;
}) {
  const searchId = useId();
  const outletFilterId = useId();

  return (
    <div className="rounded-xl bg-slate-50/90 p-2.5 sm:p-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between dark:bg-slate-800/45">
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center min-w-0">
        <div className="relative flex-1 min-w-0">
          <label className="sr-only" htmlFor={searchId}>
            {searchPlaceholder}
          </label>
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
            aria-hidden
          />
          <input
            id={searchId}
            type="search"
            className={cn("input pl-9 h-9", searchQuery && "pr-9")}
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => onSearchQueryChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-400 dark:hover:text-white"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </div>

        {role === "super_admin" && (
          <div className="min-w-0 sm:w-52">
            <label className="sr-only" htmlFor={outletFilterId}>
              Filter Outlet
            </label>
            <select
              id={outletFilterId}
              className="input h-9"
              value={outletFilter}
              onChange={(e) => onOutletFilterChange(e.target.value)}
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

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <StatusFilterPill
          active={statusFilter === "all"}
          onClick={() => onStatusFilterChange("all")}
        >
          Semua ({totalCount.toLocaleString("id-ID")})
        </StatusFilterPill>
        <StatusFilterPill
          active={statusFilter === "active"}
          onClick={() => onStatusFilterChange("active")}
        >
          Aktif ({activeCount.toLocaleString("id-ID")})
        </StatusFilterPill>
        <StatusFilterPill
          active={statusFilter === "inactive"}
          onClick={() => onStatusFilterChange("inactive")}
        >
          Nonaktif ({inactiveCount.toLocaleString("id-ID")})
        </StatusFilterPill>
      </div>
    </div>
  );
}

function AccountsPanel({
  role,
  myOutletId,
  scopedCount,
  accounts,
  pending,
  hasActiveFilters,
  onResetFilters,
  onCreate,
  onEdit,
  onToggle,
  onDelete,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  scopedCount: number;
  accounts: TikTokAccount[];
  pending: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onEdit: (account: TikTokAccount) => void;
  onToggle: (account: TikTokAccount) => void;
  onDelete: (account: TikTokAccount) => void;
}) {
  if (scopedCount === 0) {
    return (
      <EmptyState
        embedded
        icon={Video}
        title="Belum ada akun TikTok"
        description="Tambahkan minimal satu akun TikTok agar kasir dapat mencatat hasil upload."
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={onCreate}
            disabled={role === "kasir" && !myOutletId}
          >
            <Plus size={15} aria-hidden />
            Tambah Akun TikTok
          </button>
        }
      />
    );
  }

  if (accounts.length === 0) {
    return (
      <EmptyState
        embedded
        icon={Search}
        title="Tidak ada hasil yang cocok"
        description="Ubah kata kunci pencarian atau filter status untuk melihat akun lainnya."
        action={
          hasActiveFilters ? (
            <button
              type="button"
              className="btn-outline"
              onClick={onResetFilters}
            >
              Reset Filter
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {/* Kartu mobile */}
      <div className="space-y-2 sm:hidden">
        {accounts.map((acc) => {
          const accountHref = getTikTokAccountHref(
            acc.username,
            acc.account_url,
          );
          const customLinkLabel = formatTikTokAccountLinkLabel(
            acc.username,
            acc.account_url,
          );
          return (
            <div
              key={acc.id}
              className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <a
                    href={accountHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1 text-sm font-bold text-slate-950 hover:underline dark:text-white"
                  >
                    <span className="truncate">@{acc.username}</span>
                    <ExternalLink size={12} className="shrink-0" aria-hidden />
                  </a>
                  {acc.display_name && (
                    <div
                      className="text-xs truncate"
                      style={{ color: "var(--muted)" }}
                    >
                      {acc.display_name}
                    </div>
                  )}
                  {customLinkLabel && (
                    <a
                      href={accountHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-xs text-red-600 hover:underline dark:text-red-400"
                    >
                      {customLinkLabel}
                    </a>
                  )}
                  {role === "super_admin" && acc.outlets?.name && (
                    <div className="pt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                      Outlet:{" "}
                      <span className="font-medium" style={{ color: "var(--fg)" }}>
                        {acc.outlets.name}
                      </span>
                    </div>
                  )}
                </div>
                <ActiveStatusDot active={acc.is_active} />
              </div>

              <div
                className="flex items-center justify-between gap-2 border-t pt-2"
                style={{ borderColor: "var(--border)" }}
              >
                <button
                  type="button"
                  className="btn-outline h-8 px-2.5 text-xs"
                  onClick={() => onToggle(acc)}
                  disabled={pending}
                >
                  {acc.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="btn-ghost h-8 w-8 p-0"
                    aria-label={`Edit @${acc.username}`}
                    onClick={() => onEdit(acc)}
                  >
                    <Pencil size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                    aria-label={`Hapus @${acc.username}`}
                    onClick={() => onDelete(acc)}
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabel tablet & desktop */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Akun TikTok</th>
              {role === "super_admin" && <th>Outlet</th>}
              <th>Status</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((acc) => {
              const accountHref = getTikTokAccountHref(
                acc.username,
                acc.account_url,
              );
              const customLinkLabel = formatTikTokAccountLinkLabel(
                acc.username,
                acc.account_url,
              );
              return (
                <tr key={acc.id}>
                  <td>
                    <a
                      href={accountHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-slate-950 hover:underline dark:text-white"
                    >
                      @{acc.username}
                      <ExternalLink size={12} aria-hidden />
                    </a>
                    {acc.display_name && (
                      <div
                        className="text-xs"
                        style={{ color: "var(--muted)" }}
                      >
                        {acc.display_name}
                      </div>
                    )}
                    {customLinkLabel && (
                      <a
                        href={accountHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        {customLinkLabel}
                        <ExternalLink size={11} aria-hidden />
                      </a>
                    )}
                  </td>
                  {role === "super_admin" && (
                    <td>{acc.outlets?.name || "-"}</td>
                  )}
                  <td>
                    <ActiveStatusDot active={acc.is_active} />
                  </td>
                  <td className="text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        className="btn-outline h-8 px-2.5 text-xs"
                        onClick={() => onToggle(acc)}
                        disabled={pending}
                      >
                        {acc.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-8 w-8 p-0"
                        aria-label={`Edit @${acc.username}`}
                        onClick={() => onEdit(acc)}
                      >
                        <Pencil size={15} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                        aria-label={`Hapus @${acc.username}`}
                        onClick={() => onDelete(acc)}
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function EditorsPanel({
  role,
  myOutletId,
  scopedCount,
  editors,
  pending,
  hasActiveFilters,
  onResetFilters,
  onCreate,
  onEdit,
  onToggle,
  onDelete,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  scopedCount: number;
  editors: TikTokEditor[];
  pending: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onEdit: (editor: TikTokEditor) => void;
  onToggle: (editor: TikTokEditor) => void;
  onDelete: (editor: TikTokEditor) => void;
}) {
  if (scopedCount === 0) {
    return (
      <EmptyState
        embedded
        icon={Users}
        title="Belum ada anggota tim / editor"
        description="Tambahkan anggota tim kasir atau klik Import dari Akun Kasir agar monitoring 0 konten akurat."
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={onCreate}
            disabled={role === "kasir" && !myOutletId}
          >
            <Plus size={15} aria-hidden />
            Tambah Anggota Tim
          </button>
        }
      />
    );
  }

  if (editors.length === 0) {
    return (
      <EmptyState
        embedded
        icon={Search}
        title="Tidak ada hasil yang cocok"
        description="Ubah kata kunci pencarian atau filter status untuk melihat anggota lainnya."
        action={
          hasActiveFilters ? (
            <button
              type="button"
              className="btn-outline"
              onClick={onResetFilters}
            >
              Reset Filter
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {/* Kartu mobile */}
      <div className="space-y-2 sm:hidden">
        {editors.map((ed) => (
          <div
            key={ed.id}
            className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="font-bold text-sm text-slate-950 dark:text-white truncate">
                  {ed.name}
                </div>
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                  style={{ color: "var(--muted)" }}
                >
                  {role === "super_admin" && ed.outlets?.name && (
                    <span>
                      Outlet:{" "}
                      <span
                        className="font-medium"
                        style={{ color: "var(--fg)" }}
                      >
                        {ed.outlets.name}
                      </span>
                    </span>
                  )}
                  {ed.profile_id && (
                    <span className="badge text-[11px]">
                      Terhubung Akun Login
                    </span>
                  )}
                </div>
              </div>
              <ActiveStatusDot active={ed.is_active} />
            </div>

            <div
              className="flex items-center justify-between gap-2 border-t pt-2"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={() => onToggle(ed)}
                disabled={pending}
              >
                {ed.is_active ? "Nonaktifkan" : "Aktifkan"}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost h-8 w-8 p-0"
                  aria-label={`Edit ${ed.name}`}
                  onClick={() => onEdit(ed)}
                >
                  <Pencil size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                  aria-label={`Hapus ${ed.name}`}
                  onClick={() => onDelete(ed)}
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tabel tablet & desktop */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Nama Anggota</th>
              {role === "super_admin" && <th>Outlet</th>}
              <th>Status</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {editors.map((ed) => (
              <tr key={ed.id}>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {ed.name}
                    </span>
                    {ed.profile_id && (
                      <span className="badge text-[11px]">
                        Terhubung Akun Login
                      </span>
                    )}
                  </div>
                </td>
                {role === "super_admin" && <td>{ed.outlets?.name || "-"}</td>}
                <td>
                  <ActiveStatusDot active={ed.is_active} />
                </td>
                <td className="text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      onClick={() => onToggle(ed)}
                      disabled={pending}
                    >
                      {ed.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0"
                      aria-label={`Edit ${ed.name}`}
                      onClick={() => onEdit(ed)}
                    >
                      <Pencil size={15} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 p-0 text-red-600 dark:text-red-400"
                      aria-label={`Hapus ${ed.name}`}
                      onClick={() => onDelete(ed)}
                    >
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function TikTokManageTab({
  role,
  myOutletId,
  outlets,
  accounts,
  editors,
  loadError,
  initialOutletFilter,
  onReload,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  accounts: TikTokAccount[];
  editors: TikTokEditor[];
  loadError: string | null;
  initialOutletFilter: string;
  onReload: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const [activeSubTab, setActiveSubTab] =
    useState<TikTokManageSubTab>("accounts");
  const [outletFilter, setOutletFilter] = useState(
    role === "super_admin" ? initialOutletFilter : "",
  );
  const [accountQuery, setAccountQuery] = useState("");
  const [accountStatus, setAccountStatus] =
    useState<TikTokActiveStatusFilter>("all");
  const [editorQuery, setEditorQuery] = useState("");
  const [editorStatus, setEditorStatus] =
    useState<TikTokActiveStatusFilter>("all");

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TikTokAccount | null>(
    null,
  );
  const [deletingAccount, setDeletingAccount] = useState<TikTokAccount | null>(
    null,
  );

  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editingEditor, setEditingEditor] = useState<TikTokEditor | null>(null);
  const [deletingEditor, setDeletingEditor] = useState<TikTokEditor | null>(
    null,
  );

  const [pending, startTransition] = useTransition();
  const [importPending, startImport] = useTransition();

  const scopedAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) => !outletFilter || acc.outlet_id === outletFilter,
      ),
    [accounts, outletFilter],
  );
  const scopedEditors = useMemo(
    () =>
      editors.filter((ed) => !outletFilter || ed.outlet_id === outletFilter),
    [editors, outletFilter],
  );

  const accountActiveCount = useMemo(
    () => scopedAccounts.filter((acc) => acc.is_active).length,
    [scopedAccounts],
  );
  const editorActiveCount = useMemo(
    () => scopedEditors.filter((ed) => ed.is_active).length,
    [scopedEditors],
  );

  const filteredAccounts = useMemo(
    () =>
      filterTikTokAccounts(accounts, {
        outletId: outletFilter,
        status: accountStatus,
        query: accountQuery,
      }),
    [accounts, outletFilter, accountStatus, accountQuery],
  );
  const filteredEditors = useMemo(
    () =>
      filterTikTokEditors(editors, {
        outletId: outletFilter,
        status: editorStatus,
        query: editorQuery,
      }),
    [editors, outletFilter, editorStatus, editorQuery],
  );

  function openCreateAccount() {
    setEditingAccount(null);
    setAccountModalOpen(true);
  }

  function openEditAccount(account: TikTokAccount) {
    setEditingAccount(account);
    setAccountModalOpen(true);
  }

  function openCreateEditor() {
    setEditingEditor(null);
    setEditorModalOpen(true);
  }

  function openEditEditor(editor: TikTokEditor) {
    setEditingEditor(editor);
    setEditorModalOpen(true);
  }

  function handleImportEditors() {
    startImport(async () => {
      const res = await importEditorsFromProfiles(outletFilter || undefined);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      if ((res?.importedCount ?? 0) > 0) {
        toast(
          `Berhasil menambahkan ${res.importedCount} anggota dari Akun Kasir`,
          "success",
        );
        router.refresh();
      } else {
        toast("Semua akun kasir pada cakupan ini sudah terdaftar", "info");
      }
    });
  }

  function handleToggleAccount(account: TikTokAccount) {
    startTransition(async () => {
      const res = await toggleTikTokAccountActive(
        account.id,
        !account.is_active,
      );
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `Akun @${account.username} ${!account.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeleteAccount() {
    if (!deletingAccount) return;
    startTransition(async () => {
      const res = await deleteTikTokAccount(deletingAccount.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`Akun @${deletingAccount.username} dihapus`, "success");
      setDeletingAccount(null);
      router.refresh();
    });
  }

  function handleToggleEditor(editor: TikTokEditor) {
    startTransition(async () => {
      const res = await toggleTikTokEditorActive(editor.id, !editor.is_active);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        `${editor.name} ${!editor.is_active ? "diaktifkan" : "dinonaktifkan"}`,
        "success",
      );
      router.refresh();
    });
  }

  function handleConfirmDeleteEditor() {
    if (!deletingEditor) return;
    startTransition(async () => {
      const res = await deleteTikTokEditor(deletingEditor.id);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(`${deletingEditor.name} dihapus`, "success");
      setDeletingEditor(null);
      router.refresh();
    });
  }

  if (loadError) {
    return (
      <ErrorState
        title="Data akun & tim TikTok gagal dimuat"
        message={loadError}
        onRetry={onReload}
        retryText="Muat ulang"
      />
    );
  }

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <ManageSubTabBar
          baseId={baseId}
          activeTab={activeSubTab}
          accountCount={scopedAccounts.length}
          editorCount={scopedEditors.length}
          onChange={setActiveSubTab}
        />

        <div
          id={`${baseId}-panel-${activeSubTab}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeSubTab}`}
          className="p-3 sm:p-4 space-y-3.5"
        >
          {activeSubTab === "accounts" ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
                    <Video size={17} aria-hidden />
                    Akun TikTok
                  </h2>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: "var(--muted)" }}
                  >
                    Daftar akun TikTok yang dikelola tim kasir per outlet.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-primary h-9 px-3 text-xs sm:text-sm"
                  onClick={openCreateAccount}
                  disabled={role === "kasir" && !myOutletId}
                >
                  <Plus size={15} aria-hidden />
                  Tambah Akun
                </button>
              </div>

              <ManageFilterToolbar
                role={role}
                outlets={outlets}
                outletFilter={outletFilter}
                onOutletFilterChange={setOutletFilter}
                searchQuery={accountQuery}
                onSearchQueryChange={setAccountQuery}
                searchPlaceholder="Cari @username, label, atau outlet..."
                statusFilter={accountStatus}
                onStatusFilterChange={setAccountStatus}
                totalCount={scopedAccounts.length}
                activeCount={accountActiveCount}
                inactiveCount={scopedAccounts.length - accountActiveCount}
              />

              <AccountsPanel
                role={role}
                myOutletId={myOutletId}
                scopedCount={scopedAccounts.length}
                accounts={filteredAccounts}
                pending={pending}
                hasActiveFilters={
                  Boolean(accountQuery.trim()) || accountStatus !== "all"
                }
                onResetFilters={() => {
                  setAccountQuery("");
                  setAccountStatus("all");
                }}
                onCreate={openCreateAccount}
                onEdit={openEditAccount}
                onToggle={handleToggleAccount}
                onDelete={setDeletingAccount}
              />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2 text-slate-950 dark:text-white">
                    <Users size={17} aria-hidden />
                    Anggota Tim / Editor
                  </h2>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: "var(--muted)" }}
                  >
                    Dipakai sebagai pilihan &quot;Siapa yang Edit&quot; dan
                    radar pembuat konten.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn-outline h-9 px-2.5 text-xs"
                    onClick={handleImportEditors}
                    disabled={importPending || (role === "kasir" && !myOutletId)}
                    title="Ambil nama dari Akun Login Kasir yang sudah ada"
                  >
                    <Download size={14} aria-hidden />
                    {importPending ? "Mengimpor..." : "Import dari Akun Kasir"}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-3 text-xs sm:text-sm"
                    onClick={openCreateEditor}
                    disabled={role === "kasir" && !myOutletId}
                  >
                    <Plus size={15} aria-hidden />
                    Tambah Anggota
                  </button>
                </div>
              </div>

              <ManageFilterToolbar
                role={role}
                outlets={outlets}
                outletFilter={outletFilter}
                onOutletFilterChange={setOutletFilter}
                searchQuery={editorQuery}
                onSearchQueryChange={setEditorQuery}
                searchPlaceholder="Cari nama anggota atau outlet..."
                statusFilter={editorStatus}
                onStatusFilterChange={setEditorStatus}
                totalCount={scopedEditors.length}
                activeCount={editorActiveCount}
                inactiveCount={scopedEditors.length - editorActiveCount}
              />

              <EditorsPanel
                role={role}
                myOutletId={myOutletId}
                scopedCount={scopedEditors.length}
                editors={filteredEditors}
                pending={pending}
                hasActiveFilters={
                  Boolean(editorQuery.trim()) || editorStatus !== "all"
                }
                onResetFilters={() => {
                  setEditorQuery("");
                  setEditorStatus("all");
                }}
                onCreate={openCreateEditor}
                onEdit={openEditEditor}
                onToggle={handleToggleEditor}
                onDelete={setDeletingEditor}
              />
            </>
          )}
        </div>
      </section>

      {/* Modal Akun TikTok */}
      <Modal
        open={accountModalOpen}
        onClose={() => !pending && setAccountModalOpen(false)}
        title={editingAccount ? "Edit Akun TikTok" : "Tambah Akun TikTok"}
        size="md"
      >
        <AccountForm
          key={editingAccount?.id ?? "new-account"}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          defaultOutletId={
            editingAccount?.outlet_id ||
            (role === "kasir"
              ? myOutletId ?? ""
              : outletFilter || outlets[0]?.id || "")
          }
          account={editingAccount}
          onDone={() => {
            setAccountModalOpen(false);
            setEditingAccount(null);
            router.refresh();
          }}
          onCancel={() => setAccountModalOpen(false)}
        />
      </Modal>

      {/* Modal Anggota Tim / Editor */}
      <Modal
        open={editorModalOpen}
        onClose={() => !pending && setEditorModalOpen(false)}
        title={
          editingEditor
            ? "Edit Anggota Tim / Editor"
            : "Tambah Anggota Tim / Editor"
        }
        size="md"
      >
        <EditorForm
          key={editingEditor?.id ?? "new-editor"}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          defaultOutletId={
            editingEditor?.outlet_id ||
            (role === "kasir"
              ? myOutletId ?? ""
              : outletFilter || outlets[0]?.id || "")
          }
          editor={editingEditor}
          onDone={() => {
            setEditorModalOpen(false);
            setEditingEditor(null);
            router.refresh();
          }}
          onCancel={() => setEditorModalOpen(false)}
        />
      </Modal>

      {/* Konfirmasi Hapus Akun */}
      <ConfirmDialog
        open={Boolean(deletingAccount)}
        onClose={() => setDeletingAccount(null)}
        onConfirm={handleConfirmDeleteAccount}
        title="Hapus Akun TikTok"
        busy={pending}
        message={
          deletingAccount && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus akun @{deletingAccount.username}?
              </div>
              <div className="text-xs opacity-90">
                Jika akun ini sudah memiliki catatan upload, sistem akan
                menyarankan menonaktifkannya agar riwayat tetap aman.
              </div>
            </div>
          )
        }
      />

      {/* Konfirmasi Hapus Editor */}
      <ConfirmDialog
        open={Boolean(deletingEditor)}
        onClose={() => setDeletingEditor(null)}
        onConfirm={handleConfirmDeleteEditor}
        title="Hapus Anggota Tim / Editor"
        busy={pending}
        message={
          deletingEditor && (
            <div className="space-y-1">
              <div className="font-semibold">
                Hapus {deletingEditor.name} dari daftar tim?
              </div>
              <div className="text-xs opacity-90">
                Jika sudah memiliki riwayat konten, nonaktifkan saja agar data
                laporan tetap tercatat.
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function AccountForm({
  role,
  myOutletId,
  outlets,
  defaultOutletId,
  account,
  onDone,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  defaultOutletId: string;
  account: TikTokAccount | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [username, setUsername] = useState(account?.username ?? "");
  const [accountUrl, setAccountUrl] = useState(account?.account_url ?? "");
  const [displayName, setDisplayName] = useState(account?.display_name ?? "");
  const [isActive, setIsActive] = useState(account ? account.is_active : true);

  function handleAccountUrlChange(value: string) {
    setAccountUrl(value);
    if (!username.trim()) {
      const extracted = extractTikTokUsernameFromUrl(value);
      if (extracted) {
        setUsername(extracted);
      }
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (account) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = account
        ? await updateTikTokAccount(account.id, fd)
        : await createTikTokAccount(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        account ? "Akun TikTok diperbarui" : "Akun TikTok ditambahkan",
        "success",
      );
      onDone();
    });
  }

  const outletLabel =
    outlets.find((o) => o.id === (outletId || myOutletId))?.name ?? "";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {role === "super_admin" ? (
        <div className="min-w-0">
          <label className="label mb-1 block" htmlFor={`${formId}-outlet`}>
            Outlet
          </label>
          <select
            id={`${formId}-outlet`}
            name="outlet_id"
            className="input"
            value={outletId}
            onChange={(e) => setOutletId(e.target.value)}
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
      ) : (
        <div className="text-xs" style={{ color: "var(--muted)" }}>
          Outlet: <strong style={{ color: "var(--fg)" }}>{outletLabel}</strong>
        </div>
      )}

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-username`}>
          Username TikTok
        </label>
        <input
          id={`${formId}-username`}
          name="username"
          type="text"
          className="input"
          placeholder="Contoh: @rajaklana.solo"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Gunakan huruf, angka, titik, atau underscore (awalan @ otomatis
          dirapikan).
        </p>
      </div>

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-account-url`}>
          Link Akun TikTok
        </label>
        <input
          id={`${formId}-account-url`}
          name="account_url"
          type="url"
          className="input"
          placeholder="https://www.tiktok.com/@username atau https://vt.tiktok.com/..."
          value={accountUrl}
          onChange={(e) => handleAccountUrlChange(e.target.value)}
        />
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Opsional: jika dikosongkan otomatis diisi ke{" "}
          <code>https://www.tiktok.com/@username</code>.
        </p>
      </div>

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-display`}>
          Nama / Label Akun (opsional)
        </label>
        <input
          id={`${formId}-display`}
          name="display_name"
          type="text"
          maxLength={80}
          className="input"
          placeholder="Contoh: Akun Utama, Akun Promo Malam"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </div>

      {account && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Akun aktif (dipantau di radar &amp; pilihan input)</span>
        </label>
      )}

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}

function EditorForm({
  role,
  myOutletId,
  outlets,
  defaultOutletId,
  editor,
  onDone,
  onCancel,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  defaultOutletId: string;
  editor: TikTokEditor | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [pending, start] = useTransition();
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [name, setName] = useState(editor?.name ?? "");
  const [isActive, setIsActive] = useState(editor ? editor.is_active : true);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (editor) {
      fd.set("is_active", isActive ? "true" : "false");
    }
    start(async () => {
      const res = editor
        ? await updateTikTokEditor(editor.id, fd)
        : await createTikTokEditor(fd);
      if (res?.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        editor ? "Data anggota tim diperbarui" : "Anggota tim ditambahkan",
        "success",
      );
      onDone();
    });
  }

  const outletLabel =
    outlets.find((o) => o.id === (outletId || myOutletId))?.name ?? "";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {role === "super_admin" ? (
        <div className="min-w-0">
          <label className="label mb-1 block" htmlFor={`${formId}-outlet`}>
            Outlet
          </label>
          <select
            id={`${formId}-outlet`}
            name="outlet_id"
            className="input"
            value={outletId}
            onChange={(e) => setOutletId(e.target.value)}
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
      ) : (
        <div className="text-xs" style={{ color: "var(--muted)" }}>
          Outlet: <strong style={{ color: "var(--fg)" }}>{outletLabel}</strong>
        </div>
      )}

      <div>
        <label className="label mb-1 block" htmlFor={`${formId}-name`}>
          Nama Anggota Tim / Editor
        </label>
        <input
          id={`${formId}-name`}
          name="name"
          type="text"
          minLength={2}
          maxLength={80}
          className="input"
          placeholder="Contoh: Rina, Bagus"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      {editor && (
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Anggota aktif (dipantau di watchlist 0 konten)</span>
        </label>
      )}

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button
          type="button"
          className="btn-outline"
          onClick={onCancel}
          disabled={pending}
        >
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
      </div>
    </form>
  );
}
