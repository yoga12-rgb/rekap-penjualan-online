"use client";
import { memo, useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { SURVEY_CHART_COLORS, type SurveyReportGroup } from "./surveyReportData";

type SurveyPieDatum = { name: string; value: number };
type SurveyPieLabelProps = {
  cx?: number | string;
  cy?: number | string;
  midAngle?: number;
  innerRadius?: number | string;
  outerRadius?: number | string;
  percent?: number;
};

function formatPercent(value: number) {
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

function renderSurveyPieLabel({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
  percent,
}: SurveyPieLabelProps) {
  if (!percent || percent < 0.075) return null;

  const centerX = Number(cx ?? 0);
  const centerY = Number(cy ?? 0);
  const inner = Number(innerRadius ?? 0);
  const outer = Number(outerRadius ?? 0);
  const radius = inner + (outer - inner) * 0.58;
  const angle = -Number(midAngle ?? 0) * (Math.PI / 180);
  const x = centerX + radius * Math.cos(angle);
  const y = centerY + radius * Math.sin(angle);

  return (
    <text
      x={x}
      y={y}
      fill="#fff"
      textAnchor="middle"
      dominantBaseline="central"
      className="pointer-events-none text-[12px] font-extrabold tabular-nums sm:text-[14px]"
      style={{ textShadow: "0 1px 2px rgba(0, 0, 0, 0.28)" }}
    >
      {formatPercent(percent * 100)}
    </text>
  );
}

const SurveyPieTooltip = memo(function SurveyPieTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: Array<{
    payload?: SurveyPieDatum;
    value?: number | string;
    name?: string;
    color?: string;
  }>;
  total: number;
}) {
  if (!active || !payload?.length) return null;

  const item = payload[0];
  const name = item.payload?.name ?? item.name ?? "-";
  const count = Number(item.value ?? item.payload?.value ?? 0);
  const percent = total ? (count / total) * 100 : 0;

  return (
    <div
      className="-translate-y-16 rounded-md border px-3 py-2 text-sm shadow-xl"
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        color: "var(--fg)",
        boxShadow: "0 12px 30px color-mix(in oklab, #000 35%, transparent)",
      }}
    >
      <div className="flex items-center gap-2 font-bold">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: item.color ?? "#dc2626" }}
        />
        <span>{name}</span>
      </div>
      <div className="mt-1 tabular-nums" style={{ color: "var(--muted)" }}>
        {count.toLocaleString("id-ID")} respon - {formatPercent(percent)}
      </div>
    </div>
  );
});

export const SurveyPieChart = memo(function SurveyPieChart({
  answers,
  total,
}: {
  answers: SurveyReportGroup["answers"];
  total: number;
}) {
  const data = useMemo(
    () =>
      answers.map((answer) => ({
        name: answer.label,
        value: answer.count,
      })),
    [answers],
  );

  return (
    <div
      className="relative z-20 h-[236px] overflow-visible rounded-md border p-1.5 sm:h-72 sm:p-2 lg:h-80"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="38%"
            outerRadius="80%"
            paddingAngle={0}
            stroke="#fff"
            strokeWidth={2}
            label={renderSurveyPieLabel}
            labelLine={false}
          >
            {data.map((item, index) => (
              <Cell
                key={item.name}
                fill={SURVEY_CHART_COLORS[index % SURVEY_CHART_COLORS.length]}
              />
            ))}
          </Pie>
          <Tooltip
            allowEscapeViewBox={{ x: true, y: true }}
            content={<SurveyPieTooltip total={total} />}
            wrapperStyle={{ zIndex: 1000, pointerEvents: "none" }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <div
          className="text-xs font-semibold uppercase"
          style={{ color: "var(--muted)" }}
        >
          Total
        </div>
        <div className="text-xl font-extrabold tabular-nums">
          {total.toLocaleString("id-ID")}
        </div>
        <div
          className="text-xs font-semibold"
          style={{ color: "var(--muted)" }}
        >
          respon
        </div>
      </div>
    </div>
  );
});
