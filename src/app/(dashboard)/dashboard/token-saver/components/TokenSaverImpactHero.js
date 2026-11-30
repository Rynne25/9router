"use client";

import { useState, useEffect, useCallback, useMemo, memo } from "react";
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

function SoftSwitch({
  checked = false,
  onChange,
  disabled = false,
  ariaLabel,
  size = "sm",
}) {
  const isSm = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onChange) onChange(!checked);
      }}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 select-none",
        isSm ? "h-4 w-7" : "h-5 w-9",
        checked
          ? "border-sky-300/35 bg-sky-400/20 shadow-[0_0_12px_rgba(56,189,248,0.22)]"
          : "border-white/[0.10] bg-white/[0.05] hover:border-white/[0.18]",
        disabled && "opacity-40 cursor-not-allowed"
      )}
      title={checked ? "Nhấp để tắt" : "Nhấp để bật"}
    >
      <span
        className={cn(
          "inline-block rounded-full shadow-sm transition-transform duration-200",
          isSm ? "size-2.5" : "size-3.5",
          checked
            ? cn("bg-sky-100", isSm ? "translate-x-3.5" : "translate-x-[18px]")
            : cn("bg-slate-400", isSm ? "translate-x-[2px]" : "translate-x-[2px]")
        )}
      />
    </button>
  );
}

function TokenSaverImpactHero({
  stats,
  loading = false,
  period = "7d",
  onPeriodChange,
  onRefresh,
  presets = [],
  activePreset = "balanced",
  onSelectPreset,
  shortCallSkipEnabled = false,
  onToggleShortCallSkip,
  shortCallMinChars = 1500,
  onShortCallMinCharsChange,
  onShortCallMinCharsBlur,
  activeCount = 0,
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

  const tokensSaved = useMemo(() => Number(totals.tokensSaved) || 0, [totals.tokensSaved]);
  const compressedRequests = Number(totals.compressedRequests) || 0;
  const totalRequests = Number(totals.requests) || 0;
  const pagesEquivalent = totals.pagesEquivalent ?? Math.round(tokensSaved / 400);
  const estUsdSaved = totals.estUsdSaved ?? +((tokensSaved / 1_000_000) * 3).toFixed(4);
  const avgCompressMs = Math.round(Number(totals.avgCompressMs) || 0);

  const cachedTokens = Number(cacheStats.totalCachedTokens) || 0;
  const cacheHitPct = Number(cacheStats.cacheHitPct) || 0;

  const rtkTok = Number(byLayer.rtk?.tokensSaved) || 0;
  const toonTok = Number(byLayer.toon?.tokensSaved) || 0;
  const dedupTok = Number(byLayer.dedup?.tokensSaved) || 0;
  const headroomTok = Number(byLayer.headroom?.tokensSaved) || 0;
  const totalSpectrumTokens = rtkTok + toonTok + dedupTok + headroomTok;

  const spectrumLayers = [
    {
      id: "rtk",
      code: "01",
      label: "RTK",
      barClass: "bg-gradient-to-r from-emerald-400 to-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.5)]",
      dotClass: "bg-emerald-300 shadow-[0_0_6px_#34d399]",
      textClass: "text-emerald-200",
      tokens: rtkTok,
      pct: totalSpectrumTokens > 0 ? Math.round((rtkTok / totalSpectrumTokens) * 100) : 0,
    },
    {
      id: "toon",
      code: "02",
      label: "TOON",
      barClass: "bg-gradient-to-r from-sky-400 to-cyan-300 shadow-[0_0_12px_rgba(56,189,248,0.5)]",
      dotClass: "bg-sky-300 shadow-[0_0_6px_#38bdf8]",
      textClass: "text-sky-200",
      tokens: toonTok,
      pct: totalSpectrumTokens > 0 ? Math.round((toonTok / totalSpectrumTokens) * 100) : 0,
    },
    {
      id: "dedup",
      code: "03",
      label: "Dedup",
      barClass: "bg-gradient-to-r from-indigo-400 to-indigo-300 shadow-[0_0_12px_rgba(129,140,248,0.5)]",
      dotClass: "bg-indigo-300 shadow-[0_0_6px_#818cf8]",
      textClass: "text-indigo-200",
      tokens: dedupTok,
      pct: totalSpectrumTokens > 0 ? Math.round((dedupTok / totalSpectrumTokens) * 100) : 0,
    },
    {
      id: "headroom",
      code: "04",
      label: "Headroom",
      barClass: "bg-gradient-to-r from-violet-400 to-purple-300 shadow-[0_0_12px_rgba(167,139,250,0.5)]",
      dotClass: "bg-violet-300 shadow-[0_0_6px_#a78bfa]",
      textClass: "text-violet-200",
      tokens: headroomTok,
      pct: totalSpectrumTokens > 0 ? Math.round((headroomTok / totalSpectrumTokens) * 100) : 0,
    },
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
      aria-label="Khung đo lường và cấu hình nhanh Tiết kiệm Token"
      className="relative rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.78)] via-[rgba(12,20,46,0.82)] to-[rgba(9,15,35,0.90)] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(186,230,253,0.18),0_20px_48px_-14px_rgba(0,0,0,0.65)] overflow-hidden transform-gpu isolate"
    >
      {/* Prismatic Sheen Signature Tokens */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/30 via-indigo-400/15 to-transparent" aria-hidden="true" />

      {/* Band 1: Compression Gauge & Live Measurements */}
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Title + Hero Saved Tokens + Cache Hit Pill + Inline Stat Strip */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-3.5 min-w-0">
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-lg border border-white/[0.08] bg-white/[0.04] text-slate-300 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[16px]">tune</span>
                </div>
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-text-main truncate">
                  Tiết kiệm Token
                </h1>
              </div>

              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-sky-200/90 tabular-nums shrink-0"
                title="Token tái sử dụng từ Prompt Cache của nhà cung cấp (tính riêng, không cộng gộp vào số nén trực tiếp)"
              >
                <span className="size-1.5 rounded-full bg-sky-300/80" />
                Cache Hit: {fmtCompact(cachedTokens)} ({cacheHitPct}%)
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-200/90 drop-shadow-[0_0_14px_rgba(110,231,183,0.18)] tabular-nums">
                <NumberTicker value={tokensSaved} />
              </span>
              <span className="text-xs sm:text-sm font-medium text-slate-400">
                tokens đã nén trực tiếp
              </span>
            </div>
          </div>

          {/* Clean Muted Secondary Telemetry Strip */}
          <div className="rounded-xl border border-white/[0.10] bg-gradient-to-r from-[rgba(18,28,62,0.75)] via-[rgba(14,22,48,0.70)] to-[rgba(16,25,54,0.65)] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-400 tabular-nums">
            <span className="text-slate-300">
              ≈ {pagesEquivalent.toLocaleString()} trang
            </span>
            <span className="text-slate-600 select-none">·</span>
            <span className="text-emerald-200/90 font-medium">
              ~{fmtUsd(estUsdSaved)}
            </span>
            <span className="text-slate-600 select-none">·</span>
            <span>
              {compressedRequests}/{totalRequests} req
            </span>
            <span className="text-slate-600 select-none">·</span>
            <span>
              {avgCompressMs}ms TB
            </span>
          </div>
        </div>

        {/* Center/Right: Multi-Segment Compression Spectrum Bar + Period Selector */}
        <div className="lg:col-span-7 rounded-xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,60,0.65)] via-[rgba(12,20,44,0.72)] to-[rgba(9,15,34,0.82)] shadow-[inset_0_1px_0_rgba(186,230,253,0.12),0_8px_24px_-6px_rgba(0,0,0,0.5)] p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-2 rounded-full bg-emerald-300/80 shrink-0" />
              <span className="text-xs sm:text-sm font-semibold text-text-main truncate">
                Phổ nén trực tiếp theo tầng
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 max-w-full">
              <div
                role="group"
                aria-label="Chọn khoảng thời gian thống kê"
                className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-white/[0.10] bg-[rgba(8,14,32,0.85)] p-0.5"
              >
                {PERIOD_OPTIONS.map((opt) => {
                  const active = activePeriod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectPeriod(opt.id)}
                      className={cn(
                        "px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer",
                        active
                          ? "bg-sky-400/15 text-sky-200 border border-sky-300/35 shadow-[0_0_10px_rgba(56,189,248,0.12)]"
                          : "text-slate-400 hover:text-slate-200 border border-transparent"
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
                className="size-7 rounded-lg border border-white/[0.10] bg-[rgba(8,14,32,0.85)] hover:border-sky-300/30 hover:text-sky-200 text-slate-400 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <span
                  className={cn(
                    "material-symbols-outlined text-[15px]",
                    effectiveLoading && "animate-spin text-sky-200"
                  )}
                >
                  refresh
                </span>
              </button>
            </div>
          </div>

          {/* Calibrated Horizontal Hardware Spectrum Bar with Tick Marks */}
          <div className="space-y-2.5">
            <div className="relative">
              <div className="relative h-3.5 w-full rounded-full bg-[rgba(8,14,32,0.92)] border border-white/[0.14] shadow-[inset_0_1px_3px_rgba(0,0,0,0.7)] overflow-hidden flex">
                {totalSpectrumTokens > 0 ? (
                  spectrumLayers.map((layer) => {
                    if (layer.tokens <= 0) return null;
                    const widthPct = Math.max(3, (layer.tokens / totalSpectrumTokens) * 100);
                    return (
                      <div
                        key={layer.id}
                        style={{ width: `${widthPct}%` }}
                        title={`${layer.code} ${layer.label}: ${fmtCompact(layer.tokens)} tokens (${layer.pct}%)`}
                        className={cn(
                          "h-full transition-all duration-500 border-r border-[rgba(8,14,32,0.8)] last:border-r-0",
                          layer.barClass
                        )}
                      />
                    );
                  })
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[10.5px] font-mono text-text-subtle">
                    Chưa có lưu lượng nén trong kỳ
                  </div>
                )}

                {/* Calibrated Hardware Hairline Ticks (25% / 50% / 75%) */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-white/25 shadow-[0_0_4px_rgba(255,255,255,0.4)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/35 shadow-[0_0_5px_rgba(255,255,255,0.5)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-white/25 shadow-[0_0_4px_rgba(255,255,255,0.4)]"
                />
              </div>

              <div className="mt-1 flex items-center justify-between font-mono text-[9.5px] text-text-subtle tabular-nums px-0.5 select-none">
                <span>0%</span>
                <span>25%</span>
                <span>50%</span>
                <span>75%</span>
                <span>100%</span>
              </div>
            </div>

            {/* Crisp Legend Values Underneath (2-row compact stack for 100% legibility) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {spectrumLayers.map((layer) => (
                <div
                  key={layer.id}
                  className="rounded-lg border border-white/[0.09] bg-[rgba(14,22,48,0.75)] hover:border-white/20 shadow-xs px-2.5 py-1.5 flex flex-col justify-between gap-0.5 min-w-0"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={cn("size-1.5 rounded-full shrink-0", layer.dotClass)} />
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {layer.code}
                    </span>
                    <span className="text-xs font-medium text-slate-200 truncate">
                      {layer.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 pl-3 font-mono text-[11px] tabular-nums">
                    <span
                      className={cn(
                        "font-semibold",
                        layer.tokens > 0 ? layer.textClass : "text-slate-500"
                      )}
                    >
                      {fmtCompact(layer.tokens)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {totalSpectrumTokens > 0 && layer.pct > 0 ? `${layer.pct}%` : "0%"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Band 2: Hairline Control Strip (Smart Presets + Short-Call Skip Inline) */}
      <div className="border-t border-white/[0.09] bg-gradient-to-r from-[rgba(18,28,62,0.80)] via-[rgba(14,22,48,0.75)] to-[rgba(16,25,54,0.70)] px-4 sm:px-5 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left: 3-Mode Smart Preset Segmented Buttons */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-400 shrink-0">
            Chế độ nhanh:
          </span>
          <div
            role="group"
            aria-label="Chọn chế độ cấu hình nhanh"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.10] bg-[rgba(8,14,32,0.85)] p-1 max-w-full"
          >
            {presets.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset?.(preset)}
                  title={preset.desc}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer select-none",
                    active
                      ? "bg-sky-400/15 text-sky-200 border border-sky-300/35 shadow-[0_0_10px_rgba(56,189,248,0.12)]"
                      : "text-slate-400 hover:text-slate-200 border border-transparent hover:bg-white/[0.03]"
                  )}
                >
                  <span
                    className={cn(
                      "material-symbols-outlined text-[15px]",
                      active ? "text-sky-300" : "text-slate-400"
                    )}
                  >
                    {preset.icon}
                  </span>
                  <span>{preset.label}</span>
                </button>
              );
            })}

            {activePreset === "custom" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-amber-200/90 border border-amber-300/30 bg-amber-400/10">
                <span className="size-1.5 rounded-full bg-amber-300" />
                Tùy chỉnh
              </span>
            )}
          </div>
        </div>

        {/* Right: Inline Short-Call Skip Switch + Threshold Input + Active Count Pill */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.10] bg-[rgba(8,14,32,0.85)] px-2.5 py-1.5">
            <SoftSwitch
              size="sm"
              checked={shortCallSkipEnabled}
              ariaLabel="Bật hoặc tắt bỏ qua cuộc gọi ngắn"
              onChange={(next) => onToggleShortCallSkip?.(next)}
            />
            <span className="text-xs font-medium text-slate-300">
              Bỏ qua cuộc gọi ngắn
            </span>
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={200}
                max={50000}
                step={100}
                value={shortCallMinChars}
                onChange={(e) => onShortCallMinCharsChange?.(e.target.value)}
                onBlur={() => onShortCallMinCharsBlur?.()}
                aria-label="Số ký tự tối thiểu để kích hoạt nén"
                className="w-20 rounded-md border border-white/[0.12] bg-[rgba(14,22,48,0.90)] px-2 py-0.5 font-mono text-xs tabular-nums text-slate-100 focus:border-sky-300/40 focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">ký tự</span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-300 tabular-nums shrink-0">
            <span className="size-1.5 rounded-full bg-emerald-300/80" />
            {activeCount}/6 tầng bật
          </span>
        </div>
      </div>
    </section>
  );
}

export default memo(TokenSaverImpactHero);
