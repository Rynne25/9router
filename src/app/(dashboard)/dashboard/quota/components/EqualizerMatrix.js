"use client";

import { memo, useMemo } from "react";
import {
  getConnectionHealthStatus,
  getConnectionLabel,
} from "../../usage/components/ProviderLimits/utils";
import {
  LED_CLASS,
  TIER_CLASS,
  extractAccountChannels,
  getTierInfo,
  pctTone,
  splitEmailParts,
} from "./quotaTelemetry";

const FUEL_SEGMENTS = 6;
const MATRIX_GRID_COLS =
  "grid-cols-[minmax(160px,1.5fr)_80px_80px_80px_80px_80px_66px_48px_82px]";

const ThermalGaugeCell = memo(function ThermalGaugeCell({ channel, label }) {
  const rawPct = channel?.pct;
  const hasPct = rawPct !== null && rawPct !== undefined && !Number.isNaN(Number(rawPct));
  const pct = hasPct ? Math.max(0, Math.min(100, Number(rawPct))) : null;
  const lit = hasPct ? Math.round((pct / 100) * FUEL_SEGMENTS) : 0;
  const tone = pctTone(pct);
  const isCritical = hasPct && pct <= 5;

  return (
    <div
      className={`inline-flex items-center justify-between gap-1 h-[24px] w-[80px] rounded-md px-1.5 bg-[rgba(12,20,46,0.76)] border shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] select-none ${
        isCritical ? "border-rose-400/45" : "border-white/[0.10]"
      }`}
      title={channel ? `${label}: ${rawPct}% (reset ${channel.resetAt || "-"})` : undefined}
      role="meter"
      aria-label={label}
      aria-valuenow={hasPct ? pct : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="flex items-center gap-[2px] shrink-0">
        {Array.from({ length: FUEL_SEGMENTS }, (_, idx) => {
          const isLit = hasPct && idx < lit;
          return (
            <span
              key={idx}
              className={`h-2.5 w-[3.5px] rounded-[1.5px] transition-colors duration-200 ${
                isLit
                  ? tone.bar
                  : "bg-[rgba(16,26,56,0.82)] border border-white/[0.08]"
              }`}
              style={isLit ? { boxShadow: `0 0 6px ${tone.glow}` } : undefined}
            />
          );
        })}
      </div>

      <span
        className={`font-mono text-[10.5px] font-bold tabular-nums shrink-0 ${
          hasPct ? tone.text : "text-slate-400/75"
        }`}
      >
        {hasPct ? `${pct}%` : "--"}
      </span>
    </div>
  );
});

const EqualizerMatrixRow = memo(function EqualizerMatrixRow({
  conn,
  quota,
  error,
  isSelected,
  isWarming,
  isToggling,
  isLoading,
  proxyName,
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
  const minTone = pctTone(channels.minPct);
  const proxyPoolId = conn.providerSpecificData?.proxyPoolId || "";

  return (
    <div
      onClick={() => onSelect(conn.id)}
      className={`group grid ${MATRIX_GRID_COLS} items-center gap-2 px-3 py-2.5 transition-colors cursor-pointer text-xs ${
        isSelected
          ? "bg-gradient-to-r from-sky-500/[0.18] via-indigo-500/[0.12] to-[rgba(14,24,54,0.75)] border-l-2 border-l-sky-300 shadow-[inset_0_1px_0_rgba(186,230,253,0.16)]"
          : "border-l-2 border-l-transparent even:bg-[rgba(14,23,50,0.45)] odd:bg-[rgba(9,16,36,0.55)] hover:bg-sky-500/[0.10]"
      } ${!isActive ? "opacity-55" : ""}`}
    >
      {/* Account Identity */}
      <div className="flex items-center gap-2 min-w-0 pr-1">
        <span
          className={`size-2 rounded-full shrink-0 ${
            LED_CLASS[status] || LED_CLASS.loading
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate">
            <span className="font-medium text-slate-100 text-xs truncate">
              {emailParts.user}
            </span>
            {emailParts.domain && (
              <span className="text-[10px] text-slate-400/80 truncate hidden sm:inline">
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
            {proxyPoolId && (
              <span
                className="inline-flex items-center text-sky-300/80 shrink-0"
                title={`Proxy: ${proxyName || proxyPoolId}`}
              >
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[12px]"
                >
                  lan
                </span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* G 5h */}
      <ThermalGaugeCell channel={channels.g5h} label="Gemini 5h" />

      {/* G Tuần */}
      <ThermalGaugeCell channel={channels.gw} label="Gemini Tuần" />

      {/* C 5h */}
      <ThermalGaugeCell channel={channels.c5h} label="Claude 5h" />

      {/* C Tuần */}
      <ThermalGaugeCell channel={channels.cw} label="Claude Tuần" />

      {/* IMG */}
      <ThermalGaugeCell channel={channels.img} label="Flash Image" />

      {/* Reset Time */}
      <div className="font-mono text-[11px] text-slate-300/80 tabular-nums truncate flex items-center gap-1">
        {channels.earliestResetLabel !== "-" && (
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[13px] text-sky-300/85"
          >
            schedule
          </span>
        )}
        <span>{channels.earliestResetLabel}</span>
      </div>

      {/* Min % */}
      <div className="text-right">
        <span
          className={`inline-block px-1.5 py-0.5 rounded font-mono text-[11px] font-bold tabular-nums ${
            channels.minPct !== null
              ? `${minTone.text} ${minTone.softBg}`
              : "text-slate-400/75"
          }`}
        >
          {channels.minPct !== null ? `${channels.minPct}%` : "--"}
        </span>
      </div>

      {/* Quick Action Icons */}
      <div
        className="flex items-center justify-end gap-1 opacity-75 group-hover:opacity-100 transition-opacity"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onWarmup(conn)}
          disabled={!isAntigravity || isWarming}
          title="Warmup Token"
          className="size-6 rounded-lg bg-[rgba(16,26,56,0.82)] border border-white/[0.10] grid place-items-center text-slate-300 hover:text-amber-300 hover:border-amber-400/45 cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
        >
          <span
            suppressHydrationWarning
            translate="no"
            className={`material-symbols-outlined notranslate text-[14px] ${
              isWarming ? "animate-spin text-amber-400" : ""
            }`}
          >
            {isWarming ? "progress_activity" : "local_fire_department"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onToggle(conn.id, !isActive)}
          disabled={isToggling}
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

const EqualizerMatrix = memo(function EqualizerMatrix({
  list = [],
  quotaData = {},
  errors = {},
  selectedId = null,
  onSelect,
  onWarmup,
  onToggle,
  onRefresh,
  warmingUpIds = {},
  togglingId = null,
  loadingMap = {},
  proxyPools = [],
}) {
  const proxyNameById = useMemo(() => {
    const map = {};
    for (const pool of proxyPools) {
      if (pool?.id) map[pool.id] = pool.name || "";
    }
    return map;
  }, [proxyPools]);

  if (list.length === 0) {
    return (
      <div className="p-12 text-center text-xs text-slate-300/80">
        Không có tài khoản nào khớp với bộ lọc.
      </div>
    );
  }

  return (
    <div className="relative m-3 rounded-2xl overflow-hidden bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] transform-gpu isolate">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent z-20" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent z-20" aria-hidden="true" />

      <div className="w-full overflow-x-auto custom-scrollbar transform-gpu isolate overscroll-contain [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch]">
        <div className="min-w-[844px] divide-y divide-white/[0.06]">
          {/* Sticky Matrix Header */}
          <div className={`sticky top-0 z-10 grid ${MATRIX_GRID_COLS} items-center gap-2 px-3 py-2.5 bg-gradient-to-b from-[rgba(20,32,70,0.94)] to-[rgba(13,22,50,0.96)] backdrop-blur-md border-b border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.14)] text-[10px] font-mono uppercase tracking-wider text-sky-200/75 select-none`}>
            <div>Tài khoản</div>
            <div>G 5h</div>
            <div>G Tuần</div>
            <div>C 5h</div>
            <div>C Tuần</div>
            <div>IMG</div>
            <div>Reset</div>
            <div className="text-right">Min</div>
            <div className="text-right">Thao tác</div>
          </div>

          {/* Matrix Rows */}
          <div className="divide-y divide-white/[0.05]">
            {list.map((conn) => {
              const poolId = conn.providerSpecificData?.proxyPoolId || "";
              return (
                <EqualizerMatrixRow
                  key={conn.id}
                  conn={conn}
                  quota={quotaData[conn.id]}
                  error={errors[conn.id]}
                  isSelected={selectedId === conn.id}
                  isWarming={Boolean(warmingUpIds[conn.id])}
                  isToggling={togglingId === conn.id}
                  isLoading={Boolean(loadingMap[conn.id])}
                  proxyName={poolId ? proxyNameById[poolId] || "" : ""}
                  onSelect={onSelect}
                  onWarmup={onWarmup}
                  onToggle={onToggle}
                  onRefresh={onRefresh}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

export default EqualizerMatrix;
export { EqualizerMatrix };
