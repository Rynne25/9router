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
 * Interactive Smoked Obsidian Optical Signal Circuit for /dashboard/mitm.
 * Visually unified with ComboFlowCircuit:
 *   - Stage 1 (Left): Nguồn IDE — active tool, mapped models ratio, DNS pill
 *   - Stage 2 (Center): Lõi Lăng kính :443 — strictly centered prism core + 0ms mode toggle
 *   - Stage 3 (Right): Twin destination branches (Google CloudCode Gốc & 9Router :20128)
 *   - Footer: Compact summary bar (Fail-Safe, Quota 429, Rescue events drawer trigger)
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

  // Restrained Dusk Violet + Slate Indigo optical fiber tones
  const trunkColor = !isRunning
    ? "rgba(148,163,184,0.30)"
    : isBypass
      ? "#818cf8"
      : "#a78bfa";
  const loginColor = "#a78bfa";
  const chatColor = !isRunning
    ? "#64748b"
    : !routerHealthy
      ? "#f59e0b"
      : isBypass
        ? "#64748b"
        : "#818cf8";

  const statusText = !isRunning
    ? orphanedHosts
      ? "Hosts mồ côi"
      : "Đang chờ"
    : isBypass
      ? "Đi thẳng 0ms"
      : interceptLive
        ? "Đang định tuyến"
        : "Sẵn sàng";

  const statusPillClass = !isRunning
    ? orphanedHosts
      ? "border-rose-400/25 bg-rose-500/[0.10] text-rose-200"
      : "border-white/[0.08] bg-white/[0.03] text-slate-400"
    : isBypass
      ? "border-indigo-400/26 bg-indigo-500/[0.11] text-indigo-200"
      : interceptLive
        ? "border-violet-400/26 bg-violet-500/[0.12] text-violet-200"
        : "border-indigo-400/22 bg-indigo-500/[0.09] text-indigo-200/90";

  const statusDotClass = !isRunning
    ? orphanedHosts
      ? "bg-rose-400"
      : "bg-slate-500"
    : isBypass
      ? "bg-indigo-400"
      : interceptLive
        ? cn("bg-violet-400", !motionPaused && "animate-pulse")
        : "bg-indigo-400/80";

  const trunkGradId = `${uid}-trunk`;
  const loginGradId = `${uid}-login`;
  const chatGradId = `${uid}-chat`;
  const gridPatternId = `${uid}-grid`;

  // Compact desktop splitter geometry (viewBox 0 0 120 156)
  const desktopLoginPath = "M 4 78 C 44 78, 54 34, 116 34";
  const desktopChatPath = isBypass
    ? "M 4 78 C 42 78, 66 48, 116 38"
    : "M 4 78 C 44 78, 54 122, 116 122";

  const hasMappingCount =
    typeof mappedModelsCount === "number" &&
    typeof totalModelsCount === "number" &&
    totalModelsCount > 0;

  return (
    <section className="v25-bento overflow-hidden min-w-0" data-i18n-skip="true">
      {/* Subtle Optical Micro-Dot Field */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.11] transform-gpu"
        aria-hidden="true"
      >
        <defs>
          <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.18)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
      </svg>

      <div className="relative z-10 flex flex-col gap-3.5 p-4 sm:p-5">
        {/* 1. Compact Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-slate-200">
              <span className="material-symbols-outlined text-[16px]">hub</span>
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h2 className="text-[14px] font-semibold tracking-tight text-white leading-tight">
                Mạch tín hiệu MITM
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {h2 ? "HTTP/2" : "TLS"} :443
              </span>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium shrink-0",
              statusPillClass
            )}
          >
            <span className={cn("size-1.5 rounded-full shrink-0", statusDotClass)} />
            <span>{statusText}</span>
          </span>
        </div>

        {/* 2. DESKTOP 3-STAGE COMPACT OPTICAL CIRCUIT (>= lg) */}
        <div className="hidden lg:grid lg:grid-cols-[minmax(210px,24%)_56px_minmax(225px,27%)_120px_minmax(240px,1fr)] items-center rounded-xl border border-white/[0.07] bg-black/22 px-4 py-4 min-w-0">
          {/* Stage 1: Nguồn IDE */}
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onFocusTool?.("antigravity");
            }}
            className="group relative overflow-hidden rounded-xl border border-white/[0.09] bg-[#101322]/85 p-3.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-violet-400/28 flex flex-col gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-400">
                Nguồn IDE
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-slate-300 shrink-0">
                <span
                  className={cn(
                    "size-1.5 rounded-full shrink-0",
                    sourceDnsActive ? "bg-violet-400" : "bg-slate-500"
                  )}
                />
                <span>
                  DNS {activeDnsToolsCount}/{toolsCount}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-black/38 text-indigo-300/90">
                <span className="material-symbols-outlined text-[16px]">terminal</span>
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-white truncate">
                  {activeToolName} / IDE
                </div>
                <div
                  className="font-mono text-[10.5px] text-slate-400 truncate mt-0.5"
                  title={activeToolDomain}
                >
                  {activeToolDomain}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
              <span>Model đã ánh xạ</span>
              <span className="font-mono font-semibold tabular-nums text-white">
                {hasMappingCount ? `${mappedModelsCount}/${totalModelsCount}` : "—"}
              </span>
            </div>
          </button>

          {/* Waveguide 1: Source -> Prism Core */}
          <div className="relative h-14 flex flex-col items-center justify-center select-none pointer-events-none">
            <svg viewBox="0 0 56 44" className="w-full h-11 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id={trunkGradId} x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor={trunkColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={trunkColor} stopOpacity="0.85" />
                </linearGradient>
              </defs>
              <line
                x1="2"
                y1="22"
                x2="54"
                y2="22"
                stroke={`url(#${trunkGradId})`}
                strokeWidth="1.5"
                strokeDasharray={animate ? "4 5" : "2 4"}
              >
                {animate && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="18"
                    to="0"
                    dur="1.8s"
                    repeatCount="indefinite"
                  />
                )}
              </line>
              <circle cx="4" cy="22" r="2.2" fill={trunkColor} fillOpacity="0.85" />
              <circle cx="52" cy="22" r="2.2" fill={trunkColor} fillOpacity="0.90" />
            </svg>
            <span className="font-mono text-[10px] tabular-nums text-slate-500 -mt-2">
              :443
            </span>
          </div>

          {/* Stage 2: Strictly Centered Lõi Lăng kính :443 */}
          <div
            className={cn(
              "relative overflow-hidden rounded-xl border bg-gradient-to-b from-[#13172b]/90 to-[#0d101e]/92 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col items-center justify-center text-center min-w-0 transition-colors",
              isBypass
                ? "border-indigo-400/26"
                : isIntercept
                  ? "border-violet-400/24"
                  : "border-white/[0.10]"
            )}
          >
            <div className="relative flex size-10 items-center justify-center shrink-0">
              <svg viewBox="0 0 48 48" className="absolute inset-0 size-10" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="none"
                  stroke={isBypass ? "rgba(129,140,248,0.24)" : "rgba(167,139,250,0.24)"}
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="15"
                  fill={isBypass ? "rgba(99,102,241,0.12)" : "rgba(124,106,230,0.12)"}
                  stroke={isBypass ? "rgba(165,180,252,0.38)" : "rgba(196,181,253,0.38)"}
                  strokeWidth="1.2"
                />
              </svg>
              <span
                className={cn(
                  "material-symbols-outlined relative z-10 text-[18px]",
                  certTrusted ? "text-violet-200" : "text-amber-200"
                )}
              >
                {certTrusted ? "verified_user" : "gpp_maybe"}
              </span>
            </div>

            <div className="mt-2 min-w-0 w-full text-center">
              <div className="text-[13.5px] font-semibold text-white">
                Lõi Lăng kính <span className="font-mono tabular-nums text-violet-200">:443</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Cổng {h2 ? "HTTP/2 & gRPC" : "TLS & gRPC"}
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] text-slate-300/90">
                <span
                  className={cn(
                    "size-1.5 rounded-full shrink-0",
                    certTrusted ? "bg-violet-400" : "bg-amber-400"
                  )}
                />
                <span>{certTrusted ? "CA Tin cậy" : "Chưa có CA"}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className={guardianAlive ? "text-slate-300" : "text-slate-500"}>
                  Guardian 3s
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                if (isRunning) onToggleMode?.();
                else onOpenDrawer?.();
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.11] bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-slate-100 transition-colors hover:border-violet-400/35 hover:bg-violet-500/16 hover:text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">swap_horiz</span>
              <span>
                {!isRunning
                  ? "Mở cấu hình MITM"
                  : isBypass
                    ? "Đổi → Định tuyến"
                    : "Đổi → Đi thẳng 0ms"}
              </span>
            </button>
          </div>

          {/* Waveguide 2: Splitter Curves + Clean Inline Labels */}
          <div className="relative h-[156px] flex items-center justify-center select-none pointer-events-none">
            <svg
              viewBox="0 0 120 156"
              className="w-full h-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={loginGradId} x1="0%" y1="50%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={loginColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={loginColor} stopOpacity="0.85" />
                </linearGradient>
                <linearGradient id={chatGradId} x1="0%" y1="50%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={chatColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={chatColor} stopOpacity="0.85" />
                </linearGradient>
              </defs>

              <circle cx="4" cy="78" r="2.5" fill={trunkColor} fillOpacity="0.9" />

              {/* Upper Curve: Login & gRPC */}
              <path
                d={desktopLoginPath}
                fill="none"
                stroke={`url(#${loginGradId})`}
                strokeWidth="1.5"
                strokeDasharray={animate ? "4 5" : "2 4"}
              >
                {animate && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="18"
                    to="0"
                    dur="1.9s"
                    repeatCount="indefinite"
                  />
                )}
              </path>
              <circle cx="116" cy="34" r="2.2" fill={loginColor} fillOpacity="0.9" />

              {/* Lower Curve: Chat đã ánh xạ */}
              <path
                d={desktopChatPath}
                fill="none"
                stroke={`url(#${chatGradId})`}
                strokeWidth="1.5"
                strokeOpacity={isBypass ? "0.45" : "0.95"}
                strokeDasharray={animate && !isBypass ? "4 5" : "2 4"}
              >
                {animate && !isBypass && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="18"
                    to="0"
                    dur="1.7s"
                    repeatCount="indefinite"
                  />
                )}
              </path>
              <circle
                cx="116"
                cy={isBypass ? 38 : 122}
                r="2.2"
                fill={chatColor}
                fillOpacity={isBypass ? "0.45" : "0.9"}
              />
            </svg>

            <span className="absolute top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/[0.08] bg-[#0e111e]/95 px-2 py-0.5 text-[10px] font-medium text-slate-300">
              Login &amp; gRPC
            </span>
            <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/[0.08] bg-[#0e111e]/95 px-2 py-0.5 text-[10px] font-medium text-slate-300">
              {isBypass ? "Đi thẳng 0ms" : "Chat đã ánh xạ"}
            </span>
          </div>

          {/* Stage 3: Twin Clean Destination Branches (No Redundant Floating Gap Badge) */}
          <div className="flex flex-col gap-3 min-w-0">
            {/* Upper Destination: Google CloudCode Gốc */}
            <div className="rounded-xl border border-violet-400/20 bg-[#101322]/85 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col gap-1 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white truncate">
                  <span className="size-1.5 rounded-full bg-violet-400 shrink-0" />
                  <span className="truncate">Google CloudCode Gốc</span>
                </span>
                <span
                  className="material-symbols-outlined text-[15px] text-slate-400 shrink-0"
                  title="Bảo toàn phiên đăng nhập gốc"
                >
                  lock
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Bảo toàn 100% đăng nhập · Đi thẳng không đệm
              </p>
            </div>

            {/* Lower Destination: 9Router :20128 */}
            <div
              className={cn(
                "rounded-xl border bg-[#101322]/85 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col gap-1 transition-colors min-w-0",
                isBypass
                  ? "border-white/[0.08] opacity-65"
                  : !routerHealthy
                    ? "border-amber-400/35 bg-amber-500/[0.06]"
                    : isIntercept
                      ? "border-indigo-400/24"
                      : "border-white/[0.09]"
              )}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white truncate">
                  <span
                    className={cn(
                      "size-1.5 rounded-full shrink-0",
                      isBypass
                        ? "bg-slate-500"
                        : !routerHealthy
                          ? "bg-amber-400"
                          : isIntercept
                            ? "bg-indigo-400"
                            : "bg-slate-500"
                    )}
                  />
                  <span className="truncate">
                    9Router <span className="font-mono tabular-nums text-indigo-200">:20128</span>
                  </span>
                </span>
                <Link
                  href="/dashboard/combos"
                  onClick={() => safePlayHudSound("click")}
                  className="text-[11px] font-medium text-indigo-300 hover:text-indigo-200 transition-colors shrink-0"
                >
                  Combo →
                </Link>
              </div>
              <p className="font-mono text-[11px] tabular-nums text-slate-400 truncate">
                {isBypass
                  ? "Đang bỏ qua pool · 0ms"
                  : !routerHealthy
                    ? "9Router không phản hồi · Fail-Safe kích hoạt"
                    : `${activeProvidersCount} kết nối · ${combosCount} combo`}
              </p>
            </div>
          </div>
        </div>

        {/* 3. MOBILE & TABLET COMPACT STACK (< lg) */}
        <div className="lg:hidden flex flex-col gap-2.5 rounded-xl border border-white/[0.07] bg-black/22 p-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onFocusTool?.("antigravity");
            }}
            className="w-full text-left rounded-xl border border-white/[0.09] bg-[#101322]/85 px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-black/38 text-indigo-300">
                <span className="material-symbols-outlined text-[15px]">terminal</span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {activeToolName} / IDE
                </div>
                <div className="font-mono text-[10.5px] text-slate-400 truncate">
                  {activeToolDomain}
                </div>
              </div>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-300 shrink-0">
              {hasMappingCount ? `${mappedModelsCount}/${totalModelsCount}` : `${activeDnsToolsCount}/${toolsCount} DNS`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              if (isRunning) onToggleMode?.();
              else onOpenDrawer?.();
            }}
            className="w-full text-left rounded-xl border border-violet-400/24 bg-[#13172b]/88 px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-violet-400/28 bg-violet-500/12 text-violet-200">
                <span className="material-symbols-outlined text-[16px]">
                  {certTrusted ? "verified_user" : "gpp_maybe"}
                </span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Lõi Lăng kính <span className="font-mono tabular-nums text-violet-200">:443</span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {certTrusted ? "CA Tin cậy" : "Chưa tin cậy"} · Guardian 3s
                </div>
              </div>
            </div>
            {isRunning && (
              <span className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-1 text-[10.5px] font-medium text-slate-200 shrink-0">
                {isBypass ? "→ Định tuyến" : "→ 0ms"}
              </span>
            )}
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-xl border border-violet-400/20 bg-[#101322]/85 p-3">
              <div className="text-xs font-semibold text-white">Google CloudCode Gốc</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Login &amp; gRPC · Đi thẳng không đệm
              </div>
            </div>

            <div className="rounded-xl border border-indigo-400/22 bg-[#101322]/85 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  9Router <span className="font-mono tabular-nums text-indigo-200">:20128</span>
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
                className="text-[11px] font-medium text-indigo-300 hover:text-indigo-200 shrink-0"
              >
                Combo →
              </Link>
            </div>
          </div>
        </div>

        {/* 4. Clean 1-Line Summary Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-slate-400 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 rounded-full shrink-0",
                  !routerHealthy
                    ? "bg-amber-400"
                    : autoFailSafe
                      ? "bg-violet-400"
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

            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>

            <span className="inline-flex items-center gap-1.5">
              <span>
                Quota <span className="font-mono tabular-nums">429</span>:{" "}
                <strong
                  className={
                    fallbackOn429
                      ? "text-amber-200 font-medium"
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
            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer ml-auto"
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
