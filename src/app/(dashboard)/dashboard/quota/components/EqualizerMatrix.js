"use client";

import { memo, startTransition, useCallback, useEffect, useMemo, useState } from "react";
import {
  getConnectionHealthStatus,
  getConnectionLabel,
  getTierBadgeLabel,
} from "../../usage/components/ProviderLimits/utils";
import {
  LED_CLASS,
  TIER_CLASS,
  TIER_DOT_CLASS,
  TIER_ORDER,
  extractAccountChannels,
  getLocked403Details,
  getTierInfo,
  pctTone,
  splitEmailParts,
} from "./quotaTelemetry";

const GROUP_TIER_STORAGE_KEY = "9r_quota_matrix_group_tier_v1";
const FUEL_SEGMENTS = 6;

// 9 balanced columns: fits 1280x800 cleanly and expands evenly on 1440px+
const MATRIX_GRID_COLS =
  "grid-cols-[minmax(190px,1.25fr)_76px_minmax(86px,0.55fr)_minmax(86px,0.55fr)_minmax(86px,0.55fr)_minmax(86px,0.55fr)_72px_52px_88px]";

const ThermalGaugeCell = memo(function ThermalGaugeCell({ channel, label }) {
  const rawPct = channel?.pct;
  const hasPct = rawPct !== null && rawPct !== undefined && !Number.isNaN(Number(rawPct));
  const pct = hasPct ? Math.max(0, Math.min(100, Number(rawPct))) : null;
  const lit = hasPct ? Math.round((pct / 100) * FUEL_SEGMENTS) : 0;
  const tone = pctTone(pct);
  const isCritical = hasPct && pct <= 5;

  return (
    <div
      className={`inline-flex items-center justify-between gap-1.5 h-[24px] w-full max-w-[96px] rounded-md px-2 bg-[rgba(14,22,48,0.75)] border shadow-[inset_0_1px_0_rgba(186,230,253,0.08)] select-none ${
        isCritical ? "border-rose-400/45" : "border-white/[0.10]"
      }`}
      title={
        channel
          ? `${label}: ${rawPct}% (reset ${channel.resetAt || "-"})`
          : `${label}: Chưa có dữ liệu`
      }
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
                  : "bg-[rgba(16,26,56,0.80)] border border-white/[0.08]"
              }`}
              style={isLit ? { boxShadow: `0 0 6px ${tone.glow}` } : undefined}
            />
          );
        })}
      </div>

      <span
        className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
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
  const minTone = pctTone(channels.minPct);
  const proxyPoolId = conn.providerSpecificData?.proxyPoolId || "";

  return (
    <div
      onClick={() => onSelect(conn.id)}
      className={`group grid ${MATRIX_GRID_COLS} items-center gap-3 px-4 py-2.5 transition-colors cursor-pointer text-xs ${
        isSelected
          ? "bg-gradient-to-r from-sky-500/[0.18] via-indigo-500/[0.12] to-[rgba(14,24,54,0.75)] border-l-2 border-l-sky-300 shadow-[inset_0_1px_0_rgba(186,230,253,0.16)]"
          : locked403
            ? "border-l-2 border-l-rose-400/75 bg-[rgba(32,14,28,0.45)] hover:bg-rose-500/[0.10]"
            : "border-l-2 border-l-transparent even:bg-[rgba(14,23,50,0.45)] odd:bg-[rgba(9,16,36,0.55)] hover:bg-sky-500/[0.10]"
      } ${!isActive ? "opacity-75" : ""}`}
    >
      {/* 1. Account Identity */}
      <div className="flex items-center gap-2 min-w-0 pr-1">
        <span
          className={`size-2 rounded-full shrink-0 ${
            locked403 ? LED_CLASS.blocked : LED_CLASS[status] || LED_CLASS.loading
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
            {locked403 && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-rose-500/20 border border-rose-400/45 font-mono text-[9px] font-bold text-rose-200 shrink-0"
                title={locked403.summary}
              >
                <span
                  suppressHydrationWarning
                  translate="no"
                  className="material-symbols-outlined notranslate text-[10px]"
                >
                  lock
                </span>
                403
              </span>
            )}
            {!isActive && (
              <span className="px-1 py-[1px] rounded bg-white/[0.06] border border-white/15 font-mono text-[9px] text-slate-300/80 shrink-0">
                Tắt
              </span>
            )}
            {channels.img && channels.img.pct < 100 && (
              <span
                className="px-1 py-[1px] rounded bg-[rgba(14,24,54,0.80)] border border-pink-400/30 font-mono text-[9px] text-pink-200 shrink-0"
                title={`Flash Image: ${channels.img.pct}%`}
              >
                IMG {channels.img.pct}%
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

      {/* 2. Tier Column */}
      <div className="flex items-center">
        {tier ? (
          <span
            className={`px-1.5 py-[2px] rounded-md border font-mono text-[9.5px] font-semibold uppercase tracking-tight truncate ${
              TIER_CLASS[tier.key] || TIER_CLASS.free
            }`}
          >
            {tier.label}
          </span>
        ) : (
          <span className="text-slate-500 font-mono text-[10px]">--</span>
        )}
      </div>

      {/* 3. G 5h */}
      <ThermalGaugeCell channel={channels.g5h} label="Gemini 5h" />

      {/* 4. G Tuần */}
      <ThermalGaugeCell channel={channels.gw} label="Gemini Tuần" />

      {/* 5. C 5h */}
      <ThermalGaugeCell channel={channels.c5h} label="Claude 5h" />

      {/* 6. C Tuần */}
      <ThermalGaugeCell channel={channels.cw} label="Claude Tuần" />

      {/* 7. Reset Time */}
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

      {/* 8. Min % */}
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

      {/* 9. Quick Action Icons */}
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
          onClick={() => onToggleHidden?.(conn.id, !conn.isHidden)}
          disabled={isToggling}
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

const EqualizerMatrix = memo(function EqualizerMatrix({
  list = [],
  quotaData = {},
  errors = {},
  selectedId = null,
  onSelect,
  onWarmup,
  onToggle,
  onToggleHidden,
  onRefresh,
  warmingUpIds = {},
  togglingId = null,
  loadingMap = {},
  proxyPools = [],
}) {
  const [groupByTier, setGroupByTier] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(GROUP_TIER_STORAGE_KEY);
      if (saved === "1") setGroupByTier(true);
    } catch {}
  }, []);

  const handleToggleGroupByTier = useCallback(() => {
    startTransition(() => {
      setGroupByTier((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem(GROUP_TIER_STORAGE_KEY, next ? "1" : "0");
        } catch {}
        return next;
      });
    });
  }, []);

  const proxyNameById = useMemo(() => {
    const map = {};
    for (const pool of proxyPools) {
      if (pool?.id) map[pool.id] = pool.name || "";
    }
    return map;
  }, [proxyPools]);

  const groupedByTier = useMemo(() => {
    if (!groupByTier) return null;
    const buckets = new Map();
    for (const key of TIER_ORDER) {
      buckets.set(key, []);
    }
    buckets.set("other", []);

    for (const conn of list) {
      const tier = getTierInfo(conn, quotaData[conn.id]);
      const key = tier?.key && buckets.has(tier.key) ? tier.key : "other";
      buckets.get(key).push(conn);
    }

    const result = [];
    for (const [key, items] of buckets.entries()) {
      if (items.length === 0) continue;
      result.push({
        key,
        label: key === "other" ? "KHÁC" : getTierBadgeLabel(key),
        items,
      });
    }
    return result;
  }, [groupByTier, list, quotaData]);

  if (list.length === 0) {
    return (
      <div className="p-12 text-center text-xs text-slate-300/80">
        Không có tài khoản nào khớp với bộ lọc.
      </div>
    );
  }

  const renderRow = (conn) => {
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
        onToggleHidden={onToggleHidden}
        onRefresh={onRefresh}
      />
    );
  };

  return (
    <div className="relative m-3 rounded-2xl overflow-hidden bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] transform-gpu isolate">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent z-20"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent z-20"
        aria-hidden="true"
      />

      {/* Matrix Toolbar: Count + Group-by-tier toggle */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.09] bg-[rgba(14,22,48,0.75)] text-[11px]">
        <span className="font-mono text-slate-300/85 tabular-nums">
          {list.length} tài khoản
          {groupByTier && groupedByTier ? ` · ${groupedByTier.length} nhóm gói` : ""}
        </span>
        <button
          type="button"
          onClick={handleToggleGroupByTier}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-all cursor-pointer select-none ${
            groupByTier
              ? "bg-gradient-to-b from-sky-400/[0.24] to-indigo-500/[0.18] border-sky-300/50 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.20)]"
              : "bg-[rgba(16,26,56,0.80)] border-white/[0.10] text-slate-300/85 hover:text-sky-100 hover:border-sky-300/35"
          }`}
        >
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[14px]"
          >
            workspaces
          </span>
          <span>Nhóm theo gói</span>
        </button>
      </div>

      <div className="w-full overflow-x-auto lg:overflow-x-visible custom-scrollbar">
        <div className="min-w-[860px] divide-y divide-white/[0.06]">
          {/* Sticky Matrix Header (9 columns) */}
          <div
            className={`sticky top-0 z-10 grid ${MATRIX_GRID_COLS} items-center gap-3 px-4 py-2.5 bg-gradient-to-b from-[rgba(20,32,70,0.94)] to-[rgba(13,22,50,0.96)] backdrop-blur-md border-b border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.14)] text-[10px] font-mono uppercase tracking-wider text-sky-200/75 select-none`}
          >
            <div>Tài khoản</div>
            <div>Gói</div>
            <div>G 5h</div>
            <div>G Tuần</div>
            <div>C 5h</div>
            <div>C Tuần</div>
            <div>Reset</div>
            <div className="text-right">Min</div>
            <div className="text-right">Thao tác</div>
          </div>

          {/* Matrix Rows (Flat or Grouped by Tier) */}
          {groupByTier && groupedByTier ? (
            <div className="divide-y divide-white/[0.06]">
              {groupedByTier.map((group) => (
                <div key={group.key}>
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-[rgba(16,26,58,0.82)] border-b border-white/[0.08]">
                    <span
                      className={`size-1.5 rounded-full shrink-0 ${
                        TIER_DOT_CLASS[group.key] || TIER_DOT_CLASS.free
                      }`}
                    />
                    <span
                      className={`px-1.5 py-[1px] rounded border font-mono text-[9.5px] font-semibold uppercase ${
                        TIER_CLASS[group.key] || TIER_CLASS.free
                      }`}
                    >
                      {group.label}
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-300/80 tabular-nums">
                      {group.items.length} tài khoản
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.05]">
                    {group.items.map(renderRow)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {list.map(renderRow)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default EqualizerMatrix;
export { EqualizerMatrix };
