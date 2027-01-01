"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ArrowRight, Plus } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { isoToWIBDisplay } from "@/lib/date";
import type { CachedLocationRow } from "@/lib/mastersCache";
import { cn } from "@/lib/utils";
import {
  getTransferStatusClass,
  TRANSFER_MODE_LABEL,
  TRANSFER_STATUS_LABEL,
  type InvTransferBoxKey,
  type InvTransferMode,
  type InvTransferStatus,
} from "./transferUtils";

export type TransferListItem = {
  id: string;
  code: string;
  mode: InvTransferMode;
  status: InvTransferStatus;
  fromLabel: string;
  toLabel: string;
  itemCount: number;
  totalQty: number;
  totalLoss: number;
  createdAt: string;
};

function StatusBadge({ status }: { status: InvTransferStatus }) {
  const style = getTransferStatusClass(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        style.pillClass,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dotClass)} aria-hidden="true" />
      {TRANSFER_STATUS_LABEL[status]}
    </span>
  );
}

export function TransfersClient({
  box,
  canHaveOutletBoxes,
  statusFilter,
  outletFilter,
  locations,
  rows,
  incomingCount,
  outgoingCount,
  loadError,
}: {
  box: InvTransferBoxKey;
  canHaveOutletBoxes: boolean;
  statusFilter: string;
  outletFilter: string;
  locations: CachedLocationRow[];
  rows: TransferListItem[];
  incomingCount: number;
  outgoingCount: number;
  loadError: string | null;
}) {
  const router = useRouter();

  const tabs: Array<{ key: InvTransferBoxKey; label: string; badge?: number }> = [
    ...(canHaveOutletBoxes
      ? [
          { key: "incoming" as const, label: "Masuk", badge: incomingCount },
          { key: "outgoing" as const, label: "Keluar", badge: outgoingCount },
        ]
      : []),
    { key: "history", label: "Riwayat" },
    { key: "all", label: "Semua" },
  ];

  function pushParams(next: {
    box?: InvTransferBoxKey;
    status?: string;
    outlet?: string;
  }) {
    const params = new URLSearchParams();
    const targetBox = next.box ?? box;
    params.set("box", targetBox);
    if (targetBox === "all") {
      const s = next.status ?? statusFilter;
      const o = next.outlet ?? outletFilter;
      if (s) params.set("status", s);
      if (o) params.set("outlet", o);
    }
    router.push(`/inventory/transfers?${params.toString()}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Transfer Stok
          </h1>
          <p
            className="mt-0.5 text-xs sm:text-sm"
            style={{ color: "var(--muted)" }}
          >
            Kelola perpindahan stok antar Central Kitchen dan outlet dengan
            konfirmasi terima parsial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton />
          <Link href="/inventory/transfers/new" className="btn-primary h-9 text-xs sm:text-sm">
            <Plus size={15} aria-hidden="true" />
            Buat Transfer
          </Link>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Kotak transfer"
        className="inline-flex flex-wrap gap-1 rounded-xl p-1"
        style={{ backgroundColor: "var(--hover)" }}
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={box === tab.key}
            onClick={() => pushParams({ box: tab.key })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
              box === tab.key
                ? "bg-brand text-white"
                : "text-slate-700 hover:bg-[var(--card)]/70 dark:text-slate-300",
            )}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge > 0 && (
              <span
                className={cn(
                  "inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                  box === tab.key
                    ? "bg-white/25 text-white"
                    : "bg-red-600 text-white",
                )}
              >
                {tab.badge > 99 ? "99+" : tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {box === "all" && (
        <div className="card p-3 sm:p-3.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="tr-filter-status" className="label">
                Status
              </label>
              <select
                id="tr-filter-status"
                className="input mt-1 h-9"
                value={statusFilter}
                onChange={(e) => pushParams({ status: e.target.value })}
              >
                <option value="">Semua Status</option>
                {(
                  Object.keys(TRANSFER_STATUS_LABEL) as InvTransferStatus[]
                ).map((s) => (
                  <option key={s} value={s}>
                    {TRANSFER_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-filter-outlet" className="label">
                Lokasi Terlibat
              </label>
              <select
                id="tr-filter-outlet"
                className="input mt-1 h-9"
                value={outletFilter}
                onChange={(e) => pushParams({ outlet: e.target.value })}
              >
                <option value="">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code ? `${loc.code} · ${loc.name}` : loc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {loadError ? (
        <ErrorState title="Gagal memuat daftar transfer" message={loadError} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="Belum ada transfer"
          description={
            box === "incoming"
              ? "Tidak ada kiriman masuk yang menunggu konfirmasi saat ini."
              : box === "outgoing"
                ? "Tidak ada kiriman keluar yang sedang berjalan."
                : "Belum ada data transfer yang sesuai dengan filter."
          }
          action={
            <Link href="/inventory/transfers/new" className="btn-primary">
              <Plus size={15} aria-hidden="true" />
              Buat Transfer Baru
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {rows.map((row) => (
              <Link
                key={row.id}
                href={`/inventory/transfers/${row.id}`}
                className="card block space-y-2 p-3.5 transition hover:bg-[var(--hover)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold truncate">
                      {row.code}
                    </div>
                    <div
                      className="text-xs"
                      style={{ color: "var(--muted)" }}
                    >
                      {isoToWIBDisplay(row.createdAt)}
                    </div>
                  </div>
                  <StatusBadge status={row.status} />
                </div>
                <div className="rounded-xl bg-slate-50/90 px-3 py-2 text-xs space-y-1 dark:bg-slate-800/45">
                  <div className="font-medium truncate">
                    {row.fromLabel} → {row.toLabel}
                  </div>
                  <div
                    className="flex items-center justify-between gap-2 tabular-nums"
                    style={{ color: "var(--muted)" }}
                  >
                    <span>
                      {row.itemCount} item · {row.totalQty} unit
                    </span>
                    {row.totalLoss > 0 && (
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        Susut {row.totalLoss}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>

          <div className="hidden sm:block card overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Rute</th>
                  <th>Mode</th>
                  <th className="text-right">Qty</th>
                  <th>Status</th>
                  <th>Dibuat (WIB)</th>
                  <th className="text-right">Detail</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="tabular-nums">
                    <td className="font-mono text-xs font-bold">
                      <Link
                        href={`/inventory/transfers/${row.id}`}
                        className="hover:underline text-[color:var(--fg)]"
                      >
                        {row.code}
                      </Link>
                    </td>
                    <td className="text-xs">
                      {row.fromLabel} → {row.toLabel}
                    </td>
                    <td
                      className="text-xs whitespace-nowrap"
                      style={{ color: "var(--muted)" }}
                    >
                      {TRANSFER_MODE_LABEL[row.mode]}
                    </td>
                    <td className="text-right">
                      <span className="font-semibold">
                        {row.totalQty.toLocaleString("id-ID")}
                      </span>
                      <span
                        className="text-xs"
                        style={{ color: "var(--muted)" }}
                      >
                        {" "}
                        ({row.itemCount} item)
                      </span>
                      {row.totalLoss > 0 && (
                        <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Susut {row.totalLoss}
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td
                      className="text-xs whitespace-nowrap"
                      style={{ color: "var(--muted)" }}
                    >
                      {isoToWIBDisplay(row.createdAt)}
                    </td>
                    <td className="text-right">
                      <Link
                        href={`/inventory/transfers/${row.id}`}
                        className="btn-outline h-8 px-2.5 text-xs"
                      >
                        Buka
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
