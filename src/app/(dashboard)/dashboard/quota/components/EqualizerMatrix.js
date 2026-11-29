"use client";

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

const CAPSULE_THEMES = {
  "#34d399": {
    fill: "linear-gradient(90deg, rgba(52,211,153,0.10) 0%, rgba(52,211,153,0.28) 100%)",
    edge: "#34d399",
    glow: "0 0 8px rgba(52,211,153,0.9)",
  },
  "#fbbf24": {
    fill: "linear-gradient(90deg, rgba(251,191,36,0.10) 0%, rgba(251,191,36,0.28) 100%)",
    edge: "#fbbf24",
    glow: "0 0 8px rgba(251,191,36,0.9)",
  },
  "#fb7185": {
    fill: "linear-gradient(90deg, rgba(244,63,94,0.12) 0%, rgba(244,63,94,0.32) 100%)",
    edge: "#fb7185",
    glow: "0 0 8px rgba(244,63,94,0.9)",
  },
};

function ThermalGaugeCell({ channel, label }) {
  const rawPct = channel?.pct;
  const hasPct = rawPct !== null && rawPct !== undefined && !Number.isNaN(Number(rawPct));
  const pct = hasPct ? Math.max(0, Math.min(100, Number(rawPct))) : null;
  const tone = pctTone(pct);
  const capsuleTheme = CAPSULE_THEMES[tone.stroke] || CAPSULE_THEMES["#fb7185"];
  const isCritical = hasPct && pct <= 5;

  return (
    <div
      className={`relative h-[22px] w-[78px] rounded-md overflow-hidden border bg-slate-950/75 flex items-center justify-end select-none ${
        isCritical ? "border-rose-500/45" : "border-white/[0.09]"
      }`}
      title={channel ? `${label}: ${rawPct}% (reset ${channel.resetAt || "-"})` : undefined}
      role="meter"
      aria-label={label}
      aria-valuenow={hasPct ? pct : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Translucent energy fill bar */}
      {hasPct && pct > 0 && (
        <div
          className="absolute left-0 top-0 bottom-0 pointer-events-none transition-all duration-300"
          style={{
            width: `${pct}%`,
            background: capsuleTheme.fill,
          }}
        >
          {pct < 100 && (
            <span
              className="absolute right-0 top-0 bottom-0 w-[2px] pointer-events-none"
              style={{
                backgroundColor: capsuleTheme.edge,
                boxShadow: capsuleTheme.glow,
              }}
            />
          )}
        </div>
      )}

      {/* Quartile hairline ticks at 25%, 50%, 75% */}
      <span className="absolute left-[25%] top-0 w-[1px] h-full bg-white/[0.08] pointer-events-none" />
      <span className="absolute left-[50%] top-0 w-[1px] h-full bg-white/[0.08] pointer-events-none" />
      <span className="absolute left-[75%] top-0 w-[1px] h-full bg-white/[0.08] pointer-events-none" />

      {/* Percentage label */}
      <span
        className={`relative z-10 pr-1.5 font-mono text-[11px] font-bold tabular-nums ${
          hasPct ? tone.text : "text-zinc-500"
        }`}
      >
        {hasPct ? `${pct}%` : "--"}
      </span>
    </div>
  );
}

export default function EqualizerMatrix({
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
  if (list.length === 0) {
    return (
      <div className="p-12 text-center text-xs text-text-muted">
        Không có tài khoản nào khớp với bộ lọc.
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto custom-scrollbar">
      <div className="min-w-[820px] divide-y divide-white/[0.06]">
        {/* Sticky Matrix Header */}
        <div className="sticky top-0 z-10 grid grid-cols-[minmax(200px,1.5fr)_84px_84px_84px_84px_84px_80px_62px_92px] items-center gap-3 px-4 py-2 bg-slate-950/90 backdrop-blur-md border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-wider text-text-muted select-none">
          <div>Tài khoản</div>
          <div>G 5h</div>
          <div>G Tuần</div>
          <div>C 5h</div>
          <div>C Tuần</div>
          <div>IMG</div>
          <div>Reset</div>
          <div className="text-right">Min</div>
          <div className="text-right pr-1">Thao tác</div>
        </div>

        {/* Matrix Rows */}
        <div className="divide-y divide-white/[0.04]">
          {list.map((conn) => {
            const quota = quotaData[conn.id];
            const error = errors[conn.id];
            const status = getConnectionHealthStatus(conn, quota, error);
            const tier = getTierInfo(conn, quota);
            const channels = extractAccountChannels(conn, quota);
            const isSelected = selectedId === conn.id;
            const isAntigravity = conn.provider === "antigravity";
            const isActive = conn.isActive !== false;
            const isWarming = Boolean(warmingUpIds[conn.id]);
            const isToggling = togglingId === conn.id;
            const isLoading = Boolean(loadingMap[conn.id]);
            const emailParts = splitEmailParts(getConnectionLabel(conn) || conn.id);
            const minTone = pctTone(channels.minPct);

            return (
              <div
                key={conn.id}
                onClick={() => onSelect(conn.id)}
                className={`group grid grid-cols-[minmax(200px,1.5fr)_84px_84px_84px_84px_84px_80px_62px_92px] items-center gap-3 px-4 py-2.5 transition-colors cursor-pointer text-xs ${
                  isSelected
                    ? "bg-sky-400/[0.12] border-l-2 border-l-sky-400"
                    : "border-l-2 border-l-transparent hover:bg-white/[0.035]"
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
                      <span className="font-medium text-text-main text-xs truncate">
                        {emailParts.user}
                      </span>
                      {emailParts.domain && (
                        <span className="text-[10px] text-text-muted truncate hidden sm:inline">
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
                <div className="font-mono text-[11px] text-text-muted tabular-nums truncate flex items-center gap-1">
                  {channels.earliestResetLabel !== "-" && (
                    <span
                      suppressHydrationWarning
                      translate="no"
                      className="material-symbols-outlined notranslate text-[13px] text-sky-400/80"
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
                      channels.minPct !== null ? `${minTone.text} ${minTone.softBg}` : "text-zinc-500"
                    }`}
                  >
                    {channels.minPct !== null ? `${channels.minPct}%` : "--"}
                  </span>
                </div>

                {/* Quick Action Icons */}
                <div
                  className="flex items-center justify-end gap-1 opacity-70 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onWarmup(conn)}
                    disabled={!isAntigravity || isWarming}
                    title="Warmup Token"
                    className="size-6 rounded-lg glass-well grid place-items-center text-text-muted hover:text-amber-300 hover:border-amber-400/40 cursor-pointer disabled:opacity-25 disabled:pointer-events-none"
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
          })}
        </div>
      </div>
    </div>
  );
}

export { EqualizerMatrix };
