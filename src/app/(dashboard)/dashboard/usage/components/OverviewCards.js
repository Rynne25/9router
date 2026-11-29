"use client";

import { useId, useMemo } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { NumberTicker } from "@/shared/components/hud";

const fmtFull = (n) => new Intl.NumberFormat("en-US").format(Math.round(n || 0));

const fmtCompact = (n) => {
  const val = Number(n) || 0;
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return fmtFull(val);
};

const fmtCost = (n) => {
  const val = Number(n) || 0;
  if (val >= 100) return `$${val.toFixed(1)}`;
  if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
};

const fmtLatency = (ms) => {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
};

function toCompactTicker(n) {
  const val = Number(n) || 0;
  if (val >= 1_000_000_000) return { value: val / 1_000_000_000, decimals: 2, suffix: "B" };
  if (val >= 1_000_000) return { value: val / 1_000_000, decimals: 2, suffix: "M" };
  if (val >= 1_000) return { value: val / 1_000, decimals: 1, suffix: "K" };
  return { value: Math.round(val), decimals: 0, suffix: "" };
}

function computeTrendPct(series) {
  if (!Array.isArray(series) || series.length < 4) return null;
  const mid = Math.floor(series.length / 2);
  const firstHalf = series.slice(0, mid).reduce((a, b) => a + (Number(b) || 0), 0);
  const secondHalf = series.slice(mid).reduce((a, b) => a + (Number(b) || 0), 0);
  if (firstHalf === 0 && secondHalf === 0) return 0;
  if (firstHalf === 0) return 100;
  return Math.round(((secondHalf - firstHalf) / firstHalf) * 100);
}

function MiniSparkline({ values = [], color = "#38BDF8", height = 32, width = 220, className = "h-8 w-full" }) {
  const rawId = useId();
  const gradId = `spark-${rawId.replace(/:/g, "")}`;

  const { linePath, areaPath, lastPoint, hasSignal } = useMemo(() => {
    const clean = (values || []).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    const points = clean.length >= 2 ? clean : [0, 0, 0, 0, 0];
    const max = Math.max(...points);
    const min = Math.min(...points);
    const hasData = max > 0;
    const range = max - min || 1;
    const padY = 4;
    const drawH = height - padY * 2;
    const stepX = width / Math.max(points.length - 1, 1);

    const coords = points.map((val, i) => {
      const x = i * stepX;
      const y = hasData
        ? padY + drawH - ((val - min) / range) * drawH
        : height - padY - 2;
      return { x, y };
    });

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cx = ((prev.x + curr.x) / 2).toFixed(1);
      d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }

    const last = coords[coords.length - 1];
    const area = `${d} L ${last.x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;

    return { linePath: d, areaPath: area, lastPoint: last, hasSignal: hasData };
  }, [values, height, width]);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`overflow-visible ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={hasSignal ? 0.34 : 0.1} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={hasSignal ? 2 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={hasSignal ? 0.95 : 0.35}
        strokeDasharray={hasSignal ? undefined : "3 3"}
        vectorEffect="non-scaling-stroke"
      />
      {hasSignal && (
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r={2.8}
          fill={color}
          className="drop-shadow-[0_0_6px_currentColor]"
        />
      )}
    </svg>
  );
}

MiniSparkline.propTypes = {
  values: PropTypes.arrayOf(PropTypes.number),
  color: PropTypes.string,
  height: PropTypes.number,
  width: PropTypes.number,
  className: PropTypes.string,
};

function TrendBadge({ pct, invert = false }) {
  if (pct === null || pct === undefined) return null;
  const isNeutral = pct === 0;
  const isPositive = invert ? pct < 0 : pct > 0;
  const cls = isNeutral
    ? "bg-white/[0.05] text-slate-400 border-white/10"
    : isPositive
      ? "bg-emerald-400/12 text-emerald-300 border-emerald-400/30"
      : "bg-rose-400/12 text-rose-300 border-rose-400/30";
  const icon = isNeutral ? "remove" : pct > 0 ? "trending_up" : "trending_down";

  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${cls}`}>
      <span className="material-symbols-outlined notranslate text-[12px]" translate="no" suppressHydrationWarning>
        {icon}
      </span>
      {pct > 0 ? `+${pct}%` : `${pct}%`}
    </span>
  );
}

TrendBadge.propTypes = {
  pct: PropTypes.number,
  invert: PropTypes.bool,
};

function CompositionRing({ cachedTokens = 0, freshInputTokens = 0, outputTokens = 0, cacheHitPct = 0 }) {
  const rawId = useId();
  const safeId = rawId.replace(/:/g, "");
  const cacheGradId = `ring-cache-${safeId}`;
  const freshGradId = `ring-fresh-${safeId}`;
  const outputGradId = `ring-output-${safeId}`;
  const glowId = `ring-glow-${safeId}`;

  const size = 104;
  const center = size / 2;
  const radius = 40;
  const strokeWidth = 10;
  const circumference = 2 * Math.PI * radius;

  const total = cachedTokens + freshInputTokens + outputTokens;

  const segments = useMemo(() => {
    if (total <= 0) return [];
    const items = [
      { key: "cache", value: cachedTokens, stroke: `url(#${cacheGradId})` },
      { key: "fresh", value: freshInputTokens, stroke: `url(#${freshGradId})` },
      { key: "output", value: outputTokens, stroke: `url(#${outputGradId})` },
    ].filter((s) => s.value > 0);

    let offset = 0;
    return items.map((item) => {
      const length = (item.value / total) * circumference;
      const seg = {
        ...item,
        dasharray: `${length.toFixed(2)} ${Math.max(0, circumference - length).toFixed(2)}`,
        dashoffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [cachedTokens, freshInputTokens, outputTokens, total, circumference, cacheGradId, freshGradId, outputGradId]);

  return (
    <div className="relative flex size-[104px] shrink-0 items-center justify-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={cacheGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
          <linearGradient id={freshGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <linearGradient id={outputGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FCD34D" />
            <stop offset="100%" stopColor="#FBBF24" />
          </linearGradient>
          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={strokeWidth}
        />

        <g transform={`rotate(-90 ${center} ${center})`} filter={total > 0 ? `url(#${glowId})` : undefined}>
          {segments.map((seg) => (
            <circle
              key={seg.key}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={seg.stroke}
              strokeWidth={strokeWidth}
              strokeDasharray={seg.dasharray}
              strokeDashoffset={seg.dashoffset}
              strokeLinecap="butt"
              className="transition-all duration-500"
            />
          ))}
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-base font-extrabold tracking-tight text-emerald-300 tabular-nums leading-none">
          {cacheHitPct}%
        </span>
        <span className="mt-0.5 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
          Cache
        </span>
      </div>
    </div>
  );
}

CompositionRing.propTypes = {
  cachedTokens: PropTypes.number,
  freshInputTokens: PropTypes.number,
  outputTokens: PropTypes.number,
  cacheHitPct: PropTypes.number,
};

export default function OverviewCards({ stats, telemetry, saverStats = null }) {
  const {
    totalRequests = 0,
    totalPromptTokens = 0,
    totalCompletionTokens = 0,
    totalCachedTokens = 0,
    totalCost = 0,
    last10Minutes = [],
    activeRequests = [],
    recentRequests = [],
    errorProvider = "",
  } = stats || {};

  const totalTokens = totalPromptTokens + totalCompletionTokens;
  const freshInputTokens = Math.max(0, totalPromptTokens - totalCachedTokens);
  const compositionTotal = totalCachedTokens + freshInputTokens + totalCompletionTokens;
  const tokensSaved = Number(saverStats?.totals?.tokensSaved) || 0;
  const activeCount = activeRequests.reduce((acc, r) => acc + (r.count || 1), 0);

  const reqSeries = useMemo(
    () => last10Minutes.map((b) => b.requests || 0),
    [last10Minutes]
  );

  const successRate = useMemo(() => {
    if (telemetry?.successRate !== null && telemetry?.successRate !== undefined) {
      return telemetry.successRate;
    }
    if (!recentRequests.length) return totalRequests > 0 ? 100 : null;
    const okCount = recentRequests.filter(
      (r) => !r.status || r.status === "ok" || r.status === "success"
    ).length;
    return Number(((okCount / recentRequests.length) * 100).toFixed(1));
  }, [telemetry, recentRequests, totalRequests]);

  // 12-cell pulse matrix representing up to the last 12 requests (oldest -> newest)
  const pulseCells = useMemo(() => {
    const items = [];
    if (recentRequests.length > 0) {
      const latest12 = recentRequests.slice(0, 12).reverse();
      latest12.forEach((r) => {
        const ok = !r.status || r.status === "ok" || r.status === "success";
        items.push({
          ok,
          title: `${r.model || "Request"} — ${ok ? "Thành công" : `Lỗi (${r.status})`}`,
        });
      });
    } else if (telemetry?.statusSeries?.length > 0) {
      telemetry.statusSeries.slice(-12).forEach((val, idx) => {
        const ok = val >= 80;
        items.push({
          ok,
          title: `Mẫu #${idx + 1} — ${ok ? "Thành công" : "Lỗi"}`,
        });
      });
    }

    while (items.length < 12) {
      items.unshift(null);
    }
    return items.slice(-12);
  }, [recentRequests, telemetry]);

  const avgLatencyMs = telemetry?.avgLatencyMs ?? null;
  const avgTtftMs = telemetry?.avgTtftMs ?? null;
  const genLatencyMs = avgLatencyMs !== null
    ? Math.max(0, avgLatencyMs - (avgTtftMs || 0))
    : null;

  const ttftSharePct = avgLatencyMs && avgLatencyMs > 0 && avgTtftMs && avgTtftMs > 0
    ? Math.min(100, Math.round((avgTtftMs / avgLatencyMs) * 100))
    : 0;
  const genSharePct = avgLatencyMs && avgLatencyMs > 0
    ? Math.max(0, 100 - ttftSharePct)
    : 0;

  const reqTrend = useMemo(() => computeTrendPct(reqSeries), [reqSeries]);
  const cacheHitPct = totalPromptTokens > 0
    ? Math.min(100, Math.round((totalCachedTokens / totalPromptTokens) * 100))
    : 0;

  const isHealthy = (successRate === null || successRate >= 98) && !errorProvider;
  const latencyLabel = avgLatencyMs === null
    ? "Đang đo"
    : avgLatencyMs < 600
      ? "Rất nhanh"
      : avgLatencyMs < 1800
        ? "Ổn định"
        : "Độ trễ cao";
  const latencyBadgeCls = avgLatencyMs === null
    ? "bg-white/[0.05] text-slate-400 border-white/10"
    : avgLatencyMs < 600
      ? "bg-emerald-400/12 text-emerald-300 border-emerald-400/30"
      : avgLatencyMs < 1800
        ? "bg-amber-400/12 text-amber-300 border-amber-400/30"
        : "bg-rose-400/12 text-rose-300 border-rose-400/30";

  const reqTicker = toCompactTicker(totalRequests);
  const tokenTicker = toCompactTicker(totalTokens);

  const cacheStripPct = compositionTotal > 0 ? (totalCachedTokens / compositionTotal) * 100 : 0;
  const freshStripPct = compositionTotal > 0 ? (freshInputTokens / compositionTotal) * 100 : 0;
  const outputStripPct = compositionTotal > 0 ? (totalCompletionTokens / compositionTotal) * 100 : 0;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3.5 xl:grid-cols-12">
      {/* Left Hero Panel (5 cols): Token & Savings Composition Reactor */}
      <div className="glass-panel-elevated group relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 sm:p-5 transition-all duration-200 hover:border-emerald-400/35 xl:col-span-5">
        <div className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-emerald-400/10 blur-3xl opacity-75 transition-opacity group-hover:opacity-100" />

        {/* Header */}
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
            TỔNG LƯU LƯỢNG TOKEN
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums"
              title={`Đã lưu Cache: ${fmtFull(totalCachedTokens)} tokens`}
            >
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Cache Hit {cacheHitPct}%
            </span>
            {tokensSaved > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-400/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300 tabular-nums"
                title={`Token Saver đã nén: ${fmtFull(tokensSaved)} tokens`}
              >
                + Nén {fmtCompact(tokensSaved)}
              </span>
            )}
          </div>
        </div>

        {/* Center: 104px Ring + Total Tokens + Cost */}
        <div className="relative flex flex-wrap items-center gap-4 sm:gap-5">
          <CompositionRing
            cachedTokens={totalCachedTokens}
            freshInputTokens={freshInputTokens}
            outputTokens={totalCompletionTokens}
            cacheHitPct={cacheHitPct}
          />

          <div className="min-w-0 flex-1">
            <div
              className="truncate font-mono text-3xl font-extrabold tracking-tight text-slate-50 tabular-nums sm:text-[34px]"
              title={fmtFull(totalTokens)}
            >
              <NumberTicker
                value={tokenTicker.value}
                decimals={tokenTicker.decimals}
                suffix={tokenTicker.suffix}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="text-slate-400">Chi phí ước tính:</span>
              <span
                className="font-mono font-bold text-sky-300 tabular-nums"
                title={`Giá trị API ước tính: ${fmtCost(totalCost)}`}
              >
                {fmtCost(totalCost)}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom: 3-Segment Proportional Strip Bar + Legend */}
        <div className="relative flex flex-col gap-2">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
            {cacheStripPct > 0 && (
              <div
                className="h-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${cacheStripPct}%` }}
                title={`Cache: ${fmtFull(totalCachedTokens)}`}
              />
            )}
            {freshStripPct > 0 && (
              <div
                className="h-full bg-indigo-500 transition-all duration-500"
                style={{ width: `${freshStripPct}%` }}
                title={`Input mới: ${fmtFull(freshInputTokens)}`}
              />
            )}
            {outputStripPct > 0 && (
              <div
                className="h-full bg-amber-400 transition-all duration-500"
                style={{ width: `${outputStripPct}%` }}
                title={`Output: ${fmtFull(totalCompletionTokens)}`}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300 tabular-nums">
            <span className="inline-flex items-center gap-1.5" title={fmtFull(totalCachedTokens)}>
              <span className="size-2 rounded-full bg-emerald-400" />
              Cache {fmtCompact(totalCachedTokens)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1.5" title={fmtFull(freshInputTokens)}>
              <span className="size-2 rounded-full bg-indigo-500" />
              Input mới {fmtCompact(freshInputTokens)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1.5" title={fmtFull(totalCompletionTokens)}>
              <span className="size-2 rounded-full bg-amber-400" />
              Output {fmtCompact(totalCompletionTokens)}
            </span>
          </div>
        </div>
      </div>

      {/* Right Precision Instrument Grid (7 cols, 2x2 cards) */}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-7">
        {/* Card 1 — Lưu lượng Request */}
        <div className="glass-panel group relative flex min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl p-4 transition-all duration-200 hover:border-sky-400/35">
          <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-sky-400/12 blur-2xl opacity-75 transition-opacity group-hover:opacity-100" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Lưu lượng Request
            </span>
            <span className="flex size-7 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-400/12 text-sky-300">
              <span className="material-symbols-outlined notranslate text-[16px]" translate="no" suppressHydrationWarning>
                swap_horiz
              </span>
            </span>
          </div>

          <div className="relative flex items-baseline justify-between gap-2">
            <div
              className="truncate font-mono text-2xl font-extrabold tracking-tight text-slate-50 tabular-nums"
              title={fmtFull(totalRequests)}
            >
              <NumberTicker
                value={reqTicker.value}
                decimals={reqTicker.decimals}
                suffix={reqTicker.suffix}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {activeCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                  <span className="size-1.5 rounded-full bg-sky-400 animate-pulse" />
                  {activeCount} đang chạy
                </span>
              ) : (
                <TrendBadge pct={reqTrend} />
              )}
            </div>
          </div>

          <div className="relative pt-1">
            <MiniSparkline values={reqSeries} color="#38BDF8" height={32} width={220} className="h-8 w-full" />
          </div>
        </div>

        {/* Card 2 — Tỷ lệ Thành công */}
        <div className="glass-panel group relative flex min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl p-4 transition-all duration-200 hover:border-emerald-400/30">
          <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-emerald-400/12 blur-2xl opacity-70 transition-opacity group-hover:opacity-100" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tỷ lệ Thành công
            </span>
            <span
              className={`flex size-7 items-center justify-center rounded-lg border ${
                isHealthy
                  ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300"
                  : "border-amber-400/30 bg-amber-400/12 text-amber-300"
              }`}
            >
              <span className="material-symbols-outlined notranslate text-[16px]" translate="no" suppressHydrationWarning>
                {isHealthy ? "verified" : "warning"}
              </span>
            </span>
          </div>

          <div className="relative flex items-baseline justify-between gap-2">
            <div className="truncate font-mono text-2xl font-extrabold tracking-tight text-slate-50 tabular-nums">
              {successRate !== null ? (
                <NumberTicker
                  value={successRate}
                  decimals={Number.isInteger(successRate) ? 0 : 1}
                  suffix="%"
                />
              ) : (
                "—"
              )}
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                isHealthy
                  ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300"
                  : "border-amber-400/30 bg-amber-400/12 text-amber-300"
              }`}
            >
              <span className={`size-1.5 rounded-full ${isHealthy ? "bg-emerald-400" : "bg-amber-400 animate-pulse"}`} />
              {errorProvider ? `Lỗi: ${errorProvider}` : isHealthy ? "Ổn định" : "Suy giảm"}
            </span>
          </div>

          {/* 12-cell Live Request Pulse Matrix */}
          <div className="relative flex flex-col gap-1 pt-1">
            <div className="grid h-5 w-full grid-cols-12 gap-1" aria-label="12 request gần nhất">
              {pulseCells.map((cell, idx) => (
                <div
                  key={idx}
                  title={cell ? cell.title : "Chưa có dữ liệu"}
                  className={`h-full rounded-[4px] transition-all duration-200 ${
                    cell === null
                      ? "bg-white/[0.06]"
                      : cell.ok
                        ? "bg-emerald-400/85 hover:bg-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.3)]"
                        : "bg-rose-500/85 hover:bg-rose-400 shadow-[0_0_6px_rgba(244,63,94,0.4)]"
                  }`}
                />
              ))}
            </div>
            <span className="font-mono text-[10px] text-slate-500">12 request gần nhất</span>
          </div>
        </div>

        {/* Card 3 — Hiệu năng Latency & TTFT */}
        <div className="glass-panel group relative flex min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl p-4 transition-all duration-200 hover:border-amber-400/30">
          <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-amber-400/12 blur-2xl opacity-70 transition-opacity group-hover:opacity-100" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Hiệu năng Latency & TTFT
            </span>
            <span className="flex size-7 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/12 text-amber-300">
              <span className="material-symbols-outlined notranslate text-[16px]" translate="no" suppressHydrationWarning>
                speed
              </span>
            </span>
          </div>

          <div className="relative flex items-baseline justify-between gap-2">
            <div
              className="truncate font-mono text-2xl font-extrabold tracking-tight text-slate-50 tabular-nums"
              title={
                avgTtftMs
                  ? `TTFT (Stream): ${Math.round(avgTtftMs)}ms trên ${telemetry?.streamSampleCount || 0} mẫu`
                  : "Thời gian phản hồi trung bình"
              }
            >
              {fmtLatency(avgLatencyMs)}
            </div>
            <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${latencyBadgeCls}`}>
              {latencyLabel}
            </span>
          </div>

          {/* 2-Segment Proportional Bar (TTFT vs Generation) */}
          <div className="relative flex flex-col gap-1.5 pt-1">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
              {ttftSharePct > 0 && (
                <div
                  className="h-full bg-sky-400 transition-all duration-500"
                  style={{ width: `${ttftSharePct}%` }}
                  title={`TTFT (Stream): ${fmtLatency(avgTtftMs)}`}
                />
              )}
              {genSharePct > 0 && (
                <div
                  className="h-full bg-amber-400 transition-all duration-500"
                  style={{ width: `${genSharePct}%` }}
                  title={`Generation: ${fmtLatency(genLatencyMs)}`}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10.5px] text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-sky-400" />
                TTFT (Stream) {fmtLatency(avgTtftMs)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-amber-400" />
                Generation {fmtLatency(genLatencyMs)}
              </span>
            </div>
          </div>
        </div>

        {/* Card 4 — Hiệu suất Tối ưu (Cache & Nén) */}
        <div className="glass-panel group relative flex min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-2xl p-4 transition-all duration-200 hover:border-cyan-400/35">
          <div className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-cyan-400/12 blur-2xl opacity-75 transition-opacity group-hover:opacity-100" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Hiệu suất Tối ưu
            </span>
            <span className="flex size-7 items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-400/12 text-cyan-300">
              <span className="material-symbols-outlined notranslate text-[16px]" translate="no" suppressHydrationWarning>
                savings
              </span>
            </span>
          </div>

          <div className="relative grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Cache
              </span>
              <span
                className="block truncate font-mono text-lg font-extrabold text-emerald-300 tabular-nums"
                title={fmtFull(totalCachedTokens)}
              >
                {fmtCompact(totalCachedTokens)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Đã nén
              </span>
              <span
                className="block truncate font-mono text-lg font-extrabold text-cyan-300 tabular-nums"
                title={fmtFull(tokensSaved)}
              >
                {fmtCompact(tokensSaved)}
              </span>
            </div>
          </div>

          <div className="relative pt-0.5">
            <Link
              href="/dashboard/token-saver"
              className="inline-flex w-full items-center justify-between rounded-lg border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 transition-colors hover:border-cyan-400/45 hover:bg-cyan-400/15"
            >
              <span>Mở Tiết kiệm Token →</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
  telemetry: PropTypes.shape({
    successRate: PropTypes.number,
    avgLatencyMs: PropTypes.number,
    avgTtftMs: PropTypes.number,
    streamSampleCount: PropTypes.number,
    latencySeries: PropTypes.arrayOf(PropTypes.number),
    statusSeries: PropTypes.arrayOf(PropTypes.number),
  }),
  saverStats: PropTypes.object,
};
