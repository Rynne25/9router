"use client";

import { useId } from "react";
import Link from "next/link";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

function safePlayHudSound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking
    }
  });
}

/**
 * Interactive Luminous Glass Optical Diagram (Centerpiece Showcase).
 * Harmonious Obsidian Mist aesthetic matching Obsidian Prism Sidebar:
 *   - Stage 1: Nguồn (Antigravity 2.0 / IDE) — active tool, mapped models count, live DNS dot
 *   - Stage 2: Lõi Lăng kính (Cổng HTTP/2 & gRPC :443) — concentric optical rings, clickable 0ms mode toggle
 *   - Stage 3: Twin optical destination branches (Google CloudCode Gốc & 9Router :20128)
 *              connected by a clickable Fail-Safe dashed return arc
 *   - Bottom: Quiet 1-line summary bar linking to Configuration & Diagnostics drawer.
 */
export default function MitmFlowCircuit({
  isRunning = false,
  mode,
  certTrusted = false,
  activeDnsToolsCount = 0,
  toolsCount = 2,
  antigravityDnsActive = false,
  activeToolName = "Antigravity 2.0",
  activeToolDomain = "daily-cloudcode-pa.googleapis.com",
  activeToolDnsActive,
  mappedModelsCount = null,
  totalModelsCount = null,
  activeProvidersCount = 0,
  combosCount = 0,
  guardianAlive = false,
  routerHealthy = true,
  autoFailSafe = true,
  fallbackOn429 = false,
  h2 = false,
  orphanedHosts = false,
  recentBridgeEventsCount = 0,
  onFocusTool,
  onToggleMode,
  onOpenDrawer,
}) {
  const uid = useId();
  const { motionPaused } = useHudPrefs();

  const effectiveMode = mode || (isRunning ? "intercept" : "off");
  const isBypass = isRunning && effectiveMode === "bypass";
  const isIntercept = isRunning && effectiveMode === "intercept";
  const interceptLive = isIntercept && activeDnsToolsCount > 0;
  const animate = isRunning && !motionPaused;
  const sourceDnsActive =
    activeToolDnsActive !== undefined ? Boolean(activeToolDnsActive) : antigravityDnsActive;

  // Soft desaturated optical waveguide colors (Obsidian Mist)
  const trunkColor = !isRunning
    ? "rgba(148,163,184,0.3)"
    : isBypass
      ? "#7dd3fc"
      : "#6ee7b7";
  const loginColor = "#6ee7b7"; // soft sage-mint (emerald-300)
  const chatStartColor = !isRunning
    ? "#64748b"
    : isBypass
      ? "#7dd3fc"
      : !routerHealthy
        ? "#fcd34d"
        : "#7dd3fc";
  const chatEndColor = !isRunning
    ? "#475569"
    : isBypass
      ? "#6ee7b7"
      : !routerHealthy
        ? "#fbbf24"
        : "#a5b4fc";
  const failSafeColor = !routerHealthy ? "#fcd34d" : "#7dd3fc";

  const statusText = !isRunning
    ? orphanedHosts
      ? "Hosts mồ côi"
      : "Đang chờ"
    : isBypass
      ? "Hot-Bypass 0ms"
      : interceptLive
        ? "Đang định tuyến"
        : "Sẵn sàng";

  const statusPillClass = !isRunning
    ? orphanedHosts
      ? "border-rose-300/25 bg-rose-400/[0.07] text-rose-200/90"
      : "border-white/[0.08] bg-white/[0.03] text-slate-400"
    : isBypass
      ? "border-sky-300/25 bg-sky-400/[0.08] text-sky-200/90"
      : interceptLive
        ? "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-200/90"
        : "border-sky-300/20 bg-sky-400/[0.07] text-sky-200/85";

  const statusDotClass = !isRunning
    ? orphanedHosts
      ? "bg-rose-300"
      : "bg-slate-500"
    : isBypass
      ? cn("bg-sky-300", !motionPaused && "animate-pulse")
      : interceptLive
        ? cn("bg-emerald-300", !motionPaused && "animate-pulse")
        : "bg-sky-300/80";

  const trunkGradId = `${uid}-trunk`;
  const loginGradId = `${uid}-login`;
  const chatGradId = `${uid}-chat`;
  const gridPatternId = `${uid}-grid`;

  // Desktop splitter SVG paths (viewBox 0 0 140 184)
  const desktopLoginPath = "M 4 92 C 56 92, 68 38, 136 38";
  const desktopChatPath = isBypass
    ? "M 4 92 C 52 92, 82 54, 136 42"
    : "M 4 92 C 56 92, 68 146, 136 146";

  // Mobile vertical paths (viewBox 0 0 360 54)
  const mobileTrunkPath = "M 180 2 L 180 26";
  const mobileLoginPath = "M 180 2 C 180 24, 90 20, 90 52";
  const mobileChatPath = isBypass
    ? "M 180 2 C 180 26, 126 30, 94 52"
    : "M 180 2 C 180 24, 270 20, 270 52";

  const hasMappingCount =
    typeof mappedModelsCount === "number" &&
    typeof totalModelsCount === "number" &&
    totalModelsCount > 0;

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-sky-400/20 bg-gradient-to-b from-[rgba(15,25,54,0.78)] via-[rgba(10,18,42,0.84)] to-[rgba(6,12,30,0.92)] backdrop-blur-xl shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_0_rgba(186,230,253,0.18)] min-w-0 transform-gpu isolate"
      data-i18n-skip="true"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      {/* Subtle Optical Mist Grid & Soft Ambient Refraction */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.28] transform-gpu will-change-transform"
        aria-hidden="true"
      >
        <defs>
          <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(186,230,253,0.18)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
      </svg>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 55% 65% at 50% 50%, rgba(56,189,248,0.12), transparent 75%), radial-gradient(ellipse 35% 55% at 86% 24%, rgba(52,211,153,0.09), transparent 70%), radial-gradient(ellipse 38% 55% at 86% 78%, rgba(129,140,248,0.10), transparent 72%)",
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col gap-3.5 p-4 sm:p-5">
        {/* 1. Minimal Optical Canvas Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-sky-300/20 bg-sky-400/[0.08] text-sky-200/90">
              <span className="material-symbols-outlined text-[15px]">hub</span>
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-text-main leading-tight">
                Mạch tín hiệu MITM
              </h2>
              <span className="text-[11px] text-slate-400/85">
                Kiến trúc quang học{" "}
                <span className="font-mono tabular-nums text-slate-300/90">
                  {h2 ? "HTTP/2" : "TLS"} :443
                </span>
              </span>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
              statusPillClass
            )}
          >
            <span className={cn("size-1.5 rounded-full shrink-0", statusDotClass)} />
            <span>{statusText}</span>
          </span>
        </div>

        {/* 2. DESKTOP 3-STAGE OPTICAL ARCHITECTURE (lg+) */}
        <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_56px_minmax(0,1.2fr)_140px_minmax(0,1.25fr)] items-center rounded-xl border border-white/[0.09] bg-gradient-to-b from-[rgba(14,24,52,0.70)] via-[rgba(10,18,40,0.76)] to-[rgba(7,12,30,0.84)] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] px-4 py-4 min-w-0 transform-gpu">
          {/* STAGE 1: Nguồn (Antigravity 2.0 / IDE) */}
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onFocusTool?.("antigravity");
            }}
            className={cn(
              "group relative overflow-hidden w-full text-left rounded-xl border p-3.5 flex flex-col gap-2.5 transition-all cursor-pointer min-w-0",
              sourceDnsActive && isIntercept
                ? "border-emerald-400/30 bg-gradient-to-b from-[rgba(14,32,60,0.85)] via-[rgba(10,24,48,0.90)] to-[rgba(8,16,36,0.95)] shadow-[0_8px_32px_-8px_rgba(52,211,153,0.18),inset_0_1px_0_rgba(167,243,208,0.22)] hover:border-emerald-300/50"
                : isBypass
                  ? "border-sky-400/30 bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] shadow-[0_8px_32px_-8px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.22)] hover:border-sky-300/50"
                  : orphanedHosts
                    ? "border-rose-400/35 bg-gradient-to-b from-[rgba(40,16,24,0.85)] via-[rgba(28,10,18,0.90)] to-[rgba(18,6,12,0.95)] shadow-[0_8px_32px_-8px_rgba(244,63,94,0.20),inset_0_1px_0_rgba(254,205,211,0.22)]"
                    : "border-sky-400/22 bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] shadow-[0_8px_32px_-8px_rgba(56,189,248,0.16),inset_0_1px_0_rgba(186,230,253,0.22)] hover:border-sky-300/40"
            )}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400/80">
                Nguồn IDE
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-400">
                <span
                  className={cn(
                    "size-1.5 rounded-full shrink-0",
                    sourceDnsActive && isRunning
                      ? isBypass
                        ? "bg-sky-300"
                        : "bg-emerald-300"
                      : orphanedHosts
                        ? "bg-rose-300"
                        : "bg-slate-500"
                  )}
                />
                <span className="font-mono tabular-nums">
                  DNS {activeDnsToolsCount}/{toolsCount}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/20 bg-sky-400/[0.08] text-sky-200/90">
                <span className="material-symbols-outlined text-[16px]">terminal</span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-text-main truncate">
                  {activeToolName} / IDE
                </div>
                <code className="block font-mono text-[10.5px] text-slate-400/85 truncate mt-0.5">
                  {activeToolDomain}
                </code>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
              <span>Model đã ánh xạ</span>
              <span className="font-mono font-medium tabular-nums text-sky-200/90">
                {hasMappingCount ? `${mappedModelsCount}/${totalModelsCount}` : `${activeDnsToolsCount}/${toolsCount} DNS`}
              </span>
            </div>
          </button>

          {/* WAVEGUIDE 1: Nguồn -> Lõi Lăng kính */}
          <div className="relative flex flex-col items-center justify-center h-20 select-none pointer-events-none transform-gpu will-change-transform">
            <svg viewBox="0 0 64 40" className="w-full h-10 overflow-visible transform-gpu will-change-transform" aria-hidden="true">
              <defs>
                <linearGradient id={trunkGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={trunkColor} stopOpacity="0.35" />
                  <stop offset="100%" stopColor={trunkColor} stopOpacity="0.85" />
                </linearGradient>
              </defs>
              <path
                d="M 2 20 L 62 20"
                fill="none"
                stroke={trunkColor}
                strokeOpacity={isRunning ? "0.18" : "0.08"}
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M 2 20 L 62 20"
                fill="none"
                stroke={`url(#${trunkGradId})`}
                strokeWidth={isRunning ? "1.6" : "1.15"}
                strokeDasharray={isRunning ? "4 5" : "2 4"}
                className={cn(animate && "hud-flow-beam-active")}
              />
              <circle cx="3" cy="20" r="2.2" fill={isRunning ? trunkColor : "#475569"} />
              <circle cx="61" cy="20" r="2.2" fill={isRunning ? trunkColor : "#475569"} />
              {animate && (
                <g className="hud-flow-packet">
                  <circle r="3.4" fill={trunkColor} fillOpacity="0.28">
                    <animateMotion dur="2.2s" repeatCount="indefinite" path="M 2 20 L 62 20" />
                  </circle>
                  <circle r="1.6" fill="#e0f2fe">
                    <animateMotion dur="2.2s" repeatCount="indefinite" path="M 2 20 L 62 20" />
                  </circle>
                </g>
              )}
            </svg>
            <span className="font-mono text-[9.5px] tabular-nums text-slate-500 -mt-1">
              :443
            </span>
          </div>

          {/* STAGE 2: Lõi Lăng kính (Centerpiece Concentric Optical Core — Clickable) */}
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              if (isRunning) {
                onToggleMode?.();
              } else {
                onOpenDrawer?.();
              }
            }}
            title={
              isRunning
                ? "Bấm trực tiếp để chuyển đổi Đang định tuyến ↔ Đi thẳng 0ms"
                : "Mở Cấu hình & Chẩn đoán"
            }
            className={cn(
              "group relative overflow-hidden rounded-2xl border p-4 text-left flex flex-col items-center text-center gap-2.5 transition-all cursor-pointer min-w-0 shadow-[0_8px_32px_-8px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.25)]",
              isBypass
                ? "border-sky-400/35 bg-gradient-to-b from-[rgba(20,34,74,0.90)] via-[rgba(14,24,54,0.92)] to-[rgba(8,14,38,0.96)] hover:border-sky-300/50"
                : isIntercept
                  ? "border-emerald-400/30 bg-gradient-to-b from-[rgba(16,34,64,0.90)] via-[rgba(12,24,50,0.92)] to-[rgba(8,16,36,0.96)] hover:border-emerald-300/45"
                  : "border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.88)] via-[rgba(12,20,46,0.92)] to-[rgba(8,14,34,0.96)] hover:border-sky-300/40"
            )}
          >
            {/* Luminous Prism Core Radial Sheen */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 40%, rgba(56,189,248,0.15) 0%, rgba(129,140,248,0.06) 45%, transparent 70%)",
              }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/35 via-indigo-400/20 to-transparent"
              aria-hidden="true"
            />
            {/* Delicate Concentric Optical Rings */}
            <div className="relative flex size-16 items-center justify-center">
              <svg
                viewBox="0 0 80 80"
                className="absolute inset-0 size-16 overflow-visible transform-gpu will-change-transform"
                aria-hidden="true"
              >
                <circle
                  cx="40"
                  cy="40"
                  r="36"
                  fill="none"
                  stroke={isBypass ? "rgba(125,211,252,0.22)" : isIntercept ? "rgba(110,231,183,0.22)" : "rgba(148,163,184,0.14)"}
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="27"
                  fill="none"
                  stroke={isBypass ? "rgba(125,211,252,0.32)" : isIntercept ? "rgba(110,231,183,0.32)" : "rgba(148,163,184,0.18)"}
                  strokeWidth="1"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="19"
                  fill={isBypass ? "rgba(56,189,248,0.08)" : isIntercept ? "rgba(52,211,153,0.08)" : "rgba(255,255,255,0.03)"}
                  stroke={isBypass ? "rgba(186,230,253,0.35)" : isIntercept ? "rgba(167,243,208,0.35)" : "rgba(255,255,255,0.12)"}
                  strokeWidth="1"
                />
              </svg>
              <span
                className={cn(
                  "material-symbols-outlined relative z-10 text-[20px] transition-transform duration-300 group-hover:scale-105",
                  isBypass
                    ? "text-sky-200"
                    : isIntercept
                      ? "text-emerald-200"
                      : "text-slate-400"
                )}
              >
                {certTrusted ? "verified_user" : "gpp_maybe"}
              </span>
            </div>

            <div className="min-w-0 w-full">
              <div className="text-xs font-semibold text-text-main leading-tight">
                Lõi Lăng kính{" "}
                <span className="font-mono tabular-nums text-sky-200/90">:443</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                Cổng HTTP/2 &amp; gRPC
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-400">
              <span className={certTrusted ? "text-emerald-200/85" : "text-amber-200/85"}>
                {certTrusted ? "CA Tin cậy" : "Chưa tin cậy"}
              </span>
              <span className="text-slate-600">·</span>
              <span className={guardianAlive ? "text-slate-300" : "text-slate-500"}>
                Guardian 3s
              </span>
            </div>

            {isRunning && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10px] font-medium text-slate-300 group-hover:border-sky-300/30 group-hover:text-sky-100 transition-colors">
                <span className="material-symbols-outlined text-[12px]">swap_horiz</span>
                <span>{isBypass ? "Đổi → Định tuyến" : "Đổi → Đi thẳng 0ms"}</span>
              </span>
            )}
          </button>

          {/* WAVEGUIDE 2: Dual Luminous Bézier Splitter (Upper Login & Lower Chat) */}
          <div className="relative flex items-center justify-center h-[184px] select-none pointer-events-none transform-gpu will-change-transform">
            <svg viewBox="0 0 140 184" className="w-full h-full overflow-visible transform-gpu will-change-transform" aria-hidden="true">
              <defs>
                <linearGradient id={loginGradId} x1="0%" y1="50%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={loginColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={loginColor} stopOpacity="0.85" />
                </linearGradient>
                <linearGradient id={chatGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={chatStartColor} stopOpacity="0.75" />
                  <stop offset="100%" stopColor={chatEndColor} stopOpacity="0.85" />
                </linearGradient>
              </defs>

              {/* Upper Rail: Luồng Login & gRPC (soft sage-mint) */}
              <path
                d={desktopLoginPath}
                fill="none"
                stroke={loginColor}
                strokeOpacity="0.14"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d={desktopLoginPath}
                fill="none"
                stroke={`url(#${loginGradId})`}
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeDasharray={animate ? "5 7" : undefined}
                className={cn(animate && "hud-flow-beam-slow")}
              />

              {/* Lower Rail: Luồng Chat đã ánh xạ (soft ice-sky -> lavender-indigo; bends up on Hot-Bypass) */}
              {isRunning && (
                <path
                  d={desktopChatPath}
                  fill="none"
                  stroke={chatStartColor}
                  strokeOpacity="0.14"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              )}
              <path
                d={desktopChatPath}
                fill="none"
                stroke={`url(#${chatGradId})`}
                strokeWidth={isRunning ? "1.7" : "1.15"}
                strokeLinecap="round"
                strokeDasharray={isRunning ? "5 7" : "2 4"}
                className={cn(animate && "hud-flow-beam-active")}
              />

              {/* Delicate Slow-Moving Light Beads */}
              {animate && (
                <g className="hud-flow-packet">
                  <circle r="3.4" fill={loginColor} fillOpacity="0.28">
                    <animateMotion dur="3.1s" repeatCount="indefinite" path={desktopLoginPath} />
                  </circle>
                  <circle r="1.5" fill="#d1fae5">
                    <animateMotion dur="3.1s" repeatCount="indefinite" path={desktopLoginPath} />
                  </circle>

                  <circle r="3.5" fill={chatStartColor} fillOpacity="0.28">
                    <animateMotion
                      dur={isBypass ? "2.1s" : "2.6s"}
                      repeatCount="indefinite"
                      path={desktopChatPath}
                    />
                  </circle>
                  <circle r="1.6" fill="#e0f2fe">
                    <animateMotion
                      dur={isBypass ? "2.1s" : "2.6s"}
                      repeatCount="indefinite"
                      path={desktopChatPath}
                    />
                  </circle>
                </g>
              )}

              {/* Optical Terminal Nodes */}
              <circle cx="4" cy="92" r="2.5" fill={isRunning ? "#7dd3fc" : "#475569"} />
              <circle cx="136" cy="38" r="2.5" fill={loginColor} />
              <circle
                cx="136"
                cy={isBypass ? "42" : "146"}
                r="2.5"
                fill={isBypass ? "#7dd3fc" : chatEndColor}
              />
            </svg>

            {/* Clean Waveguide Branch Labels */}
            <span className="absolute top-[10px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-emerald-400/30 bg-gradient-to-b from-[rgba(16,28,58,0.95)] to-[rgba(10,18,40,0.98)] px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
              Login &amp; gRPC
            </span>
            <span
              className={cn(
                "absolute bottom-[10px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium shadow-[0_2px_8px_rgba(0,0,0,0.35)]",
                isBypass
                  ? "border-sky-400/30 bg-gradient-to-b from-[rgba(18,30,62,0.95)] to-[rgba(10,18,40,0.98)] text-sky-200/90"
                  : isIntercept
                    ? "border-indigo-400/30 bg-gradient-to-b from-[rgba(18,28,62,0.95)] to-[rgba(10,16,40,0.98)] text-indigo-200/90"
                    : "border-white/[0.12] bg-gradient-to-b from-[rgba(16,24,50,0.95)] to-[rgba(10,16,36,0.98)] text-slate-400"
              )}
            >
              {isBypass ? "Bypass 0ms ↑" : "Chat đã ánh xạ"}
            </span>
          </div>

          {/* STAGE 3: Twin Destination Bays + Clickable Fail-Safe Return Arc */}
          <div className="flex flex-col min-w-0">
            {/* Upper Destination: Google CloudCode Gốc */}
            <div
              className={cn(
                "relative overflow-hidden rounded-xl border p-3 flex flex-col gap-1 transition-colors min-w-0 shadow-[0_0_24px_-4px_rgba(52,211,153,0.18),inset_0_1px_0_rgba(167,243,208,0.20)]",
                isBypass
                  ? "border-sky-400/30 bg-gradient-to-b from-[rgba(16,30,64,0.85)] via-[rgba(11,22,50,0.90)] to-[rgba(8,16,38,0.95)]"
                  : "border-emerald-400/28 bg-gradient-to-b from-[rgba(14,32,56,0.85)] via-[rgba(10,24,46,0.90)] to-[rgba(8,16,36,0.95)]"
              )}
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-emerald-300/30 via-sky-300/15 to-transparent"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200/90 truncate">
                  <span className="size-1.5 rounded-full bg-emerald-300/85 shrink-0" />
                  <span className="truncate">Google CloudCode Gốc</span>
                </span>
                <span className="material-symbols-outlined text-[14px] text-emerald-200/70 shrink-0">
                  lock_open
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Bảo toàn 100% đăng nhập · Đi thẳng không đệm
              </p>
            </div>

            {/* Clickable Dashed Fail-Safe Return Arc (9Router -> Google CloudCode Gốc) */}
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onOpenDrawer?.();
              }}
              title="Mở ngăn Cấu hình & Chẩn đoán Fail-Safe"
              className="group relative flex items-center justify-center gap-2 py-1.5 px-2 cursor-pointer min-w-0"
            >
              <svg
                viewBox="0 0 28 24"
                className="h-5 w-6 shrink-0 overflow-visible transform-gpu will-change-transform"
                aria-hidden="true"
              >
                <path
                  d="M 18 22 C 6 18, 6 6, 18 2"
                  fill="none"
                  stroke={autoFailSafe ? failSafeColor : "rgba(148,163,184,0.35)"}
                  strokeOpacity={autoFailSafe ? "0.8" : "0.45"}
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
                <polygon
                  points="14,1 21,2 17,7"
                  fill={autoFailSafe ? failSafeColor : "rgba(148,163,184,0.45)"}
                />
              </svg>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors truncate",
                  !routerHealthy
                    ? "border-amber-300/35 bg-amber-400/[0.10] text-amber-200 group-hover:bg-amber-400/15"
                    : autoFailSafe
                      ? "border-sky-300/20 bg-sky-400/[0.06] text-sky-200/85 group-hover:border-sky-300/35 group-hover:text-sky-100"
                      : "border-white/[0.07] bg-white/[0.02] text-slate-500 group-hover:text-slate-300"
                )}
              >
                <span className="truncate">
                  {autoFailSafe ? "Fail-Safe 401/404/5xx" : "Fail-Safe đang tắt"}
                </span>
                <span className="text-slate-500">·</span>
                <span className={fallbackOn429 ? "text-amber-200/90" : "text-slate-400"}>
                  429 {fallbackOn429 ? "AGY" : "Gốc"}
                </span>
              </span>
            </button>

            {/* Lower Destination: 9Router :20128 */}
            <div
              className={cn(
                "relative overflow-hidden rounded-xl border p-3 flex flex-col gap-1 transition-colors min-w-0 shadow-[0_0_24px_-4px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.20)]",
                isBypass
                  ? "border-white/[0.10] bg-gradient-to-b from-[rgba(14,22,46,0.65)] to-[rgba(8,14,32,0.75)] opacity-65"
                  : !routerHealthy
                    ? "border-amber-400/35 bg-gradient-to-b from-[rgba(40,28,14,0.85)] via-[rgba(26,18,10,0.90)] to-[rgba(16,10,6,0.95)] shadow-[0_0_24px_-4px_rgba(251,191,36,0.22)]"
                    : isIntercept
                      ? "border-sky-400/28 bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)]"
                      : "border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,56,0.75)] to-[rgba(9,15,36,0.85)]"
              )}
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-main truncate">
                  <span
                    className={cn(
                      "size-1.5 rounded-full shrink-0",
                      isBypass
                        ? "bg-slate-500"
                        : !routerHealthy
                          ? "bg-amber-300"
                          : isIntercept
                            ? "bg-indigo-300"
                            : "bg-slate-500"
                    )}
                  />
                  <span className="truncate">
                    9Router <span className="font-mono tabular-nums">:20128</span>
                  </span>
                </span>
                <Link
                  href="/dashboard/combos"
                  onClick={() => safePlayHudSound("click")}
                  className="text-[11px] font-medium text-sky-200/85 hover:text-sky-100 hover:underline shrink-0"
                >
                  Combo →
                </Link>
              </div>
              <p className="font-mono text-[11px] tabular-nums text-slate-400 truncate">
                {isBypass
                  ? "Đang bỏ qua pool · 0ms"
                  : `${activeProvidersCount} kết nối · ${combosCount} combo`}
              </p>
            </div>
          </div>
        </div>

        {/* 3. MOBILE & TABLET VERTICAL OPTICAL ARCHITECTURE (< lg) */}
        <div className="lg:hidden flex flex-col rounded-xl border border-white/[0.09] bg-gradient-to-b from-[rgba(14,24,52,0.70)] via-[rgba(10,18,40,0.76)] to-[rgba(7,12,30,0.84)] p-3 min-w-0 transform-gpu shadow-[inset_0_1px_0_rgba(186,230,253,0.12)]">
          {/* Stage 1: Nguồn */}
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onFocusTool?.("antigravity");
            }}
            className="relative overflow-hidden w-full text-left rounded-xl border border-sky-400/22 bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] shadow-[0_4px_16px_-4px_rgba(56,189,248,0.16),inset_0_1px_0_rgba(186,230,253,0.20)] px-3 py-2.5 flex items-center justify-between gap-2 min-w-0"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent" aria-hidden="true" />
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-sky-300/20 bg-sky-400/[0.08] text-sky-200">
                <span className="material-symbols-outlined text-[15px]">terminal</span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-text-main truncate">
                  {activeToolName} / IDE
                </div>
                <div className="font-mono text-[10.5px] text-slate-400 truncate">
                  {activeToolDomain}
                </div>
              </div>
            </div>
            <span className="font-mono text-[10.5px] tabular-nums text-sky-200/85 shrink-0">
              {hasMappingCount ? `${mappedModelsCount}/${totalModelsCount}` : `${activeDnsToolsCount}/${toolsCount} DNS`}
            </span>
          </button>

          {/* Vertical Trunk */}
          <div className="flex justify-center h-6 select-none pointer-events-none transform-gpu will-change-transform">
            <svg viewBox="0 0 360 28" className="w-full h-6 overflow-visible transform-gpu will-change-transform" aria-hidden="true">
              <path
                d={mobileTrunkPath}
                fill="none"
                stroke={trunkColor}
                strokeWidth="1.5"
                strokeDasharray={isRunning ? "4 4" : "2 4"}
              />
            </svg>
          </div>

          {/* Stage 2: Lõi Lăng kính */}
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              if (isRunning) onToggleMode?.();
              else onOpenDrawer?.();
            }}
            className={cn(
              "relative overflow-hidden w-full text-left rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 min-w-0 shadow-[0_4px_16px_-4px_rgba(56,189,248,0.18),inset_0_1px_0_rgba(186,230,253,0.22)]",
              isBypass
                ? "border-sky-400/35 bg-gradient-to-b from-[rgba(20,34,74,0.90)] via-[rgba(14,24,54,0.92)] to-[rgba(8,14,38,0.96)]"
                : isIntercept
                  ? "border-emerald-400/30 bg-gradient-to-b from-[rgba(16,34,64,0.90)] via-[rgba(12,24,50,0.92)] to-[rgba(8,16,36,0.96)]"
                  : "border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.88)] via-[rgba(12,20,46,0.92)] to-[rgba(8,14,34,0.96)]"
            )}
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/35 via-indigo-400/20 to-transparent"
              aria-hidden="true"
            />
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sky-300/30 bg-sky-400/[0.08] text-sky-200">
                <span className="material-symbols-outlined text-[16px]">
                  {certTrusted ? "verified_user" : "gpp_maybe"}
                </span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-text-main">
                  Lõi Lăng kính <span className="font-mono tabular-nums">:443</span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {certTrusted ? "CA Tin cậy" : "Chưa tin cậy"} · Guardian 3s
                </div>
              </div>
            </div>
            {isRunning && (
              <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-sky-200 shrink-0">
                {isBypass ? "→ Định tuyến" : "→ 0ms"}
              </span>
            )}
          </button>

          {/* Vertical Splitter */}
          <div className="flex justify-center h-11 select-none pointer-events-none transform-gpu will-change-transform">
            <svg viewBox="0 0 360 54" className="w-full h-11 overflow-visible transform-gpu will-change-transform" aria-hidden="true">
              <path
                d={mobileLoginPath}
                fill="none"
                stroke={loginColor}
                strokeOpacity="0.8"
                strokeWidth="1.5"
                strokeDasharray={animate ? "4 5" : undefined}
              />
              <path
                d={mobileChatPath}
                fill="none"
                stroke={chatStartColor}
                strokeOpacity="0.8"
                strokeWidth="1.5"
                strokeDasharray={isRunning ? "4 5" : "2 4"}
              />
            </svg>
          </div>

          {/* Stage 3: Twin Destinations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative overflow-hidden rounded-xl border border-emerald-400/28 bg-gradient-to-b from-[rgba(14,32,56,0.85)] via-[rgba(10,24,46,0.90)] to-[rgba(8,16,36,0.95)] shadow-[0_0_16px_-4px_rgba(52,211,153,0.18),inset_0_1px_0_rgba(167,243,208,0.20)] p-2.5">
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-emerald-300/30 via-sky-300/15 to-transparent"
                aria-hidden="true"
              />
              <div className="text-xs font-semibold text-emerald-200/90">Google CloudCode Gốc</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Login &amp; gRPC · Đi thẳng không đệm
              </div>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] shadow-[0_0_16px_-4px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.20)] p-2.5 flex items-center justify-between gap-2">
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-text-main truncate">
                  9Router <span className="font-mono tabular-nums">:20128</span>
                </div>
                <div className="font-mono text-[11px] tabular-nums text-slate-400 truncate mt-0.5">
                  {isBypass
                    ? "Bỏ qua · 0ms"
                    : `${activeProvidersCount} kết nối · ${combosCount} combo`}
                </div>
              </div>
              <Link
                href="/dashboard/combos"
                onClick={() => safePlayHudSound("click")}
                className="text-[11px] font-medium text-sky-200 hover:underline shrink-0"
              >
                Combo →
              </Link>
            </div>
          </div>
        </div>

        {/* 4. Quiet Compact 1-Line Summary Bar (opens Configuration & Diagnostics drawer) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-slate-400 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 rounded-full shrink-0",
                  !routerHealthy
                    ? "bg-amber-300"
                    : autoFailSafe
                      ? "bg-emerald-300/85"
                      : "bg-slate-500"
                )}
              />
              <span>
                Fail-Safe:{" "}
                <strong
                  className={
                    !routerHealthy
                      ? "text-amber-200 font-medium"
                      : autoFailSafe
                        ? "text-slate-200 font-medium"
                        : "text-slate-400 font-normal"
                  }
                >
                  {!routerHealthy
                    ? "Đang cứu hộ"
                    : autoFailSafe
                      ? "Tự cứu hộ 401/404/5xx"
                      : "Tắt"}
                </strong>
              </span>
            </span>

            <span className="text-slate-600 hidden sm:inline">·</span>

            <span className="inline-flex items-center gap-1.5">
              <span>
                Quota <span className="font-mono tabular-nums">429</span>:{" "}
                <strong
                  className={
                    fallbackOn429
                      ? "text-amber-200/90 font-medium"
                      : "text-slate-300 font-medium"
                  }
                >
                  {fallbackOn429 ? "Dự phòng AGY gốc" : "Bảo vệ tài khoản gốc"}
                </strong>
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onOpenDrawer?.();
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-200/85 hover:text-sky-100 transition-colors cursor-pointer ml-auto"
          >
            <span>
              Sự kiện cứu hộ:{" "}
              <span className="font-mono tabular-nums">{recentBridgeEventsCount}</span>
            </span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
          </button>
        </div>
      </div>
    </section>
  );
}