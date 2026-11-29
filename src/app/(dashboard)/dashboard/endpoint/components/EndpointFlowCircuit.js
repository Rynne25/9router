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
  const curveTop = "M 2 24 C 12 12, 22 12, 34 24";
  const curveBottom = "M 2 24 C 12 36, 22 36, 34 24";
  const dur = highlighted ? "1.0s" : "1.5s";

  return (
    <div
      className={cn(
        "hidden xl:flex flex-col items-center justify-center w-full h-full select-none pointer-events-none transition-opacity duration-200 relative",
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
      {label && (
        <span className="absolute bottom-1 rounded bg-black/60 px-1.5 py-0.2 font-mono text-[9px] font-bold text-sky-300 border border-white/10 whitespace-nowrap">
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * 4-station Optical Signal Rail for /dashboard/endpoint.
 * Zero text truncation on any station title or label.
 */
export default function EndpointFlowCircuit({
  baseUrl = "http://localhost:20128/v1",
  isRemoteHost = false,
  requireApiKey = false,
  onToggleRequireApiKey,
  activeKeysCount = 0,
  cloudflareEnabled = false,
  cloudflareReachable = false,
  tailscaleEnabled = false,
  tailscaleReachable = false,
  copied,
  onCopy,
}) {
  const { motionPaused } = useHudPrefs();
  const cfLive = Boolean(cloudflareEnabled && cloudflareReachable);
  const tsLive = Boolean(tailscaleEnabled && tailscaleReachable);
  const tunnelLive = cfLive || tsLive;
  const tunnelLabel = cfLive
    ? "Cloudflare Tunnel"
    : tsLive
      ? "Tailscale Mesh"
      : cloudflareEnabled || tailscaleEnabled
        ? "Tunnel đang kết nối"
        : "Cục bộ (Localhost)";

  return (
    <FlowDeck
      storageKey="endpoint"
      title="Sơ đồ kết nối Endpoint &amp; Tunnel"
      badge={tunnelLive ? "Tunnel trực tuyến" : "Cổng nội bộ"}
      statusLabel={requireApiKey ? `Bảo vệ (${activeKeysCount} khóa)` : "Cổng đang mở"}
      statusAccent={requireApiKey ? "emerald" : "amber"}
      accent={tunnelLive ? "emerald" : "cyan"}
      borderBeam={tunnelLive}
      className="glass-panel-elevated !rounded-2xl border-sky-400/20"
    >
      {({ hoveredIndex, setHoveredIndex }) => {
        const isHighlighted = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) <= 1;
        const isDimmed = (idx) => hoveredIndex !== null && Math.abs(hoveredIndex - idx) > 1;

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)_36px_minmax(0,1fr)] items-stretch gap-3 xl:gap-0">
            {/* Station 01: IDE & Công cụ */}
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
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/35 bg-sky-500/12 text-sky-300">
                    <span className="material-symbols-outlined text-[18px]">devices</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      01 · Điểm gọi
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      IDE / CLI / Script
                    </h3>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[9.5px] font-bold text-text-muted">
                  {isRemoteHost ? "Từ xa" : "Cục bộ"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="text-[11px] text-text-muted">
                  {isRemoteHost ? "Kết nối từ thiết bị từ xa" : "Cục bộ & Mạng nội bộ LAN"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>SDK tương thích</span>
                <span className="text-sky-300 font-medium">OpenAI / Anthropic</span>
              </div>
            </div>

            <SignalBeam
              active={true}
              paused={motionPaused}
              highlighted={hoveredIndex === 0 || hoveredIndex === 1}
              dimmed={hoveredIndex !== null && hoveredIndex > 2}
              label={tunnelLive ? "HTTPS" : "HTTP"}
            />

            {/* Station 02: Đường truyền Tunnel */}
            <div
              onMouseEnter={() => setHoveredIndex(1)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200",
                "border backdrop-blur-md",
                isHighlighted(1)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(1)
                    ? "opacity-60 border-white/[0.08]"
                    : tunnelLive
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-white/10 hover:border-sky-400/40"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      tunnelLive
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {tunnelLive ? "cloud_done" : "lan"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      02 · Đường truyền
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      {tunnelLabel}
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    tunnelLive
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/12 bg-white/[0.04] text-text-muted"
                  )}
                >
                  {tunnelLive ? "ONLINE" : "LAN"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="text-[11px] text-text-muted truncate">
                  {cfLive
                    ? "Tên miền Cloudflare đang mở"
                    : tsLive
                      ? "Mạng riêng Tailscale sẵn sàng"
                      : "Kết nối trực tiếp cổng 20128"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-muted">
                <span>Bảo mật</span>
                <span className={tunnelLive ? "text-emerald-300 font-semibold" : "text-slate-300"}>
                  {tunnelLive ? "TLS Đầu cuối" : "Nội bộ 20128"}
                </span>
              </div>
            </div>

            <SignalBeam
              active={requireApiKey || activeKeysCount > 0}
              paused={motionPaused}
              highlighted={hoveredIndex === 1 || hoveredIndex === 2}
              dimmed={hoveredIndex !== null && (hoveredIndex < 1 || hoveredIndex > 3)}
              label={requireApiKey ? "Auth" : "Mở"}
            />

            {/* Station 03: Xác thực API Key */}
            <div
              onMouseEnter={() => setHoveredIndex(2)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                playHudSound("toggle");
                onToggleRequireApiKey?.(!requireApiKey);
              }}
              className={cn(
                "glass-well relative flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all duration-200 cursor-pointer select-none",
                "border backdrop-blur-md",
                isHighlighted(2)
                  ? "border-sky-400/70 ring-1 ring-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.22)] -translate-y-0.5"
                  : isDimmed(2)
                    ? "opacity-60 border-white/[0.08]"
                    : requireApiKey
                      ? "border-emerald-400/40 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                      : "border-amber-400/40 shadow-[0_0_18px_rgba(251,191,36,0.16)]"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      requireApiKey
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-amber-400/35 bg-amber-500/12 text-amber-300"
                    )}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {requireApiKey ? "verified_user" : "lock_open"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      03 · Xác thực
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      {requireApiKey ? "Yêu cầu Khóa API" : "Chế độ Truy cập Mở"}
                    </h3>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                    requireApiKey
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/40 bg-amber-500/15 text-amber-300"
                  )}
                >
                  {requireApiKey ? "BẮT BUỘC" : "MỞ"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <span className="font-mono text-[10.5px] text-text-muted truncate">
                  {activeKeysCount} khóa API đang hoạt động
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-text-muted">Bảo vệ cổng /v1</span>
                <span className="text-sky-300 font-semibold">
                  {requireApiKey ? "Đang bật" : "Bật khóa →"}
                </span>
              </div>
            </div>

            <SignalBeam
              active={true}
              paused={motionPaused}
              highlighted={hoveredIndex === 2 || hoveredIndex === 3}
              dimmed={hoveredIndex !== null && hoveredIndex < 2}
            />

            {/* Station 04: 9Router Gateway /v1 */}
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
                    : "border-indigo-400/40 shadow-[0_0_18px_rgba(99,102,241,0.16)]"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-indigo-400/40 bg-indigo-500/15 text-indigo-300">
                    <span className="material-symbols-outlined text-[18px]">api</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                      04 · Cổng Gateway
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-text-main whitespace-normal leading-tight">
                      9Router Gateway /v1
                    </h3>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/15 text-indigo-300 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase">
                  SẴN SÀNG
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-black/35 px-2.5 py-1.5 min-w-0">
                <code className="font-mono text-[10.5px] text-sky-300 truncate">
                  {baseUrl}
                </code>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-text-muted">OpenAI Base URL</span>
                <button
                  type="button"
                  data-cursor-target
                  onClick={() => {
                    playHudSound("click");
                    onCopy?.(baseUrl, "endpoint-flow-url");
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:underline cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {copied === "endpoint-flow-url" ? "check" : "content_copy"}
                  </span>
                  <span>{copied === "endpoint-flow-url" ? "Đã chép" : "Chép URL"}</span>
                </button>
              </div>
            </div>
          </div>
        );
      }}
    </FlowDeck>
  );
}
