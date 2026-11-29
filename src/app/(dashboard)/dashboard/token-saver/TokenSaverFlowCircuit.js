"use client";

import { useId } from "react";
import { FlowDeck } from "@/shared/components/hud";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

function SignalBeam({ active = false, paused = false, highlighted = false, dimmed = false, label = "" }) {
  const gradId = useId();
  const primary = active ? "#34D399" : "#38BDF8";
  const secondary = active ? "#10B981" : "#6366F1";
  const curveTop = "M 2 24 C 10 12, 18 12, 28 24";
  const curveBottom = "M 2 24 C 10 36, 18 36, 28 24";
  const dur = highlighted ? "1.0s" : "1.5s";

  return (
    <div
      className={cn(
        "hidden xl:flex flex-col items-center justify-center w-full h-full select-none pointer-events-none transition-opacity duration-200 relative",
        dimmed && "opacity-30"
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 30 48" className="w-full h-12 overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.45" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="1" />
            <stop offset="100%" stopColor={secondary} stopOpacity="0.55" />
          </linearGradient>
        </defs>

        <path
          d={curveTop}
          fill="none"
          stroke={primary}
          strokeOpacity={active || highlighted ? "0.24" : "0.12"}
          strokeWidth="1.25"
        />
        <path
          d={curveBottom}
          fill="none"
          stroke={secondary}
          strokeOpacity={active || highlighted ? "0.22" : "0.1"}
          strokeWidth="1.25"
        />
        <line
          x1="2"
          y1="24"
          x2="28"
          y2="24"
          stroke="rgba(148, 163, 184, 0.25)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />

        {(active || highlighted) && (
          <path
            d={curveTop}
            fill="none"
            stroke={primary}
            strokeOpacity={highlighted ? "0.4" : "0.25"}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        )}

        <path
          d={curveTop}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={active || highlighted ? "2.1" : "1.2"}
          strokeLinecap="round"
          strokeDasharray="8 10"
          className={cn(
            (active || highlighted) && !paused ? "hud-flow-beam-active" : "opacity-35"
          )}
        />
        <path
          d={curveBottom}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={active || highlighted ? "1.6" : "1"}
          strokeLinecap="round"
          strokeDasharray="6 12"
          className={cn(
            (active || highlighted) && !paused ? "hud-flow-beam-slow" : "opacity-25"
          )}
        />

        {(active || highlighted) && !paused && (
          <g className="hud-flow-packet">
            <circle r="3.6" fill={primary} fillOpacity="0.28">
              <animateMotion dur={dur} repeatCount="indefinite" path={curveTop} />
            </circle>
            <circle r="1.8" fill="#BAE6FD">
              <animateMotion dur={dur} repeatCount="indefinite" path={curveTop} />
            </circle>
            <circle r="1.3" fill={secondary} fillOpacity="0.85">
              <animateMotion dur="2.0s" repeatCount="indefinite" path={curveBottom} />
            </circle>
          </g>
        )}

        <circle cx="3" cy="24" r="2.2" fill={active || highlighted ? primary : "rgba(148,163,184,0.4)"} />
        <circle cx="27" cy="24" r="2.2" fill={active || highlighted ? secondary : "rgba(148,163,184,0.4)"} />
      </svg>
      {label && (
        <span className="absolute bottom-1 z-10 rounded bg-black/75 px-1 py-[1px] font-mono text-[9px] font-bold text-emerald-300 border border-white/10 whitespace-nowrap">
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * 5-station Optical Signal Rail for /dashboard/token-saver.
 * Zero text truncation on any station title or description.
 */
export default function TokenSaverFlowCircuit({
  rtkEnabled = true,
  onToggleRtk,
  toonEnabled = true,
  onToggleToon,
  toolDedupEnabled = true,
  toolDedupMode = "cache-safe",
  onToggleToolDedup,
  headroomEnabled = false,
  headroomRunning = false,
  onToggleHeadroom,
  cavemanEnabled = false,
  cavemanLevel = "full",
  onToggleCaveman,
  ponytailEnabled = false,
  ponytailLevel = "full",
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
  const realLayer1Hits =
    (Number(realStats?.byLayer?.rtk?.hits) || 0) +
    (Number(realStats?.byLayer?.toon?.hits) || 0) +
    (Number(realStats?.byLayer?.dedup?.hits) || 0);
  const realHeadroomHits = Number(realStats?.byLayer?.headroom?.hits) || 0;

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
  const layer1SavedPct = Math.max(0, Math.round((1 - layer1Factor) * 100));
  const layer1ActiveCount = [rtkEnabled, toonEnabled, toolDedupEnabled].filter(Boolean).length;
  const layer1Active = layer1ActiveCount > 0;
  const outputEnabled = Boolean(cavemanEnabled || ponytailEnabled);
  const activeCount = [
    rtkEnabled,
    toonEnabled,
    toolDedupEnabled,
    headroomEnabled,
    cavemanEnabled,
    ponytailEnabled,
    customPromptEnabled,
  ].filter(Boolean).length;

  const layer1Parts = [
    rtkEnabled && "RTK",
    toonEnabled && "TOON",
    toolDedupEnabled && (toolDedupMode === "recency" ? "Dedup (R)" : "Dedup (C)"),
  ].filter(Boolean);

  const layer1Subtitle = layer1Parts.length > 0
    ? layer1Parts.join(" + ")
    : "Chưa kích hoạt";

  const outputSubtitle = cavemanEnabled && ponytailEnabled
    ? `Caveman (${cavemanLevel}) + Ponytail`
    : cavemanEnabled
      ? `Caveman · ${cavemanLevel.toUpperCase()}`
      : ponytailEnabled
        ? `Ponytail · ${ponytailLevel.toUpperCase()}`
        : "Chưa kích hoạt";

  const displaySavedPct = hasRealStats ? realSavedPct : savedPct;
  const displayEstimatedPct = hasRealStats ? Math.max(0, 100 - realSavedPct) : estimatedPct;

  return (
    <FlowDeck
      storageKey="token-saver"
      title="Sơ đồ nén Token trực tiếp"
      badge="Nhấp node để bật / tắt"
      statusLabel={
        hasRealStats
          ? `Thực tế -${realSavedPct}%`
          : savedPct > 0
            ? `Giảm ~${savedPct}%`
            : "Chưa nén"
      }
      statusAccent={displaySavedPct >= 45 ? "emerald" : displaySavedPct > 0 ? "cyan" : "amber"}
      accent={displaySavedPct >= 45 ? "emerald" : "cyan"}
      borderBeam={activeCount > 0}
      className="glass-panel-elevated !rounded-2xl border-sky-400/20"
    >
      {({ hoveredIndex, setHoveredIndex }) => {
        const isHighlighted = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) <= 1;
        const isDimmed = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) > 1;

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)_22px_minmax(0,1fr)] items-stretch gap-3 xl:gap-0">
            {/* Station 01: Prompt gốc */}
            <div
              onMouseEnter={() => setHoveredIndex(0)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200",
                "border backdrop-blur-md",
                isHighlighted(0)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(0)
                    ? "opacity-60 border-white/[0.08]"
                    : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-text-muted">
                    <span className="material-symbols-outlined text-[18px]">input</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      01 · Đầu vào
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Prompt gốc
                    </h3>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[9.5px] font-bold text-text-muted">
                  100%
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="text-[11px] text-text-muted">Ngữ cảnh &amp; log nguyên bản</span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>Luồng chuẩn</span>
                <span className="font-mono text-slate-400">Không nén</span>
              </div>
            </div>

            <SignalBeam
              active={layer1Active || activeCount > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 0 || hoveredIndex === 1}
              dimmed={hoveredIndex !== null && hoveredIndex > 2}
              label={layer1SavedPct > 0 ? `-${layer1SavedPct}%` : ""}
            />

            {/* Station 02: Lọc tầng 1 */}
            <div
              onMouseEnter={() => setHoveredIndex(1)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("toggle");
                onToggleRtk?.(!rtkEnabled);
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(1)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(1)
                    ? "opacity-60 border-white/[0.08]"
                    : layer1Active
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      layer1Active
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">terminal</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      02 · Lọc tầng 1
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      RTK · TOON · Dedup
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold",
                    layer1Active
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {layer1ActiveCount}/3 BẬT
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-emerald-300 truncate">
                  {layer1Subtitle}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { key: "rtk", label: "RTK", enabled: rtkEnabled, toggle: onToggleRtk },
                    { key: "toon", label: "TOON", enabled: toonEnabled, toggle: onToggleToon },
                    { key: "dedup", label: "Dedup", enabled: toolDedupEnabled, toggle: onToggleToolDedup },
                  ].map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playHudSound("toggle");
                        pill.toggle?.(!pill.enabled);
                      }}
                      className={cn(
                        "rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition-colors cursor-pointer",
                        pill.enabled
                          ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted hover:text-text-main"
                      )}
                      title={`Bật/tắt ${pill.label}`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                {hasRealStats && (
                  <span className="font-mono text-[10px] font-bold text-emerald-300 tabular-nums">
                    {realLayer1Hits} hits
                  </span>
                )}
              </div>
            </div>

            <SignalBeam
              active={headroomEnabled || outputEnabled}
              paused={motionPaused}
              highlighted={hoveredIndex === 1 || hoveredIndex === 2}
              dimmed={hoveredIndex !== null && (hoveredIndex < 1 || hoveredIndex > 3)}
              label={headroomEnabled ? "-35%" : ""}
            />

            {/* Station 03: Headroom :8787 */}
            <div
              onMouseEnter={() => setHoveredIndex(2)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("toggle");
                onToggleHeadroom?.(!headroomEnabled);
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(2)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(2)
                    ? "opacity-60 border-white/[0.08]"
                    : headroomEnabled
                      ? headroomRunning
                        ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                        : "border-amber-400/40 shadow-[0_0_18px_rgba(251,191,36,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      headroomEnabled && headroomRunning
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : headroomEnabled
                          ? "border-amber-400/35 bg-amber-500/12 text-amber-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">compress</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      03 · Ngữ cảnh
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Headroom :8787
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    headroomEnabled && headroomRunning
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : headroomEnabled
                        ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                        : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {headroomEnabled ? (headroomRunning ? "ONLINE" : "CHỜ PROXY") : "TẮT"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="text-[11px] text-sky-300 font-mono">
                  {headroomEnabled ? (headroomRunning ? "Proxy :8787 đang nén" : "Proxy đang chờ bật") : "Nhấp để kích hoạt"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-text-muted">
                  {hasRealStats ? `${realHeadroomHits} hits thực tế` : "Nén ngữ cảnh dài"}
                </span>
                <span className="text-sky-300 font-semibold">{headroomEnabled ? "Bật" : "Tắt"}</span>
              </div>
            </div>

            <SignalBeam
              active={outputEnabled || savedPct > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 2 || hoveredIndex === 3}
              dimmed={hoveredIndex !== null && hoveredIndex < 2}
              label={cavemanEnabled ? "-50%" : ponytailEnabled ? "-28%" : ""}
            />

            {/* Station 04: Caveman & Ponytail */}
            <div
              onMouseEnter={() => setHoveredIndex(3)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("toggle");
                onToggleCaveman?.(!cavemanEnabled);
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(3)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(3)
                    ? "opacity-60 border-white/[0.08]"
                    : outputEnabled
                      ? "border-indigo-400/40 shadow-[0_0_18px_rgba(99,102,241,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      outputEnabled
                        ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">psychology_alt</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      04 · Đầu ra
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Caveman &amp; Ponytail
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    outputEnabled
                      ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-300"
                      : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {outputEnabled ? "BẬT" : "TẮT"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-indigo-200 truncate">
                  {outputSubtitle}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-text-muted">Cô đọng phản hồi</span>
                <span className="text-sky-300 font-semibold">{cavemanEnabled ? "Caveman ON" : "Bật →"}</span>
              </div>
            </div>

            <SignalBeam
              active={savedPct > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 3 || hoveredIndex === 4}
              dimmed={hoveredIndex !== null && hoveredIndex < 3}
            />

            {/* Station 05: Thực tế / Ước tính nén */}
            <div
              onMouseEnter={() => setHoveredIndex(4)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200",
                "border backdrop-blur-md",
                isHighlighted(4)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(4)
                    ? "opacity-60 border-white/[0.08]"
                    : displaySavedPct >= 45
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      displaySavedPct >= 45
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-sky-400/35 bg-sky-500/12 text-sky-300"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">speed</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      {hasRealStats ? "05 · Thực tế" : "05 · Ước tính"}
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Đầu ra ~{displayEstimatedPct}%
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold whitespace-nowrap",
                    displaySavedPct >= 45
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-sky-400/35 bg-sky-500/12 text-sky-300"
                  )}
                >
                  -{displaySavedPct}%
                </span>
              </div>

              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      displaySavedPct >= 45
                        ? "bg-gradient-to-r from-emerald-400 to-sky-400 shadow-[0_0_10px_#34d399]"
                        : "bg-gradient-to-r from-sky-400 to-indigo-400"
                    )}
                    style={{ width: `${Math.max(12, displayEstimatedPct)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                {hasRealStats ? (
                  <span className="font-mono text-emerald-300 font-semibold">
                    {compressedRequests} req đã đo
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded border border-white/10 bg-white/[0.04] px-1.5 py-[1px] font-mono text-[9.5px] text-text-muted">
                    Ước tính lý thuyết
                  </span>
                )}
                <span className="font-mono text-slate-300">TTL {claudeCacheTtl.toUpperCase()}</span>
              </div>
            </div>
          </div>
        );
      }}
    </FlowDeck>
  );
}
