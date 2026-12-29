"use client";
import { memo, type CSSProperties, type ReactNode } from "react";
import { formatIDR, formatNumberID } from "@/lib/utils";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
  Cell,
} from "recharts";
import { getMerchantTheme } from "@/lib/merchantColors";
import { MerchantBadge } from "@/components/MerchantBadge";
import { EmptyState } from "@/components/ui/EmptyState";

const DASHBOARD_CHART_MARGIN = { top: 8, right: 12, bottom: 8, left: 16 };
const DASHBOARD_CHART_ANIMATION = false;
const MONEY_AXIS_WIDTH = 88;
const COUNT_AXIS_WIDTH = 48;
const DASHBOARD_TOOLTIP_CONTENT_STYLE: CSSProperties = {
  backgroundColor: "color-mix(in oklab, var(--card) 96%, var(--fg) 4%)",
  border: "1px solid color-mix(in oklab, var(--border) 70%, var(--fg) 30%)",
  borderRadius: 12,
  boxShadow: "var(--shadow-popover)",
  color: "var(--fg)",
  padding: "10px 12px",
};
const DASHBOARD_TOOLTIP_LABEL_STYLE: CSSProperties = {
  color: "var(--fg)",
  fontWeight: 700,
  marginBottom: 4,
};
const DASHBOARD_TOOLTIP_ITEM_STYLE: CSSProperties = {
  color: "var(--fg)",
  fontWeight: 600,
};

type DashboardTooltipItem = {
  name?: string | number;
  dataKey?: string | number;
  value?: unknown;
  color?: string;
  fill?: string;
  stroke?: string;
};

type DashboardTooltipValueFormatter = (
  value: unknown,
  name: unknown,
  dataKey: unknown,
) => ReactNode;

function formatTooltipValue(value: unknown) {
  if (typeof value === "number") return formatNumberID(value);
  return String(value ?? "-");
}

function DashboardTooltip({
  active,
  payload,
  label,
  valueFormatter = formatTooltipValue,
}: {
  active?: boolean;
  payload?: DashboardTooltipItem[];
  label?: string | number;
  valueFormatter?: DashboardTooltipValueFormatter;
}) {
  const items =
    payload?.filter(
      (item) => item.value !== null && item.value !== undefined,
    ) ?? [];
  if (!active || !items.length) return null;

  return (
    <div
      className="min-w-44 rounded-xl"
      style={DASHBOARD_TOOLTIP_CONTENT_STYLE}
    >
      {label !== undefined && label !== null && (
        <div className="text-sm" style={DASHBOARD_TOOLTIP_LABEL_STYLE}>
          {label}
        </div>
      )}
      <div className="space-y-1.5">
        {items.map((item, index) => {
          const color = item.color ?? item.fill ?? item.stroke ?? "#94a3b8";
          const name = String(item.name ?? item.dataKey ?? "Data");

          return (
            <div
              key={`${String(item.dataKey ?? item.name ?? "item")}-${index}`}
              className="flex items-start gap-2 text-sm"
              style={DASHBOARD_TOOLTIP_ITEM_STYLE}
            >
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              <div className="min-w-0">
                <div className="font-semibold leading-snug">{name}</div>
                <div
                  className="tabular-nums leading-snug"
                  style={{ color: "var(--muted)" }}
                >
                  {valueFormatter(item.value, item.name, item.dataKey)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EmptyChart() {
  return (
    <div
      className="h-full flex items-center justify-center text-sm"
      style={{ color: "var(--muted)" }}
    >
      Tidak ada data untuk grafik ini.
    </div>
  );
}

export const TrendTab = memo(function TrendTab({
  daily,
}: {
  daily: Array<{
    date: string;
    gross: number;
    fee: number;
    net: number;
    adCost: number;
    cleanProfit: number;
  }>;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Tren Penjualan Harian</h3>
      <div className="h-56 sm:h-64 lg:h-72">
        {daily.length === 0 ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={DASHBOARD_CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" stroke="var(--muted)" />
              <YAxis
                width={MONEY_AXIS_WIDTH}
                tickMargin={8}
                tickFormatter={(v) => formatNumberID(Number(v))}
                stroke="var(--muted)"
              />
              <Tooltip
                content={
                  <DashboardTooltip
                    valueFormatter={(value) => formatIDR(Number(value))}
                  />
                }
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="gross"
                name="Omset"
                stroke="#3b82f6"
                dot={daily.length === 1}
                strokeWidth={2}
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Line
                type="monotone"
                dataKey="net"
                name="Net Profit"
                stroke="#22c55e"
                dot={daily.length === 1}
                strokeWidth={2}
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Line
                type="monotone"
                dataKey="cleanProfit"
                name="Profit Bersih"
                stroke="#8b5cf6"
                dot={daily.length === 1}
                strokeWidth={2}
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Line
                type="monotone"
                dataKey="fee"
                name="Potongan"
                stroke="#ef4444"
                dot={daily.length === 1}
                strokeWidth={2}
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Line
                type="monotone"
                dataKey="adCost"
                name="Biaya Iklan"
                stroke="#f97316"
                dot={daily.length === 1}
                strokeWidth={2}
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
});

export const ProductsTab = memo(function ProductsTab({
  leaderboard,
}: {
  leaderboard: Array<{ name: string; qty: number; gross: number; net: number }>;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Produk Terlaris (Qty)</h3>
      <div className="h-52 sm:h-60 lg:h-64">
        {leaderboard.length === 0 ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={leaderboard} margin={DASHBOARD_CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted)" />
              <YAxis
                width={COUNT_AXIS_WIDTH}
                tickMargin={8}
                stroke="var(--muted)"
              />
              <Tooltip content={<DashboardTooltip />} />
              <Bar
                dataKey="qty"
                name="Qty"
                fill="#b91c1c"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="mt-3 space-y-2 sm:hidden">
        {leaderboard.map((p) => (
          <div
            key={p.name}
            className="rounded-xl bg-slate-50/90 p-3 flex items-center justify-between gap-2 text-xs dark:bg-slate-800/45"
          >
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                {p.name}
              </div>
              <div className="tabular-nums" style={{ color: "var(--muted)" }}>
                Qty: {formatNumberID(p.qty)}
              </div>
            </div>
            <div className="text-right font-bold tabular-nums shrink-0">
              {formatIDR(p.net)}
            </div>
          </div>
        ))}
        {!leaderboard.length && (
          <EmptyState embedded title="Tidak ada data" description="Belum ada data produk pada periode ini." />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto mt-2">
        <table className="table">
          <thead>
            <tr>
              <th>Produk</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td className="text-right tabular-nums">{formatNumberID(p.qty)}</td>
                <td className="text-right tabular-nums">{formatIDR(p.net)}</td>
              </tr>
            ))}
            {!leaderboard.length && (
              <tr>
                <td colSpan={3} className="p-3">
                  <EmptyState embedded title="Tidak ada data" description="Belum ada data produk pada periode ini." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
});

export const MerchantsTab = memo(function MerchantsTab({
  merchantBreakdown,
}: {
  merchantBreakdown: Array<{
    name: string;
    net: number;
    adCost: number;
    cleanProfit: number;
    color: string | null;
  }>;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Profit Bersih per Merchant</h3>
      <div className="h-52 sm:h-60 lg:h-64">
        {merchantBreakdown.length === 0 ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={merchantBreakdown} margin={DASHBOARD_CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted)" />
              <YAxis
                width={MONEY_AXIS_WIDTH}
                tickMargin={8}
                tickFormatter={(v) => formatNumberID(Number(v))}
                stroke="var(--muted)"
              />
              <Tooltip
                content={
                  <DashboardTooltip
                    valueFormatter={(value) => formatIDR(Number(value))}
                  />
                }
              />
              <Bar
                dataKey="cleanProfit"
                name="Profit Bersih"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              >
                {merchantBreakdown.map((m) => (
                  <Cell
                    key={m.name}
                    fill={getMerchantTheme(m.name, m.color).bg}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {merchantBreakdown.map((m) => (
          <MerchantBadge key={m.name} name={m.name} color={m.color} />
        ))}
      </div>
    </div>
  );
});

export const OutletsTab = memo(function OutletsTab({
  outletBreakdown,
}: {
  outletBreakdown: Array<{
    name: string;
    gross: number;
    net: number;
    adCost: number;
    cleanProfit: number;
    qty: number;
    transactionCount: number;
  }>;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Top Outlet</h3>
      <div className="h-52 sm:h-60 lg:h-64">
        {outletBreakdown.length === 0 ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={outletBreakdown} margin={DASHBOARD_CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted)" />
              <YAxis
                width={MONEY_AXIS_WIDTH}
                tickMargin={8}
                tickFormatter={(v) => formatNumberID(Number(v))}
                stroke="var(--muted)"
              />
              <Tooltip
                content={
                  <DashboardTooltip
                    valueFormatter={(value) => formatIDR(Number(value))}
                  />
                }
              />
              <Legend />
              <Bar
                dataKey="gross"
                name="Omset"
                fill="#3b82f6"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Bar
                dataKey="net"
                name="Net Profit"
                fill="#22c55e"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Bar
                dataKey="cleanProfit"
                name="Profit Bersih"
                fill="#8b5cf6"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="mt-3 space-y-2 sm:hidden">
        {outletBreakdown.map((o) => (
          <div
            key={o.name}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm truncate text-slate-950 dark:text-white">
                {o.name}
              </span>
              <span className="font-bold tabular-nums shrink-0">
                {formatIDR(o.cleanProfit)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 tabular-nums">
              <div><span style={{ color: "var(--muted)" }}>Trx: </span><strong>{formatNumberID(o.transactionCount)}</strong></div>
              <div className="text-right"><span style={{ color: "var(--muted)" }}>Qty: </span><strong>{formatNumberID(o.qty)}</strong></div>
              <div><span style={{ color: "var(--muted)" }}>Omset: </span>{formatIDR(o.gross)}</div>
              <div className="text-right"><span style={{ color: "var(--muted)" }}>Net: </span>{formatIDR(o.net)}</div>
              <div className="col-span-2"><span style={{ color: "var(--muted)" }}>Iklan: </span>{formatIDR(o.adCost)}</div>
            </div>
          </div>
        ))}
        {!outletBreakdown.length && (
          <EmptyState embedded title="Tidak ada data" description="Belum ada data outlet pada periode ini." />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto mt-2">
        <table className="table">
          <thead>
            <tr>
              <th>Outlet</th>
              <th className="text-right">Transaksi</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Omset</th>
              <th className="text-right">Net</th>
              <th className="text-right">Iklan</th>
              <th className="text-right">Profit Bersih</th>
            </tr>
          </thead>
          <tbody>
            {outletBreakdown.map((o) => (
              <tr key={o.name}>
                <td>{o.name}</td>
                <td className="text-right tabular-nums">
                  {formatNumberID(o.transactionCount)}
                </td>
                <td className="text-right tabular-nums">{formatNumberID(o.qty)}</td>
                <td className="text-right tabular-nums">{formatIDR(o.gross)}</td>
                <td className="text-right font-medium tabular-nums">{formatIDR(o.net)}</td>
                <td className="text-right tabular-nums">{formatIDR(o.adCost)}</td>
                <td className="text-right font-medium tabular-nums">
                  {formatIDR(o.cleanProfit)}
                </td>
              </tr>
            ))}
            {!outletBreakdown.length && (
              <tr>
                <td colSpan={7} className="p-3">
                  <EmptyState embedded title="Tidak ada data" description="Belum ada data outlet pada periode ini." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
});

export const HoursTab = memo(function HoursTab({
  hourly,
}: {
  hourly: Array<{
    label: string;
    gross: number;
    net: number;
    qty: number;
    transactionCount: number;
  }>;
}) {
  const visibleHours = hourly.filter(
    (h) => h.transactionCount > 0 || h.qty > 0,
  );
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Jam Ramai Transaksi</h3>
      <div className="h-52 sm:h-60 lg:h-64">
        {visibleHours.length === 0 ? (
          <EmptyChart />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={DASHBOARD_CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" stroke="var(--muted)" />
              <YAxis
                width={COUNT_AXIS_WIDTH}
                tickMargin={8}
                stroke="var(--muted)"
              />
              <Tooltip content={<DashboardTooltip />} />
              <Legend />
              <Bar
                dataKey="transactionCount"
                name="Transaksi"
                fill="#b91c1c"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
              <Bar
                dataKey="qty"
                name="Qty"
                fill="#3b82f6"
                isAnimationActive={DASHBOARD_CHART_ANIMATION}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="mt-3 space-y-2 sm:hidden">
        {visibleHours.map((h) => (
          <div
            key={h.label}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm tabular-nums text-slate-950 dark:text-white">
                {h.label}
              </span>
              <span className="font-bold tabular-nums">{formatIDR(h.net)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
              <span>Trx: {formatNumberID(h.transactionCount)}</span>
              <span>Qty: {formatNumberID(h.qty)}</span>
              <span>Omset: {formatIDR(h.gross)}</span>
            </div>
          </div>
        ))}
        {!visibleHours.length && (
          <EmptyState embedded title="Tidak ada data" description="Belum ada jam transaksi pada periode ini." />
        )}
      </div>
      <div className="hidden sm:block overflow-x-auto mt-2">
        <table className="table">
          <thead>
            <tr>
              <th>Jam</th>
              <th className="text-right">Transaksi</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Omset</th>
              <th className="text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {visibleHours.map((h) => (
              <tr key={h.label}>
                <td className="tabular-nums">{h.label}</td>
                <td className="text-right tabular-nums">
                  {formatNumberID(h.transactionCount)}
                </td>
                <td className="text-right tabular-nums">{formatNumberID(h.qty)}</td>
                <td className="text-right tabular-nums">{formatIDR(h.gross)}</td>
                <td className="text-right font-medium tabular-nums">{formatIDR(h.net)}</td>
              </tr>
            ))}
            {!visibleHours.length && (
              <tr>
                <td colSpan={5} className="p-3">
                  <EmptyState embedded title="Tidak ada data" description="Belum ada jam transaksi pada periode ini." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
});

const DAY_OF_WEEK_COLORS = [
  "#ef4444", // Senin - red
  "#f97316", // Selasa - orange
  "#eab308", // Rabu - yellow
  "#22c55e", // Kamis - green
  "#3b82f6", // Jumat - blue
  "#8b5cf6", // Sabtu - violet
  "#ec4899", // Minggu - pink
];

export const DayOfWeekTab = memo(function DayOfWeekTab({
  dayOfWeek,
}: {
  dayOfWeek: Array<{
    dayIndex: number;
    label: string;
    gross: number;
    net: number;
    adCost: number;
    cleanProfit: number;
    qty: number;
    transactionCount: number;
  }>;
}) {
  return (
    <div className="card p-3">
      <h3 className="text-sm font-semibold mb-2">Performa per Hari</h3>
      <div className="h-52 sm:h-60 lg:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={dayOfWeek}
            margin={DASHBOARD_CHART_MARGIN}
            layout="vertical"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis type="number" stroke="var(--muted)" />
            <YAxis
              dataKey="label"
              type="category"
              width={60}
              tickMargin={8}
              stroke="var(--muted)"
            />
            <Tooltip
              content={
                <DashboardTooltip
                  valueFormatter={(value) =>
                    typeof value === "number" && value >= 1000
                      ? formatIDR(value)
                      : formatTooltipValue(value)
                  }
                />
              }
            />
            <Legend />
            <Bar
              dataKey="net"
              name="Net Profit"
              isAnimationActive={DASHBOARD_CHART_ANIMATION}
            >
              {dayOfWeek.map((d) => (
                <Cell
                  key={d.label}
                  fill={DAY_OF_WEEK_COLORS[d.dayIndex] ?? "#94a3b8"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 space-y-2 sm:hidden">
        {dayOfWeek.map((d) => (
          <div
            key={d.label}
            className="rounded-xl bg-slate-50/90 p-3 space-y-1.5 text-xs dark:bg-slate-800/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-semibold text-sm"
                style={
                  d.transactionCount > 0
                    ? { color: DAY_OF_WEEK_COLORS[d.dayIndex] }
                    : { color: "var(--muted)" }
                }
              >
                {d.label}
              </span>
              <span className="font-bold tabular-nums">{formatIDR(d.cleanProfit)}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 tabular-nums" style={{ color: "var(--muted)" }}>
              <span>Trx: {formatNumberID(d.transactionCount)}</span>
              <span className="text-right">Qty: {formatNumberID(d.qty)}</span>
              <span>Omset: {formatIDR(d.gross)}</span>
              <span className="text-right">Net: {formatIDR(d.net)}</span>
              <span className="col-span-2">Iklan: {formatIDR(d.adCost)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="hidden sm:block overflow-x-auto mt-2">
        <table className="table">
          <thead>
            <tr>
              <th>Hari</th>
              <th className="text-right">Transaksi</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Omset</th>
              <th className="text-right">Net Profit</th>
              <th className="text-right">Biaya Iklan</th>
              <th className="text-right">Profit Bersih</th>
            </tr>
          </thead>
          <tbody>
            {dayOfWeek.map((d) => (
              <tr
                key={d.label}
                className={d.transactionCount > 0 ? "font-medium" : ""}
                style={
                  d.transactionCount > 0
                    ? { color: DAY_OF_WEEK_COLORS[d.dayIndex] }
                    : { color: "var(--muted)" }
                }
              >
                <td>{d.label}</td>
                <td className="text-right tabular-nums">
                  {formatNumberID(d.transactionCount)}
                </td>
                <td className="text-right tabular-nums">{formatNumberID(d.qty)}</td>
                <td className="text-right tabular-nums">{formatIDR(d.gross)}</td>
                <td className="text-right tabular-nums">{formatIDR(d.net)}</td>
                <td className="text-right tabular-nums">{formatIDR(d.adCost)}</td>
                <td className="text-right font-semibold tabular-nums">
                  {formatIDR(d.cleanProfit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});
