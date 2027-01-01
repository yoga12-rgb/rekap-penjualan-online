"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Factory,
  MessageCircle,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/components/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { MobileFilterToggle } from "@/components/ui/MobileFilterToggle";
import { Modal } from "@/components/ui/Modal";
import { formatDateKeyID } from "@/lib/date";
import type {
  CachedInvCategoryRow,
  CachedInvProductRow,
  CachedLocationRow,
} from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import { updateRestockRequestStatusAction } from "../restockActions";
import { DELIVERY_SESSION_LABELS } from "../transfers/transferUtils";
import {
  createBulkTransfersFromPlanAction,
  deleteNationalHolidayAction,
  loadCentralKitchenStockSummaryAction,
  saveKitchenOrderConfigAction,
  saveNationalHolidayAction,
  type OpenRestockRequestItem,
} from "./actions";
import {
  computeKitchenOrderSummary,
  formatKitchenOrderWhatsApp,
  formatLoyangCount,
  roundPlanQuantitiesForKitchen,
  type KitchenOrderConfig,
} from "./kitchenOrder";
import {
  buildProductionPlanCsv,
  computeProductionPlan,
  filterProductionPlanCategories,
  filterProductionPlanProducts,
  formatIsoDateLongId,
  formatProductionWhatsApp,
  resolveLocationCode,
  shiftIsoDate,
  type ForecastInputs,
  type ForecastLocation,
  type ForecastProduct,
  type ForecastProductRow,
  type ForecastSource,
  type HolidayEntry,
  type ProductionShift,
} from "./productionForecast";

function defaultOrderTitleForShift(shift: ProductionShift): string {
  return shift === "morning" ? "Orderan ke-1" : "Orderan ke-2";
}

function formatGrams(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return `${rounded.toLocaleString("id-ID")} g`;
}

function PlanKpiCard({
  label,
  value,
  subtext,
  accent,
}: {
  label: string;
  value: string;
  subtext: string;
  accent?: boolean;
}) {
  return (
    <div className="card min-w-0 p-3 sm:p-4">
      <div
        className="text-xs font-semibold uppercase tracking-wide"
        style={{ color: "var(--muted)" }}
      >
        {label}
      </div>
      <div
        className={cn(
          "mt-1 text-xl sm:text-2xl font-bold tabular-nums",
          accent ? "text-red-600 dark:text-red-400" : "text-[color:var(--fg)]",
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 truncate text-xs" style={{ color: "var(--muted)" }}>
        {subtext}
      </div>
    </div>
  );
}

function BalanceStatusDot({
  balanced,
  label,
}: {
  balanced: boolean;
  label: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap",
        balanced
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-amber-700 dark:text-amber-300",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          balanced ? "bg-emerald-500" : "bg-amber-500",
        )}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

function WaPreviewModal({
  preview,
  onClose,
}: {
  preview: { kind: "kitchen" | "outlet"; text: string } | null;
  onClose: () => void;
}) {
  async function handleCopy() {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      toast("Teks WhatsApp berhasil disalin.", "success");
    } catch {
      toast("Gagal menyalin otomatis. Pilih teks lalu salin manual.", "error");
    }
  }

  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      title={
        preview?.kind === "kitchen"
          ? "Preview Order Dapur (WhatsApp)"
          : "Preview Distribusi Outlet (WhatsApp)"
      }
      size="lg"
    >
      {preview && (
        <div className="space-y-4">
          <label htmlFor="wa-preview-text" className="sr-only">
            Isi pesan WhatsApp
          </label>
          <textarea
            id="wa-preview-text"
            readOnly
            rows={14}
            className="input py-3 font-mono text-xs leading-relaxed"
            value={preview.text}
          />
          <div
            className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
            style={{ borderColor: "var(--border)" }}
          >
            <button type="button" className="btn-outline" onClick={handleCopy}>
              <Copy size={15} aria-hidden="true" />
              Salin Teks
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(preview.text)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary"
            >
              <ExternalLink size={15} aria-hidden="true" />
              Buka WhatsApp
            </a>
          </div>
        </div>
      )}
    </Modal>
  );
}

function HolidaysModalBody({
  holidays,
  defaultDate,
  onChanged,
  onClose,
}: {
  holidays: HolidayEntry[];
  defaultDate: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HolidayEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!date || name.trim().length < 2) {
      toast("Isi tanggal dan nama hari libur (min. 2 karakter).", "error");
      return;
    }
    setSaving(true);
    const res = await saveNationalHolidayAction({
      holiday_date: date,
      name: name.trim(),
    });
    setSaving(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Hari libur nasional berhasil disimpan.", "success");
    setName("");
    onChanged();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteNationalHolidayAction(deleteTarget.holiday_date);
    setDeleting(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Hari libur nasional dihapus.", "success");
    setDeleteTarget(null);
    onChanged();
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleAdd}
        className="rounded-xl bg-slate-50/90 p-3 space-y-2.5 dark:bg-slate-800/45"
      >
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
          Tambah / Perbarui Hari Libur
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label htmlFor="holiday-date-input" className="sr-only">
              Tanggal hari libur
            </label>
            <input
              id="holiday-date-input"
              type="date"
              className="input h-9"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="holiday-name-input" className="sr-only">
              Nama hari libur
            </label>
            <input
              id="holiday-name-input"
              type="text"
              maxLength={120}
              className="input h-9"
              placeholder="Nama hari libur nasional"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="btn-primary h-9 w-full text-xs"
              disabled={saving}
            >
              <Plus size={14} aria-hidden="true" />
              {saving ? "Simpan..." : "Simpan"}
            </button>
          </div>
        </div>
      </form>

      {holidays.length === 0 ? (
        <EmptyState
          embedded
          icon={CalendarDays}
          title="Belum ada hari libur tercatat"
          description="Tambahkan tanggal merah agar forecast otomatis memakai pola akhir pekan/libur."
        />
      ) : (
        <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {holidays.map((h) => (
            <li
              key={h.holiday_date}
              className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-sm dark:bg-slate-800/45"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{h.name}</div>
                <div
                  className="text-xs tabular-nums"
                  style={{ color: "var(--muted)" }}
                >
                  {formatIsoDateLongId(h.holiday_date)}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Hapus ${h.name}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                onClick={() => setDeleteTarget(h)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        className="flex justify-end border-t pt-3.5"
        style={{ borderColor: "var(--border)" }}
      >
        <button type="button" className="btn-outline" onClick={onClose}>
          Tutup
        </button>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Hapus Hari Libur Nasional"
        message={
          deleteTarget ? (
            <p>
              Hapus <strong>{deleteTarget.name}</strong> (
              {deleteTarget.holiday_date}) dari kalender forecast?
            </p>
          ) : null
        }
        confirmText="Hapus"
        busy={deleting}
      />
    </div>
  );
}

function KitchenConfigModalBody({
  initialConfig,
  onSaved,
  onClose,
}: {
  initialConfig: KitchenOrderConfig;
  onSaved: (cfg: KitchenOrderConfig) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<KitchenOrderConfig>(() => ({ ...initialConfig }));
  const [saving, setSaving] = useState(false);

  function setNum<K extends keyof KitchenOrderConfig>(key: K, raw: string) {
    const val = Number(raw);
    setForm((prev) => ({
      ...prev,
      [key]: Number.isFinite(val) ? val : 0,
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await saveKitchenOrderConfigAction(form);
    setSaving(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    toast("Pengaturan resep & loyang berhasil disimpan.", "success");
    onSaved(res.config ?? form);
    onClose();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
          Gramasi Abon per Box Reguler (gram)
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div>
            <label htmlFor="cfg-so-b" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              SO Bawah
            </label>
            <input id="cfg-so-b" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.soBottomGrams} onChange={(e) => setNum("soBottomGrams", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-so-a" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              SO Atas
            </label>
            <input id="cfg-so-a" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.soTopGrams} onChange={(e) => setNum("soTopGrams", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-sp-b" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              SP Bawah
            </label>
            <input id="cfg-sp-b" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.spBottomGrams} onChange={(e) => setNum("spBottomGrams", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-sp-a" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              SP Atas
            </label>
            <input id="cfg-sp-a" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.spTopGrams} onChange={(e) => setNum("spTopGrams", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-ao" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              AO Total
            </label>
            <input id="cfg-ao" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.aoGrams} onChange={(e) => setNum("aoGrams", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-ap" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              AP Total
            </label>
            <input id="cfg-ap" type="number" min={0} max={5000} step="any" className="input h-9 tabular-nums" value={form.apGrams} onChange={(e) => setNum("apGrams", e.target.value)} />
          </div>
        </div>
      </div>

      <div className="space-y-2.5 border-t pt-3.5" style={{ borderColor: "var(--border)" }}>
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
          Kapasitas Loyang, Resep &amp; Proporsi Sesi
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div>
            <label htmlFor="cfg-abon-loyang" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              Box Abon / Loyang
            </label>
            <input id="cfg-abon-loyang" type="number" min={1} max={100} step={1} className="input h-9 tabular-nums" value={form.boxesPerLoyang} onChange={(e) => setNum("boxesPerLoyang", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-bolu-loyang" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              Box Bolu / Loyang
            </label>
            <input id="cfg-bolu-loyang" type="number" min={1} max={100} step={1} className="input h-9 tabular-nums" value={form.boluBoxesPerLoyang} onChange={(e) => setNum("boluBoxesPerLoyang", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-bolu-resep" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              Loyang Bolu / Resep
            </label>
            <input id="cfg-bolu-resep" type="number" min={1} max={20} step={1} className="input h-9 tabular-nums" value={form.boluLoyangPerRecipe} onChange={(e) => setNum("boluLoyangPerRecipe", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-durian-resep" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              Box Durian / Resep
            </label>
            <input id="cfg-durian-resep" type="number" min={1} max={50} step={1} className="input h-9 tabular-nums" value={form.durianBoxesPerRecipe} onChange={(e) => setNum("durianBoxesPerRecipe", e.target.value)} />
          </div>
          <div>
            <label htmlFor="cfg-morning-share" className="mb-1 block text-xs font-medium" style={{ color: "var(--muted)" }}>
              Porsi Sesi Pagi (%)
            </label>
            <input id="cfg-morning-share" type="number" min={10} max={90} step={1} className="input h-9 tabular-nums" value={form.morningSharePct} onChange={(e) => setNum("morningSharePct", e.target.value)} />
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="cfg-note-text" className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
          Catatan Standar Pesan Dapur
        </label>
        <textarea
          id="cfg-note-text"
          rows={2}
          maxLength={500}
          className="input py-2 text-sm"
          value={form.noteText}
          onChange={(e) => setForm((prev) => ({ ...prev, noteText: e.target.value }))}
        />
      </div>

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:justify-end"
        style={{ borderColor: "var(--border)" }}
      >
        <button type="button" className="btn-outline" disabled={saving} onClick={onClose}>
          Batal
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </div>
    </form>
  );
}

export function ProductionPlanTab({
  isAdmin,
  centralKitchenId,
  locations,
  categories,
  products,
  targetDate,
  shift,
  lookbackDays,
  bufferPct,
  onChangeBufferPct,
  holidayBoosterPct,
  onChangeHolidayBoosterPct,
  subtractCpStock,
  onChangeSubtractCpStock,
  roundToLoyang,
  onChangeRoundToLoyang,
  adjustForStockouts,
  onChangeAdjustForStockouts,
  manualOverrides,
  onChangeManualOverrides,
  productionOverrides,
  onChangeProductionOverrides,
  openRestockRequests,
  onRestockRequestsChanged,
  inputs,
  kitchenConfig,
  loading,
  error,
  onChangeSession,
  onReload,
  onConfigSaved,
  onApplyToProduction,
}: {
  isAdmin: boolean;
  centralKitchenId: string;
  locations: CachedLocationRow[];
  categories: CachedInvCategoryRow[];
  products: CachedInvProductRow[];
  targetDate: string;
  shift: ProductionShift;
  lookbackDays: number;
  bufferPct: number;
  onChangeBufferPct: (v: number) => void;
  holidayBoosterPct: number;
  onChangeHolidayBoosterPct: (v: number) => void;
  subtractCpStock: boolean;
  onChangeSubtractCpStock: (v: boolean) => void;
  roundToLoyang: boolean;
  onChangeRoundToLoyang: (v: boolean) => void;
  adjustForStockouts: boolean;
  onChangeAdjustForStockouts: (v: boolean) => void;
  manualOverrides: Record<string, number>;
  onChangeManualOverrides: React.Dispatch<
    React.SetStateAction<Record<string, number>>
  >;
  productionOverrides: Record<string, number>;
  onChangeProductionOverrides: React.Dispatch<
    React.SetStateAction<Record<string, number>>
  >;
  openRestockRequests: OpenRestockRequestItem[];
  onRestockRequestsChanged: () => void;
  inputs: ForecastInputs;
  kitchenConfig: KitchenOrderConfig;
  loading: boolean;
  error: string | null;
  onChangeSession: (next: {
    targetDate: string;
    shift: ProductionShift;
    lookbackDays: number;
  }) => void;
  onReload: () => void;
  onConfigSaved: (cfg: KitchenOrderConfig) => void;
  onApplyToProduction: (
    items: Array<{ product_id: string; quantity: number }>,
  ) => void;
}) {
  const [orderTitle, setOrderTitle] = useState(() =>
    defaultOrderTitleForShift(shift),
  );
  const [onlyNeedProduction, setOnlyNeedProduction] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [reqBusyId, setReqBusyId] = useState<string | null>(null);

  const setBufferPct = onChangeBufferPct;
  const setHolidayBoosterPct = onChangeHolidayBoosterPct;
  const setSubtractCpStock = onChangeSubtractCpStock;
  const setRoundToLoyang = onChangeRoundToLoyang;
  const setManualOverrides = onChangeManualOverrides;
  const setProductionOverrides = onChangeProductionOverrides;

  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkLoadingStock, setBulkLoadingStock] = useState(false);
  const [bulkProStock, setBulkProStock] = useState<Record<string, number>>({});
  const [waPreview, setWaPreview] = useState<{
    kind: "kitchen" | "outlet";
    text: string;
  } | null>(null);

  const outlets = useMemo(
    () => locations.filter((l) => l.location_type === "outlet"),
    [locations],
  );
  const centralKitchenIds = useMemo(
    () =>
      locations
        .filter((l) => l.location_type === "central_kitchen")
        .map((l) => l.id),
    [locations],
  );

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const normalizedProducts = useMemo<ForecastProduct[]>(
    () =>
      products.map((p) => {
        const cat = p.category_id ? categoryById.get(p.category_id) : undefined;
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          category_id: p.category_id,
          is_perishable: p.is_perishable,
          category: cat
            ? {
                id: cat.id,
                code: cat.code,
                name: cat.name,
                icon: cat.icon,
                color: cat.color,
              }
            : null,
        };
      }),
    [products, categoryById],
  );

  const planCategories = useMemo(
    () => filterProductionPlanCategories(categories),
    [categories],
  );
  const planProducts = useMemo(
    () => filterProductionPlanProducts(normalizedProducts, categories),
    [normalizedProducts, categories],
  );

  const basePlan = useMemo(
    () =>
      computeProductionPlan({
        targetDate,
        shift,
        outlets,
        centralKitchenIds,
        products: planProducts,
        inputs,
        bufferPct,
        holidayBoosterPct,
        morningSharePct: kitchenConfig.morningSharePct,
        subtractCpStock,
        adjustForStockouts,
        manualOverrides,
      }),
    [
      targetDate,
      shift,
      outlets,
      centralKitchenIds,
      planProducts,
      inputs,
      bufferPct,
      holidayBoosterPct,
      kitchenConfig.morningSharePct,
      subtractCpStock,
      adjustForStockouts,
      manualOverrides,
    ],
  );

  const rowsWithFinal = useMemo(() => {
    const roundedMap = roundToLoyang
      ? roundPlanQuantitiesForKitchen(
          basePlan.rows.map((r) => ({
            id: r.product.id,
            sku: r.product.sku,
            rawQty: r.recommendedProductionQty,
          })),
          kitchenConfig,
        )
      : null;

    return basePlan.rows.map((row) => {
      const autoQty = roundedMap
        ? (roundedMap.get(row.product.id) ?? 0)
        : row.recommendedProductionQty;
      const overrideVal = productionOverrides[row.product.id];
      const hasOverride =
        typeof overrideVal === "number" &&
        Number.isFinite(overrideVal) &&
        overrideVal >= 0;
      const finalProductionQty = hasOverride ? Math.floor(overrideVal) : autoQty;
      return {
        ...row,
        autoQty,
        finalProductionQty,
        hasOverride,
      };
    });
  }, [basePlan.rows, roundToLoyang, kitchenConfig, productionOverrides]);

  const finalQtyByProductId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of rowsWithFinal) {
      map[r.product.id] = r.finalProductionQty;
    }
    return map;
  }, [rowsWithFinal]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rowsWithFinal.filter((row) => {
      if (onlyNeedProduction && row.finalProductionQty <= 0) return false;
      if (categoryFilter !== "all" && row.product.category_id !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.product.sku.toLowerCase().includes(q) ||
        row.product.name.toLowerCase().includes(q)
      );
    });
  }, [rowsWithFinal, onlyNeedProduction, categoryFilter, query]);

  const kitchenSummary = useMemo(
    () =>
      computeKitchenOrderSummary(
        rowsWithFinal.map((r) => ({
          sku: r.product.sku,
          qty: r.finalProductionQty,
        })),
        kitchenConfig,
      ),
    [rowsWithFinal, kitchenConfig],
  );

  const summaryStats = useMemo(() => {
    let totalUnits = 0;
    let totalVariants = 0;
    const sources = new Set<ForecastSource>();
    for (const row of rowsWithFinal) {
      if (row.finalProductionQty > 0) {
        totalUnits += row.finalProductionQty;
        totalVariants += 1;
      }
      for (const alloc of Object.values(row.allocations)) {
        if (alloc.forecastSource !== "none") sources.add(alloc.forecastSource);
      }
    }
    const sourceLabel =
      sources.size === 0
        ? "Belum ada data"
        : sources.has("live") && sources.size === 1
          ? "Data Live"
          : sources.has("baseline") && sources.size === 1
            ? "Baseline historis"
            : "Campuran Live + Baseline";
    return { totalUnits, totalVariants, sourceLabel };
  }, [rowsWithFinal]);

  const hasOverrides =
    Object.keys(manualOverrides).length > 0 ||
    Object.keys(productionOverrides).length > 0;

  const activeFilterCount =
    (categoryFilter !== "all" ? 1 : 0) +
    (query.trim() ? 1 : 0) +
    (onlyNeedProduction ? 1 : 0) +
    (lookbackDays !== 56 ? 1 : 0);

  function handleShiftSelect(nextShift: ProductionShift) {
    if (nextShift === shift) return;
    setOrderTitle(defaultOrderTitleForShift(nextShift));
    setManualOverrides({});
    setProductionOverrides({});
    onChangeSession({ targetDate, shift: nextShift, lookbackDays });
  }

  function handleDateChange(nextDate: string) {
    if (!nextDate || nextDate === targetDate) return;
    setManualOverrides({});
    setProductionOverrides({});
    onChangeSession({ targetDate: nextDate, shift, lookbackDays });
  }

  function buildKitchenWaText(): string {
    return formatKitchenOrderWhatsApp({
      orderTitle,
      items: rowsWithFinal.map((r) => ({
        sku: r.product.sku,
        name: r.product.name,
        categoryName: r.product.category?.name ?? null,
        qty: r.finalProductionQty,
      })),
      config: kitchenConfig,
    });
  }

  function buildOutletWaText(): string {
    return formatProductionWhatsApp(basePlan, {
      outlets,
      bufferPct,
      holidayBoosterPct,
      subtractCpStock,
      finalQtyByProductId,
    });
  }

  function handleExportCsv() {
    const csv = buildProductionPlanCsv(
      filteredRows,
      outlets,
      finalQtyByProductId,
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rencana-produksi-${targetDate}-${shift}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("CSV rencana produksi berhasil diunduh.", "success");
  }

  function handleApply() {
    const draft = rowsWithFinal
      .filter((r) => r.finalProductionQty > 0)
      .map((r) => ({
        product_id: r.product.id,
        quantity: r.finalProductionQty,
      }));
    if (draft.length === 0) {
      toast("Tidak ada item dengan order produksi > 0.", "info");
      return;
    }
    onApplyToProduction(draft);
  }

  async function handleOpenBulkTransfer() {
    if (!centralKitchenId) {
      toast("Lokasi Central Kitchen (PRO) tidak ditemukan.", "error");
      return;
    }
    setBulkLoadingStock(true);
    const res = await loadCentralKitchenStockSummaryAction(centralKitchenId);
    setBulkLoadingStock(false);
    if (res.error) {
      toast(res.error, "error");
      return;
    }
    setBulkProStock(res.stockByProduct);
    setBulkOpen(true);
  }

  const dayTypeBadge =
    basePlan.targetInfo.dayType === "holiday"
      ? {
          label: `Hari Libur Nasional: ${basePlan.targetInfo.holidayName ?? "-"}`,
          cls: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300",
          dot: "bg-red-500",
        }
      : basePlan.targetInfo.dayType === "weekend"
        ? {
            label: "Pola Weekend (Jumat–Minggu)",
            cls: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
            dot: "bg-amber-500",
          }
        : {
            label: "Pola Weekday (Senin–Kamis)",
            cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
            dot: "bg-emerald-500",
          };

  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor="plan-target-date"
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Tanggal Target
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Tanggal sebelumnya"
                  className="btn-outline h-9 w-9 p-0 shrink-0"
                  disabled={loading}
                  onClick={() => handleDateChange(shiftIsoDate(targetDate, -1))}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </button>
                <input
                  id="plan-target-date"
                  type="date"
                  className="input h-9"
                  value={targetDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                />
                <button
                  type="button"
                  aria-label="Tanggal berikutnya"
                  className="btn-outline h-9 w-9 p-0 shrink-0"
                  disabled={loading}
                  onClick={() => handleDateChange(shiftIsoDate(targetDate, 1))}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div>
              <span
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--muted)" }}
              >
                Sesi Produksi
              </span>
              <div
                role="tablist"
                aria-label="Pilih sesi produksi"
                className="inline-flex rounded-xl p-1"
                style={{ backgroundColor: "var(--bg)" }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={shift === "morning"}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    shift === "morning"
                      ? "bg-brand text-white"
                      : "text-slate-600 hover:bg-[var(--hover)] dark:text-slate-300",
                  )}
                  onClick={() => handleShiftSelect("morning")}
                >
                  Pagi · 07:00
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shift === "afternoon"}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    shift === "afternoon"
                      ? "bg-brand text-white"
                      : "text-slate-600 hover:bg-[var(--hover)] dark:text-slate-300",
                  )}
                  onClick={() => handleShiftSelect("afternoon")}
                >
                  Sore · 15:00
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button
                  type="button"
                  className="btn-outline h-9 text-xs"
                  onClick={() => setHolidaysOpen(true)}
                >
                  <CalendarDays size={14} aria-hidden="true" />
                  Hari Libur ({inputs.holidays.length})
                </button>
                <button
                  type="button"
                  className="btn-outline h-9 text-xs"
                  onClick={() => setConfigOpen(true)}
                >
                  <Settings2 size={14} aria-hidden="true" />
                  Resep &amp; Loyang
                </button>
              </>
            )}
            <button
              type="button"
              className="btn-outline h-9 text-xs"
              disabled={loading}
              onClick={onReload}
            >
              <RotateCw
                size={14}
                className={cn(loading && "motion-safe:animate-spin")}
                aria-hidden="true"
              />
              {loading ? "Memuat..." : "Hitung Ulang"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-medium text-[color:var(--fg)]">
            {formatIsoDateLongId(targetDate)} ·{" "}
            <span style={{ color: "var(--muted)" }}>
              {shift === "morning"
                ? `Jual 07:00–15:00 WIB (porsi ${kitchenConfig.morningSharePct}%)`
                : `Jual 15:00–07:00 WIB (porsi ${100 - kitchenConfig.morningSharePct}%)`}
            </span>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
              dayTypeBadge.cls,
            )}
          >
            <span
              className={cn("h-1.5 w-1.5 rounded-full", dayTypeBadge.dot)}
              aria-hidden="true"
            />
            {dayTypeBadge.label}
          </span>
        </div>
      </div>

      {error && (
        <ErrorState
          title="Gagal memuat data forecast"
          message={error}
          onRetry={onReload}
        />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <PlanKpiCard
          label="Order Produksi"
          value={summaryStats.totalUnits.toLocaleString("id-ID")}
          subtext={roundToLoyang ? "sudah dibulatkan loyang" : "tanpa pembulatan"}
          accent={summaryStats.totalUnits > 0}
        />
        <PlanKpiCard
          label="Varian Diproduksi"
          value={summaryStats.totalVariants.toLocaleString("id-ID")}
          subtext={`dari ${planProducts.length} SKU harian`}
        />
        <PlanKpiCard
          label="Permintaan Outlet"
          value={basePlan.summary.totalOutletUnits.toLocaleString("id-ID")}
          subtext={`${outlets.length} outlet aktif`}
        />
        <PlanKpiCard
          label="Sumber Data"
          value={summaryStats.sourceLabel}
          subtext={`lookback ${lookbackDays} hari`}
        />
      </div>

      <section className="card space-y-3 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-semibold">
              Order Dapur &amp; Gramasi Abon
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Ringkasan loyang, keseimbangan resep, dan takaran abon siap kirim ke dapur.
            </p>
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="kitchen-order-title" className="sr-only">
              Judul order dapur
            </label>
            <input
              id="kitchen-order-title"
              type="text"
              className="input h-9 text-sm font-semibold"
              value={orderTitle}
              onChange={(e) => setOrderTitle(e.target.value)}
              placeholder="Orderan ke-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="rounded-xl bg-slate-50/90 p-3 space-y-2 dark:bg-slate-800/45">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                Loyang &amp; Resep
              </span>
            </div>
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Abon Gulung</span>
                <strong className="text-[color:var(--fg)]">
                  {formatLoyangCount(kitchenSummary.totalLoyang)} loyang (
                  {formatLoyangCount(kitchenSummary.totalAbonRegularEq)} eq)
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Bolu Susu</span>
                <div className="flex items-center gap-2">
                  <strong className="text-[color:var(--fg)]">
                    {formatLoyangCount(kitchenSummary.boluTotalRecipes)} resep (
                    {kitchenSummary.boluTotalBoxes} box)
                  </strong>
                  <BalanceStatusDot
                    balanced={kitchenSummary.boluIsRecipeBalanced}
                    label={kitchenSummary.boluIsRecipeBalanced ? "Pas" : "Sisa"}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>Durian Sobek</span>
                <div className="flex items-center gap-2">
                  <strong className="text-[color:var(--fg)]">
                    {formatLoyangCount(kitchenSummary.durianTotalRecipes)} resep (
                    {formatLoyangCount(kitchenSummary.durianRegularEq)} eq)
                  </strong>
                  <BalanceStatusDot
                    balanced={kitchenSummary.durianIsRecipeBalanced}
                    label={kitchenSummary.durianIsRecipeBalanced ? "Pas" : "Sisa"}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50/90 p-3 space-y-2 lg:col-span-2 dark:bg-slate-800/45">
            <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
              Gramasi Pemakaian Abon
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs tabular-nums">
              <div>
                <span style={{ color: "var(--muted)" }}>SO Bawah</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.soBottomTotalGrams)}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>SO Atas</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.soTopTotalGrams)}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>SP Bawah</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.spBottomTotalGrams)}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>SP Atas</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.spTopTotalGrams)}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>AO</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.aoTotalGrams)}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>AP</span>
                <div className="font-bold text-[color:var(--fg)]">
                  {formatGrams(kitchenSummary.apTotalGrams)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-outline h-9 text-xs"
            onClick={() =>
              setWaPreview({ kind: "kitchen", text: buildKitchenWaText() })
            }
          >
            <MessageCircle size={14} aria-hidden="true" />
            Order Dapur (WA)
          </button>
          <button
            type="button"
            className="btn-outline h-9 text-xs"
            onClick={() =>
              setWaPreview({ kind: "outlet", text: buildOutletWaText() })
            }
          >
            <Copy size={14} aria-hidden="true" />
            Distribusi Outlet (WA)
          </button>
          <button
            type="button"
            className="btn-outline h-9 text-xs"
            onClick={handleExportCsv}
          >
            <Download size={14} aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            className="btn-outline h-9 text-xs sm:ml-auto"
            onClick={() => void handleOpenBulkTransfer()}
            disabled={bulkLoadingStock || basePlan.summary.totalOutletUnits <= 0}
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
            {bulkLoadingStock ? "Memuat Stok..." : "Buat Transfer Massal"}
          </button>
          <button
            type="button"
            className="btn-primary h-9 text-xs"
            onClick={handleApply}
            disabled={summaryStats.totalUnits <= 0}
          >
            <Factory size={14} aria-hidden="true" />
            Isi ke Form Produksi
          </button>
        </div>
      </section>

      <div className="card p-3 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <MobileFilterToggle
            open={filterOpen}
            onToggle={() => setFilterOpen((o) => !o)}
            activeCount={activeFilterCount}
            desktopTitle="Parameter & Filter Forecast"
            loading={loading}
          />
          {hasOverrides && (
            <button
              type="button"
              className="btn-ghost h-8 px-2 text-xs text-red-600 dark:text-red-400"
              onClick={() => {
                setManualOverrides({});
                setProductionOverrides({});
                toast("Semua override manual direset.", "info");
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset Override
            </button>
          )}
        </div>

        <div className={cn("space-y-3", !filterOpen && "hidden sm:block")}>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <label htmlFor="plan-search" className="sr-only">
                Cari SKU atau produk
              </label>
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <input
                id="plan-search"
                type="search"
                className={cn("input h-9 pl-9", query && "pr-8")}
                placeholder="Cari SKU atau nama produk..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                  onClick={() => setQuery("")}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div>
              <label htmlFor="plan-category" className="sr-only">
                Filter kategori
              </label>
              <select
                id="plan-category"
                className="input h-9"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">Semua Kategori Harian</option>
                {planCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="plan-lookback" className="sr-only">
                Lookback hari
              </label>
              <select
                id="plan-lookback"
                className="input h-9"
                value={lookbackDays}
                onChange={(e) =>
                  onChangeSession({
                    targetDate,
                    shift,
                    lookbackDays: Number(e.target.value),
                  })
                }
              >
                <option value={14}>Lookback 14 hari</option>
                <option value={28}>Lookback 28 hari</option>
                <option value={56}>Lookback 56 hari</option>
                <option value={84}>Lookback 84 hari</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="plan-buffer"
                  className="mb-0.5 block text-[11px] font-medium"
                  style={{ color: "var(--muted)" }}
                >
                  Buffer (%)
                </label>
                <input
                  id="plan-buffer"
                  type="number"
                  min={0}
                  max={200}
                  className="input h-9 tabular-nums"
                  value={bufferPct}
                  onChange={(e) => setBufferPct(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div>
                <label
                  htmlFor="plan-booster"
                  className="mb-0.5 block text-[11px] font-medium"
                  style={{ color: "var(--muted)" }}
                >
                  Libur (%)
                </label>
                <input
                  id="plan-booster"
                  type="number"
                  min={0}
                  max={200}
                  className="input h-9 tabular-nums"
                  value={holidayBoosterPct}
                  onChange={(e) =>
                    setHolidayBoosterPct(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label htmlFor="plan-subtract-cp" className="inline-flex cursor-pointer items-center gap-2">
              <input
                id="plan-subtract-cp"
                type="checkbox"
                className="h-4 w-4 rounded accent-brand"
                checked={subtractCpStock}
                onChange={(e) => setSubtractCpStock(e.target.checked)}
              />
              <span>Kurangi stok Central Kitchen</span>
            </label>
            <label htmlFor="plan-round-loyang" className="inline-flex cursor-pointer items-center gap-2">
              <input
                id="plan-round-loyang"
                type="checkbox"
                className="h-4 w-4 rounded accent-brand"
                checked={roundToLoyang}
                onChange={(e) => setRoundToLoyang(e.target.checked)}
              />
              <span>Bulatkan ke loyang &amp; resep</span>
            </label>
            <label htmlFor="plan-only-need" className="inline-flex cursor-pointer items-center gap-2">
              <input
                id="plan-only-need"
                type="checkbox"
                className="h-4 w-4 rounded accent-brand"
                checked={onlyNeedProduction}
                onChange={(e) => setOnlyNeedProduction(e.target.checked)}
              />
              <span>Hanya yang perlu diproduksi</span>
            </label>
            <label htmlFor="plan-adjust-stockouts" className="inline-flex cursor-pointer items-center gap-2">
              <input
                id="plan-adjust-stockouts"
                type="checkbox"
                className="h-4 w-4 rounded accent-brand"
                checked={adjustForStockouts}
                onChange={(e) => onChangeAdjustForStockouts(e.target.checked)}
              />
              <span>Koreksi hari stockout (+maks 35%)</span>
            </label>
          </div>
        </div>
      </div>

      {openRestockRequests.length > 0 && (
        <section className="card space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                <MessageSquarePlus size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">
                  Request Tambahan Outlet ({openRestockRequests.length})
                </h2>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Tambahkan langsung ke alokasi override atau tandai selesai jika
                  sudah dipenuhi.
                </p>
              </div>
            </div>
          </div>
          <ul className="space-y-2">
            {openRestockRequests.map((req) => {
              const cellKey = `${req.product_id}:${req.outlet_id}`;
              const currentFinal =
                basePlan.rows.find((r) => r.product.id === req.product_id)
                  ?.allocations[req.outlet_id]?.finalQty ?? 0;
              return (
                <li
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs dark:bg-slate-800/45"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">
                      {req.sku} — {req.product_name}{" "}
                      <span className="tabular-nums text-red-600 dark:text-red-400">
                        +{req.requested_qty} {req.unit}
                      </span>
                    </div>
                    <div style={{ color: "var(--muted)" }}>
                      {req.outlet_label} · Butuh {formatDateKeyID(req.needed_date)}{" "}
                      ({DELIVERY_SESSION_LABELS[req.needed_session]})
                      {req.notes ? ` · ${req.notes}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      onClick={() => {
                        setManualOverrides((prev) => ({
                          ...prev,
                          [cellKey]:
                            (prev[cellKey] ?? currentFinal) + req.requested_qty,
                        }));
                        toast(
                          `+${req.requested_qty} ${req.unit} ${req.sku} ditambahkan ke override ${req.outlet_label}.`,
                          "success",
                        );
                      }}
                    >
                      <Plus size={13} aria-hidden="true" />
                      Terapkan ke Override
                    </button>
                    <button
                      type="button"
                      className="btn-outline h-8 px-2.5 text-xs"
                      disabled={reqBusyId === req.id}
                      onClick={async () => {
                        setReqBusyId(req.id);
                        const res = await updateRestockRequestStatusAction(
                          req.id,
                          "fulfilled",
                        );
                        setReqBusyId(null);
                        if ("error" in res && res.error) {
                          toast(res.error, "error");
                          return;
                        }
                        toast("Request tambahan ditandai selesai.", "success");
                        onRestockRequestsChanged();
                      }}
                    >
                      <CheckCircle2 size={13} aria-hidden="true" />
                      Selesai
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {filteredRows.length === 0 ? (
        <EmptyState
          icon={Factory}
          title="Tidak ada item rencana produksi"
          description="Sesuaikan filter pencarian/kategori atau matikan filter 'Hanya yang perlu diproduksi'."
        />
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {filteredRows.map((row) => (
              <div key={row.product.id} className="card space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {row.product.name}
                    </div>
                    <div
                      className="text-xs tabular-nums"
                      style={{ color: "var(--muted)" }}
                    >
                      {row.product.sku} · Stok CP: {row.cpStock} · Kirim:{" "}
                      {row.totalOutletNeed} · Saran:{" "}
                      {row.recommendedProductionQty}
                    </div>
                  </div>
                  <div className="w-24 shrink-0">
                    <label
                      htmlFor={`mob-prod-${row.product.id}`}
                      className="mb-0.5 block text-[11px] font-semibold"
                      style={{ color: "var(--muted)" }}
                    >
                      Order ({row.product.unit})
                    </label>
                    <input
                      id={`mob-prod-${row.product.id}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className={cn(
                        "input h-9 text-center font-bold tabular-nums",
                        row.hasOverride && "ring-2 ring-amber-400",
                      )}
                      value={row.finalProductionQty}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === "") {
                          setProductionOverrides((prev) => {
                            const next = { ...prev };
                            delete next[row.product.id];
                            return next;
                          });
                          return;
                        }
                        const num = Math.max(0, Math.floor(Number(raw) || 0));
                        setProductionOverrides((prev) => ({
                          ...prev,
                          [row.product.id]: num,
                        }));
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-800/45">
                  {outlets.map((outlet) => {
                    const alloc = row.allocations[outlet.id];
                    if (!alloc) return null;
                    const cellKey = `${row.product.id}:${outlet.id}`;
                    return (
                      <div key={outlet.id} className="space-y-0.5">
                        <label
                          htmlFor={`mob-cell-${cellKey}`}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="font-semibold">
                            {resolveLocationCode(outlet)}
                          </span>
                          <span
                            className="tabular-nums"
                            style={{ color: "var(--muted)" }}
                          >
                            S:{alloc.currentStock} O:{alloc.inTransitQty}
                          </span>
                        </label>
                        <input
                          id={`mob-cell-${cellKey}`}
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          className={cn(
                            "input h-8 text-center text-xs tabular-nums",
                            alloc.isOverridden && "ring-2 ring-amber-400",
                          )}
                          value={alloc.finalQty}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") {
                              setManualOverrides((prev) => {
                                const next = { ...prev };
                                delete next[cellKey];
                                return next;
                              });
                              return;
                            }
                            setManualOverrides((prev) => ({
                              ...prev,
                              [cellKey]: Math.max(0, Math.floor(Number(raw) || 0)),
                            }));
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="min-w-[180px]">Produk</th>
                  <th className="text-right whitespace-nowrap">Stok CP</th>
                  {outlets.map((outlet) => (
                    <th key={outlet.id} className="text-center whitespace-nowrap">
                      {resolveLocationCode(outlet)}
                    </th>
                  ))}
                  <th className="text-right whitespace-nowrap">Kirim</th>
                  <th className="text-right whitespace-nowrap">Saran</th>
                  <th className="text-center whitespace-nowrap">Order Final</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.product.id} className="tabular-nums">
                    <td>
                      <div className="font-semibold text-sm">{row.product.name}</div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {row.product.sku} · {row.product.unit}
                      </div>
                    </td>
                    <td className="text-right font-medium">{row.cpStock}</td>
                    {outlets.map((outlet) => {
                      const alloc = row.allocations[outlet.id];
                      const cellKey = `${row.product.id}:${outlet.id}`;
                      return (
                        <td key={outlet.id} className="text-center">
                          <label htmlFor={`desk-cell-${cellKey}`} className="sr-only">
                            {row.product.name} untuk {outlet.name}
                          </label>
                          <input
                            id={`desk-cell-${cellKey}`}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            className={cn(
                              "input mx-auto h-8 w-16 px-1.5 text-center text-xs tabular-nums",
                              alloc?.isOverridden && "ring-2 ring-amber-400",
                            )}
                            value={alloc?.finalQty ?? 0}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === "") {
                                setManualOverrides((prev) => {
                                  const next = { ...prev };
                                  delete next[cellKey];
                                  return next;
                                });
                                return;
                              }
                              setManualOverrides((prev) => ({
                                ...prev,
                                [cellKey]: Math.max(0, Math.floor(Number(raw) || 0)),
                              }));
                            }}
                          />
                          <div
                            className="mt-0.5 text-[10px] whitespace-nowrap"
                            style={{ color: "var(--muted)" }}
                          >
                            S:{alloc?.currentStock ?? 0} O:{alloc?.inTransitQty ?? 0}
                            {alloc && alloc.stockoutCount > 0 && (
                              <span
                                className="ml-1 font-semibold text-amber-700 dark:text-amber-300"
                                title="Jumlah sesi historis mengalami stockout"
                              >
                                SO:{alloc.stockoutCount}x
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="text-right font-medium">
                      {row.totalOutletNeed}
                    </td>
                    <td className="text-right" style={{ color: "var(--muted)" }}>
                      {row.recommendedProductionQty}
                    </td>
                    <td className="text-center">
                      <label htmlFor={`desk-prod-${row.product.id}`} className="sr-only">
                        Order produksi final {row.product.name}
                      </label>
                      <input
                        id={`desk-prod-${row.product.id}`}
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        className={cn(
                          "input mx-auto h-9 w-20 px-2 text-center font-bold tabular-nums",
                          row.hasOverride
                            ? "ring-2 ring-amber-400"
                            : row.finalProductionQty > 0
                              ? "text-red-600 dark:text-red-400"
                              : "",
                        )}
                        value={row.finalProductionQty}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            setProductionOverrides((prev) => {
                              const next = { ...prev };
                              delete next[row.product.id];
                              return next;
                            });
                            return;
                          }
                          setProductionOverrides((prev) => ({
                            ...prev,
                            [row.product.id]: Math.max(0, Math.floor(Number(raw) || 0)),
                          }));
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <WaPreviewModal preview={waPreview} onClose={() => setWaPreview(null)} />

      {isAdmin && (
        <>
          <Modal
            open={holidaysOpen}
            onClose={() => setHolidaysOpen(false)}
            title="Kelola Hari Libur Nasional"
            size="md"
          >
            {holidaysOpen && (
              <HolidaysModalBody
                holidays={inputs.holidays}
                defaultDate={targetDate}
                onChanged={onReload}
                onClose={() => setHolidaysOpen(false)}
              />
            )}
          </Modal>

          <Modal
            open={configOpen}
            onClose={() => setConfigOpen(false)}
            title="Pengaturan Resep & Loyang Dapur"
            size="lg"
          >
            {configOpen && (
              <KitchenConfigModalBody
                initialConfig={kitchenConfig}
                onSaved={onConfigSaved}
                onClose={() => setConfigOpen(false)}
              />
            )}
          </Modal>
        </>
      )}

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Preview Transfer Massal dari PRO"
        size="xl"
      >
        {bulkOpen && (
          <BulkTransferModalBody
            centralKitchenId={centralKitchenId}
            targetDate={targetDate}
            shift={shift}
            outlets={outlets}
            planRows={basePlan.rows}
            proStockByProduct={bulkProStock}
            onCreated={() => {
              setBulkOpen(false);
              onReload();
            }}
            onClose={() => setBulkOpen(false)}
          />
        )}
      </Modal>
    </div>
  );
}

function BulkTransferModalBody({
  centralKitchenId,
  targetDate,
  shift,
  outlets,
  planRows,
  proStockByProduct,
  onCreated,
  onClose,
}: {
  centralKitchenId: string;
  targetDate: string;
  shift: ProductionShift;
  outlets: ForecastLocation[];
  planRows: ForecastProductRow[];
  proStockByProduct: Record<string, number>;
  onCreated: () => void;
  onClose: () => void;
}) {
  const neededRows = useMemo(
    () => planRows.filter((r) => r.totalOutletNeed > 0),
    [planRows],
  );

  const [allocDraft, setAllocDraft] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const row of neededRows) {
      for (const outlet of outlets) {
        const qty = row.allocations[outlet.id]?.finalQty ?? 0;
        if (qty > 0) {
          init[`${row.product.id}:${outlet.id}`] = qty;
        }
      }
    }
    return init;
  });
  const [notes, setNotes] = useState(
    `Distribusi Rencana Produksi ${targetDate} (${shift === "morning" ? "Pagi" : "Sore"})`,
  );
  const [submitting, setSubmitting] = useState(false);

  const rowTotals = useMemo(() => {
    const map = new Map<string, { allocated: number; avail: number; short: boolean }>();
    for (const row of neededRows) {
      let allocated = 0;
      for (const outlet of outlets) {
        allocated += allocDraft[`${row.product.id}:${outlet.id}`] ?? 0;
      }
      const avail = proStockByProduct[row.product.id] ?? 0;
      map.set(row.product.id, {
        allocated,
        avail,
        short: allocated > avail,
      });
    }
    return map;
  }, [neededRows, outlets, allocDraft, proStockByProduct]);

  const hasShortage = useMemo(
    () => Array.from(rowTotals.values()).some((v) => v.short),
    [rowTotals],
  );

  const destinationSummary = useMemo(() => {
    let outletsCount = 0;
    let totalUnits = 0;
    for (const outlet of outlets) {
      let outletQty = 0;
      for (const row of neededRows) {
        outletQty += allocDraft[`${row.product.id}:${outlet.id}`] ?? 0;
      }
      if (outletQty > 0) {
        outletsCount += 1;
        totalUnits += outletQty;
      }
    }
    return { outletsCount, totalUnits };
  }, [outlets, neededRows, allocDraft]);

  function autoClampToProStock() {
    const next: Record<string, number> = {};
    for (const row of neededRows) {
      let remaining = proStockByProduct[row.product.id] ?? 0;
      for (const outlet of outlets) {
        const key = `${row.product.id}:${outlet.id}`;
        const desired = allocDraft[key] ?? 0;
        if (desired <= 0 || remaining <= 0) continue;
        const take = Math.min(desired, remaining);
        next[key] = take;
        remaining -= take;
      }
    }
    setAllocDraft(next);
    toast("Alokasi disesuaikan ke stok PRO tersedia (berurutan per outlet).", "info");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (hasShortage) {
      toast(
        "Stok PRO belum cukup untuk total alokasi yang bertanda merah. Kurangi qty atau klik 'Sesuaikan ke Stok PRO'.",
        "error",
      );
      return;
    }

    const transfers = outlets
      .map((outlet) => ({
        to_location_id: outlet.id,
        items: neededRows
          .map((row) => ({
            product_id: row.product.id,
            quantity: allocDraft[`${row.product.id}:${outlet.id}`] ?? 0,
          }))
          .filter((it) => it.quantity > 0),
      }))
      .filter((tr) => tr.items.length > 0);

    if (transfers.length === 0) {
      toast("Minimal satu item outlet harus bernilai > 0.", "error");
      return;
    }

    setSubmitting(true);
    const res = await createBulkTransfersFromPlanAction({
      from_location_id: centralKitchenId,
      notes: notes.trim() || null,
      transfers,
    });
    setSubmitting(false);

    if (res.error) {
      toast(res.error, "error");
      return;
    }
    const createdCount = res.created?.length ?? transfers.length;
    toast(
      `${createdCount} surat transfer pending berhasil dibuat dari PRO.`,
      "success",
    );
    onCreated();
  }

  if (neededRows.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          embedded
          icon={ArrowLeftRight}
          title="Tidak ada alokasi distribusi"
          description="Seluruh outlet sudah tercukupi oleh stok aktif & transfer berjalan."
        />
        <div className="flex justify-end">
          <button type="button" className="btn-outline" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-xl bg-slate-50/90 p-3 text-xs space-y-1 dark:bg-slate-800/45">
        <div className="font-semibold text-[color:var(--fg)]">
          Transfer 2-arah berstatus <code>pending</code> (FEFO otomatis dari PRO)
        </div>
        <p style={{ color: "var(--muted)" }}>
          Stok PRO langsung di-reserve per batch terawal kedaluwarsa. Anda tetap
          bisa memeriksa atau mengedit masing-masing surat di menu Transfer Stok
          sebelum mengklik Kirim.
        </p>
      </div>

      {hasShortage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <span>
            Sebagian item melebihi stok PRO aktif yang tersedia saat ini.
            Sesuaikan angka alokasi atau gunakan penyesuaian otomatis.
          </span>
          <button
            type="button"
            className="btn-outline h-8 px-2.5 text-xs bg-[var(--card)]"
            onClick={autoClampToProStock}
          >
            Sesuaikan ke Stok PRO
          </button>
        </div>
      )}

      <div>
        <label
          htmlFor="bulk-transfer-notes"
          className="mb-1 block text-xs font-semibold"
          style={{ color: "var(--muted)" }}
        >
          Catatan Surat Transfer
        </label>
        <input
          id="bulk-transfer-notes"
          type="text"
          maxLength={500}
          className="input h-9"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className="max-h-[45dvh] overflow-auto rounded-xl bg-slate-50/70 p-2 dark:bg-slate-800/35">
        <table className="table text-xs">
          <thead>
            <tr>
              <th className="min-w-[160px]">Produk</th>
              <th className="text-right whitespace-nowrap">Stok PRO</th>
              <th className="text-right whitespace-nowrap">Total Kirim</th>
              {outlets.map((o) => (
                <th key={o.id} className="text-center whitespace-nowrap">
                  {resolveLocationCode(o)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {neededRows.map((row) => {
              const info = rowTotals.get(row.product.id) ?? {
                allocated: 0,
                avail: 0,
                short: false,
              };
              return (
                <tr key={row.product.id} className="tabular-nums">
                  <td>
                    <div className="font-semibold">{row.product.name}</div>
                    <div style={{ color: "var(--muted)" }}>
                      {row.product.sku} · {row.product.unit}
                    </div>
                  </td>
                  <td className="text-right font-semibold">{info.avail}</td>
                  <td
                    className={cn(
                      "text-right font-bold",
                      info.short
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-700 dark:text-emerald-300",
                    )}
                  >
                    {info.allocated}
                    {info.short ? " (!)" : ""}
                  </td>
                  {outlets.map((outlet) => {
                    const key = `${row.product.id}:${outlet.id}`;
                    return (
                      <td key={outlet.id} className="text-center">
                        <label htmlFor={`bulk-${key}`} className="sr-only">
                          {row.product.sku} ke {outlet.name}
                        </label>
                        <input
                          id={`bulk-${key}`}
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          className={cn(
                            "input mx-auto h-8 w-14 px-1 text-center text-xs tabular-nums",
                            info.short &&
                              (allocDraft[key] ?? 0) > 0 &&
                              "ring-1 ring-red-400",
                          )}
                          value={allocDraft[key] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.floor(Number(e.target.value) || 0),
                            );
                            setAllocDraft((prev) => ({
                              ...prev,
                              [key]: val,
                            }));
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:items-center sm:justify-between"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
          Target:{" "}
          <strong className="text-[color:var(--fg)]">
            {destinationSummary.outletsCount} outlet
          </strong>{" "}
          · Total{" "}
          <strong className="text-[color:var(--fg)]">
            {destinationSummary.totalUnits.toLocaleString("id-ID")} unit
          </strong>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button
            type="button"
            className="btn-outline"
            disabled={submitting}
            onClick={onClose}
          >
            Batal
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={
              submitting ||
              hasShortage ||
              destinationSummary.outletsCount === 0
            }
          >
            <ArrowLeftRight size={15} aria-hidden="true" />
            {submitting
              ? "Membuat..."
              : `Buat ${destinationSummary.outletsCount} Transfer Pending`}
          </button>
        </div>
      </div>
    </form>
  );
}
