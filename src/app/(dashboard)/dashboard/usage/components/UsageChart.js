"use client";

import { useState, useEffect, useMemo, useId } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

const fmtTokens = (n) => {
  const val = Number(n) || 0;
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(Math.round(val));
};

const fmtCost = (n) => {
  const val = Number(n) || 0;
  if (val >= 100) return `$${val.toFixed(1)}`;
  if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
};

const fmtRequests = (n) => new Intl.NumberFormat("en-US").format(Math.round(n || 0));

const VIEW_MODES = [
  { value: "tokens", label: "Token", icon: "token", color: "#6366F1" },
  { value: "requests", label: "Request", icon: "swap_horiz", color: "#38BDF8" },
  { value: "cost", label: "Chi phí", icon: "attach_money", color: "#FBBF24" },
];

const VIEW_CONFIG = {
  tokens: {
    dataKey: "tokens",
    stroke: "#818CF8",
    color: "#6366F1",
    gradFrom: "#818CF8",
    gradTo: "#6366F1",
    formatter: fmtTokens,
    label: "Token",
    unit: "tokens",
  },
  requests: {
    dataKey: "requests",
    stroke: "#38BDF8",
    color: "#38BDF8",
    gradFrom: "#38BDF8",
    gradTo: "#0284C7",
    formatter: fmtRequests,
    label: "Request",
    unit: "reqs",
  },
  cost: {
    dataKey: "cost",
    stroke: "#FBBF24",
    color: "#F59E0B",
    gradFrom: "#FBBF24",
    gradTo: "#D97706",
    formatter: fmtCost,
    label: "Chi phí ước tính",
    unit: "USD",
  },
};

function GlassTooltip({ active, payload, label, viewMode }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload || {};
  const activeCfg = VIEW_CONFIG[viewMode];

  return (
    <div className="glass-panel-elevated rounded-xl px-3.5 py-2.5 shadow-2xl">
      <div className="mb-2 flex items-center justify-between gap-3 border-b border-white/10 pb-1.5 text-[11px] font-semibold text-slate-300">
        <span className="flex items-center gap-1 font-mono">
          <span className="material-symbols-outlined notranslate text-[14px] text-sky-400" translate="no" suppressHydrationWarning>
            schedule
          </span>
          {label || item.label || "Thời điểm"}
        </span>
      </div>

      <div className="flex flex-col gap-1.5 text-xs">
        <div className="flex items-center justify-between gap-4 font-semibold">
          <span className="flex items-center gap-1.5" style={{ color: activeCfg.stroke }}>
            <span className="size-2 rounded-full" style={{ backgroundColor: activeCfg.stroke }} />
            {activeCfg.label}:
          </span>
          <span className="font-mono text-slate-100 tabular-nums">
            {activeCfg.formatter(item[activeCfg.dataKey])}
          </span>
        </div>

        {viewMode !== "tokens" && item.tokens !== undefined && (
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-indigo-400/70" />
              Token:
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {fmtTokens(item.tokens)}
            </span>
          </div>
        )}

        {viewMode !== "requests" && item.requests !== undefined && (
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-400/70" />
              Request:
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {fmtRequests(item.requests)}
            </span>
          </div>
        )}

        {viewMode !== "cost" && item.cost !== undefined && item.cost > 0 && (
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-amber-400/70" />
              Chi phí:
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {fmtCost(item.cost)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

GlassTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array,
  label: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  viewMode: PropTypes.string,
};

export default function UsageChart({ period = "7d", onDataLoaded }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("tokens");
  const rawId = useId();
  const baseGradId = `chartGrad-${rawId.replace(/:/g, "")}`;

  useEffect(() => {
    let ignore = false;
    const fetchChart = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/usage/chart?period=${period}`);
        if (!ignore && res.ok) {
          const json = await res.json();
          setData(Array.isArray(json) ? json : []);
        }
      } catch (err) {
        console.error("[UsageChart] fetch error:", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchChart();
    return () => {
      ignore = true;
    };
  }, [period]);

  useEffect(() => {
    onDataLoaded?.(data);
  }, [data, onDataLoaded]);

  const cfg = VIEW_CONFIG[viewMode];
  const hasData = useMemo(
    () => Array.isArray(data) && data.some((d) => (d[cfg.dataKey] || 0) > 0),
    [data, cfg.dataKey]
  );

  const totalInPeriod = useMemo(() => {
    if (!Array.isArray(data)) return 0;
    return data.reduce((acc, d) => acc + (Number(d[cfg.dataKey]) || 0), 0);
  }, [data, cfg.dataKey]);

  const peakInPeriod = useMemo(() => {
    if (!Array.isArray(data) || !data.length) return 0;
    return Math.max(...data.map((d) => Number(d[cfg.dataKey]) || 0));
  }, [data, cfg.dataKey]);

  const avgInPeriod = useMemo(() => {
    if (!Array.isArray(data) || !data.length || totalInPeriod <= 0) return 0;
    return totalInPeriod / data.length;
  }, [data, totalInPeriod]);

  return (
    <div className="liquid-glass-card flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl p-4 sm:p-5">
      {/* Top Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-xl border border-sky-400/30 bg-gradient-to-br from-sky-400/20 to-indigo-500/15 text-sky-300">
              <span className="material-symbols-outlined notranslate text-[17px]" translate="no" suppressHydrationWarning>
                monitoring
              </span>
            </span>
            <div>
              <h3 className="text-sm font-bold tracking-tight text-slate-50 sm:text-base">
                Lưu lượng & Xu hướng theo thời gian
              </h3>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Tổng trong kỳ:</span>
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {cfg.formatter(totalInPeriod)}
                </span>
                {peakInPeriod > 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span>Đỉnh điểm:</span>
                    <span className="font-mono font-semibold text-sky-300 tabular-nums">
                      {cfg.formatter(peakInPeriod)}
                    </span>
                  </>
                )}
                {avgInPeriod > 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span>Trung bình / mốc:</span>
                    <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                      {cfg.formatter(avgInPeriod)}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* View Switcher Pills */}
        <div className="glass-well flex items-center gap-1 rounded-xl p-1 self-start sm:self-auto">
          {VIEW_MODES.map((m) => {
            const isActive = viewMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => setViewMode(m.value)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                  isActive
                    ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-[0_0_14px_rgba(56,189,248,0.3)]"
                    : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
                }`}
              >
                <span className="material-symbols-outlined notranslate text-[14px]" translate="no" suppressHydrationWarning>
                  {m.icon}
                </span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Translucent Chart Canvas Well */}
      <div className="glass-well relative min-h-[248px] w-full min-w-0 rounded-xl p-3">
        {loading ? (
          <div className="flex h-60 w-full flex-col items-center justify-center gap-2 text-slate-400">
            <span className="material-symbols-outlined notranslate animate-spin text-[28px] text-sky-400" translate="no" suppressHydrationWarning>
              progress_activity
            </span>
            <span className="text-xs font-medium">Đang tải biểu đồ lưu lượng...</span>
          </div>
        ) : !hasData ? (
          <div className="flex h-60 w-full flex-col items-center justify-center gap-2 text-slate-400">
            <span className="material-symbols-outlined notranslate text-[36px] text-slate-600" translate="no" suppressHydrationWarning>
              query_stats
            </span>
            <span className="text-xs font-medium">Chưa ghi nhận lưu lượng trong kỳ này</span>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 10, right: 14, left: 6, bottom: 0 }}>
                <defs>
                  <linearGradient id={baseGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={cfg.gradFrom} stopOpacity={0.44} />
                    <stop offset="60%" stopColor={cfg.gradTo} stopOpacity={0.14} />
                    <stop offset="100%" stopColor={cfg.gradTo} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#94A3B8"
                  strokeOpacity={0.1}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                  tickLine={false}
                  axisLine={{ stroke: "#94A3B8", strokeOpacity: 0.14 }}
                  interval="preserveStartEnd"
                  dy={4}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={cfg.formatter}
                  width={58}
                  dx={-2}
                />
                <Tooltip
                  cursor={{ stroke: cfg.stroke, strokeWidth: 1.5, strokeDasharray: "3 3", strokeOpacity: 0.55 }}
                  content={<GlassTooltip viewMode={viewMode} />}
                />
                {hasData && avgInPeriod > 0 && (
                  <ReferenceLine
                    y={avgInPeriod}
                    stroke={cfg.stroke}
                    strokeDasharray="4 4"
                    strokeOpacity={0.45}
                    ifOverflow="extendDomain"
                  />
                )}
                <Area
                  type="monotone"
                  dataKey={cfg.dataKey}
                  stroke={cfg.stroke}
                  strokeWidth={2.4}
                  fill={`url(#${baseGradId})`}
                  dot={false}
                  activeDot={{
                    r: 5,
                    fill: cfg.stroke,
                    stroke: "#040712",
                    strokeWidth: 2,
                    className: "drop-shadow-[0_0_8px_currentColor]",
                  }}
                  isAnimationActive={true}
                  animationDuration={600}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
  onDataLoaded: PropTypes.func,
};
