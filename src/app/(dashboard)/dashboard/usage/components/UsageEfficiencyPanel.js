"use client";

import { useMemo } from "react";
import PropTypes from "prop-types";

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

const MAX_BARCODE_BINS = 56;

function downsampleBuckets(rawBuckets, maxBins = MAX_BARCODE_BINS) {
  if (!Array.isArray(rawBuckets) || rawBuckets.length <= maxBins) {
    return Array.isArray(rawBuckets) ? rawBuckets : [];
  }
  const total = rawBuckets.length;
  const binSize = total / maxBins;
  const result = [];
  for (let i = 0; i < maxBins; i++) {
    const startIdx = Math.floor(i * binSize);
    const endIdx = Math.min(total, Math.max(startIdx + 1, Math.floor((i + 1) * binSize)));
    const slice = rawBuckets.slice(startIdx, endIdx);
    if (!slice.length) continue;
    let tokens = 0;
    let requests = 0;
    let cost = 0;
    for (const item of slice) {
      tokens += Number(item?.tokens) || 0;
      requests += Number(item?.requests) || 0;
      cost += Number(item?.cost) || 0;
    }
    const firstLbl = slice[0]?.label || "";
    const lastLbl = slice[slice.length - 1]?.label || "";
    const label = firstLbl && lastLbl && firstLbl !== lastLbl ? `${firstLbl} – ${lastLbl}` : firstLbl || lastLbl;
    result.push({ label, tokens, requests, cost });
  }
  return result;
}

function getThermalTone(value, maxVal) {
  if (!value || value <= 0 || !maxVal || maxVal <= 0) {
    return "bg-white/[0.04] border border-white/[0.05]";
  }
  const ratio = value / maxVal;
  if (ratio >= 0.75) {
    return "bg-gradient-to-t from-indigo-400 to-violet-400 border border-violet-300/60 shadow-[0_0_10px_rgba(168,85,247,0.42)]";
  }
  if (ratio >= 0.35) {
    return "bg-indigo-500/75 border border-indigo-400/50";
  }
  return "bg-sky-500/45 border border-sky-400/35";
}

export default function UsageEfficiencyPanel({ chartData = [], stats = null, saverStats = null }) {
  const rawBuckets = useMemo(() => (Array.isArray(chartData) ? chartData : []), [chartData]);
  const buckets = useMemo(() => downsampleBuckets(rawBuckets, MAX_BARCODE_BINS), [rawBuckets]);

  const maxBucketVal = useMemo(() => {
    if (!buckets.length) return 0;
    const maxTokens = Math.max(...buckets.map((b) => Number(b.tokens) || 0));
    if (maxTokens > 0) return maxTokens;
    return Math.max(...buckets.map((b) => Number(b.requests) || 0));
  }, [buckets]);

  const useRequestMetric = useMemo(
    () => buckets.length > 0 && buckets.every((b) => (Number(b.tokens) || 0) === 0),
    [buckets]
  );

  const consumedTokens = (stats?.totalPromptTokens || 0) + (stats?.totalCompletionTokens || 0);
  const cachedTokens = stats?.totalCachedTokens || 0;
  const compressedTokens = Number(saverStats?.totals?.tokensSaved) || 0;
  const avoidedTokens = cachedTokens + compressedTokens;
  const totalBaseline = consumedTokens + avoidedTokens;
  const avoidedPct = totalBaseline > 0 ? Math.min(100, Math.round((avoidedTokens / totalBaseline) * 100)) : 0;
  const consumedPct = totalBaseline > 0 ? Math.max(0, 100 - avoidedPct) : 0;

  const firstLabel = rawBuckets[0]?.label || "";
  const midLabel = rawBuckets.length > 2 ? rawBuckets[Math.floor(rawBuckets.length / 2)]?.label || "" : "";
  const lastLabel = rawBuckets.length > 1 ? rawBuckets[rawBuckets.length - 1]?.label || "" : "";

  return (
    <div className="liquid-glass-card flex min-w-0 flex-col gap-5 overflow-hidden rounded-2xl p-4 sm:p-5 lg:grid lg:grid-cols-12 lg:items-center">
      {/* Left/Top: Temporal Intensity Ribbon */}
      <div className="flex min-w-0 flex-col gap-2.5 overflow-hidden lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-violet-400/30 bg-violet-500/14 text-violet-200">
              <span className="material-symbols-outlined notranslate text-[15px]" translate="no" suppressHydrationWarning>
                barcode_reader
              </span>
            </span>
            <h3 className="truncate text-xs font-bold uppercase tracking-wider text-slate-200">
              Cường độ Lưu lượng theo Khung Giờ
            </h3>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-xs bg-white/[0.08]" />
              0
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-xs bg-sky-500/60" />
              Thấp
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-xs bg-indigo-500/80" />
              Vừa
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-xs bg-violet-400" />
              Đỉnh
            </span>
          </div>
        </div>

        <div className="glass-well flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl p-2.5">
          {!buckets.length ? (
            <div className="flex h-10 items-center justify-center text-xs text-slate-500">
              Chưa có dữ liệu cường độ theo khung giờ
            </div>
          ) : (
            <>
              <div className="flex h-10 w-full min-w-0 items-stretch gap-[2px] overflow-hidden" role="img" aria-label="Biểu đồ nhiệt cường độ lưu lượng">
                {buckets.map((b, idx) => {
                  const val = useRequestMetric ? Number(b.requests) || 0 : Number(b.tokens) || 0;
                  const tone = getThermalTone(val, maxBucketVal);
                  const tooltip = `${b.label || `Mốc ${idx + 1}`}: ${fmtCompact(b.tokens)} tokens · ${fmtFull(b.requests)} reqs · ${fmtCost(b.cost)}`;
                  return (
                    <div
                      key={`${b.label || idx}-${idx}`}
                      title={tooltip}
                      className={`h-10 min-w-0 flex-1 rounded-[3px] transition-all duration-200 hover:brightness-125 ${tone}`}
                    />
                  );
                })}
              </div>

              {(firstLabel || lastLabel) && (
                <div className="flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                  <span>{firstLabel}</span>
                  {midLabel && <span className="hidden sm:inline">{midLabel}</span>}
                  <span>{lastLabel}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right/Bottom: Resource & Cache Efficiency */}
      <div className="flex min-w-0 flex-col gap-3 border-t border-white/10 pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-violet-400/30 bg-violet-500/14 text-violet-200">
              <span className="material-symbols-outlined notranslate text-[15px]" translate="no" suppressHydrationWarning>
                eco
              </span>
            </span>
            <h3 className="truncate text-xs font-bold uppercase tracking-wider text-slate-200">
              Hiệu quả Tài nguyên & Cache
            </h3>
          </div>
          <span className="shrink-0 rounded-full border border-violet-400/30 bg-violet-500/14 px-2.5 py-0.5 font-mono text-[11px] font-bold text-violet-200 tabular-nums">
            Tối ưu {avoidedPct}%
          </span>
        </div>

        {/* Comparison Meter */}
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
          {consumedPct > 0 && (
            <div
              className="h-full bg-indigo-500 transition-all duration-500"
              style={{ width: `${consumedPct}%` }}
              title={`Tổng đã tiêu thụ: ${fmtFull(consumedTokens)} tokens`}
            />
          )}
          {avoidedPct > 0 && (
            <div
              className="h-full bg-gradient-to-r from-indigo-400 to-violet-400 transition-all duration-500"
              style={{ width: `${avoidedPct}%` }}
              title={`Đã tránh nhờ Cache + Nén: ${fmtFull(avoidedTokens)} tokens`}
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="glass-well rounded-xl px-3 py-2">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="size-2 rounded-full bg-indigo-500" />
              <span>Tổng đã tiêu thụ</span>
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-100 tabular-nums" title={fmtFull(consumedTokens)}>
              {fmtCompact(consumedTokens)}
            </div>
          </div>

          <div className="glass-well rounded-xl px-3 py-2">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="size-2 rounded-full bg-violet-400" />
              <span>Đã tránh (Cache + Nén)</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums" title={`Cache: ${fmtFull(cachedTokens)} | Nén: ${fmtFull(compressedTokens)}`}>
              <span className="text-sm font-bold text-violet-200">{fmtCompact(avoidedTokens)}</span>
              {compressedTokens > 0 && (
                <span className="text-[10px] text-indigo-300">
                  ({fmtCompact(compressedTokens)} nén)
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

UsageEfficiencyPanel.propTypes = {
  chartData: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      tokens: PropTypes.number,
      requests: PropTypes.number,
      cost: PropTypes.number,
    })
  ),
  stats: PropTypes.object,
  saverStats: PropTypes.object,
};
