"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, ClipboardCheck, Eye, Search, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { toast } from "@/components/Toast";
import { isoToWIBDisplay } from "@/lib/date";
import {
  clearDraft,
  isOpnameDraftMeaningful,
  loadDraft,
  saveDraft,
} from "@/lib/formDraft";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  loadOpnameLocationStockAction,
  recordStockOpnameAction,
} from "./actions";
import { buildOpnameDraftPayload } from "./opnameUtils";

export type OpnameHistoryItem = {
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  systemQty: number;
  physicalQty: number;
  variance: number;
  notes: string | null;
};

export type OpnameHistoryRow = {
  id: string;
  locationName: string;
  locationCode: string | null;
  occurredAt: string;
  notes: string | null;
  createdByName: string | null;
  items: OpnameHistoryItem[];
};

function VarianceIndicator({ variance }: { variance: number | null }) {
  if (variance === null) {
    return (
      <span className="text-xs" style={{ color: "var(--muted)" }}>
        -
      </span>
    );
  }
  if (variance === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        Cocok
      </span>
    );
  }
  if (variance > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-300">
        <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden="true" />
        +{variance}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-red-600 dark:text-red-400">
      <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
      {variance}
    </span>
  );
}

const OPNAME_DRAFT_VERSION = 1;
function getOpnameDraftKey(locId: string) {
  return `inv_opname_draft_v1:${locId}`;
}

type SavedOpnameDraft = {
  physicalInputs: Record<string, string>;
  noteInputs: Record<string, string>;
  headerNotes: string;
};

export function OpnameClient({
  isAdmin,
  defaultLocationId,
  locations,
  categories,
  products,
  initialSystemStock,
  history,
  loadError,
}: {
  isAdmin: boolean;
  defaultLocationId: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  products: CachedInvProductRow[];
  initialSystemStock: Record<string, number>;
  history: OpnameHistoryRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"input" | "history">("input");
  const [locationId, setLocationId] = useState(defaultLocationId);
  const [systemStock, setSystemStock] =
    useState<Record<string, number>>(initialSystemStock);
  const [loadingStock, setLoadingStock] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [physicalInputs, setPhysicalInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [headerNotes, setHeaderNotes] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [detailTarget, setDetailTarget] = useState<OpnameHistoryRow | null>(null);
  const [restorableDraft, setRestorableDraft] = useState<{
    data: SavedOpnameDraft;
    savedAt: number;
  } | null>(null);
  const [draftCheckedFor, setDraftCheckedFor] = useState<string | null>(null);

  const hasMeaningfulDraft = useMemo(
    () =>
      isOpnameDraftMeaningful({
        headerNotes,
        physicalInputs,
        noteInputs,
      }),
    [headerNotes, physicalInputs, noteInputs],
  );

  useEffect(() => {
    if (!locationId) return;
    const key = getOpnameDraftKey(locationId);
    const t = window.setTimeout(() => {
      const loaded = loadDraft<SavedOpnameDraft>(key, OPNAME_DRAFT_VERSION);
      if (loaded?.data && isOpnameDraftMeaningful(loaded.data)) {
        setRestorableDraft(loaded);
      } else {
        setRestorableDraft(null);
      }
      setDraftCheckedFor(locationId);
    }, 0);
    return () => window.clearTimeout(t);
  }, [locationId]);

  useEffect(() => {
    if (
      !locationId ||
      draftCheckedFor !== locationId ||
      restorableDraft ||
      !hasMeaningfulDraft
    ) {
      return;
    }
    const key = getOpnameDraftKey(locationId);
    const t = window.setTimeout(() => {
      saveDraft<SavedOpnameDraft>(key, OPNAME_DRAFT_VERSION, {
        physicalInputs,
        noteInputs,
        headerNotes,
      });
    }, 500);
    return () => window.clearTimeout(t);
  }, [
    locationId,
    draftCheckedFor,
    restorableDraft,
    hasMeaningfulDraft,
    physicalInputs,
    noteInputs,
    headerNotes,
  ]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter && p.category_id !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, search]);

  const draftSummary = useMemo(
    () =>
      buildOpnameDraftPayload(
        products,
        systemStock,
        physicalInputs,
        noteInputs,
      ),
    [products, systemStock, physicalInputs, noteInputs],
  );

  async function handleLocationChange(nextLocId: string) {
    if (nextLocId === locationId) return;
    setLocationId(nextLocId);
    setPhysicalInputs({});
    setNoteInputs({});
    setHeaderNotes("");
    setRestorableDraft(null);
    setLoadingStock(true);
    const res = await loadOpnameLocationStockAction(nextLocId);
    setLoadingStock(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    setSystemStock(res.stockMap);
  }

  function fillAllWithSystem() {
    const next: Record<string, string> = {};
    for (const p of filteredProducts) {
      next[p.id] = String(systemStock[p.id] ?? 0);
    }
    setPhysicalInputs((prev) => ({ ...prev, ...next }));
    toast("Stok fisik pada daftar yang tampil disamakan dengan sistem.", "info");
  }

  function handleOpenConfirm() {
    if (!locationId) {
      toast("Pilih lokasi terlebih dahulu.", "error");
      return;
    }
    if (draftSummary.error) {
      toast(draftSummary.error, "error");
      return;
    }
    if (draftSummary.items.length === 0) {
      toast("Isi stok fisik minimal satu produk.", "error");
      return;
    }
    setConfirmOpen(true);
  }

  async function handleSaveOpname() {
    if (submitting || draftSummary.error || draftSummary.items.length === 0) {
      return;
    }
    setSubmitting(true);
    const res = await recordStockOpnameAction({
      location_id: locationId,
      notes: headerNotes.trim() || null,
      items: draftSummary.items,
    });
    setSubmitting(false);

    if ("error" in res && res.error) {
      toast(res.error, "error");
      return;
    }
    toast(
      `Stock opname untuk ${draftSummary.items.length} produk berhasil disimpan.`,
      "success",
    );
    setConfirmOpen(false);
    clearDraft(getOpnameDraftKey(locationId));
    setRestorableDraft(null);
    setPhysicalInputs({});
    setNoteInputs({});
    setHeaderNotes("");

    const refreshRes = await loadOpnameLocationStockAction(locationId);
    if (!refreshRes.error) setSystemStock(refreshRes.stockMap);
    router.refresh();
  }

  if (locations.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          Stock Opname
        </h1>
        <EmptyState
          icon={ClipboardCheck}
          title="Lokasi belum tersedia"
          description="Pastikan akun Anda terhubung ke lokasi aktif untuk melakukan stock opname."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Stock Opname
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Cocokkan stok fisik dengan sistem — selisih otomatis tercatat
            sebagai penyesuaian FEFO.
          </p>
        </div>
        <RefreshButton />
      </div>

      {restorableDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span>Draft opname tersimpan untuk lokasi ini ditemukan. Lanjutkan?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-outline h-7 px-2.5 text-xs bg-[var(--card)]"
              onClick={() => {
                clearDraft(getOpnameDraftKey(locationId));
                setRestorableDraft(null);
              }}
            >
              Buang
            </button>
            <button
              type="button"
              className="btn-primary h-7 px-2.5 text-xs"
              onClick={() => {
                const d = restorableDraft.data;
                setPhysicalInputs(d.physicalInputs ?? {});
                setNoteInputs(d.noteInputs ?? {});
                setHeaderNotes(d.headerNotes ?? "");
                setRestorableDraft(null);
                toast("Draft stock opname dipulihkan.", "success");
              }}
            >
              Pulihkan Draft
            </button>
          </div>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Mode stock opname"
        className="inline-flex gap-1 rounded-xl p-1"
        style={{ backgroundColor: "var(--hover)" }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "input"}
          onClick={() => setTab("input")}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition",
            tab === "input"
              ? "bg-brand text-white"
              : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
          )}
        >
          Input Opname
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          onClick={() => setTab("history")}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition",
            tab === "history"
              ? "bg-brand text-white"
              : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
          )}
        >
          Riwayat ({history.length})
        </button>
      </div>

      {loadError && <ErrorState title="Gagal memuat data opname" message={loadError} />}

      {tab === "input" ? (
        <div className="space-y-3">
          <div className="card p-3 sm:p-4 space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {isAdmin ? (
                <div>
                  <label htmlFor="opn-location" className="label">
                    Lokasi
                  </label>
                  <select
                    id="opn-location"
                    className="input mt-1 h-9"
                    value={locationId}
                    disabled={loadingStock}
                    onChange={(e) => void handleLocationChange(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <span className="label">Lokasi</span>
                  <div className="mt-1 flex h-9 items-center rounded-xl bg-slate-50/90 px-3 text-sm font-medium dark:bg-slate-800/45">
                    {locations.find((l) => l.id === locationId)?.name ?? "-"}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="opn-category" className="label">
                  Kategori
                </label>
                <select
                  id="opn-category"
                  className="input mt-1 h-9"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="">Semua Kategori</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="opn-search" className="label">
                  Cari Produk
                </label>
                <div className="relative mt-1">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="opn-search"
                    type="search"
                    className={cn("input h-9 pl-8", search && "pr-8")}
                    placeholder="SKU atau nama..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => setSearch("")}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span style={{ color: "var(--muted)" }}>
                  Diisi:{" "}
                  <strong className="text-[color:var(--fg)]">
                    {draftSummary.items.length}
                  </strong>
                </span>
                <span style={{ color: "var(--muted)" }}>
                  Selisih:{" "}
                  <strong className="text-[color:var(--fg)]">
                    {draftSummary.changedCount}
                  </strong>
                </span>
                {draftSummary.surplusUnits > 0 && (
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    +{draftSummary.surplusUnits}
                  </span>
                )}
                {draftSummary.deficitUnits > 0 && (
                  <span className="font-semibold text-red-600 dark:text-red-400">
                    -{draftSummary.deficitUnits}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn-outline h-8 px-2.5 text-xs"
                onClick={fillAllWithSystem}
                disabled={loadingStock}
              >
                <CheckCheck size={14} aria-hidden="true" />
                Samakan Semua dengan Sistem
              </button>
            </div>
          </div>

          <div className="space-y-2.5 sm:hidden">
            {filteredProducts.map((p) => {
              const sysQty = systemStock[p.id] ?? 0;
              const raw = physicalInputs[p.id] ?? "";
              const variance =
                raw.trim() !== "" && /^\d+$/.test(raw.trim())
                  ? Number(raw.trim()) - sysQty
                  : null;
              return (
                <div key={p.id} className="card p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">{p.name}</div>
                      <div style={{ color: "var(--muted)" }}>
                        {p.sku} · Sistem:{" "}
                        <strong className="text-[color:var(--fg)]">
                          {sysQty} {p.unit}
                        </strong>
                      </div>
                    </div>
                    <VarianceIndicator variance={variance} />
                  </div>
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <div>
                      <label htmlFor={`opn-m-phys-${p.id}`} className="sr-only">
                        Stok fisik {p.name}
                      </label>
                      <input
                        id={`opn-m-phys-${p.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        placeholder="Fisik"
                        className="input h-9 text-right tabular-nums"
                        value={raw}
                        onChange={(e) =>
                          setPhysicalInputs((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label htmlFor={`opn-m-note-${p.id}`} className="sr-only">
                        Catatan {p.name}
                      </label>
                      <input
                        id={`opn-m-note-${p.id}`}
                        type="text"
                        maxLength={300}
                        placeholder="Catatan (opsional)"
                        className="input h-9"
                        value={noteInputs[p.id] ?? ""}
                        onChange={(e) =>
                          setNoteInputs((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th className="text-right">Sistem</th>
                  <th className="w-32 text-right">Fisik</th>
                  <th>Selisih</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const sysQty = systemStock[p.id] ?? 0;
                  const raw = physicalInputs[p.id] ?? "";
                  const variance =
                    raw.trim() !== "" && /^\d+$/.test(raw.trim())
                      ? Number(raw.trim()) - sysQty
                      : null;
                  return (
                    <tr key={p.id} className="tabular-nums">
                      <td>
                        <div className="font-medium">{p.name}</div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--muted)" }}
                        >
                          {p.sku}
                        </div>
                      </td>
                      <td style={{ color: "var(--muted)" }}>
                        {p.category_name ?? "-"}
                      </td>
                      <td className="text-right font-semibold">
                        {sysQty} {p.unit}
                      </td>
                      <td>
                        <label htmlFor={`opn-d-phys-${p.id}`} className="sr-only">
                          Stok fisik {p.name}
                        </label>
                        <input
                          id={`opn-d-phys-${p.id}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          placeholder="-"
                          className="input h-9 text-right tabular-nums"
                          value={raw}
                          onChange={(e) =>
                            setPhysicalInputs((prev) => ({
                              ...prev,
                              [p.id]: e.target.value,
                            }))
                          }
                        />
                      </td>
                      <td>
                        <VarianceIndicator variance={variance} />
                      </td>
                      <td>
                        <label htmlFor={`opn-d-note-${p.id}`} className="sr-only">
                          Catatan {p.name}
                        </label>
                        <input
                          id={`opn-d-note-${p.id}`}
                          type="text"
                          maxLength={300}
                          placeholder="Opsional..."
                          className="input h-9 text-xs"
                          value={noteInputs[p.id] ?? ""}
                          onChange={(e) =>
                            setNoteInputs((prev) => ({
                              ...prev,
                              [p.id]: e.target.value,
                            }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="card p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1 min-w-0">
              <label htmlFor="opn-header-notes" className="label">
                Catatan Sesi Opname (opsional)
              </label>
              <input
                id="opn-header-notes"
                type="text"
                maxLength={500}
                className="input mt-1 h-9"
                placeholder="Mis. opname tutup shift malam..."
                value={headerNotes}
                onChange={(e) => setHeaderNotes(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn-primary h-10 shrink-0"
              disabled={submitting || loadingStock || draftSummary.items.length === 0}
              onClick={handleOpenConfirm}
            >
              <ClipboardCheck size={16} aria-hidden="true" />
              Simpan Opname ({draftSummary.items.length} produk)
            </button>
          </div>
        </div>
      ) : history.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Belum ada riwayat opname"
          description="Sesi stock opname yang sudah disimpan akan tampil di sini."
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {history.map((row) => {
              const changed = row.items.filter((it) => it.variance !== 0).length;
              return (
                <div key={row.id} className="card p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">{row.locationName}</div>
                      <div style={{ color: "var(--muted)" }}>
                        {isoToWIBDisplay(row.occurredAt)} ·{" "}
                        {row.createdByName ?? "User"}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs shrink-0"
                      onClick={() => setDetailTarget(row)}
                    >
                      <Eye size={13} aria-hidden="true" />
                      Detail
                    </button>
                  </div>
                  <div className="rounded-xl bg-slate-50/90 px-3 py-2 tabular-nums dark:bg-slate-800/45">
                    {row.items.length} produk dicek · {changed} berselisih
                    {row.notes ? ` · ${row.notes}` : ""}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Waktu (WIB)</th>
                  <th>Lokasi</th>
                  <th>Petugas</th>
                  <th className="text-right">Produk Dicek</th>
                  <th className="text-right">Berselisih</th>
                  <th>Catatan</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => {
                  const changed = row.items.filter((it) => it.variance !== 0).length;
                  return (
                    <tr key={row.id} className="tabular-nums">
                      <td className="whitespace-nowrap">
                        {isoToWIBDisplay(row.occurredAt)}
                      </td>
                      <td>
                        {row.locationCode
                          ? `${row.locationCode} · ${row.locationName}`
                          : row.locationName}
                      </td>
                      <td style={{ color: "var(--muted)" }}>
                        {row.createdByName ?? "-"}
                      </td>
                      <td className="text-right">{row.items.length}</td>
                      <td className="text-right font-semibold">{changed}</td>
                      <td
                        className="text-xs max-w-[200px] truncate"
                        style={{ color: "var(--muted)" }}
                      >
                        {row.notes ?? "-"}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn-outline h-8 px-2.5 text-xs"
                          onClick={() => setDetailTarget(row)}
                        >
                          <Eye size={13} aria-hidden="true" />
                          Detail
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSaveOpname}
        title="Konfirmasi Simpan Stock Opname"
        message={
          <div className="space-y-1">
            <p>
              Simpan hasil stock opname untuk{" "}
              <strong>{draftSummary.items.length} produk</strong>?
            </p>
            <p>
              {draftSummary.changedCount} produk berselisih (surplus{" "}
              <strong>+{draftSummary.surplusUnits}</strong>, defisit{" "}
              <strong>-{draftSummary.deficitUnits}</strong>).
            </p>
          </div>
        }
        confirmText="Ya, Simpan Opname"
        busy={submitting}
        danger={draftSummary.deficitUnits > 0}
      />

      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={
          detailTarget
            ? `Detail Opname — ${detailTarget.locationName}`
            : "Detail Opname"
        }
        size="lg"
        closeOnBackdrop
      >
        {detailTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45">
              {isoToWIBDisplay(detailTarget.occurredAt)} · Petugas:{" "}
              <strong>{detailTarget.createdByName ?? "-"}</strong>
              {detailTarget.notes ? ` · ${detailTarget.notes}` : ""}
            </div>
            <div className="space-y-2">
              {detailTarget.items.map((it) => (
                <div
                  key={it.productId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs tabular-nums dark:bg-slate-800/45"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">
                      {it.productName}
                    </div>
                    <div style={{ color: "var(--muted)" }}>
                      {it.sku}
                      {it.notes ? ` · ${it.notes}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span style={{ color: "var(--muted)" }}>
                      {it.systemQty} →{" "}
                      <strong className="text-[color:var(--fg)]">
                        {it.physicalQty} {it.unit}
                      </strong>
                    </span>
                    <VarianceIndicator variance={it.variance} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
