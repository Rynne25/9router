"use client";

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
 * Compact Smoked Frosted Glass Signal Pipeline for /dashboard/mitm.
 * Replaces the bulky 3-box SVG dot-grid diagram with a unified 1-row frosted glass pipeline.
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
  const { motionPaused } = useHudPrefs();

  const effectiveMode = mode || (isRunning ? "intercept" : "off");
  const isBypass = isRunning && effectiveMode === "bypass";
  const isIntercept = isRunning && effectiveMode === "intercept";
  const interceptLive = isIntercept && activeDnsToolsCount > 0;
  const sourceDnsActive =
    activeToolDnsActive !== undefined ? Boolean(activeToolDnsActive) : antigravityDnsActive;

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
      ? "border-rose-400/28 bg-rose-500/[0.12] text-rose-200"
      : "border-white/[0.09] bg-white/[0.04] text-slate-400"
    : isBypass
      ? "border-indigo-400/28 bg-indigo-500/[0.14] text-indigo-100"
      : interceptLive
        ? "border-violet-400/28 bg-violet-500/[0.15] text-violet-100"
        : "border-indigo-400/24 bg-indigo-500/[0.11] text-indigo-200";

  const statusDotClass = !isRunning
    ? orphanedHosts
      ? "bg-rose-400"
      : "bg-slate-500"
    : isBypass
      ? "bg-indigo-400"
      : interceptLive
        ? cn("bg-violet-400", !motionPaused && "animate-pulse")
        : "bg-indigo-400/80";

  const hasMappingCount =
    typeof mappedModelsCount === "number" &&
    typeof totalModelsCount === "number" &&
    totalModelsCount > 0;

  return (
    <section
      className="v25-bento overflow-hidden min-w-0 px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col gap-3"
      data-i18n-skip="true"
    >
      {/* 1. Compact Header + Live Status + Quick Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/26 bg-violet-500/14 text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]">
            <span className="material-symbols-outlined text-[16px]">shield_lock</span>
          </span>
          <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
            Luồng Tín hiệu MITM
          </h2>
          <span className="inline-flex items-center rounded-full border border-white/[0.09] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] tabular-nums text-slate-300">
            {h2 ? "HTTP/2 :443" : "TLS :443"}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
              statusPillClass
            )}
          >
            <span className={cn("size-1.5 rounded-full", statusDotClass)} />
            <span>{statusText}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              if (isRunning) onToggleMode?.();
              else onOpenDrawer?.();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/28 bg-violet-500/14 px-3 py-1 text-[11px] font-medium text-violet-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] transition-colors hover:border-violet-400/45 hover:bg-violet-500/22 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px]">swap_horiz</span>
            <span>
              {!isRunning
                ? "Cấu hình MITM"
                : isBypass
                  ? "Đổi → Định tuyến"
                  : "Đổi → Đi thẳng 0ms"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onOpenDrawer?.();
            }}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.10] bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-indigo-400/35 hover:text-white cursor-pointer"
          >
            <span>
              Sự kiện cứu hộ:{" "}
              <span className="font-mono font-semibold tabular-nums text-indigo-200">
                {recentBridgeEventsCount}
              </span>
            </span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
          </button>
        </div>
      </div>

      {/* 2. Single-Row Smoked Frosted Glass Pipeline Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,26%)_auto_minmax(220px,26%)_auto_minmax(260px,1fr)] items-stretch gap-2 min-w-0">
        {/* Segment 1: IDE Source */}
        <button
          type="button"
          onClick={() => {
            safePlayHudSound("click");
            onFocusTool?.("antigravity");
          }}
          className="glass-well px-3.5 py-2.5 text-left flex flex-col justify-between gap-2 min-w-0 transition-colors hover:border-violet-400/32 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-medium text-slate-300 truncate">Nguồn IDE</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] tabular-nums shrink-0",
                sourceDnsActive
                  ? "border-violet-400/28 bg-violet-500/14 text-violet-200"
                  : "border-white/[0.09] bg-white/[0.04] text-slate-400"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  sourceDnsActive ? "bg-violet-400" : "bg-slate-500"
                )}
              />
              <span>
                {sourceDnsActive ? "DNS Đã gắn" : `DNS ${activeDnsToolsCount}/${toolsCount}`}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.05] text-indigo-300">
                <span className="material-symbols-outlined text-[16px]">terminal</span>
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-white truncate">
                  {activeToolName}
                </div>
                <div
                  className="font-mono text-[10.5px] text-slate-400 truncate"
                  title={activeToolDomain}
                >
                  {activeToolDomain}
                </div>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span className="block text-[10px] text-slate-400">Ánh xạ</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-violet-100">
                {hasMappingCount ? `${mappedModelsCount}/${totalModelsCount}` : "—"}
              </span>
            </div>
          </div>
        </button>

        {/* Directional Pill 1 */}
        <div className="hidden lg:flex items-center justify-center px-0.5" aria-hidden="true">
          <span className="flex size-7 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-violet-300/80">
            <span className="material-symbols-outlined text-[15px]">east</span>
          </span>
        </div>

        {/* Segment 2: Prism Core :443 & Fail-Safe Status */}
        <div className="glass-well px-3.5 py-2.5 flex flex-col justify-between gap-2 min-w-0 border-violet-400/20">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  "material-symbols-outlined text-[16px] shrink-0",
                  certTrusted ? "text-violet-300" : "text-amber-300"
                )}
              >
                {certTrusted ? "verified_user" : "gpp_maybe"}
              </span>
              <span className="text-[12.5px] font-semibold text-white truncate">
                Lõi Lăng kính <span className="font-mono text-violet-200">:443</span>
              </span>
            </div>
            <span className="rounded-full border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 shrink-0">
              {certTrusted ? "CA Tin cậy" : "Chưa có CA"} · {guardianAlive ? "Guardian 3s" : "Thủ công"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  !routerHealthy
                    ? "bg-amber-400"
                    : autoFailSafe
                      ? "bg-violet-400"
                      : "bg-slate-500"
                )}
              />
              <span>
                Fail-Safe:{" "}
                <strong className="font-medium text-white">
                  {!routerHealthy ? "Cứu hộ" : autoFailSafe ? "Bật" : "Tắt"}
                </strong>
              </span>
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>
              Quota 429:{" "}
              <strong className="font-medium text-slate-200">
                {fallbackOn429 ? "Dự phòng gốc" : "Bảo vệ TK gốc"}
              </strong>
            </span>
          </div>
        </div>

        {/* Directional Pill 2 */}
        <div className="hidden lg:flex items-center justify-center px-0.5" aria-hidden="true">
          <span className="flex size-7 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-indigo-300/80">
            <span className="material-symbols-outlined text-[15px]">call_split</span>
          </span>
        </div>

        {/* Segment 3: Twin Destination Branches Side-by-Side */}
        <div className="glass-well px-3 py-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
          {/* Branch A: Google CloudCode Gốc */}
          <div className="rounded-xl border border-violet-400/22 bg-violet-500/[0.08] px-3 py-2 flex flex-col justify-between gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white truncate">
                <span className="size-1.5 rounded-full bg-violet-400 shrink-0" />
                <span className="truncate">CloudCode Gốc</span>
              </span>
              <span className="rounded-full border border-violet-400/25 bg-violet-500/14 px-2 py-0.5 text-[10px] font-medium text-violet-200 shrink-0">
                Login &amp; gRPC
              </span>
            </div>
            <p className="text-[11px] text-slate-300/90 truncate">
              Bảo toàn 100% đăng nhập · Đi thẳng
            </p>
          </div>

          {/* Branch B: 9Router :20128 */}
          <div
            className={cn(
              "rounded-xl border px-3 py-2 flex flex-col justify-between gap-1 min-w-0 transition-colors",
              isBypass
                ? "border-white/[0.08] bg-white/[0.03] opacity-70"
                : !routerHealthy
                  ? "border-amber-400/32 bg-amber-500/[0.10]"
                  : "border-indigo-400/24 bg-indigo-500/[0.09]"
            )}
          >
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white truncate">
                <span
                  className={cn(
                    "size-1.5 rounded-full shrink-0",
                    isBypass
                      ? "bg-slate-500"
                      : !routerHealthy
                        ? "bg-amber-400"
                        : "bg-indigo-400"
                  )}
                />
                <span className="truncate">
                  9Router <span className="font-mono text-indigo-200">:20128</span>
                </span>
              </span>
              <Link
                href="/dashboard/combos"
                onClick={() => safePlayHudSound("click")}
                className="rounded-full border border-indigo-400/26 bg-indigo-500/14 px-2 py-0.5 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/24 transition-colors shrink-0"
              >
                Combo →
              </Link>
            </div>
            <p className="font-mono text-[11px] tabular-nums text-slate-300/90 truncate">
              {isBypass
                ? "Đang bỏ qua pool · 0ms"
                : !routerHealthy
                  ? "Fail-Safe đang kích hoạt"
                  : `${activeProvidersCount} kết nối · ${combosCount} combo`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
