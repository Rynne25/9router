"use client";

import { useMemo } from "react";
import {
  getConnectionHealthStatus,
  getConnectionLabel,
  providerLabel,
} from "../../usage/components/ProviderLimits/utils";
import ConcentricArcCore from "./ConcentricArcCore";
import {
  LED_CLASS,
  TIER_CLASS,
  extractAccountChannels,
  getTierInfo,
  pctTone,
  splitEmailParts,
} from "./quotaTelemetry";

export default function AccountCoreTile({
  conn,
  quota = null,
  error = null,
  selected = false,
  isLoading = false,
  warmingUp = false,
  toggling = false,
  proxyPools = [],
  onSelect,
  onWarmup,
  onToggle,
  onRefresh,
}) {
  const status = getConnectionHealthStatus(conn, quota, error);
  const tier = getTierInfo(conn, quota);
  const channels = useMemo(() => extractAccountChannels(conn, quota), [conn, quota]);
  const isAntigravity = conn.provider === "antigravity";
  const isActive = conn.isActive !== false;
  const emailParts = splitEmailParts(getConnectionLabel(conn) || conn.id);

  const g5hTone = pctTone(channels.g5h?.pct);
  const gwTone = pctTone(channels.gw?.pct);
  const c5hTone = pctTone(channels.c5h?.pct);
  const cwTone = pctTone(channels.cw?.pct);
  const imgTone = pctTone(channels.img?.pct);

  const proxyPoolId = conn.providerSpecificData?.proxyPoolId || "";
  const proxyName = proxyPools.find((p) => p.id === proxyPoolId)?.name;

  return (
    <div
      onClick={() => onSelect(conn.id)}
      className={`group relative rounded-2xl border p-3 text-left transition-all duration-200 cursor-pointer overflow-hidden ${
        selected
          ? "border-sky-400/65 bg-sky-400/[0.09] shadow-[0_0_24px_-6px_rgba(56,189,248,0.35)] ring-1 ring-sky-400/50"
          : "glass-well border-white/[0.08] hover:border-sky-400/40 hover:bg-sky-400/[0.04]"
      } ${!isActive ? "opacity-55" : ""}`}
      title={`${getConnectionLabel(conn) || conn.id} · Bấm để xem chi tiết`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {/* Arc Core Visualizer */}
        <ConcentricArcCore
          channels={channels}
          status={status}
          size={54}
          className="shrink-0"
        />

        {/* Account Details & Telemetry Badges */}
        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Header Row: LED, Email/User, Tier */}
          <div className="flex items-center gap-1.5 min-w-0 pr-2">
            <span
              className={`size-2 rounded-full shrink-0 ${
                LED_CLASS[status] || LED_CLASS.loading
              }`}
            />
            <span className="font-semibold text-xs text-text-main truncate">
              {emailParts.user}
            </span>
            {emailParts.domain && emailParts.domain !== "@gmail.com" && (
              <span className="text-[10px] text-text-muted truncate hidden xl:inline">
                {emailParts.domain}
              </span>
            )}
            {tier && (
              <span
                className={`px-1 py-[1px] rounded border font-mono text-[9px] tabular-nums uppercase shrink-0 ${
                  TIER_CLASS[tier.key] || TIER_CLASS.free
                }`}
              >
                {tier.label}
              </span>
            )}
          </div>

          {/* Telemetry Channel Badges */}
          <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px] tabular-nums">
            {isAntigravity ? (
              <>
                <span
                  className="px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] inline-flex items-center gap-1"
                  title={`Gemini 5h: ${channels.g5h?.pct ?? "--"}% | Tuần: ${
                    channels.gw?.pct ?? "--"
                  }%`}
                >
                  <span className="text-sky-300 font-bold">G</span>
                  <span className={g5hTone.text}>{channels.g5h?.pct ?? "--"}</span>
                  <span className="text-zinc-600 font-normal">/</span>
                  <span className={gwTone.text}>{channels.gw?.pct ?? "--"}</span>
                </span>

                <span
                  className="px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] inline-flex items-center gap-1"
                  title={`Claude 5h: ${channels.c5h?.pct ?? "--"}% | Tuần: ${
                    channels.cw?.pct ?? "--"
                  }%`}
                >
                  <span className="text-purple-300 font-bold">C</span>
                  <span className={c5hTone.text}>{channels.c5h?.pct ?? "--"}</span>
                  <span className="text-zinc-600 font-normal">/</span>
                  <span className={cwTone.text}>{channels.cw?.pct ?? "--"}</span>
                </span>

                {channels.img && channels.img.pct < 100 && (
                  <span
                    className="px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] inline-flex items-center gap-1"
                    title={`Flash Image: ${channels.img.pct}%`}
                  >
                    <span className="text-pink-300 font-bold">IMG</span>
                    <span className={imgTone.text}>{channels.img.pct}%</span>
                  </span>
                )}
              </>
            ) : (
              <>
                {channels.g5h && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] inline-flex items-center gap-1">
                    <span className="text-sky-300 font-bold">{channels.outerLabel}</span>
                    <span className={g5hTone.text}>{channels.g5h.pct}%</span>
                  </span>
                )}
                {channels.c5h && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] inline-flex items-center gap-1">
                    <span className="text-purple-300 font-bold">{channels.innerLabel}</span>
                    <span className={c5hTone.text}>{channels.c5h.pct}%</span>
                  </span>
                )}
              </>
            )}
          </div>

          {/* Footer Sub-row: Reset time, proxy, provider */}
          <div className="flex items-center gap-2 text-[10px] font-mono text-text-muted truncate">
            {channels.earliestResetLabel !== "-" && (
              <span className="flex items-center gap-1 text-text-muted">
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[12px] text-sky-400/80"
                >
                  schedule
                </span>
                <span>{channels.earliestResetLabel}</span>
              </span>
            )}
            {proxyPoolId && (
              <span
                className="flex items-center gap-1 text-sky-300/80 truncate"
                title={`Proxy: ${proxyName || proxyPoolId}`}
              >
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[12px]"
                >
                  lan
                </span>
                <span className="truncate max-w-[120px]">{proxyName || "proxy"}</span>
              </span>
            )}
            {!isAntigravity && (
              <span className="px-1 py-[1px] rounded bg-white/[0.04] text-[9.5px]">
                {providerLabel(conn.provider)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Floating Hover Quick Action Bar */}
      <div
        className="absolute top-2 right-2 flex items-center gap-1 rounded-xl bg-slate-950/90 border border-white/15 px-1 py-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shadow-xl z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onWarmup(conn)}
          disabled={!isAntigravity || warmingUp}
          title="Warmup Token"
          className="size-6 rounded-lg glass-well grid place-items-center text-text-muted hover:text-amber-300 hover:border-amber-400/40 cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
        >
          <span
            suppressHydrationWarning
            translate="no"
            className={`material-symbols-outlined notranslate text-[14px] ${
              warmingUp ? "animate-spin text-amber-400" : ""
            }`}
          >
            {warmingUp ? "progress_activity" : "local_fire_department"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onToggle(conn.id, !isActive)}
          disabled={toggling}
          title={isActive ? "Tắt kết nối" : "Bật kết nối"}
          className={`size-6 rounded-lg glass-well grid place-items-center text-text-muted cursor-pointer disabled:opacity-25 ${
            isActive
              ? "hover:text-rose-400 hover:border-rose-400/40"
              : "hover:text-emerald-300 hover:border-emerald-400/40"
          }`}
        >
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[14px]"
          >
            {isActive ? "power_settings_new" : "play_arrow"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onRefresh(conn.id, conn.provider)}
          disabled={isLoading}
          title="Làm mới hạn mức"
          className="size-6 rounded-lg glass-well grid place-items-center text-text-muted hover:text-sky-300 hover:border-sky-400/40 cursor-pointer disabled:opacity-25"
        >
          <span
            suppressHydrationWarning
            translate="no"
            className={`material-symbols-outlined notranslate text-[14px] ${
              isLoading ? "animate-spin text-sky-400" : ""
            }`}
          >
            refresh
          </span>
        </button>
      </div>
    </div>
  );
}

export { AccountCoreTile };
