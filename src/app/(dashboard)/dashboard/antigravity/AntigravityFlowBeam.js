"use client";

import { memo, useId, startTransition } from "react";
import Link from "next/link";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

function safePlaySound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking audio feedback
    }
  });
}

function fmtCompactTokens(num) {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

/**
 * Unified Soft Toggle (v0.5.148 Luminous Sapphire-Indigo Obsidian Prism Glass).
 * Active: border-sky-300/35 bg-sky-400/20 + bg-sky-100 pearl thumb.
 * Inactive: border-white/[0.10] bg-white/[0.05] + bg-slate-400 thumb.
 */
export const SoftToggle = memo(function SoftToggle({
  checked = false,
  busy = false,
  disabled = false,
  label,
  title,
  onClick,
  className,
}) {
  const isDisabled = busy || disabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || title || "Chuyển đổi"}
      title={title || (checked ? "Nhấp để tắt" : "Nhấp để bật")}
      data-cursor-target
      disabled={isDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (isDisabled) return;
        safePlaySound("toggle");
        startTransition(() => {
          onClick?.();
        });
      }}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border p-[2px] transition-colors duration-200 ease-out select-none",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/40",
        checked
          ? "border-sky-300/35 bg-sky-400/20 shadow-[0_0_10px_rgba(56,189,248,0.18)]"
          : "border-white/[0.10] bg-white/[0.05] hover:border-white/[0.18]",
        isDisabled ? "cursor-not-allowed opacity-45" : "cursor-pointer",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block size-3 rounded-full transition-transform duration-200 ease-out",
          checked ? "translate-x-3.5 bg-sky-100" : "translate-x-0 bg-slate-400",
          busy && "animate-pulse"
        )}
      />
    </button>
  );
});

const StationDot = memo(function StationDot({ active = false, tone = "sky", pulse = false }) {
  const tones = {
    emerald: "bg-emerald-300 shadow-[0_0_8px_rgba(192,132,252,0.6)]",
    sky: "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.6)]",
    indigo: "bg-indigo-300 shadow-[0_0_8px_rgba(165,180,252,0.6)]",
    violet: "bg-violet-300 shadow-[0_0_8px_rgba(196,181,253,0.6)]",
    amber: "bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.6)]",
    rose: "bg-rose-300 shadow-[0_0_8px_rgba(253,164,175,0.6)]",
    off: "bg-slate-500",
  };
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        active ? tones[tone] || tones.sky : tones.off,
        active && pulse && "animate-pulse"
      )}
    />
  );
});

const BezierWaveguide = memo(function BezierWaveguide({
  idPrefix,
  active = false,
  animate = false,
  startColor = "#7DD3FC",
  endColor = "#818CF8",
  label = "",
}) {
  const gradA = `${idPrefix}-ga`;
  const gradB = `${idPrefix}-gb`;
  const primaryPath = "M 2 22 C 13 10, 23 34, 34 22";
  const secondaryPath = "M 2 22 C 13 34, 23 10, 34 22";

  return (
    <div className="hidden lg:flex flex-col items-center justify-center h-14 select-none pointer-events-none transform-gpu">
      <svg
        viewBox="0 0 36 44"
        className="w-9 h-11 overflow-visible transform-gpu"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradA} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={startColor} stopOpacity={active ? "0.85" : "0.28"} />
            <stop offset="100%" stopColor={endColor} stopOpacity={active ? "0.9" : "0.28"} />
          </linearGradient>
          <linearGradient id={gradB} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={startColor} stopOpacity={active ? "0.35" : "0.14"} />
            <stop offset="100%" stopColor={endColor} stopOpacity={active ? "0.45" : "0.14"} />
          </linearGradient>
        </defs>

        {/* Ambient sapphire fiber glow */}
        <path
          d={primaryPath}
          fill="none"
          stroke={startColor}
          strokeOpacity={active ? "0.18" : "0.06"}
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        {/* Harmonic counter-wave fiber */}
        <path
          d={secondaryPath}
          fill="none"
          stroke={`url(#${gradB})`}
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="2 3"
        />

        {/* Primary Bézier optical core */}
        <path
          d={primaryPath}
          fill="none"
          stroke={`url(#${gradA})`}
          strokeWidth={active ? "1.65" : "1.15"}
          strokeLinecap="round"
          strokeDasharray={active ? "4 5" : "2 4"}
          className={cn(animate && "hud-flow-beam-active")}
        />

        <circle cx="2.5" cy="22" r="2" fill={active ? startColor : "#64748B"} />
        <circle cx="33.5" cy="22" r="2" fill={active ? endColor : "#64748B"} />

        {animate && (
          <g className="hud-flow-packet">
            <circle r="3" fill={startColor} fillOpacity="0.28">
              <animateMotion dur="2.3s" repeatCount="indefinite" path={primaryPath} />
            </circle>
            <circle r="1.4" fill="#E0F2FE">
              <animateMotion dur="2.3s" repeatCount="indefinite" path={primaryPath} />
            </circle>
          </g>
        )}
      </svg>
      {label ? (
        <span className="font-mono text-[9px] tabular-nums text-sky-200/60 -mt-1.5 whitespace-nowrap">
          {label}
        </span>
      ) : null}
    </div>
  );
});

const MobileVerticalFiber = memo(function MobileVerticalFiber({ active = false, color = "#7DD3FC" }) {
  return (
    <div className="lg:hidden flex justify-center h-4 select-none pointer-events-none transform-gpu">
      <svg viewBox="0 0 120 18" className="w-28 h-4 overflow-visible" aria-hidden="true">
        <path
          d="M 60 1 C 54 6, 66 12, 60 17"
          fill="none"
          stroke={color}
          strokeOpacity={active ? "0.75" : "0.28"}
          strokeWidth="1.5"
          strokeDasharray={active ? "3 3" : "2 3"}
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
});

const AntigravityFlowBeam = memo(function AntigravityFlowBeam({
  mitmStatus = {},
  mitmLoading = false,
  dnsBusy = false,
  dnsError = null,
  onToggleDns,
  mitmBusy = false,
  onToggleMitm,
  bypassBusy = false,
  onToggleBypass,
  headroomStatus = null,
  headroomBusy = false,
  onToggleHeadroom,
  armedSaversCount = null,
  savedTokensTotal = 0,
  agAccountsCount = 0,
  activeAgCount = 0,
  avgQuotaPct = null,
  healthyCount = 0,
  exhaustedCount = 0,
  tokenSaversCount = 0,
  combosCount = 0,
  connectedProvidersCount = 0,
}) {
  const { motionPaused } = useHudPrefs();
  const uid = useId();

  const mitmRunning = Boolean(mitmStatus?.running);
  const isBypass = mitmRunning && (mitmStatus?.mode === "bypass" || Boolean(mitmStatus?.bypass));
  const certTrusted = Boolean(mitmStatus?.certTrusted);
  const certExists = mitmStatus?.certExists !== false;
  const guardianAlive = Boolean(mitmStatus?.guardianAlive);
  const h2Enabled = mitmStatus?.h2 !== false;
  const dnsActive = Boolean(mitmStatus?.dnsStatus?.antigravity);
  const saversActive = armedSaversCount !== null ? armedSaversCount : tokenSaversCount;
  const headroomRunning = Boolean(headroomStatus?.running);
  const poolOnline = activeAgCount > 0;
  const ideInterceptLive = mitmRunning && dnsActive && !isBypass;
  const pulse = !motionPaused;
  const animateIdeToMitm = mitmRunning && dnsActive && !motionPaused;
  const animateMitmToCore = mitmRunning && !isBypass && !motionPaused;
  const animateCoreToFleet = (mitmRunning || poolOnline) && !isBypass && !motionPaused;

  const stationWellBase =
    "relative overflow-hidden transform-gpu isolate rounded-xl border p-3 flex flex-col justify-between gap-2 min-w-0 transition-colors duration-200 bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] shadow-[inset_0_1px_0_rgba(186,230,253,0.14)] backdrop-blur-xl";

  return (
    <section
      className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.18)] p-3.5 sm:p-4 min-w-0"
      aria-label="Mạch quang học điều phối 4 trạm"
    >
      {/* Signature Prismatic Edge Sheens */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      {/* Soft Ambient Sapphire-Indigo Waveguide Haloes */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 36% 70% at 15% 50%, rgba(168,85,247,0.14), transparent 72%), radial-gradient(ellipse 40% 70% at 50% 50%, rgba(59,130,246,0.12), transparent 75%), radial-gradient(ellipse 38% 70% at 86% 50%, rgba(217,70,239,0.12), transparent 72%)",
        }}
        aria-hidden="true"
      />

      {/* Compact Circuit Strip Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <StationDot
            active={mitmRunning || poolOnline}
            tone={ideInterceptLive ? "emerald" : isBypass ? "sky" : "indigo"}
            pulse={pulse}
          />
          <span className="text-xs font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            Mạch Quang học 4 Trạm
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-sky-300/20 bg-sky-400/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-sky-200/90 whitespace-nowrap">
            Đổi nóng 0ms · Không cần khởi động lại IDE
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] shrink-0">
          {mitmRunning && onToggleBypass ? (
            <button
              type="button"
              data-cursor-target
              disabled={bypassBusy}
              onClick={() => {
                safePlaySound("toggle");
                onToggleBypass();
              }}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                isBypass
                  ? "border-sky-300/35 bg-sky-400/15 text-sky-100 hover:border-sky-300/55"
                  : "border-white/[0.10] bg-white/[0.05] text-slate-200 hover:border-sky-300/35 hover:text-sky-100",
                bypassBusy && "opacity-50 cursor-not-allowed"
              )}
              title="Chuyển nhanh giữa Đang định tuyến và Hot-Bypass 0ms"
            >
              <span className="material-symbols-outlined text-[13px]">swap_horiz</span>
              <span>{isBypass ? "Đang Bypass 0ms · Bật định tuyến" : "Chuyển Hot-Bypass 0ms"}</span>
            </button>
          ) : null}

          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap",
              ideInterceptLive
                ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200"
                : isBypass
                  ? "border-sky-300/30 bg-sky-400/10 text-sky-200"
                  : mitmRunning
                    ? "border-indigo-300/25 bg-indigo-400/10 text-indigo-200"
                    : "border-white/[0.10] bg-white/[0.04] text-slate-300"
            )}
          >
            {ideInterceptLive
              ? "IDE → :443 → Nén → Hạm đội"
              : isBypass
                ? "Hot-Bypass 0ms → CloudCode"
                : mitmRunning
                  ? "Cổng :443 sẵn sàng"
                  : "Gateway :20128 trực tiếp"}
          </span>
        </div>
      </div>

      {/* 4-Station Optical Waveguide Grid */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)] items-stretch gap-y-0 min-w-0">
        {/* STATION 01: IDE Antigravity 2.0 */}
        <div
          className={cn(
            stationWellBase,
            dnsError
              ? "border-rose-300/35 hover:border-rose-300/50"
              : ideInterceptLive
                ? "border-emerald-300/30 hover:border-emerald-300/45"
                : "border-white/[0.09] hover:border-sky-300/30"
          )}
        >
          <div
            className="pointer-events-none absolute -top-8 -right-8 size-20 rounded-full bg-emerald-400/10 blur-xl"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300/80 truncate">
              <StationDot
                active={dnsActive && mitmRunning}
                tone={dnsError ? "rose" : isBypass ? "sky" : "emerald"}
                pulse={pulse}
              />
              <span>01 · Nguồn IDE</span>
            </span>
            <SoftToggle
              checked={dnsActive}
              busy={dnsBusy}
              disabled={mitmLoading || !mitmRunning}
              label="Bật hoặc tắt chặn DNS cho IDE Antigravity 2.0"
              title={
                !mitmRunning
                  ? "Hãy bật Cổng HTTP/2 :443 trước"
                  : dnsActive
                    ? "Tắt chặn DNS (Passthrough)"
                    : "Bật chặn DNS cho IDE Antigravity 2.0"
              }
              onClick={onToggleDns}
            />
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                ideInterceptLive
                  ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-200"
                  : "border-sky-300/25 bg-sky-400/10 text-sky-200"
              )}
            >
              <span className="material-symbols-outlined text-[16px]">terminal</span>
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-slate-100 truncate">
                IDE Antigravity 2.0
              </h3>
              <p className="font-mono text-[10.5px] text-slate-400 truncate">
                daily-cloudcode-pa
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.07] pt-1.5 text-[10.5px] min-w-0">
            {dnsError ? (
              <Link
                href="/dashboard/mitm"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="font-medium text-rose-200 hover:underline truncate"
                title={dnsError}
              >
                Lỗi DNS · Mở MITM →
              </Link>
            ) : (
              <span className="font-mono text-slate-300/90 truncate">
                {dnsActive
                  ? "DNS → 127.0.0.1"
                  : mitmRunning
                    ? "Passthrough gốc"
                    : "Chờ cổng :443"}
              </span>
            )}
            <span className="font-mono text-[10px] text-sky-200/80 shrink-0">
              {dnsActive ? "Đã chặn" : "Tự nhiên"}
            </span>
          </div>
        </div>

        <BezierWaveguide
          idPrefix={`${uid}-w1`}
          active={mitmRunning && dnsActive}
          animate={animateIdeToMitm}
          startColor="#c084fc"
          endColor="#7DD3FC"
          label=":443"
        />
        <MobileVerticalFiber active={mitmRunning && dnsActive} color="#c084fc" />

        {/* STATION 02: Cổng HTTP/2 :443 */}
        <div
          className={cn(
            stationWellBase,
            mitmRunning && !certExists
              ? "border-rose-300/35"
              : mitmRunning
                ? "border-sky-300/35 hover:border-sky-300/50"
                : "border-white/[0.09] hover:border-sky-300/30"
          )}
        >
          <div
            className="pointer-events-none absolute -top-8 -right-8 size-20 rounded-full bg-sky-400/12 blur-xl"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300/80 truncate">
              <StationDot
                active={mitmRunning}
                tone={!certExists ? "rose" : "sky"}
                pulse={pulse}
              />
              <span>02 · Lăng kính TLS</span>
            </span>
            {onToggleMitm ? (
              <SoftToggle
                checked={mitmRunning}
                busy={mitmBusy}
                disabled={mitmLoading}
                label="Bật hoặc tắt Cổng HTTP/2 :443"
                title={mitmRunning ? "Dừng Cổng HTTP/2 :443" : "Khởi động Cổng HTTP/2 :443"}
                onClick={onToggleMitm}
              />
            ) : null}
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                mitmRunning
                  ? "border-sky-300/30 bg-sky-400/12 text-sky-200"
                  : "border-white/[0.10] bg-white/[0.05] text-slate-300"
              )}
            >
              <span className="material-symbols-outlined text-[16px]">
                {certTrusted ? "verified_user" : "hub"}
              </span>
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-slate-100 truncate">
                Cổng {h2Enabled ? "HTTP/2" : "TLS"} :443
              </h3>
              <p className="font-mono text-[10.5px] text-slate-400 truncate">
                {certTrusted ? "CA Tin cậy" : "Chứng chỉ CA"} · {guardianAlive ? "Guardian 3s" : "Fail-Safe"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.07] pt-1.5 text-[10.5px] min-w-0">
            <span className="font-mono text-slate-300/90 truncate">
              {mitmLoading
                ? "Đang kiểm tra…"
                : isBypass
                  ? "Hot-Bypass 0ms"
                  : mitmRunning
                    ? "Đang định tuyến"
                    : "Đang dừng"}
            </span>
            <Link
              href="/dashboard/mitm"
              data-cursor-target
              onClick={() => safePlaySound("click")}
              className="font-medium text-sky-200/90 hover:text-sky-100 hover:underline shrink-0 whitespace-nowrap"
            >
              Bảng MITM →
            </Link>
          </div>
        </div>

        <BezierWaveguide
          idPrefix={`${uid}-w2`}
          active={mitmRunning && !isBypass && saversActive > 0}
          animate={animateMitmToCore}
          startColor="#7DD3FC"
          endColor="#A5B4FC"
          label={`${saversActive}/6`}
        />
        <MobileVerticalFiber active={saversActive > 0} color="#7DD3FC" />

        {/* STATION 03: Lõi Nén 6 Tầng */}
        <div
          className={cn(
            stationWellBase,
            saversActive > 0
              ? "border-indigo-300/30 hover:border-indigo-300/45"
              : "border-white/[0.09] hover:border-sky-300/30"
          )}
        >
          <div
            className="pointer-events-none absolute -top-8 -right-8 size-20 rounded-full bg-indigo-400/12 blur-xl"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300/80 truncate">
              <StationDot active={saversActive > 0} tone="indigo" pulse={pulse} />
              <span>03 · Nén ngữ cảnh</span>
            </span>
            {onToggleHeadroom ? (
              <SoftToggle
                checked={headroomRunning}
                busy={headroomBusy}
                label="Bật hoặc tắt Sidecar Headroom :8787"
                title={
                  headroomRunning
                    ? "Sidecar Headroom :8787 đang bật (Nhấp để tắt)"
                    : "Bật Sidecar nén ngữ nghĩa Headroom :8787"
                }
                onClick={onToggleHeadroom}
              />
            ) : (
              <span className="rounded-full border border-indigo-300/30 bg-indigo-400/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200 shrink-0">
                {saversActive}/6
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                saversActive > 0
                  ? "border-indigo-300/30 bg-indigo-400/12 text-indigo-200"
                  : "border-white/[0.10] bg-white/[0.05] text-slate-300"
              )}
            >
              <span className="material-symbols-outlined text-[16px]">compress</span>
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-slate-100 truncate">
                Lõi Nén 6 Tầng
              </h3>
              <p className="font-mono text-[10.5px] text-slate-400 truncate">
                {saversActive}/6 bật · {headroomRunning ? ":8787 Online" : "Trực tiếp"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.07] pt-1.5 text-[10.5px] min-w-0">
            <span className="font-mono text-emerald-200/90 truncate">
              {savedTokensTotal > 0
                ? `${fmtCompactTokens(savedTokensTotal)} tok`
                : "RTK · TOON · Dedup"}
            </span>
            <Link
              href="/dashboard/token-saver"
              data-cursor-target
              onClick={() => safePlaySound("click")}
              className="font-medium text-sky-200/90 hover:text-sky-100 hover:underline shrink-0 whitespace-nowrap"
            >
              Tinh chỉnh →
            </Link>
          </div>
        </div>

        <BezierWaveguide
          idPrefix={`${uid}-w3`}
          active={poolOnline}
          animate={animateCoreToFleet}
          startColor="#A5B4FC"
          endColor="#c084fc"
          label=":20128"
        />
        <MobileVerticalFiber active={poolOnline} color="#A5B4FC" />

        {/* STATION 04: Cụm Tài khoản & Combo */}
        <div
          className={cn(
            stationWellBase,
            agAccountsCount > 0 && healthyCount === 0
              ? "border-rose-300/35"
              : poolOnline
                ? "border-sky-300/30 hover:border-sky-300/45"
                : "border-white/[0.09] hover:border-sky-300/30"
          )}
        >
          <div
            className="pointer-events-none absolute -top-8 -right-8 size-20 rounded-full bg-violet-400/10 blur-xl"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300/80 truncate">
              <StationDot
                active={poolOnline}
                tone={agAccountsCount > 0 && healthyCount === 0 ? "rose" : "emerald"}
                pulse={pulse}
              />
              <span>04 · Đích thực thi</span>
            </span>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums shrink-0",
                avgQuotaPct === null
                  ? "border-white/[0.10] bg-white/[0.04] text-slate-300"
                  : avgQuotaPct >= 50
                    ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-200"
                    : avgQuotaPct >= 20
                      ? "border-amber-300/30 bg-amber-400/12 text-amber-200"
                      : "border-rose-300/30 bg-rose-400/12 text-rose-200"
              )}
            >
              {avgQuotaPct !== null ? `${avgQuotaPct}%` : "--"}
            </span>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-sky-300/25 bg-sky-400/12 text-sky-200">
              <span className="material-symbols-outlined text-[16px]">layers</span>
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-slate-100 truncate">
                Cụm Tài khoản &amp; Combo
              </h3>
              <p className="font-mono text-[10.5px] text-slate-400 truncate">
                {healthyCount}/{agAccountsCount} tốt
                {exhaustedCount > 0 ? ` · ${exhaustedCount} cạn` : ""} · {combosCount} combo
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.07] pt-1.5 text-[10.5px] min-w-0">
            <span className="font-mono text-slate-300/90 whitespace-nowrap">
              {connectedProvidersCount} provider
            </span>
            <Link
              href="/dashboard/quota?provider=antigravity"
              data-cursor-target
              onClick={() => safePlaySound("click")}
              className="font-medium text-sky-200/90 hover:text-sky-100 hover:underline shrink-0 whitespace-nowrap"
            >
              Bảng Quota →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
});

export default AntigravityFlowBeam;
