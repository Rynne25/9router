"use client";

import { memo, useMemo } from "react";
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

const AccountCoreTile = memo(function AccountCoreTile({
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
      className={`group relative rounded-2xl border p-3 text-left transition-all duration-200 cursor-pointer overflow-hidden transform-gpu isolate overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch] ${
        selected
          ? "border-sky-300/55 bg-gradient-to-b from-sky-500/[0.14] via-[rgba(14,24,54,0.85)] to-[rgba(9,16,38,0.92)] shadow-[0_12px_30px_-6px_rgba(14,165,233,0.28),inset_0_1px_0_rgba(186,230,253,0.24)] ring-1 ring-sky-300/40"
          : "bg-gradient-to-b from-[rgba(16,26,56,0.72)] via-[rgba(11,19,42,0.78)] to-[rgba(8,14,32,0.88)] border-white/[0.10] hover:border-sky-300/35 hover:from-[rgba(20,32,68,0.80)] hover:via-[rgba(14,24,52,0.84)] hover:to-[rgba(10,18,40,0.92)] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.14)]"
      } ${!isActive ? "opacity-55" : ""}`}
      title={`${getConnectionLabel(conn) || conn.id} · Bấm để xem chi tiết`}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />

      <div className="relative z-10 flex items-center gap-3 min-w-0">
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
            <span className="font-semibold text-xs text-slate-100 truncate">
              {emailParts.user}
            </span>
            {emailParts.domain && emailParts.domain !== "@gmail.com" && (
              <span className="text-[10px] text-slate-400/80 truncate hidden xl:inline">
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
                  className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] inline-flex items-center gap-1"
                  title={`Gemini 5h: ${channels.g5h?.pct ?? "--"}% | Tuần: ${
                    channels.gw?.pct ?? "--"
                  }%`}
                >
                  <span className="text-sky-300 font-bold">G</span>
                  <span className={g5hTone.text}>{channels.g5h?.pct ?? "--"}</span>
                  <span className="text-slate-400/60 font-normal">/</span>
                  <span className={gwTone.text}>{channels.gw?.pct ?? "--"}</span>
                </span>

                <span
                  className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] inline-flex items-center gap-1"
                  title={`Claude 5h: ${channels.c5h?.pct ?? "--"}% | Tuần: ${
                    channels.cw?.pct ?? "--"
                  }%`}
                >
                  <span className="text-indigo-300 font-bold">C</span>
                  <span className={c5hTone.text}>{channels.c5h?.pct ?? "--"}</span>
                  <span className="text-slate-400/60 font-normal">/</span>
                  <span className={cwTone.text}>{channels.cw?.pct ?? "--"}</span>
                </span>

                {channels.img && channels.img.pct < 100 && (
                  <span
                    className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] inline-flex items-center gap-1"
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
                  <span className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] inline-flex items-center gap-1">
                    <span className="text-sky-300 font-bold">{channels.outerLabel}</span>
                    <span className={g5hTone.text}>{channels.g5h.pct}%</span>
                  </span>
                )}
                {channels.c5h && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] inline-flex items-center gap-1">
                    <span className="text-indigo-300 font-bold">{channels.innerLabel}</span>
                    <span className={c5hTone.text}>{channels.c5h.pct}%</span>
                  </span>
                )}
              </>
            )}
          </div>

          {/* Footer Sub-row: Reset time, proxy, provider */}
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-300/80 truncate">
            {channels.earliestResetLabel !== "-" && (
              <span className="flex items-center gap-1 text-slate-300/80">
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[12px] text-sky-300/85"
                >
                  schedule
                </span>
                <span>{channels.earliestResetLabel}</span>
              </span>
            )}
            {proxyPoolId && (
              <span
                className="flex items-center gap-1 text-sky-300/85 truncate"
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
              <span className="px-1.5 py-[1px] rounded bg-[rgba(14,24,54,0.72)] border border-white/[0.09] text-sky-200/85 text-[9.5px]">
                {providerLabel(conn.provider)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Floating Hover Quick Action Bar */}
      <div
        className="absolute top-2 right-2 flex items-center gap-1 rounded-xl bg-gradient-to-b from-[rgba(18,28,62,0.92)] to-[rgba(10,18,42,0.96)] border border-sky-300/25 px-1 py-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shadow-[0_8px_20px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.18)] backdrop-blur-md z-20"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onWarmup(conn)}
          disabled={!isAntigravity || warmingUp}
          title="Warmup Token"
          className="size-6 rounded-lg bg-[rgba(16,26,56,0.82)] border border-white/[0.10] grid place-items-center text-slate-300 hover:text-amber-300 hover:border-amber-400/45 cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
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
          className={`size-6 rounded-lg bg-[rgba(16,26,56,0.82)] border border-white/[0.10] grid place-items-center text-slate-300 cursor-pointer disabled:opacity-25 ${
            isActive
              ? "hover:text-rose-300 hover:border-rose-400/45"
              : "hover:text-emerald-300 hover:border-emerald-400/45"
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
          className="size-6 rounded-lg bg-[rgba(16,26,56,0.82)] border border-white/[0.10] grid place-items-center text-slate-300 hover:text-sky-200 hover:border-sky-300/45 cursor-pointer disabled:opacity-25"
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
});

export default AccountCoreTile;
export { AccountCoreTile };
