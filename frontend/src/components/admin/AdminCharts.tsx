"use client";

import React, { useId, useState } from "react";

const TONE_MAP = {
  sky: {
    topBar: "from-sky-500 via-cyan-400 to-blue-500",
    border: "border-sky-500/30 dark:border-sky-400/30 hover:border-sky-500/60 dark:hover:border-sky-400/60",
    iconWrap: "bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300",
  },
  emerald: {
    topBar: "from-emerald-500 via-teal-400 to-cyan-500",
    border: "border-emerald-500/30 dark:border-emerald-400/30 hover:border-emerald-500/60 dark:hover:border-emerald-400/60",
    iconWrap: "bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300",
  },
  purple: {
    topBar: "from-indigo-500 via-violet-500 to-purple-500",
    border: "border-indigo-500/30 dark:border-indigo-400/30 hover:border-indigo-500/60 dark:hover:border-indigo-400/60",
    iconWrap: "bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300",
  },
  amber: {
    topBar: "from-amber-500 via-orange-400 to-yellow-400",
    border: "border-amber-500/30 dark:border-amber-400/30 hover:border-amber-500/60 dark:hover:border-amber-400/60",
    iconWrap: "bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300",
  },
  rose: {
    topBar: "from-rose-500 via-pink-500 to-red-500",
    border: "border-rose-500/30 dark:border-rose-400/30 hover:border-rose-500/60 dark:hover:border-rose-400/60",
    iconWrap: "bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300",
  },
  slate: {
    topBar: "from-blue-500 via-sky-500 to-indigo-500",
    border: "border-slate-300 dark:border-slate-600/70 hover:border-sky-500/50 dark:hover:border-sky-400/50",
    iconWrap: "bg-slate-200/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-sky-700 dark:text-sky-300",
  },
} as const;

export function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = "sky",
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: React.ReactNode;
  tone?: "sky" | "emerald" | "purple" | "amber" | "rose" | "slate";
}) {
  const palette = TONE_MAP[tone];

  return (
    <div
      className={`admin-card relative overflow-hidden rounded-2xl border ${palette.border} p-4 pt-4.5 flex flex-col justify-between gap-2.5 transition-all duration-150`}
    >
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${palette.topBar}`} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 leading-snug">
          {label}
        </span>
        {icon && (
          <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${palette.iconWrap}`}>
            {icon}
          </span>
        )}
      </div>
      <div>
        <p className="text-2xl sm:text-[26px] font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white leading-none">
          {value}
        </p>
        {sub && <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1.5 leading-snug">{sub}</p>}
      </div>
    </div>
  );
}

export interface ChartSeriesDef {
  key: string;
  label: string;
  color: string;
}

export function TrendAreaChart({
  title,
  subtitle,
  data,
  series,
}: {
  title: string;
  subtitle?: string;
  data: Array<Record<string, string | number>>;
  series: ChartSeriesDef[];
}) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  const activeSeries = series.filter((s) => !hiddenKeys[s.key]);
  const w = 560;
  const h = 195;
  const padX = 32;
  const padY = 20;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const maxVal = Math.max(
    1,
    ...data.flatMap((row) => activeSeries.map((s) => Number(row[s.key] || 0)))
  );

  const count = Math.max(1, data.length);
  const stepX = count > 1 ? innerW / (count - 1) : innerW;

  const getCoord = (idx: number, val: number) => {
    const x = count === 1 ? padX + innerW / 2 : padX + idx * stepX;
    const y = padY + innerH - (val / maxVal) * innerH;
    return { x, y };
  };

  return (
    <div className="admin-card rounded-3xl p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{title}</h3>
          {subtitle && <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {series.map((s) => {
            const off = Boolean(hiddenKeys[s.key]);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setHiddenKeys((prev) => ({ ...prev, [s.key]: !prev[s.key] }))}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border transition ${
                  off
                    ? "opacity-45 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                    : "border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 shadow-xs"
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-10 text-center">
          No telemetry recorded for this window yet.
        </p>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-48 overflow-visible" role="img" aria-label={title}>
            <defs>
              {activeSeries.map((s) => (
                <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>

            {[0, 0.5, 1].map((pct) => {
              const y = padY + innerH * (1 - pct);
              return (
                <g key={pct}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={w - padX}
                    y2={y}
                    className="text-slate-400 dark:text-slate-500"
                    stroke="currentColor"
                    strokeOpacity={0.25}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padX - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight={600}
                    className="fill-slate-600 dark:fill-slate-300"
                  >
                    {Math.round(maxVal * pct)}
                  </text>
                </g>
              );
            })}

            {hoverIdx !== null && (
              <line
                x1={count === 1 ? padX + innerW / 2 : padX + hoverIdx * stepX}
                y1={padY}
                x2={count === 1 ? padX + innerW / 2 : padX + hoverIdx * stepX}
                y2={padY + innerH}
                className="text-sky-500 dark:text-sky-300"
                stroke="currentColor"
                strokeOpacity={0.45}
                strokeWidth={1}
              />
            )}

            {activeSeries.map((s) => {
              const pts = data.map((row, idx) => getCoord(idx, Number(row[s.key] || 0)));
              const linePath = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
              const areaPath =
                pts.length > 0
                  ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${(padY + innerH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`
                  : "";
              return (
                <g key={s.key}>
                  <path d={areaPath} fill={`url(#${uid}-${s.key})`} />
                  <path d={linePath} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.x}
                      cy={p.y}
                      r={hoverIdx === idx ? 5 : 2.6}
                      fill={s.color}
                      strokeWidth={hoverIdx === idx ? 2 : 0}
                      className="stroke-white dark:stroke-slate-900"
                    />
                  ))}
                </g>
              );
            })}

            {data.map((row, idx) => {
              const x = count === 1 ? padX + innerW / 2 : padX + idx * stepX;
              const colW = count > 1 ? innerW / count : innerW;
              return (
                <g key={idx}>
                  <rect
                    x={x - colW / 2}
                    y={0}
                    width={colW}
                    height={h}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                  />
                  {(idx === 0 || idx === count - 1 || idx % Math.max(1, Math.floor(count / 5)) === 0) && (
                    <text
                      x={x}
                      y={h - 2}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      className="fill-slate-600 dark:fill-slate-300"
                    >
                      {String(row.label || "")}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {hoverIdx !== null && data[hoverIdx] && (
            <div className="admin-subcard mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-[11px] text-slate-900 dark:text-slate-100">
              <span className="font-bold">{String(data[hoverIdx].label)}</span>
              <div className="flex flex-wrap gap-3">
                {activeSeries.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="text-slate-600 dark:text-slate-300">{s.label}:</span>
                    <strong className="tabular-nums text-slate-900 dark:text-white">{String(data[hoverIdx][s.key] ?? 0)}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MetricBarList({
  title,
  items,
  barColor = "bg-gradient-to-r from-sky-500 to-cyan-400",
  emptyText = "No records yet.",
}: {
  title: string;
  items: Array<{ label: string; count: number; pct?: number }>;
  barColor?: string;
  emptyText?: string;
}) {
  const topVal = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="admin-card rounded-2xl p-4 space-y-3">
      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">{title}</h4>
      {items.length === 0 ? (
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-3">{emptyText}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const widthPct = Math.max(5, Math.round((item.count / topVal) * 100));
            return (
              <div key={item.label} className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{item.label}</span>
                  <span className="shrink-0 tabular-nums font-bold text-slate-900 dark:text-white">
                    {item.count}
                    {typeof item.pct === "number" ? (
                      <span className="text-slate-600 dark:text-slate-300 font-semibold"> ({item.pct}%)</span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${widthPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
