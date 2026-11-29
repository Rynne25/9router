"use client";

import { useId } from "react";
import Link from "next/link";
import { FlowDeck } from "@/shared/components/hud";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

function SignalBeam({ active = false, paused = false, highlighted = false, dimmed = false }) {
  const gradId = useId();
  const primary = active ? "#34D399" : "#38BDF8";
  const secondary = active ? "#10B981" : "#6366F1";
  const curveTop = "M 2 24 C 12 12, 22 12, 34 24";
  const curveBottom = "M 2 24 C 12 36, 22 36, 34 24";
  const dur = highlighted ? "1.0s" : "1.5s";

  return (
    <div
      className={cn(
        "hidden xl:flex items-center justify-center w-full h-full select-none pointer-events-none transition-opacity duration-200",
        dimmed && "opacity-30"
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 48" className="w-full h-12 overflow-visible">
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
          x2="34"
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
        <circle cx="33" cy="24" r="2.2" fill={active || highlighted ? secondary : "rgba(148,163,184,0.4)"} />
      </svg>
    </div>
  );
}

/**
 * 4-station Optical Signal Rail for /dashboard/mitm.
 * Station titles never truncate.
 */
export default function MitmFlowCircuit({
  isRunning = false,
  certTrusted = false,
  activeDnsToolsCount = 0,
  toolsCount = 2,
  antigravityDnsActive = false,
  activeProvidersCount = 0,
  combosCount = 0,
  onFocusTool,
}) {
  const { motionPaused } = useHudPrefs();
  const interceptLive = isRunning && activeDnsToolsCount > 0;

  return (
    <FlowDeck
      storageKey="mitm"
      title="Mạch chặn lưu lượng MITM"
      badge="HTTPS :443"
      statusLabel={interceptLive ? "Đang chặn qua 9Router" : isRunning ? "Passthrough sẵn sàng" : "Server đang tắt"}
      statusAccent={interceptLive ? "emerald" : isRunning ? "cyan" : "amber"}
      accent={interceptLive ? "emerald" : "cyan"}
      borderBeam={isRunning}
      className="glass-panel-elevated !rounded-2xl border-sky-400/20"
    >
      {({ hoveredIndex, setHoveredIndex }) => {
        const isHighlighted = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) <= 1;
        const isDimmed = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) > 1;

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)] items-stretch gap-3 xl:gap-0">
            {/* Station 01: Antigravity IDE */}
            <div
              onMouseEnter={() => setHoveredIndex(0)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("click");
                onFocusTool?.("antigravity");
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(0)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(0)
                    ? "opacity-60 border-white/[0.08]"
                    : antigravityDnsActive && isRunning
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      antigravityDnsActive && isRunning
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-sky-400/35 bg-sky-500/12 text-sky-300"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">terminal</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      01 · Ứng dụng
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Antigravity IDE
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    antigravityDnsActive && isRunning
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {antigravityDnsActive && isRunning ? "Đang chặn" : "Passthrough"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <code className="font-mono text-[10.5px] text-sky-300 truncate">
                  daily-cloudcode-pa.googleapis.com
                </code>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>{toolsCount} công cụ cấu hình</span>
                <span className="text-sky-300 font-semibold">Chi tiết →</span>
              </div>
            </div>

            <SignalBeam
              active={activeDnsToolsCount > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 0 || hoveredIndex === 1}
              dimmed={hoveredIndex !== null && hoveredIndex > 2}
            />

            {/* Station 02: File Hosts / DNS */}
            <div
              onMouseEnter={() => setHoveredIndex(1)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("click");
                onFocusTool?.("antigravity");
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(1)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(1)
                    ? "opacity-60 border-white/[0.08]"
                    : activeDnsToolsCount > 0
                      ? "border-sky-400/40 shadow-[0_0_18px_rgba(56,189,248,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      activeDnsToolsCount > 0
                        ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">dns</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      02 · Định tuyến
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      File Hosts / DNS
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold tabular-nums",
                    activeDnsToolsCount > 0
                      ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                      : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {activeDnsToolsCount}/{toolsCount} BẬT
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-text-muted">Trỏ 127.0.0.1 cổng :443</span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-text-muted">Passthrough an toàn</span>
                <span className="text-sky-300 font-semibold">Chỉnh DNS →</span>
              </div>
            </div>

            <SignalBeam
              active={isRunning}
              paused={motionPaused}
              highlighted={hoveredIndex === 1 || hoveredIndex === 2}
              dimmed={hoveredIndex !== null && (hoveredIndex < 1 || hoveredIndex > 3)}
            />

            {/* Station 03: Proxy TLS :443 */}
            <div
              onMouseEnter={() => setHoveredIndex(2)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200",
                "border backdrop-blur-md",
                isHighlighted(2)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(2)
                    ? "opacity-60 border-white/[0.08]"
                    : isRunning && certTrusted
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      isRunning && certTrusted
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-amber-400/35 bg-amber-500/12 text-amber-300"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">verified_user</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      03 · Giải mã TLS
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      Proxy TLS :443
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    certTrusted
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/40 bg-amber-500/15 text-amber-300"
                  )}
                >
                  {certTrusted ? "CA Tin cậy" : "Chưa tin cậy"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-text-muted truncate">
                  {isRunning ? "Server HTTPS đang lắng nghe" : "Cần quyền Admin bật cổng :443"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>Chứng chỉ Root CA</span>
                <span className={isRunning ? "text-emerald-300 font-semibold" : "text-amber-300 font-semibold"}>
                  {isRunning ? "Đang chạy :443" : "Chờ khởi động"}
                </span>
              </div>
            </div>

            <SignalBeam
              active={isRunning || activeProvidersCount > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 2 || hoveredIndex === 3}
              dimmed={hoveredIndex !== null && hoveredIndex < 2}
            />

            {/* Station 04: 9Router Gateway */}
            <div
              onMouseEnter={() => setHoveredIndex(3)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200",
                "border backdrop-blur-md",
                isHighlighted(3)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(3)
                    ? "opacity-60 border-white/[0.08]"
                    : activeProvidersCount > 0
                      ? "border-indigo-400/40 shadow-[0_0_18px_rgba(99,102,241,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-indigo-400/40 bg-indigo-500/15 text-indigo-300">
                    <span className="material-symbols-outlined text-[18px]">hub</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      04 · Cổng lõi
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      9Router Gateway
                    </h3>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/15 text-indigo-300 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase">
                  Gateway
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-indigo-200 truncate">
                  {activeProvidersCount} kết nối · {combosCount} combo
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>Ánh xạ tự động</span>
                <Link
                  href="/dashboard/combos"
                  data-cursor-target
                  onClick={() => playHudSound("click")}
                  className="text-sky-300 font-semibold hover:underline shrink-0"
                >
                  Combo →
                </Link>
              </div>
            </div>
          </div>
        );
      }}
    </FlowDeck>
  );
}
