"use client";

import { memo, useMemo } from "react";
import {
  getConnectionHealthStatus,
  getConnectionLabel,
  providerLabel,
} from "../../usage/components/ProviderLimits/utils";
import { MiniFamilyArc } from "./ConcentricArcCore";
import {
  LED_CLASS,
  TIER_CLASS,
  extractAccountChannels,
  getLocked403Details,
  getTierInfo,
  pctTone,
  splitEmailParts,
} from "./quotaTelemetry";

function FamilyMetricCard({ label, accent, pct, fiveHourPct, weeklyPct, resetLabel }) {
  const tone5h = pctTone(fiveHourPct);
  const toneW = pctTone(weeklyPct);
  const hasFive = fiveHourPct !== undefined && fiveHourPct !== null;
  const hasWeekly = weeklyPct !== undefined && weeklyPct !== null;

  return (
    <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-[rgba(14,22,48,0.75)] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] min-w-0">
      <MiniFamilyArc
        label={label}
        pct={pct}
        accent={accent}
        size={36}
        title={`${label === "G" ? "Gemini" : label === "C" ? "Claude" : label}: 5h ${fiveHourPct ?? "--"}% | Tuần ${weeklyPct ?? "--"}%`}
      />
      <div className="min-w-0 flex-1 font-mono text-[10px] tabular-nums leading-[1.2] space-y-0.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-slate-400/80">5h</span>
          <span className={`font-semibold whitespace-nowrap ${hasFive ? tone5h.text : "text-slate-500"}`}>
            {hasFive ? `${fiveHourPct}%` : "--"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="text-slate-400/80">W</span>
          <span className={`font-semibold whitespace-nowrap ${hasWeekly ? toneW.text : "text-slate-500"}`}>
            {hasWeekly ? `${weeklyPct}%` : "--"}
          </span>
        </div>
        <div className="flex items-center gap-0.5 text-[9.5px] text-slate-300/75">
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[10.5px] text-sky-300/80 shrink-0"
          >
            schedule
          </span>
          <span className="truncate">{resetLabel !== "-" ? resetLabel : "--"}</span>
        </div>
      </div>
    </div>
  );
}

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
  onToggleHidden,
  onRefresh,
}) {
  const status = getConnectionHealthStatus(conn, quota, error);
  const locked403 = getLocked403Details(conn);
  const tier = getTierInfo(conn, quota);
  const channels = useMemo(() => extractAccountChannels(conn, quota), [conn, quota]);
  const isAntigravity = conn.provider === "antigravity";
  const isActive = conn.isActive !== false;
  const emailParts = splitEmailParts(getConnectionLabel(conn) || conn.id);
  const imgTone = pctTone(channels.img?.pct);

  const proxyPoolId = conn.providerSpecificData?.proxyPoolId || "";
  const proxyName = proxyPools.find((p) => p.id === proxyPoolId)?.name;
  const showEmptyQuotaState = !channels.hasData && !isLoading;

  return (
    <div
      onClick={() => onSelect(conn.id)}
      className={`group relative rounded-2xl border p-3 text-left transition-all duration-200 cursor-pointer overflow-hidden transform-gpu isolate ${
        selected
          ? "border-sky-300/55 bg-gradient-to-b from-sky-500/[0.14] via-[rgba(14,24,54,0.85)] to-[rgba(9,16,38,0.92)] shadow-[0_12px_30px_-6px_rgba(14,165,233,0.28),inset_0_1px_0_rgba(186,230,253,0.24)] ring-1 ring-sky-300/40"
          : locked403
            ? "bg-gradient-to-b from-[rgba(36,16,32,0.72)] via-[rgba(18,16,38,0.86)] to-[rgba(10,14,32,0.94)] border-rose-400/35 hover:border-rose-300/60 shadow-[0_10px_28px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(253,164,175,0.12)]"
            : "bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border-white/[0.10] hover:border-sky-300/35 hover:from-[rgba(22,34,74,0.84)] hover:via-[rgba(14,24,52,0.88)] hover:to-[rgba(10,18,40,0.94)] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.14)]"
      } ${!isActive ? "opacity-75" : ""}`}
      title={`${getConnectionLabel(conn) || conn.id}${locked403 ? ` · ${locked403.summary}` : ""} · Bấm để xem chi tiết`}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col gap-2 min-w-0">
        {/* Header Row: LED, Email/User, 403/Disabled Badges, Distinct Tier Badge */}
        <div className="flex items-center gap-1.5 min-w-0 pr-1">
          <span
            className={`size-2 rounded-full shrink-0 ${
              locked403 ? LED_CLASS.blocked : LED_CLASS[status] || LED_CLASS.loading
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
          <div className="ml-auto flex items-center gap-1 shrink-0">
            {locked403 && (
              <span
                className="inline-flex items-center gap-0.5 rounded-md border border-rose-400/45 bg-rose-500/20 px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-rose-200"
                title={locked403.summary}
              >
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[10.5px]"
                >
                  lock
                </span>
                <span>403</span>
              </span>
            )}
            {!isActive && (
              <span className="rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-[1px] font-mono text-[9.5px] font-medium text-slate-300/80">
                Tắt
              </span>
            )}
            {tier && (
              <span
                className={`px-1.5 py-[1px] rounded-md border font-mono text-[9.5px] font-semibold tabular-nums uppercase shrink-0 ${
                  TIER_CLASS[tier.key] || TIER_CLASS.free
                }`}
              >
                {tier.label}
              </span>
            )}
          </div>
        </div>

        {/* Body: Dual Mini-Arcs OR Clear Empty-Quota State */}
        {showEmptyQuotaState ? (
          <div
            className="rounded-xl px-2.5 py-2 bg-[rgba(16,26,56,0.80)] border border-white/[0.08] flex flex-col gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-1.5 text-[11px] text-sky-200/85 leading-snug">
              <span
                suppressHydrationWarning
                translate="no"
                className="material-symbols-outlined notranslate text-[14px] text-sky-300/80 shrink-0 mt-0.5"
              >
                {error ? "error_outline" : "sync_problem"}
              </span>
              <span className="min-w-0">
                {error
                  ? String(error)
                  : "Chưa có dữ liệu quota — bấm Làm mới/Warmup"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onRefresh(conn.id, conn.provider)}
                disabled={isLoading}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-medium bg-[rgba(14,22,48,0.85)] border border-sky-300/30 text-sky-200 hover:border-sky-300/60 hover:bg-sky-500/15 transition-colors cursor-pointer disabled:opacity-40"
              >
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[12px]"
                >
                  refresh
                </span>
                Làm mới
              </button>
              {isAntigravity && (
                <button
                  type="button"
                  onClick={() => onWarmup(conn)}
                  disabled={warmingUp}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-medium bg-[rgba(14,22,48,0.85)] border border-amber-400/30 text-amber-200 hover:border-amber-400/60 hover:bg-amber-500/15 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <span
                    suppressHydrationWarning
                    translate="no"
                    className={`material-symbols-outlined notranslate text-[12px] ${
                      warmingUp ? "animate-spin" : ""
                    }`}
                  >
                    {warmingUp ? "progress_activity" : "local_fire_department"}
                  </span>
                  Warmup
                </button>
              )}
            </div>
          </div>
        ) : isLoading && !channels.hasData ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="h-[52px] rounded-xl bg-[rgba(16,26,56,0.80)] border border-white/[0.08] animate-pulse" />
            <div className="h-[52px] rounded-xl bg-[rgba(16,26,56,0.80)] border border-white/[0.08] animate-pulse" />
          </div>
        ) : isAntigravity ? (
          <div className="grid grid-cols-2 gap-1.5">
            <FamilyMetricCard
              label="G"
              accent="sky"
              pct={channels.geminiPct}
              fiveHourPct={channels.g5h?.pct}
              weeklyPct={channels.gw?.pct}
              resetLabel={channels.geminiResetLabel}
            />
            <FamilyMetricCard
              label="C"
              accent="indigo"
              pct={channels.claudePct}
              fiveHourPct={channels.c5h?.pct}
              weeklyPct={channels.cw?.pct}
              resetLabel={channels.claudeResetLabel}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <FamilyMetricCard
              label={channels.outerLabel}
              accent="sky"
              pct={channels.g5h?.pct ?? null}
              fiveHourPct={channels.g5h?.pct}
              weeklyPct={channels.gw?.pct}
              resetLabel={channels.geminiResetLabel}
            />
            {channels.c5h ? (
              <FamilyMetricCard
                label={channels.innerLabel}
                accent="indigo"
                pct={channels.c5h?.pct ?? null}
                fiveHourPct={channels.c5h?.pct}
                weeklyPct={channels.cw?.pct}
                resetLabel={channels.claudeResetLabel}
              />
            ) : (
              <div className="flex items-center justify-center px-2 py-1.5 rounded-xl bg-[rgba(14,22,48,0.55)] border border-white/[0.07] text-[10px] text-slate-400/80 font-mono">
                {providerLabel(conn.provider)}
              </div>
            )}
          </div>
        )}

        {/* Footer Sub-row: IMG badge (if <100%), proxy, provider */}
        {(proxyPoolId || !isAntigravity || (channels.img && channels.img.pct < 100)) && (
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-300/80 truncate">
            {channels.img && channels.img.pct < 100 && (
              <span
                className="px-1.5 py-0.5 rounded-md bg-[rgba(14,24,54,0.76)] border border-white/[0.10] inline-flex items-center gap-1"
                title={`Flash Image: ${channels.img.pct}%`}
              >
                <span className="text-pink-300 font-bold">IMG</span>
                <span className={imgTone.text}>{channels.img.pct}%</span>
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
        )}
      </div>

      {/* Floating Hover Quick Action Bar */}
      <div
        className="absolute top-2 right-2 flex items-center gap-1 rounded-xl bg-gradient-to-b from-[rgba(18,28,62,0.94)] to-[rgba(10,18,42,0.96)] border border-sky-300/25 px-1 py-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shadow-[0_8px_20px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.18)] backdrop-blur-md z-20"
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
          onClick={() => onToggleHidden?.(conn.id, !conn.isHidden)}
          disabled={toggling}
          title={conn.isHidden ? "Hiện lại tài khoản" : "Ẩn tài khoản"}
          className={`size-6 rounded-lg bg-[rgba(16,26,56,0.82)] border border-white/[0.10] grid place-items-center cursor-pointer disabled:opacity-25 ${
            conn.isHidden ? "text-sky-300 border-sky-400/45" : "text-slate-300 hover:text-sky-200 hover:border-sky-300/45"
          }`}
        >
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[14px]"
          >
            {conn.isHidden ? "visibility" : "visibility_off"}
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
