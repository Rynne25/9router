"use client";

import { useState, useEffect, useCallback } from "react";
import NumberTicker from "@/shared/components/hud/NumberTicker";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

const PERIOD_OPTIONS = [
  { id: "today", label: "Hôm nay" },
  { id: "24h", label: "24h" },
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "all", label: "Tất cả" },
];

function fmtCompact(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function fmtUsd(amount) {
  const val = Number(amount) || 0;
  if (val <= 0) return "$0.00";
  if (val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
}

function extractLayerBadges(entry) {
  if (Array.isArray(entry?.appliedLayers) && entry.appliedLayers.length > 0) {
    return entry.appliedLayers.map((l) => String(l).toUpperCase());
  }
  const tags = [];
  if ((entry?.rtk?.tokensSaved || 0) > 0 || (entry?.rtk?.hits || 0) > 0 || entry?.rtk?.applied) tags.push("RTK");
  if ((entry?.toon?.tokensSaved || 0) > 0 || (entry?.toon?.hits || 0) > 0 || entry?.toon?.applied) tags.push("TOON");
  if ((entry?.dedup?.tokensSaved || 0) > 0 || (entry?.dedup?.hits || 0) > 0 || entry?.dedup?.applied) tags.push("DEDUP");
  if ((entry?.headroom?.tokensSaved || 0) > 0 || (entry?.headroom?.hits || 0) > 0 || entry?.headroom?.applied) tags.push("HDR");
  if ((entry?.pxpipe?.tokensSaved || 0) > 0 || entry?.pxpipe?.applied) tags.push("PX");
  if (entry?.caveman?.active) tags.push("CAVEMAN");
  if (entry?.ponytail?.active) tags.push("SENIOR");
  return tags;
}

export default function TokenSaverImpactHero({
  stats,
  loading = false,
  period = "7d",
  onPeriodChange,
  onRefresh,
  onScrollToSandbox,
}) {
  const isControlled = stats !== undefined;
  const [localPeriod, setLocalPeriod] = useState(period);
  const [localStats, setLocalStats] = useState(null);
  const [localLoading, setLocalLoading] = useState(false);

  const activePeriod = isControlled ? period : localPeriod;

  const fetchLocalStats = useCallback(async (targetPeriod) => {
    setLocalLoading(true);
    try {
      const res = await fetch(`/api/token-saver/stats?period=${encodeURIComponent(targetPeriod)}`, {
        headers: { "Cache-Control": "no-store" },
      });
      if (res.ok) {
        const data = await res.json();
        setLocalStats(data);
      }
    } catch {
      /* fail-open */
    } finally {
      setLocalLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isControlled) return;
    queueMicrotask(() => {
      fetchLocalStats(localPeriod);
    });
  }, [isControlled, localPeriod, fetchLocalStats]);

  const effectiveStats = isControlled ? stats : localStats;
  const effectiveLoading = isControlled ? loading : localLoading;

  const totals = effectiveStats?.totals || {};
  const cacheStats = effectiveStats?.cacheStats || {};
  const byLayer = effectiveStats?.byLayer || {};
  const recent = Array.isArray(effectiveStats?.recent) ? effectiveStats.recent.slice(0, 5) : [];

  const tokensSaved = Number(totals.tokensSaved) || 0;
  const compressedRequests = Number(totals.compressedRequests) || 0;
  const totalRequests = Number(totals.requests) || 0;
  const pagesEquivalent = totals.pagesEquivalent ?? Math.round(tokensSaved / 400);
  const estUsdSaved = totals.estUsdSaved ?? +((tokensSaved / 1_000_000) * 3).toFixed(4);
  const avgCompressMs = Math.round(Number(totals.avgCompressMs) || 0);

  const cachedTokens = Number(cacheStats.totalCachedTokens) || 0;
  const cacheHitPct = Number(cacheStats.cacheHitPct) || 0;

  const inputLayers = [
    { id: "rtk", code: "01", label: "RTK", data: byLayer.rtk || {}, accent: "from-emerald-400 to-teal-300" },
    { id: "toon", code: "02", label: "TOON", data: byLayer.toon || {}, accent: "from-sky-400 to-cyan-300" },
    { id: "dedup", code: "03", label: "Tool Dedup", data: byLayer.dedup || {}, accent: "from-indigo-400 to-sky-400" },
    { id: "headroom", code: "04", label: "Headroom", data: byLayer.headroom || {}, accent: "from-violet-400 to-indigo-400" },
  ];

  const maxLayerTokens = Math.max(
    1,
    ...inputLayers.map((l) => Number(l.data.tokensSaved) || 0)
  );

  const outputLayers = [
    { id: "caveman", code: "05", label: "Output Comp", requests: Number(byLayer.caveman?.requests) || 0 },
    { id: "ponytail", code: "06", label: "Senior Code", requests: Number(byLayer.ponytail?.requests) || 0 },
  ];

  const handleSelectPeriod = (nextId) => {
    playHudSound("click");
    if (onPeriodChange) {
      onPeriodChange(nextId);
    } else {
      setLocalPeriod(nextId);
    }
  };

  const handleRefresh = () => {
    playHudSound("click");
    if (onRefresh) {
      onRefresh();
    } else {
      fetchLocalStats(activePeriod);
    }
  };

  return (
    <section
      aria-label="Hiệu quả tiết kiệm Token thực tế"
      className="glass-panel-elevated rounded-2xl p-4 sm:p-5 border border-emerald-400/20 space-y-4 relative overflow-hidden"
    >
      {/* Top Bar: Title + Period Selector Pills + Manual Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-xl border border-emerald-400/35 bg-emerald-500/12 text-emerald-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">insights</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-text-main tracking-tight">
                Tác Động Tiết Kiệm Thực Tế
              </h2>
              {totalRequests > 0 && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full border border-emerald-400/35 bg-emerald-500/12 text-emerald-300 font-bold">
                  {compressedRequests}/{totalRequests} req đã nén
                </span>
              )}
            </div>
            <p className="text-xs text-text-muted">
              Đo lường trực tiếp trên luồng proxy 9Router &amp; tách bạch Prompt Cache Hit
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Chọn khoảng thời gian thống kê"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/35 p-1"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = activePeriod === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectPeriod(opt.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold transition-all cursor-pointer",
                    active
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/45 shadow-[0_0_12px_rgba(52,211,153,0.2)]"
                      : "text-text-muted hover:text-text-main border border-transparent"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={effectiveLoading}
            aria-label="Làm mới thống kê Token Saver"
            title="Làm mới số liệu thực tế"
            className="size-8 rounded-xl border border-white/12 bg-white/[0.04] hover:border-sky-400/40 hover:text-sky-300 text-text-muted flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <span
              className={cn(
                "material-symbols-outlined text-[17px]",
                effectiveLoading && "animate-spin text-sky-300"
              )}
            >
              refresh
            </span>
          </button>
        </div>
      </div>

      {/* 3-Column Obsidian Prism Glass Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Col 1: Tổng Tiết Kiệm Thực Tế */}
        <div className="lg:col-span-4 glass-well rounded-2xl p-4 border border-white/10 flex flex-col justify-between gap-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-text-muted">
                Tokens đã nén trực tiếp
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-300"
                title="Token tái sử dụng từ Prompt Cache của nhà cung cấp (tính riêng, không cộng gộp vào số nén trực tiếp)"
              >
                <span className="size-1.5 rounded-full bg-sky-400" />
                Cache Hit: {fmtCompact(cachedTokens)} ({cacheHitPct}%)
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-300 drop-shadow-[0_0_18px_rgba(52,211,153,0.35)] tabular-nums">
                <NumberTicker value={tokensSaved} />
              </span>
              <span className="font-mono text-xs text-text-muted">tokens</span>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/[0.08] text-xs">
            <div className="flex items-center justify-between gap-2 text-text-main">
              <span className="flex items-center gap-1.5 text-text-muted">
                <span className="material-symbols-outlined text-[16px] text-emerald-300">menu_book</span>
                Quy đổi trực quan
              </span>
              <span className="font-mono font-semibold text-text-main tabular-nums">
                ≈ {pagesEquivalent.toLocaleString()} trang tài liệu / code
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-text-main">
              <span className="flex items-center gap-1.5 text-text-muted">
                <span className="material-symbols-outlined text-[16px] text-amber-300">savings</span>
                Ước tính giảm chi phí
              </span>
              <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                ~{fmtUsd(estUsdSaved)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-text-main">
              <span className="flex items-center gap-1.5 text-text-muted">
                <span className="material-symbols-outlined text-[16px] text-sky-300">speed</span>
                Độ trễ nén TB
              </span>
              <span className="font-mono font-semibold text-sky-300 tabular-nums">
                {avgCompressMs}ms
              </span>
            </div>
          </div>
        </div>

        {/* Col 2: Đóng góp Thực Tế từng Tầng Nén */}
        <div className="lg:col-span-4 glass-well rounded-2xl p-4 border border-white/10 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-text-muted">
              Đóng góp thực tế theo tầng
            </span>
            <span className="font-mono text-[11px] text-text-muted">6 tầng</span>
          </div>

          <div className="space-y-2">
            {inputLayers.map((layer) => {
              const hits = Number(layer.data.hits) || 0;
              const saved = Number(layer.data.tokensSaved) || 0;
              const widthPct =
                saved > 0 ? Math.max(6, Math.round((saved / maxLayerTokens) * 100)) : 0;

              return (
                <div key={layer.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-text-main font-semibold truncate">
                      <span className="text-text-muted mr-1">{layer.code}</span>
                      {layer.label}
                    </span>
                    <span className="text-text-muted tabular-nums shrink-0">
                      <span className="text-slate-200">{hits}</span> hits ·{" "}
                      <span className={saved > 0 ? "text-emerald-300 font-bold" : "text-text-muted"}>
                        {fmtCompact(saved)}
                      </span>{" "}
                      tok
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full bg-gradient-to-r transition-all duration-500",
                        layer.accent,
                        saved > 0 ? "shadow-[0_0_8px_rgba(52,211,153,0.4)]" : "opacity-0"
                      )}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}

            <div className="pt-1.5 border-t border-white/[0.07] grid grid-cols-2 gap-2">
              {outputLayers.map((layer) => (
                <div
                  key={layer.id}
                  className="rounded-xl border border-white/[0.08] bg-black/30 px-2.5 py-1.5 flex items-center justify-between gap-1.5"
                >
                  <span className="font-mono text-[11px] text-text-main font-semibold truncate">
                    <span className="text-text-muted mr-1">{layer.code}</span>
                    {layer.label}
                  </span>
                  <span className="shrink-0 rounded-md border border-indigo-400/35 bg-indigo-500/12 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-indigo-200 tabular-nums">
                    {layer.requests} lượt
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Col 3: Nhật ký Nén Trực Tiếp (Live Before → After Feed) */}
        <div className="lg:col-span-4 glass-well rounded-2xl p-4 border border-white/10 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-text-muted">
              Nhật ký nén trực tiếp
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </span>
          </div>

          {recent.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 px-2 gap-3 rounded-xl border border-dashed border-white/12 bg-black/25">
              <p className="text-xs text-text-muted">
                Chưa có request nén thực tế trong kỳ
              </p>
              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  onScrollToSandbox?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 font-mono text-xs font-bold text-sky-200 transition-colors cursor-pointer"
              >
                Chạy thử nén X-Ray ngay ↓
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 flex-1">
              {recent.map((item, idx) => {
                const modelName = item.model || item.resolvedModel || "model";
                const beforeTok = Number(item.tokensBeforeEst) || 0;
                const afterTok = Number(item.tokensAfterEst) || 0;
                const savedPct =
                  typeof item.savedPct === "number"
                    ? Math.round(item.savedPct)
                    : beforeTok > 0
                      ? Math.round(((beforeTok - afterTok) / beforeTok) * 100)
                      : 0;
                const badges = extractLayerBadges(item);
                const ms = Math.round(Number(item.compressMs) || 0);

                return (
                  <div
                    key={`${item.ts || idx}-${idx}`}
                    className="rounded-xl border border-white/[0.08] bg-black/35 px-2.5 py-1.5 font-mono text-[11px] flex items-center justify-between gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="text-text-main font-semibold truncate max-w-[92px]" title={modelName}>
                        {modelName}
                      </span>
                      <span className="text-text-muted shrink-0">·</span>
                      <span className="text-slate-300 tabular-nums shrink-0">
                        {fmtCompact(beforeTok)} → {fmtCompact(afterTok)}
                      </span>
                      <span
                        className={cn(
                          "font-bold tabular-nums shrink-0",
                          savedPct > 0 ? "text-emerald-300" : "text-text-muted"
                        )}
                      >
                        (-{savedPct}%)
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {badges.slice(0, 2).map((b) => (
                        <span
                          key={b}
                          className="rounded bg-emerald-500/15 border border-emerald-400/30 px-1 py-[1px] text-[9.5px] font-bold text-emerald-300"
                        >
                          {b}
                        </span>
                      ))}
                      <span className="text-[10.5px] text-sky-300 tabular-nums ml-0.5">
                        {ms}ms
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
