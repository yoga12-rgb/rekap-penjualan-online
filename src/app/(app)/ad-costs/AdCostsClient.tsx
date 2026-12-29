"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { BackToTop } from "@/components/ui/BackToTop";
import { toast } from "@/components/Toast";
import { formatIDR } from "@/lib/utils";
import {
  todayWIBKey,
  daysAgoWIBKey,
  formatDateKeyID,
} from "@/lib/date";

const INITIAL_VISIBLE_ROWS = 50;
import { MerchantBadge } from "@/components/MerchantBadge";
import {
  AlertCircle,
  Megaphone,
  Plus,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { deleteAdCost, updateAdCost, upsertAdCost } from "./actions";
import { CampaignFormModal, CampaignsTab } from "./CampaignsTab";
import { CampaignsSkeleton } from "./CampaignsSkeleton";
import {
  type AdCostsTab,
  type CampaignEntryType,
  type CampaignPrefill,
  type MerchantCampaign,
} from "./campaignData";
import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";
import { cn } from "@/lib/utils";
import { Combobox } from "@/components/ui/Combobox";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FilterBar, type ActiveFilterChip } from "@/components/ui/FilterBar";
import {
  STANDARD_DATE_PRESETS,
  getDatePresetRange,
  isDatePresetActive,
  isDateRangeInvalid,
  type StandardDatePresetKey,
} from "@/lib/filterPresets";
import {
  clearScopedFilterParams,
  copyPersistentUrlParams,
  queryString,
  setScopedFilterParams,
} from "@/lib/urlParams";

type Option = { id: string; name: string };
type Merchant = Option & { color?: string | null };
type Row = {
  id: string;
  cost_date: string;
  outlet_id: string;
  food_merchant_id: string;
  amount: number;
  note: string | null;
  created_at: string;
  outlets: { name: string } | null;
  food_merchants: { name: string; color: string | null } | null;
};
type DatePreset = StandardDatePresetKey;
type AdCostsFilter = {
  from: string;
  to: string;
  outlet: string;
  merchant: string;
  rangeWasReversed?: boolean;
};
type AdCostsFilterKey = "from" | "to" | "outlet" | "merchant";

function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

function formatNumberInput(value: string | number) {
  const digits = onlyDigits(String(value));
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function parseNumberInput(value: string) {
  const digits = onlyDigits(value);
  return digits ? Number(digits) : 0;
}

function CurrencyInput({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}) {
  return (
    <div
      className="flex h-10 w-full overflow-hidden rounded-xl border focus-within:border-brand focus-within:ring-2 focus-within:ring-red-100 dark:focus-within:ring-red-900/30"
      style={{
        backgroundColor: "var(--bg)",
        borderColor: "var(--border)",
        color: "var(--fg)",
      }}
    >
      <span
        className="flex items-center border-r px-3 text-sm font-medium shrink-0"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        Rp
      </span>
      <input
        id={id}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base sm:text-sm tabular-nums outline-none"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(formatNumberInput(e.target.value))}
        required
      />
    </div>
  );
}

const AD_COST_TABS: Array<{
  key: AdCostsTab;
  label: string;
  icon: typeof Wallet;
}> = [
  { key: "costs", label: "Biaya Iklan", icon: Wallet },
  { key: "campaigns", label: "Campaign Aktif", icon: Megaphone },
  { key: "offers", label: "Penawaran Platform", icon: Sparkles },
];

type CampaignModalState = {
  open: boolean;
  entryType: CampaignEntryType;
  editing: MerchantCampaign | null;
  prefill: CampaignPrefill | null;
  seq: number;
};

export function AdCostsClient({
  activeTab,
  todayWib,
  rows,
  campaigns,
  campaignsError,
  role,
  myOutletId,
  outlets,
  merchants,
  filter,
  loadError,
}: {
  activeTab: AdCostsTab;
  todayWib: string;
  rows: Row[];
  campaigns: MerchantCampaign[];
  campaignsError?: string | null;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Merchant[];
  filter: AdCostsFilter;
  loadError?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [visibleTab, setVisibleTab] = useState<AdCostsTab>(activeTab);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [campaignModal, setCampaignModal] = useState<CampaignModalState>({
    open: false,
    entryType: "active_campaign",
    editing: null,
    prefill: null,
    seq: 0,
  });
  const [pending, start] = useTransition();
  const [filterPending, startFilterTransition] = useTransition();
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_ROWS);

  useEffect(() => {
    setVisibleTab(activeTab);
  }, [activeTab]);

  const normalizedMerchants = useMemo(
    () => merchants.map((m) => ({ id: m.id, name: m.name, color: m.color ?? null })),
    [merchants],
  );
  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: o.id, label: o.name })),
    [outlets],
  );
  const merchantOptions = useMemo(
    () => merchants.map((m) => ({ value: m.id, label: m.name })),
    [merchants],
  );
  const [draftFilter, setDraftFilter] = useState<AdCostsFilter>({
    from: filter.from,
    to: filter.to,
    outlet: filter.outlet,
    merchant: filter.merchant,
  });
  const total = useMemo(
    () => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    [rows],
  );
  const visibleRows = useMemo(
    () => rows.slice(0, visibleCount),
    [rows, visibleCount],
  );

  // Filter hidup di query string agar URL bisa dibagikan dan tidak perlu cookie.

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_ROWS);
  }, [filter.from, filter.to, filter.outlet, filter.merchant]);

  useEffect(() => {
    setDraftFilter({
      from: filter.from,
      to: filter.to,
      outlet: filter.outlet,
      merchant: filter.merchant,
    });
  }, [filter.from, filter.to, filter.outlet, filter.merchant]);

  function buildFilterParams(nextFilter: AdCostsFilter, tab: AdCostsTab = activeTab) {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    if (tab !== "costs") next.set("tab", tab);
    if (tab === "costs") {
      next.set("from", nextFilter.from);
      next.set("to", nextFilter.to);
      if (nextFilter.outlet) next.set("outlet", nextFilter.outlet);
      if (nextFilter.merchant) next.set("merchant", nextFilter.merchant);
    }
    setScopedFilterParams("adCosts", next, {
      tab,
      from: nextFilter.from,
      to: nextFilter.to,
      outlet: nextFilter.outlet,
      merchant: nextFilter.merchant,
    });
    return next;
  }

  function switchTab(nextTab: AdCostsTab) {
    setVisibleTab(nextTab);
    const next = buildFilterParams(filter, nextTab);
    startFilterTransition(() => router.push(`/ad-costs${queryString(next)}`));
  }

  function openCampaignCreate(entryType: CampaignEntryType, prefill: CampaignPrefill | null = null) {
    setCampaignModal((prev) => ({
      open: true,
      entryType,
      editing: null,
      prefill,
      seq: prev.seq + 1,
    }));
  }

  function openCampaignEdit(item: MerchantCampaign) {
    setCampaignModal((prev) => ({
      open: true,
      entryType: item.entry_type,
      editing: item,
      prefill: null,
      seq: prev.seq + 1,
    }));
  }

  function handlePromoteOffer(offer: MerchantCampaign) {
    openCampaignCreate("active_campaign", {
      outlet_id: offer.outlet_id,
      food_merchant_id: offer.food_merchant_id,
      title: offer.title,
      promo_category: offer.promo_category,
      promo_scheme: offer.promo_scheme ?? "",
      notes: offer.notes ?? "",
    });
  }

  function setDraftParam(key: AdCostsFilterKey, value: string) {
    setDraftFilter((current) => ({ ...current, [key]: value }));
  }

  function applyFilter(nextFilter = draftFilter) {
    const next = buildFilterParams(nextFilter);
    startFilterTransition(() => router.push(`/ad-costs${queryString(next)}`));
  }

  function clearFilter() {
    const next = new URLSearchParams();
    copyPersistentUrlParams(searchParams, next);
    clearScopedFilterParams("adCosts", next);
    setDraftFilter({
      from: daysAgoWIBKey(29),
      to: todayWIBKey(),
      outlet: "",
      merchant: "",
    });
    startFilterTransition(() => router.push(`/ad-costs${queryString(next)}`));
  }

  function isPresetActive(preset: DatePreset) {
    return isDatePresetActive(filter, preset);
  }

  function setRangePreset(preset: DatePreset) {
    const range = getDatePresetRange(preset);
    const nextFilter = { ...filter, from: range.from, to: range.to };
    setDraftFilter(nextFilter);
    applyFilter(nextFilter);
  }

  const hasActiveFilter =
    filter.from !== daysAgoWIBKey(29) ||
    filter.to !== todayWIBKey() ||
    !!filter.outlet ||
    !!filter.merchant;
  const hasDraftChanges =
    draftFilter.from !== filter.from ||
    draftFilter.to !== filter.to ||
    draftFilter.outlet !== filter.outlet ||
    draftFilter.merchant !== filter.merchant;
  const showResetFilter = hasActiveFilter || hasDraftChanges;

  function openCreate() {
    setEditing(null);
    setFormDirty(false);
    setOpen(true);
  }

  function openEdit(row: Row) {
    setEditing(row);
    setFormDirty(false);
    setOpen(true);
  }

  function requestCloseModal() {
    if (pending) return;
    if (formDirty) {
      setConfirmDiscard(true);
      return;
    }
    setOpen(false);
  }

  async function onSubmit(form: HTMLFormElement) {
    const fd = new FormData(form);
    start(async () => {
      const res = editing
        ? await updateAdCost(editing.id, fd)
        : await upsertAdCost(fd);
      if ((res as any)?.error) toast((res as any).error, "error");
      else {
        toast("Biaya iklan tersimpan", "success");
        setOpen(false);
      }
    });
  }

  function onConfirmDelete() {
    if (!deleting) return;
    start(async () => {
      const res = await deleteAdCost(deleting.id);
      setDeleting(null);
      if ((res as any)?.error) toast((res as any).error, "error");
      else toast("Biaya iklan dihapus", "success");
    });
  }

  const isSwitchingTab = filterPending && visibleTab !== activeTab;
  const primaryActionLabel =
    visibleTab === "campaigns"
      ? "Tambah Campaign"
      : visibleTab === "offers"
        ? "Lapor Penawaran"
        : "Tambah Biaya";

  function handlePrimaryAction() {
    if (visibleTab === "campaigns") {
      openCampaignCreate("active_campaign");
      return;
    }
    if (visibleTab === "offers") {
      openCampaignCreate("platform_offer");
      return;
    }
    openCreate();
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Iklan &amp; Campaign
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
              Kelola biaya iklan harian, campaign aktif, dan penawaran platform beserta screenshot.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <RefreshButton />
            <button
              type="button"
              className="btn-primary"
              onClick={handlePrimaryAction}
              disabled={role === "kasir" && !myOutletId}
            >
              <Plus size={16} aria-hidden /> {primaryActionLabel}
            </button>
          </div>
        </div>

        <div
          className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--card)",
          }}
          role="tablist"
          aria-label="Menu Iklan dan Campaign"
        >
          {AD_COST_TABS.map((item) => {
            const Icon = item.icon;
            const active = visibleTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  active
                    ? "bg-brand text-white"
                    : "text-slate-700 hover:bg-[var(--hover)] dark:text-slate-300",
                )}
                onClick={() => switchTab(item.key)}
              >
                <Icon size={15} aria-hidden />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {isSwitchingTab ? (
        visibleTab === "campaigns" || visibleTab === "offers" ? (
          <CampaignsSkeleton
            title={
              visibleTab === "offers"
                ? "Memuat penawaran platform"
                : "Memuat campaign aktif"
            }
          />
        ) : (
          <MasterTableSkeleton
            title="Memuat halaman iklan dan campaign"
            rows={5}
            cols={4}
            showHeader={false}
          />
        )
      ) : visibleTab === "campaigns" || visibleTab === "offers" ? (
        <CampaignsTab
          key={visibleTab}
          mode={visibleTab}
          role={role}
          outlets={outlets}
          merchants={normalizedMerchants}
          campaigns={campaigns}
          loadError={campaignsError ?? null}
          todayWib={todayWib}
          onReload={() => router.refresh()}
          onCreateNew={() =>
            openCampaignCreate(
              visibleTab === "offers" ? "platform_offer" : "active_campaign",
            )
          }
          onEditCampaign={openCampaignEdit}
          onPromoteOffer={handlePromoteOffer}
        />
      ) : (
      <>
      <FilterBar
        title="Filter"
        from={filter.from}
        to={filter.to}
        presets={STANDARD_DATE_PRESETS}
        isPresetActive={isPresetActive}
        onSelectPreset={setRangePreset}
        activeChips={[
          ...(role === "super_admin" && filter.outlet
            ? [
                {
                  key: "outlet",
                  label: "Outlet",
                  value:
                    outlets.find((o) => o.id === filter.outlet)?.name ??
                    "Terpilih",
                  onRemove: () => {
                    const nextFilter = { ...filter, outlet: "" };
                    setDraftFilter(nextFilter);
                    applyFilter(nextFilter);
                  },
                },
              ]
            : []),
          ...(filter.merchant
            ? [
                {
                  key: "merchant",
                  label: "Merchant",
                  value:
                    merchants.find((m) => m.id === filter.merchant)?.name ??
                    "Terpilih",
                  onRemove: () => {
                    const nextFilter = { ...filter, merchant: "" };
                    setDraftFilter(nextFilter);
                    applyFilter(nextFilter);
                  },
                },
              ]
            : []),
        ] satisfies ActiveFilterChip[]}
        hasDraftChanges={hasDraftChanges}
        showReset={showResetFilter}
        loading={filterPending}
        applyDisabled={isDateRangeInvalid(draftFilter.from, draftFilter.to)}
        onApply={() => applyFilter()}
        onReset={clearFilter}
        extraHeaderBadge={
          filter.rangeWasReversed ? (
            <span className="badge">Rentang tanggal disesuaikan</span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <DateRangePicker
            from={draftFilter.from}
            to={draftFilter.to}
            onFromChange={(val) => setDraftParam("from", val)}
            onToChange={(val) => setDraftParam("to", val)}
          />
          {role === "super_admin" && (
            <div>
              <label htmlFor="ad-filter-outlet" className="label">Outlet</label>
              <Combobox
                id="ad-filter-outlet"
                options={outletOptions}
                value={draftFilter.outlet}
                onChange={(v) => setDraftParam("outlet", v)}
                placeholder="Semua Outlet"
                clearable
              />
            </div>
          )}
          <div>
            <label htmlFor="ad-filter-merchant" className="label">Merchant</label>
            <Combobox
              id="ad-filter-merchant"
              options={merchantOptions}
              value={draftFilter.merchant}
              onChange={(v) => setDraftParam("merchant", v)}
              placeholder="Semua Merchant"
              clearable
            />
          </div>
        </div>
      </FilterBar>

      {loadError && (
        <div
          className="card px-3 py-2 text-xs sm:text-sm"
          style={{ borderColor: "#ef4444" }}
        >
          <div className="flex items-start gap-2">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Data biaya iklan gagal dimuat.</div>
              <div className="mt-0.5" style={{ color: "var(--muted)" }}>
                {loadError}
              </div>
            </div>
            <button
              type="button"
              className="btn-ghost h-8 shrink-0 px-2 text-xs"
              onClick={() => router.refresh()}
            >
              <RefreshCw size={14} />
              Reload
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div
            className="text-xs uppercase font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Total Biaya Iklan
          </div>
          <div className="mt-1 text-xl font-bold">{formatIDR(total)}</div>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            {filter.from} - {filter.to}
          </div>
        </div>
        <div className="card p-4">
          <div
            className="text-xs uppercase font-semibold"
            style={{ color: "var(--muted)" }}
          >
            Jumlah Record
          </div>
          <div className="mt-1 text-xl font-bold">
            {rows.length.toLocaleString("id-ID")}
          </div>
          <div className="text-xs" style={{ color: "var(--muted)" }}>
            outlet + merchant + tanggal
          </div>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="space-y-2.5 sm:hidden">
        {visibleRows.map((row) => (
          <div
            key={row.id}
            className="card p-3 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  {formatDateKeyID(row.cost_date)}
                </div>
                <div className="font-semibold text-sm truncate">
                  {row.outlets?.name ?? "-"}
                </div>
                <MerchantBadge
                  name={row.food_merchants?.name}
                  color={row.food_merchants?.color}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost h-9 w-9 sm:h-8 sm:w-8 p-0"
                  onClick={() => openEdit(row)}
                  title="Edit biaya iklan"
                  aria-label={`Edit biaya iklan ${row.outlets?.name ?? ""} ${formatDateKeyID(row.cost_date)}`}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="btn-ghost text-red-600 dark:text-red-400 h-9 w-9 sm:h-8 sm:w-8 p-0"
                  onClick={() => setDeleting(row)}
                  title="Hapus biaya iklan"
                  aria-label={`Hapus biaya iklan ${row.outlets?.name ?? ""} ${formatDateKeyID(row.cost_date)}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span style={{ color: "var(--muted)" }}>Biaya</span>
              <span className="font-bold tabular-nums">{formatIDR(row.amount)}</span>
            </div>
            {row.note && (
              <div className="text-xs break-words" style={{ color: "var(--muted)" }}>
                {row.note}
              </div>
            )}
          </div>
        ))}
        {!rows.length && (
          <EmptyState title="Belum ada biaya iklan" description="Tidak ada biaya iklan pada filter saat ini." />
        )}
      </div>

      {/* Desktop table */}
      {rows.length > 0 && (
      <div className="hidden sm:block card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Outlet</th>
              <th>Merchant</th>
              <th className="text-right">Biaya Iklan</th>
              <th>Catatan</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id}>
                <td className="tabular-nums">{formatDateKeyID(row.cost_date)}</td>
                <td>{row.outlets?.name ?? "-"}</td>
                <td>
                  <MerchantBadge
                    name={row.food_merchants?.name}
                    color={row.food_merchants?.color}
                  />
                </td>
                <td className="text-right font-medium tabular-nums">
                  {formatIDR(row.amount)}
                </td>
                <td className="max-w-xs truncate">{row.note || "-"}</td>
                <td className="text-right whitespace-nowrap">
                  <button
                    type="button"
                    className="btn-ghost h-8 w-8 p-0"
                    onClick={() => openEdit(row)}
                    title="Edit"
                    aria-label={`Edit biaya iklan ${row.outlets?.name ?? ""} ${formatDateKeyID(row.cost_date)}`}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost text-red-600 dark:text-red-400 h-9 w-9 sm:h-8 sm:w-8 p-0"
                    onClick={() => setDeleting(row)}
                    title="Hapus"
                    aria-label={`Hapus biaya iklan ${row.outlets?.name ?? ""} ${formatDateKeyID(row.cost_date)}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      {visibleCount < rows.length && (
        <div className="flex justify-center">
          <button
            type="button"
            className="btn-outline text-xs sm:text-sm"
            onClick={() => setVisibleCount((c) => c + INITIAL_VISIBLE_ROWS)}
          >
            Tampilkan lebih banyak ({rows.length - visibleCount} tersisa)
          </button>
        </div>
      )}

      <Modal
        open={open}
        onClose={requestCloseModal}
        title={editing ? "Edit Biaya Iklan" : "Tambah Biaya Iklan"}
      >
        <AdCostForm
          key={editing?.id ?? "new-ad-cost"}
          editing={editing}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          merchants={merchants}
          pending={pending}
          onDirtyChange={setFormDirty}
          onSubmit={onSubmit}
          onCancel={requestCloseModal}
        />
      </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Buang perubahan?"
        message="Perubahan pada form biaya iklan ini belum disimpan."
        confirmText="Ya, buang"
        cancelText="Kembali edit"
        danger
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          setFormDirty(false);
          setOpen(false);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onConfirmDelete}
        title="Hapus Biaya Iklan"
        message={
          <>
            Biaya iklan{" "}
            <b>
              "{deleting?.outlets?.name ?? ""} -{" "}
              {deleting?.food_merchants?.name ?? ""}"
            </b>{" "}
            akan dihapus permanen.
          </>
        }
        busy={pending}
      />
      </>
      )}

      {campaignModal.open && (
        <CampaignFormModal
          key={`${campaignModal.entryType}-${campaignModal.editing?.id ?? "new"}-${campaignModal.seq}`}
          open
          entryType={campaignModal.entryType}
          role={role}
          myOutletId={myOutletId}
          outlets={outlets}
          merchants={normalizedMerchants}
          editing={campaignModal.editing}
          prefill={campaignModal.prefill}
          todayWib={todayWib}
          onScreenshotMutated={() => router.refresh()}
          onClose={() =>
            setCampaignModal((prev) => ({
              ...prev,
              open: false,
              editing: null,
              prefill: null,
            }))
          }
          onSaved={(savedType) => {
            setCampaignModal((prev) => ({
              ...prev,
              open: false,
              editing: null,
              prefill: null,
            }));
            const targetTab: AdCostsTab =
              savedType === "active_campaign" ? "campaigns" : "offers";
            if (activeTab !== targetTab) {
              switchTab(targetTab);
            } else {
              router.refresh();
            }
          }}
        />
      )}
      <BackToTop />
    </div>
  );
}

function AdCostForm({
  editing,
  role,
  myOutletId,
  outlets,
  merchants,
  pending,
  onDirtyChange,
  onSubmit,
  onCancel,
}: {
  editing: Row | null;
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: Option[];
  merchants: Merchant[];
  pending: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSubmit: (form: HTMLFormElement) => void;
  onCancel: () => void;
}) {
  const initialDate = editing?.cost_date ?? todayWIBKey();
  const initialOutlet = editing?.outlet_id ?? (role === "kasir" ? myOutletId ?? "" : "");
  const initialMerchant = editing?.food_merchant_id ?? "";
  const initialAmount = formatNumberInput(editing?.amount ?? "");
  const initialNote = editing?.note ?? "";

  const [costDate, setCostDate] = useState(initialDate);
  const [outletId, setOutletId] = useState(initialOutlet);
  const [merchantId, setMerchantId] = useState(initialMerchant);
  const [amount, setAmount] = useState(initialAmount);
  const [note, setNote] = useState(initialNote);

  const isDirty =
    costDate !== initialDate ||
    outletId !== initialOutlet ||
    merchantId !== initialMerchant ||
    amount !== initialAmount ||
    note !== initialNote;

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e.currentTarget);
      }}
      className="space-y-3"
    >
      <div className="min-w-0">
        <label htmlFor="ad-cost-date" className="label mb-1 block">Tanggal</label>
        <input
          id="ad-cost-date"
          className="input"
          type="date"
          name="cost_date"
          value={costDate}
          onChange={(e) => setCostDate(e.target.value)}
          required
        />
      </div>
      <div>
        <label htmlFor="ad-cost-outlet" className="label mb-1 block">Outlet</label>
        {role === "kasir" ? (
          <>
            <input
              id="ad-cost-outlet"
              className="input"
              disabled
              value={
                outlets.find((outlet) => outlet.id === myOutletId)?.name ??
                "(belum diassign)"
              }
            />
            <input type="hidden" name="outlet_id" value={myOutletId ?? ""} />
          </>
        ) : (
          <select
            id="ad-cost-outlet"
            className="input"
            name="outlet_id"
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
        )}
      </div>
      <div>
        <label htmlFor="ad-cost-merchant" className="label mb-1 block">Merchant</label>
        <select
          id="ad-cost-merchant"
          className="input"
          name="food_merchant_id"
          value={merchantId}
          onChange={(e) => setMerchantId(e.target.value)}
          required
        >
          <option value="">-- pilih merchant --</option>
          {merchants.map((merchant) => (
            <option key={merchant.id} value={merchant.id}>
              {merchant.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ad-cost-amount" className="label mb-1 block">Biaya Iklan</label>
        <CurrencyInput id="ad-cost-amount" value={amount} onChange={setAmount} />
        <input type="hidden" name="amount" value={parseNumberInput(amount)} />
      </div>
      <div>
        <label htmlFor="ad-cost-note" className="label mb-1 block">Catatan</label>
        <textarea
          id="ad-cost-note"
          className="input min-h-20"
          name="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
        />
      </div>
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
