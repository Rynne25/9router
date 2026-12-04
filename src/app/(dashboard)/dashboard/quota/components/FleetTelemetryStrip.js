"use client";

import { memo } from "react";
import { LED_CLASS, TIER_CLASS, TIER_DOT_CLASS, pctTone } from "./quotaTelemetry";

function WindowBar({ tag, pct }) {
  const hasPct = pct !== null && pct !== undefined && !Number.isNaN(Number(pct));
  const tone = pctTone(hasPct ? pct : null);
  return (
    <div className="flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
      <span className="text-slate-400/85 text-[9.5px]">{tag}</span>
      <div className="w-10 h-1.5 rounded-full bg-[rgba(16,26,56,0.82)] border border-white/[0.08] overflow-hidden shrink-0">
        {hasPct && (
          <div
            className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        )}
      </div>
      <span className={`font-semibold w-7 text-right ${hasPct ? tone.text : "text-slate-400/70"}`}>
        {hasPct ? `${pct}%` : "--"}
      </span>
    </div>
  );
}

function FamilyCapacityPill({ name, accent, pct5h, pctWeekly }) {
  const dotCls =
    accent === "indigo"
      ? "bg-indigo-400 shadow-[0_0_6px_rgba(129,140,248,0.65)]"
      : "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.65)]";
  const labelCls = accent === "indigo" ? "text-indigo-200" : "text-sky-200";
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1 rounded-xl bg-[rgba(14,23,52,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)]">
      <span className={`inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide ${labelCls}`}>
        <span className={`size-1.5 rounded-full shrink-0 ${dotCls}`} />
        {name}
      </span>
      <WindowBar tag="5h" pct={pct5h} />
      <span className="text-white/15 hidden sm:inline">|</span>
      <WindowBar tag="Tuần" pct={pctWeekly} />
    </div>
  );
}

const TIER_CHIPS = [
  { key: "pro", label: "Pro" },
  { key: "pro_jiro", label: "Pro Jiro" },
  { key: "plus", label: "Plus" },
  { key: "free", label: "Free" },
  { key: "ultra", label: "Ultra", hideZero: true },
  { key: "enterprise", label: "Enterprise", hideZero: true },
];

const FleetTelemetryStrip = memo(function FleetTelemetryStrip({
  telemetry = {},
  healthFilter = "all",
  accountFilter = "all",
  tierFilter = "all",
  onQuickFilter,
  onTierFilter,
}) {
  const {
    counts = { total: 0, healthy: 0, low: 0, down: 0, blocked: 0, disabled: 0 },
    tierCounts = { pro: 0, pro_jiro: 0, plus: 0, free: 0, ultra: 0, enterprise: 0 },
    familyCapacity = {
      gemini5hAvgPct: null,
      geminiWeeklyAvgPct: null,
      claude5hAvgPct: null,
      claudeWeeklyAvgPct: null,
    },
    geminiAvgPct = null,
    claudeAvgPct = null,
    earliestResetLabel = "-",
  } = telemetry;

  const isAll = healthFilter === "all" && accountFilter === "all";
  const isHealthy = accountFilter !== "inactive" && healthFilter === "healthy";
  const isLow = accountFilter !== "inactive" && healthFilter === "low";
  const isDown = accountFilter !== "inactive" && healthFilter === "exhausted";
  const isBlockedFilter = healthFilter === "blocked";
  const isDisabled = accountFilter === "inactive" && healthFilter !== "blocked";

  const healthChips = [
    {
      id: "all",
      label: "Tất cả",
      count: counts.total,
      active: isAll,
      onClick: () => onQuickFilter?.({ health: "all", account: "all" }),
      led: null,
    },
    {
      id: "healthy",
      label: "Sẵn sàng",
      count: counts.healthy,
      active: isHealthy,
      onClick: () => onQuickFilter?.({ health: "healthy", account: "all" }),
      led: LED_CLASS.healthy,
    },
    {
      id: "low",
      label: "Sắp hết",
      count: counts.low,
      active: isLow,
      onClick: () => onQuickFilter?.({ health: "low", account: "all" }),
      led: LED_CLASS.low,
    },
    {
      id: "blocked",
      label: "Khóa 403",
      count: counts.blocked || 0,
      active: isBlockedFilter,
      onClick: () => onQuickFilter?.({ health: "blocked", account: "all" }),
      led: LED_CLASS.blocked,
    },
    {
      id: "down",
      label: "Hết/Lỗi",
      count: counts.down,
      active: isDown,
      onClick: () => onQuickFilter?.({ health: "exhausted", account: "all" }),
      led: LED_CLASS.error,
    },
    {
      id: "disabled",
      label: "Đã tắt",
      count: counts.disabled,
      active: isDisabled,
      onClick: () => onQuickFilter?.({ health: "all", account: "inactive" }),
      led: LED_CLASS.disabled,
    },
  ];

  const visibleTiers = TIER_CHIPS.filter((t) => !t.hideZero || (tierCounts[t.key] || 0) > 0);

  return (
    <div className="relative overflow-hidden px-4 py-2.5 bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border-b border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] flex flex-col gap-2 text-xs transform-gpu isolate">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      {/* Row 1: Family Capacity (Gemini vs Claude, 5h vs Weekly) + Soonest Reset */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FamilyCapacityPill
            name="Gemini"
            accent="sky"
            pct5h={familyCapacity.gemini5hAvgPct ?? geminiAvgPct}
            pctWeekly={familyCapacity.geminiWeeklyAvgPct}
          />
          <FamilyCapacityPill
            name="Claude"
            accent="indigo"
            pct5h={familyCapacity.claude5hAvgPct ?? claudeAvgPct}
            pctWeekly={familyCapacity.claudeWeeklyAvgPct}
          />
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[rgba(14,23,52,0.75)] border border-white/[0.10] text-slate-300/85 font-mono text-[11px] tabular-nums shrink-0">
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate text-[14px] text-sky-300"
          >
            schedule
          </span>
          <span className="text-[10.5px]">Reset gần nhất:</span>
          <span className="text-sky-100 font-semibold">{earliestResetLabel}</span>
        </div>
      </div>

      {/* Row 2: Per-Tier Counts + Health Quick Filter Chips */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        {/* Per-Tier Counts */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {visibleTiers.map((t) => {
            const count = tierCounts[t.key] || 0;
            const active = tierFilter === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => onTierFilter?.(active ? "all" : t.key)}
                title={`Lọc theo gói ${t.label}`}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-medium transition-all cursor-pointer select-none ${
                  active
                    ? `${TIER_CLASS[t.key]} ring-1 ring-sky-300/45 shadow-[0_0_12px_rgba(56,189,248,0.22)]`
                    : "bg-[rgba(14,22,48,0.75)] border-white/[0.10] text-slate-300/85 hover:text-sky-100 hover:border-sky-300/35"
                }`}
              >
                <span className={`size-1.5 rounded-full shrink-0 ${TIER_DOT_CLASS[t.key]}`} />
                <span>{t.label}</span>
                <span className="font-mono text-[10.5px] tabular-nums font-semibold opacity-95">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Health Quick Filter Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {healthChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onClick}
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer select-none ${
                chip.active
                  ? "bg-gradient-to-b from-sky-400/[0.22] to-indigo-500/[0.16] border border-sky-300/55 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.20)]"
                  : "bg-[rgba(14,22,48,0.75)] border border-white/[0.10] text-slate-300/85 hover:text-sky-100 hover:border-sky-300/35 hover:bg-[rgba(18,28,62,0.84)]"
              }`}
            >
              {chip.led && <span className={`size-1.5 rounded-full shrink-0 ${chip.led}`} />}
              <span>{chip.label}</span>
              <span className="font-mono text-[10.5px] tabular-nums font-semibold opacity-90">
                {chip.count}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

export default FleetTelemetryStrip;
export { FleetTelemetryStrip };
