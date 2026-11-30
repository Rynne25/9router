"use client";

import { memo, useCallback } from "react";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

function fmtCompact(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

const SoftSwitch = memo(function SoftSwitch({ active = false, onClick, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 select-none",
        active
          ? "border-sky-300/35 bg-sky-400/20 shadow-[0_0_12px_rgba(56,189,248,0.22)]"
          : "border-white/[0.10] bg-white/[0.05] hover:border-white/[0.18]"
      )}
      title={active ? "Nhấp để tắt" : "Nhấp để bật"}
    >
      <span
        className={cn(
          "inline-block size-3.5 transform rounded-full shadow-sm transition-transform duration-200",
          active ? "bg-sky-100 translate-x-[18px]" : "bg-slate-400 translate-x-[2px]"
        )}
      />
    </button>
  );
});

const STAGE_THEMES = {
  rtk: {
    borderAccent: "border-l-2 border-l-emerald-400/60",
    iconWellActive: "bg-emerald-500/15 border-emerald-400/30 text-emerald-200",
    iconWellInactive: "border-emerald-500/20 bg-emerald-950/20 text-slate-400",
  },
  toon: {
    borderAccent: "border-l-2 border-l-sky-400/60",
    iconWellActive: "bg-sky-500/15 border-sky-400/30 text-sky-200",
    iconWellInactive: "border-sky-500/20 bg-sky-950/20 text-slate-400",
  },
  toolDedup: {
    borderAccent: "border-l-2 border-l-indigo-400/60",
    iconWellActive: "bg-indigo-500/15 border-indigo-400/30 text-indigo-200",
    iconWellInactive: "border-indigo-500/20 bg-indigo-950/20 text-slate-400",
  },
  headroom: {
    borderAccent: "border-l-2 border-l-violet-400/60",
    iconWellActive: "bg-violet-500/15 border-violet-400/30 text-violet-200",
    iconWellInactive: "border-violet-500/20 bg-violet-950/20 text-slate-400",
  },
  caveman: {
    borderAccent: "border-l-2 border-l-sky-300/60",
    iconWellActive: "bg-sky-400/15 border-sky-300/30 text-sky-200",
    iconWellInactive: "border-sky-400/20 bg-sky-950/20 text-slate-400",
  },
  ponytail: {
    borderAccent: "border-l-2 border-l-teal-400/60",
    iconWellActive: "bg-teal-500/15 border-teal-400/30 text-teal-200",
    iconWellInactive: "border-teal-500/20 bg-teal-950/20 text-slate-400",
  },
};

const StageItem = memo(function StageItem({
  id,
  code,
  name,
  role,
  icon,
  kind,
  active,
  onToggle,
  hits,
  tokensSaved,
  requests,
  levelLabel,
  isSelected,
  onSelectStage,
  headroomRunning,
  headroomStarting,
  headroomPortLabel,
}) {
  const isOutput = kind === "output";
  const isHeadroom = kind === "headroom";
  const theme = STAGE_THEMES[id] || STAGE_THEMES.rtk;

  const handleClick = useCallback(() => {
    playHudSound("click");
    onSelectStage?.(id);
  }, [id, onSelectStage]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
      className={cn(
        "group relative rounded-xl border p-3 pl-3.5 transition-all duration-150 cursor-pointer select-none",
        theme.borderAccent,
        isSelected
          ? "bg-gradient-to-r from-sky-500/15 via-[#0e193c]/85 to-[#0b1430]/85 border-sky-300/30 shadow-[0_0_24px_-4px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.18)]"
          : "bg-gradient-to-r from-[rgba(18,28,62,0.80)] via-[rgba(12,20,44,0.75)] to-[rgba(15,24,52,0.70)] border-white/[0.11] shadow-[0_4px_16px_-4px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-sky-300/25 hover:from-[rgba(22,34,74,0.85)] hover:to-[rgba(18,28,62,0.75)]"
      )}
    >
      {/* Left Active Cyan Indicator Bar (thin 2px soft left light bar) */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0 top-2.5 bottom-2.5 w-[2px] rounded-r-full transition-all duration-150",
          isSelected
            ? "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.6)] opacity-100"
            : "bg-white/10 opacity-0 group-hover:opacity-40"
        )}
      />

      <div className="flex items-start justify-between gap-2.5 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {/* Bus Tap Node + Stage Icon */}
          <div
            className={cn(
              "relative z-10 size-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors",
              active ? theme.iconWellActive : theme.iconWellInactive
            )}
          >
            <span className="material-symbols-outlined text-[17px]">
              {icon}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="font-mono text-[11px] font-bold text-slate-400 tabular-nums">
                {code}
              </span>
              <span className="text-sm font-bold text-text-main leading-tight whitespace-normal">
                {name}
              </span>

              {isHeadroom && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-1.5 py-[1px] font-mono text-[10px] font-semibold shrink-0",
                    headroomRunning
                      ? "border-sky-300/30 bg-sky-400/10 text-sky-200"
                      : headroomStarting
                        ? "border-amber-300/30 bg-amber-400/10 text-amber-200"
                        : "border-white/[0.08] bg-white/[0.03] text-slate-400"
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      headroomRunning
                        ? "bg-sky-300/90 shadow-[0_0_6px_#38bdf8]"
                        : headroomStarting
                          ? "bg-amber-300 animate-pulse"
                          : "bg-slate-500"
                    )}
                  />
                  {headroomRunning
                    ? `${headroomPortLabel} Online`
                    : headroomStarting
                      ? "Đang bật"
                      : `${headroomPortLabel} Offline`}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-400 leading-snug">
              {role}
            </p>

            {/* Quiet Crisp Monospaced Inline Telemetry */}
            {isOutput ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                <span>{requests.toLocaleString()} lượt</span>
                <span className="text-slate-600 select-none">·</span>
                <span className={active ? "text-sky-200/90 font-medium" : "text-slate-500"}>
                  {active ? levelLabel : "Tắt"}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                <span>{hits.toLocaleString()} lượt</span>
                <span className="text-slate-600 select-none">·</span>
                <span className={hits > 0 || tokensSaved > 0 ? "text-emerald-200/90 font-medium" : "text-slate-500"}>
                  -{fmtCompact(tokensSaved)} tok
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Unified Soft Switch */}
        <div className="pt-0.5 shrink-0">
          <SoftSwitch
            active={active}
            onClick={onToggle}
            label={`Bật hoặc tắt tầng ${code} ${name}`}
          />
        </div>
      </div>
    </div>
  );
});

/**
 * Interactive Vertical 6-Stage Sequential Optical Flow Circuit (01 -> 06)
 * for /dashboard/token-saver.
 */
function TokenSaverFlowCircuit({
  selectedStageId = "rtk",
  onSelectStage,
  rtkEnabled = true,
  onToggleRtk,
  toonEnabled = true,
  onToggleToon,
  toolDedupEnabled = true,
  toolDedupMode = "cache-safe",
  onToggleToolDedup,
  headroomEnabled = false,
  headroomRunning = false,
  headroomStarting = false,
  headroomPortLabel = ":8787",
  onToggleHeadroom,
  cavemanEnabled = false,
  cavemanLevel = "full",
  onToggleCaveman,
  ponytailEnabled = false,
  ponytailLevel = "full",
  onTogglePonytail,
  customPromptEnabled = false,
  claudeCacheTtl = "5m",
  realStats = null,
}) {
  const { motionPaused } = useHudPrefs();

  const compressedRequests = Number(realStats?.totals?.compressedRequests) || 0;
  const hasRealStats = compressedRequests > 0;
  const realSavedPct = hasRealStats
    ? Math.max(0, Math.min(100, Math.round(Number(realStats?.totals?.avgSavedPct) || 0)))
    : null;

  const byLayer = realStats?.byLayer || {};

  // Theoretical estimate fallback when no measured requests in period
  let layer1Factor = 1;
  if (rtkEnabled) layer1Factor *= 0.55;
  if (toonEnabled) layer1Factor *= 0.85;
  if (toolDedupEnabled) layer1Factor *= toolDedupMode === "recency" ? 0.85 : 0.88;

  let ratio = 100 * layer1Factor;
  if (headroomEnabled) ratio *= 0.65;
  if (cavemanEnabled) ratio *= 0.5;
  else if (ponytailEnabled) ratio *= 0.72;
  if (customPromptEnabled) ratio *= 0.92;

  const estimatedPct = Math.max(12, Math.round(ratio));
  const savedPct = Math.max(0, 100 - estimatedPct);

  const displaySavedPct = hasRealStats ? realSavedPct : savedPct;
  const displayEstimatedPct = hasRealStats ? Math.max(0, 100 - realSavedPct) : estimatedPct;

  const stages = [
    {
      id: "rtk",
      code: "01",
      name: "RTK",
      role: "Lọc lệnh & công cụ terminal",
      icon: "terminal",
      kind: "input",
      active: rtkEnabled,
      onToggle: onToggleRtk,
      hits: Number(byLayer.rtk?.hits) || 0,
      tokensSaved: Number(byLayer.rtk?.tokensSaved) || 0,
    },
    {
      id: "toon",
      code: "02",
      name: "TOON",
      role: "Nén mảng JSON dạng bảng",
      icon: "table_chart",
      kind: "input",
      active: toonEnabled,
      onToggle: onToggleToon,
      hits: Number(byLayer.toon?.hits) || 0,
      tokensSaved: Number(byLayer.toon?.tokensSaved) || 0,
    },
    {
      id: "toolDedup",
      code: "03",
      name: "Tool Dedup",
      role:
        toolDedupMode === "recency"
          ? "Khử trùng lặp · Ưu tiên mới nhất"
          : "Khử trùng lặp · Giữ Cache-Safe",
      icon: "content_copy",
      kind: "input",
      active: toolDedupEnabled,
      onToggle: onToggleToolDedup,
      hits: Number(byLayer.dedup?.hits) || 0,
      tokensSaved: Number(byLayer.dedup?.tokensSaved) || 0,
    },
    {
      id: "headroom",
      code: "04",
      name: `Headroom ${headroomPortLabel}`,
      role: "Nén ngữ cảnh hội thoại đa tầng",
      icon: "compress",
      kind: "headroom",
      active: headroomEnabled,
      onToggle: onToggleHeadroom,
      hits: Number(byLayer.headroom?.hits) || 0,
      tokensSaved: Number(byLayer.headroom?.tokensSaved) || 0,
    },
    {
      id: "caveman",
      code: "05",
      name: "Output Compressor",
      role: "Nén phản hồi LLM (Caveman)",
      icon: "psychology_alt",
      kind: "output",
      active: cavemanEnabled,
      onToggle: onToggleCaveman,
      requests: Number(byLayer.caveman?.requests) || 0,
      levelLabel: String(cavemanLevel || "full").toUpperCase(),
    },
    {
      id: "ponytail",
      code: "06",
      name: "Senior Code Opt",
      role: "Code tối giản chuẩn Senior (Ponytail)",
      icon: "code_blocks",
      kind: "output",
      active: ponytailEnabled,
      onToggle: onTogglePonytail,
      requests: Number(byLayer.ponytail?.requests) || 0,
      levelLabel: String(ponytailLevel || "full").toUpperCase(),
    },
  ];

  const activeStageCount = stages.filter((s) => s.active).length;

  return (
    <aside
      aria-label="Khung đường ống quang học 6 tầng nén"
      className="relative rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.78)] via-[rgba(12,20,46,0.82)] to-[rgba(9,15,35,0.90)] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(186,230,253,0.18),0_20px_48px_-14px_rgba(0,0,0,0.65)] overflow-hidden transform-gpu isolate"
    >
      {/* Prismatic Sheen Signature Tokens */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />

      {/* Top Inlet Cap */}
      <div className="px-4 py-3 border-b border-white/[0.09] bg-gradient-to-r from-[rgba(18,28,62,0.80)] via-[rgba(14,22,48,0.75)] to-[rgba(16,25,54,0.70)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative flex items-center justify-center size-6 rounded-md border border-white/[0.08] bg-white/[0.04] text-slate-300 shrink-0">
            <span className="material-symbols-outlined text-[15px]">input</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-text-main truncate">
                Prompt gốc
              </span>
              <span className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-slate-300 tabular-nums">
                100%
              </span>
            </div>
          </div>
        </div>

        <span className="text-[11px] text-slate-400 shrink-0">
          Chọn tầng để tinh chỉnh
        </span>
      </div>

      {/* Sequential 6-Stage Optical Signal Flow Rack */}
      <div
        className="relative p-3 sm:p-3.5 space-y-2 overscroll-contain touch-pan-y"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {/* Delicate Luminous 1px Fiber Spine */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[27px] sm:left-[29px] top-0 bottom-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        />
        {activeStageCount > 0 && !motionPaused && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[26px] sm:left-[28px] top-2 bottom-2 w-[3px] overflow-hidden opacity-50"
          >
            <span className="block w-full h-10 rounded-full bg-gradient-to-b from-transparent via-sky-300 to-transparent animate-pulse" />
          </div>
        )}

        {stages.map((stage) => (
          <StageItem
            key={stage.id}
            {...stage}
            isSelected={selectedStageId === stage.id}
            onSelectStage={onSelectStage}
            headroomRunning={headroomRunning}
            headroomStarting={headroomStarting}
            headroomPortLabel={headroomPortLabel}
          />
        ))}
      </div>

      {/* Bottom Outlet Summary Gauge */}
      <div className="px-4 py-3 border-t border-white/[0.09] bg-gradient-to-r from-[rgba(18,28,62,0.80)] via-[rgba(14,22,48,0.75)] to-[rgba(16,25,54,0.70)] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-sky-300 shrink-0">
              speed
            </span>
            <span className="text-xs sm:text-sm font-semibold text-text-main truncate">
              {hasRealStats ? "Đầu ra thực tế" : "Đầu ra ước tính"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums shrink-0">
            <span className="font-bold text-text-main">~{displayEstimatedPct}%</span>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-bold",
                displaySavedPct >= 45
                  ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200/90"
                  : displaySavedPct > 0
                    ? "border-sky-300/30 bg-sky-400/10 text-sky-200/90"
                    : "border-white/10 bg-white/[0.04] text-slate-400"
              )}
            >
              -{displaySavedPct}%
            </span>
          </div>
        </div>

        <div className="relative h-2 w-full rounded-full bg-[rgba(8,14,32,0.85)] border border-white/[0.10] overflow-hidden">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-300",
              displaySavedPct >= 45
                ? "bg-gradient-to-r from-sky-400/80 to-emerald-300/80 shadow-[0_0_8px_rgba(56,189,248,0.25)]"
                : "bg-gradient-to-r from-sky-400/60 to-indigo-400/60"
            )}
            style={{ width: `${Math.max(10, displayEstimatedPct)}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono tabular-nums">
            {hasRealStats ? `${compressedRequests} req đã đo` : "Ước tính lý thuyết"}
          </span>
          <span className="font-mono text-slate-400 tabular-nums">
            Claude Cache TTL {claudeCacheTtl.toUpperCase()}
          </span>
        </div>
      </div>
    </aside>
  );
}

export default memo(TokenSaverFlowCircuit);
