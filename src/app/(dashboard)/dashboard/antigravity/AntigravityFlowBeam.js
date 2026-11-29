"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

function formatGatewayHost(mitmRouterBaseUrl) {
  const raw = (mitmRouterBaseUrl || "http://localhost:20128").trim().replace(/\/+$/, "");
  const cleanHost = raw.replace(/^https?:\/\//i, "");
  return {
    fullUrl: `${raw}/v1`,
    displayUrl: `${cleanHost}/v1`,
  };
}

function PrismPillSwitch({ checked, busy = false, disabled = false, label, title, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      data-cursor-target
      disabled={busy || disabled}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-all duration-200",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70",
        checked
          ? "border-sky-400/60 bg-gradient-to-r from-sky-400/85 to-indigo-500/85 shadow-[0_0_12px_rgba(56,189,248,0.45)]"
          : "border-white/[0.12] bg-white/[0.06] hover:border-white/25",
        busy || disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"
      )}
    >
      <span
        className={cn(
          "inline-block size-3.5 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-[18px]" : "translate-x-[2px]"
        )}
      />
    </button>
  );
}

function StationBeacon({ active = false, tone = "cyan", pulse = false }) {
  const tones = {
    cyan: "bg-sky-400 shadow-[0_0_10px_2px_rgba(56,189,248,0.65)]",
    emerald: "bg-emerald-400 shadow-[0_0_10px_2px_rgba(52,211,153,0.65)]",
    indigo: "bg-indigo-400 shadow-[0_0_10px_2px_rgba(99,102,241,0.65)]",
    amber: "bg-amber-400 shadow-[0_0_10px_2px_rgba(251,191,36,0.65)]",
    rose: "bg-rose-400 shadow-[0_0_10px_2px_rgba(251,113,133,0.65)]",
    off: "bg-slate-600",
  };
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        active ? (tones[tone] || tones.cyan) : tones.off,
        active && pulse && "animate-pulse"
      )}
    />
  );
}

export default function AntigravityFlowBeam({
  mitmStatus = {},
  mitmLoading = false,
  dnsBusy = false,
  dnsError = null,
  onToggleDns,
  mitmBusy = false,
  onToggleMitm,
  headroomStatus = null,
  armedSaversCount = null,
  agAccountsCount = 0,
  activeAgCount = 0,
  avgQuotaPct = null,
  healthyCount = 0,
  exhaustedCount = 0,
  tokenSaversCount = 0,
}) {
  const { motionPaused } = useHudPrefs();
  const { copied, copy } = useCopyToClipboard(1800);
  const [hoveredStation, setHoveredStation] = useState(null);
  const conduitId = useId();

  const mitmRunning = Boolean(mitmStatus?.running);
  const certTrusted = Boolean(mitmStatus?.certTrusted);
  const certExists = mitmStatus?.certExists !== false;
  const dnsActive = Boolean(mitmStatus?.dnsStatus?.antigravity);
  const gateway = formatGatewayHost(mitmStatus?.mitmRouterBaseUrl);
  const saversActive = armedSaversCount !== null ? armedSaversCount : tokenSaversCount;
  const poolOnline = activeAgCount > 0;
  const ideBeamActive = mitmRunning && dnsActive;
  const pulse = !motionPaused;

  const handleCopyGateway = () => {
    playHudSound("click");
    copy(gateway.fullUrl, "gateway-url");
  };

  const stationCardClass = (idx, isLive, isWarn = false) =>
    cn(
      "glass-well relative flex flex-col justify-between gap-3 rounded-2xl p-3.5 transition-all duration-200 min-w-0 z-10",
      "border backdrop-blur-md",
      hoveredStation === idx
        ? "border-sky-400/70 ring-1 ring-sky-400/40 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
        : isWarn
          ? "border-rose-400/45 shadow-[0_0_18px_rgba(251,113,133,0.16)]"
          : isLive
            ? "border-sky-400/35 shadow-[0_0_20px_rgba(56,189,248,0.12)]"
            : "border-white/[0.08] hover:border-indigo-400/40"
    );

  return (
    <div className="relative flex flex-col gap-3.5">
      {/* Top Topology Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 px-0.5 border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <StationBeacon active={true} tone={ideBeamActive ? "emerald" : mitmRunning ? "cyan" : "indigo"} pulse={pulse} />
          <span className="text-xs font-bold tracking-wide text-slate-100 whitespace-nowrap">
            Đường ray tín hiệu quang học · Luồng định tuyến trực tiếp
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300 whitespace-nowrap">
            Không cần khởi động lại IDE
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] shrink-0">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 font-medium whitespace-nowrap",
              ideBeamActive
                ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                : mitmRunning
                  ? "border-sky-400/30 bg-sky-400/10 text-sky-300"
                  : "border-white/[0.1] bg-white/[0.04] text-slate-300"
            )}
          >
            {ideBeamActive
              ? "Đang chặn IDE → Cụm tài khoản"
              : mitmRunning
                ? "Sẵn sàng Passthrough thông minh"
                : "Chế độ Gateway trực tiếp"}
          </span>
        </div>
      </div>

      {/* Optical Signal Rail Stage */}
      <div className="relative rounded-2xl border border-white/[0.1] bg-slate-950/40 p-3 sm:p-4 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        {/* Continuous Optical Fiber Conduit Spine (Visible on xl) */}
        <div
          aria-hidden="true"
          className="hidden xl:block absolute top-[78px] left-12 right-12 h-1 rounded-full bg-gradient-to-r from-sky-500/25 via-indigo-500/35 to-sky-500/25 pointer-events-none z-0"
        >
          <svg className="w-full h-full overflow-visible">
            <defs>
              <linearGradient id={conduitId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.3" />
                <stop offset="50%" stopColor="#818CF8" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.3" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="2"
              x2="100%"
              y2="2"
              stroke={`url(#${conduitId})`}
              strokeWidth="2"
              strokeDasharray="6 8"
              className={!motionPaused ? "hud-flow-beam-active" : undefined}
            />
          </svg>
        </div>

        {/* 5 Spacious Optical Station Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 relative z-10">
          {/* TRẠM 01: Antigravity IDE */}
          <div
            onMouseEnter={() => setHoveredStation(0)}
            onMouseLeave={() => setHoveredStation(null)}
            className={stationCardClass(0, ideBeamActive)}
          >
            {/* Station Header */}
            <div className="flex h-6 items-center justify-between gap-1.5 pb-2 border-b border-white/[0.07]">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-400 truncate min-w-0">
                Trạm 01 · Client
              </span>
              <StationBeacon active={ideBeamActive} tone="emerald" pulse={pulse} />
            </div>

            {/* Station Title */}
            <div className="flex min-h-[36px] items-center gap-2.5 pt-0.5">
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl border",
                  ideBeamActive
                    ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
                    : "border-sky-400/30 bg-sky-400/10 text-sky-300"
                )}
              >
                <span className="material-symbols-outlined text-[18px]">terminal</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  Antigravity IDE
                </h3>
                <p className="font-mono text-[11px] text-slate-400 truncate">
                  daily-cloudcode-pa
                </p>
              </div>
            </div>

            {/* Station Control / Info */}
            <div className="flex h-9 items-center justify-between gap-1.5 rounded-xl border border-white/[0.08] bg-slate-950/60 px-2 min-w-0 overflow-hidden">
              <code
                className="font-mono text-[10px] sm:text-[10.5px] tracking-tight text-slate-200 truncate min-w-0"
                title={gateway.fullUrl}
              >
                {gateway.displayUrl}
              </code>
              <button
                type="button"
                data-cursor-target
                onClick={handleCopyGateway}
                aria-label="Sao chép URL Gateway"
                className="inline-flex size-6 items-center justify-center rounded-md text-sky-300 hover:bg-sky-400/15 shrink-0 cursor-pointer transition-colors"
                title={copied === "gateway-url" ? "Đã chép URL Gateway" : "Sao chép URL Gateway"}
              >
                <span className="material-symbols-outlined text-[14px]">
                  {copied === "gateway-url" ? "check" : "content_copy"}
                </span>
              </button>
            </div>

            {/* Station Footer */}
            <div className="flex min-h-[20px] items-center justify-between gap-1.5 text-[11px] text-slate-400 pt-0.5">
              <span className="truncate min-w-0">
                {ideBeamActive ? "Đang qua 9Router" : "Đi thẳng Google Cloud"}
              </span>
            </div>
          </div>

          {/* TRẠM 02: DNS :53 */}
          <div
            onMouseEnter={() => setHoveredStation(1)}
            onMouseLeave={() => setHoveredStation(null)}
            className={stationCardClass(1, ideBeamActive, Boolean(dnsError))}
          >
            {/* Station Header */}
            <div className="flex h-6 items-center justify-between gap-1.5 pb-2 border-b border-white/[0.07]">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-400 truncate min-w-0">
                Trạm 02 · DNS Hosts
              </span>
              <StationBeacon active={dnsActive} tone={dnsError ? "rose" : "emerald"} pulse={pulse} />
            </div>

            {/* Station Title */}
            <div className="flex min-h-[36px] items-center gap-2.5 pt-0.5">
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl border",
                  dnsError
                    ? "border-rose-400/40 bg-rose-400/15 text-rose-300"
                    : ideBeamActive
                      ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
                      : "border-indigo-400/30 bg-indigo-400/10 text-indigo-300"
                )}
              >
                <span className="material-symbols-outlined text-[18px]">dns</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  DNS :53
                </h3>
                <p className="font-mono text-[11px] text-slate-400 truncate">
                  Chặn tên miền IDE
                </p>
              </div>
            </div>

            {/* Station Control / Info */}
            <div className="flex h-9 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-slate-950/60 px-2.5 min-w-0 overflow-hidden">
              <span className="font-mono text-[11px] text-slate-200 truncate min-w-0">
                {dnsActive ? "Hosts → 127.0.0.1" : mitmRunning ? "Passthrough" : "Chờ MITM :443"}
              </span>
              <div className="shrink-0">
                <PrismPillSwitch
                  checked={dnsActive}
                  busy={dnsBusy}
                  disabled={mitmLoading || !mitmRunning}
                  label="Bật / Tắt chặn DNS cho Antigravity"
                  title={
                    !mitmRunning
                      ? "Hãy bật Proxy MITM :443 trước"
                      : dnsActive
                        ? "Tắt chặn DNS (chuyển sang Passthrough)"
                        : "Bật chặn DNS Antigravity"
                  }
                  onClick={() => {
                    playHudSound("toggle");
                    onToggleDns?.();
                  }}
                />
              </div>
            </div>

            {/* Station Footer */}
            <div className="flex min-h-[20px] items-center justify-between gap-1.5 text-[11px] pt-0.5">
              {dnsError ? (
                <Link
                  href="/dashboard/mitm"
                  data-cursor-target
                  className="font-medium text-rose-300 hover:underline truncate min-w-0"
                  title={dnsError}
                >
                  Lỗi DNS (Mở MITM →)
                </Link>
              ) : !mitmRunning ? (
                <span className="text-slate-400 truncate min-w-0">Cần bật cổng :443</span>
              ) : (
                <span className="text-slate-400 truncate min-w-0">
                  {dnsActive ? "Đang chặn tên miền" : "Chưa bật chặn DNS"}
                </span>
              )}
            </div>
          </div>

          {/* TRẠM 03: Proxy MITM :443 */}
          <div
            onMouseEnter={() => setHoveredStation(2)}
            onMouseLeave={() => setHoveredStation(null)}
            className={stationCardClass(2, mitmRunning, mitmRunning && !certExists)}
          >
            {/* Station Header */}
            <div className="flex h-6 items-center justify-between gap-1.5 pb-2 border-b border-white/[0.07]">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-400 truncate min-w-0">
                Trạm 03 · Proxy TLS
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {certTrusted && (
                  <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-sky-300">
                    CA OK
                  </span>
                )}
                <StationBeacon active={mitmRunning} tone={!certExists ? "rose" : "cyan"} pulse={pulse} />
              </div>
            </div>

            {/* Station Title */}
            <div className="flex min-h-[36px] items-center gap-2.5 pt-0.5">
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl border",
                  mitmRunning
                    ? "border-sky-400/40 bg-sky-400/15 text-sky-300"
                    : "border-white/[0.1] bg-white/[0.04] text-slate-400"
                )}
              >
                <span className="material-symbols-outlined text-[18px]">hub</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  Proxy MITM :443
                </h3>
                <p className="font-mono text-[11px] text-slate-400 truncate">
                  Proxy TLS Trung tâm
                </p>
              </div>
            </div>

            {/* Station Control / Info */}
            <div className="flex h-9 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-slate-950/60 px-2 min-w-0 overflow-hidden">
              <span className="font-mono text-[10.5px] tracking-tight text-slate-200 truncate min-w-0">
                {mitmLoading ? "Đang quét…" : mitmRunning ? ":443 Hoạt động" : ":443 Đang dừng"}
              </span>
              {onToggleMitm ? (
                <div className="shrink-0">
                  <PrismPillSwitch
                    checked={mitmRunning}
                    busy={mitmBusy}
                    disabled={mitmLoading}
                    label="Bật / Tắt Proxy MITM :443"
                    title={mitmRunning ? "Dừng Proxy MITM :443" : "Khởi động Proxy MITM :443"}
                    onClick={() => onToggleMitm()}
                  />
                </div>
              ) : null}
            </div>

            {/* Station Footer */}
            <div className="flex min-h-[20px] items-center justify-between gap-1.5 text-[10.5px] pt-0.5">
              <span className="text-slate-400 truncate min-w-0">
                {mitmRunning ? (certTrusted ? "CA đã tin cậy" : "CA chưa tin cậy") : "HTTP/2 Pool"}
              </span>
              <Link
                href="/dashboard/mitm"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-semibold text-sky-300 hover:text-sky-200 hover:underline shrink-0 whitespace-nowrap"
              >
                Bảng MITM →
              </Link>
            </div>
          </div>

          {/* TRẠM 04: Tiết kiệm Token */}
          <div
            onMouseEnter={() => setHoveredStation(3)}
            onMouseLeave={() => setHoveredStation(null)}
            className={stationCardClass(3, saversActive > 0)}
          >
            {/* Station Header */}
            <div className="flex h-6 items-center justify-between gap-1.5 pb-2 border-b border-white/[0.07]">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-400 truncate min-w-0">
                Trạm 04 · Nén ngữ cảnh
              </span>
              <StationBeacon active={saversActive > 0} tone="indigo" pulse={pulse} />
            </div>

            {/* Station Title */}
            <div className="flex min-h-[36px] items-center gap-2.5 pt-0.5">
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl border",
                  saversActive > 0
                    ? "border-indigo-400/40 bg-indigo-400/15 text-indigo-300"
                    : "border-white/[0.1] bg-white/[0.04] text-slate-400"
                )}
              >
                <span className="material-symbols-outlined text-[18px]">compress</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  Tiết kiệm Token
                </h3>
                <p className="font-mono text-[11px] text-slate-400 truncate">
                  6 Lớp nén ngữ cảnh
                </p>
              </div>
            </div>

            {/* Station Control / Info */}
            <div className="flex h-9 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-slate-950/60 px-2 min-w-0 overflow-hidden">
              <span className="font-mono text-[10.5px] tracking-tight text-slate-200 truncate min-w-0">
                {headroomStatus?.running ? "Headroom :8787" : "Nén trực tiếp"}
              </span>
              <span className="rounded-full border border-indigo-400/35 bg-indigo-400/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200 shrink-0 whitespace-nowrap">
                {saversActive}/6 Bật
              </span>
            </div>

            {/* Station Footer */}
            <div className="flex min-h-[20px] items-center justify-between gap-1.5 text-[11px] pt-0.5">
              <span className="text-slate-400 truncate min-w-0">RTK · TOON · Dedup</span>
              <Link
                href="/dashboard/token-saver"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-semibold text-sky-300 hover:text-sky-200 hover:underline shrink-0 whitespace-nowrap"
              >
                Cấu hình →
              </Link>
            </div>
          </div>

          {/* TRẠM 05: Cụm tài khoản */}
          <div
            onMouseEnter={() => setHoveredStation(4)}
            onMouseLeave={() => setHoveredStation(null)}
            className={stationCardClass(4, poolOnline, agAccountsCount > 0 && healthyCount === 0)}
          >
            {/* Station Header */}
            <div className="flex h-6 items-center justify-between gap-1.5 pb-2 border-b border-white/[0.07]">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-400 truncate min-w-0">
                Trạm 05 · Tài khoản
              </span>
              <StationBeacon active={poolOnline} tone={agAccountsCount > 0 && healthyCount === 0 ? "rose" : "cyan"} pulse={pulse} />
            </div>

            {/* Station Title */}
            <div className="flex min-h-[36px] items-center gap-2.5 pt-0.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-400/12 text-sky-300">
                <span className="material-symbols-outlined text-[18px]">layers</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  Cụm tài khoản
                </h3>
                <p className="font-mono text-[11px] text-slate-400 truncate">
                  {activeAgCount}/{agAccountsCount} tài khoản bật
                </p>
              </div>
            </div>

            {/* Station Control / Info */}
            <div className="flex h-9 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-slate-950/60 px-2 font-mono text-[10.5px] min-w-0 overflow-hidden">
              <span className="text-slate-200 truncate min-w-0">
                {healthyCount} tốt · {exhaustedCount} cạn
              </span>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 font-bold shrink-0 whitespace-nowrap text-[10px]",
                  avgQuotaPct === null
                    ? "border-white/[0.1] bg-white/[0.04] text-slate-300"
                    : avgQuotaPct > 70
                      ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                      : avgQuotaPct >= 30
                        ? "border-amber-400/35 bg-amber-400/12 text-amber-300"
                        : "border-rose-400/35 bg-rose-400/12 text-rose-300"
                )}
              >
                {avgQuotaPct !== null ? `${avgQuotaPct}%` : "--"}
              </span>
            </div>

            {/* Station Footer */}
            <div className="flex min-h-[20px] items-center justify-between gap-1.5 text-[10.5px] pt-0.5">
              <span className="text-slate-400 truncate min-w-0">Xoay tải tự động</span>
              <Link
                href="/dashboard/quota?provider=antigravity"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-semibold text-sky-300 hover:text-sky-200 hover:underline shrink-0 whitespace-nowrap"
              >
                Bảng Quota →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
