"use client";

import { LED_CLASS, pctTone } from "./quotaTelemetry";

function FleetMiniBar({ label, pct, toneLabel = "sky" }) {
  const tone = pctTone(pct);
  return (
    <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl glass-well border border-white/[0.08] text-[11px] font-mono tabular-nums">
      <span className="text-text-muted text-[10px] uppercase font-semibold">{label}</span>
      <span className={`font-bold ${pct !== null ? tone.text : "text-zinc-500"}`}>
        {pct !== null ? `${pct}%` : "--"}
      </span>
      <div className="w-12 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
        {pct !== null && (
          <div
            className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        )}
      </div>
    </div>
  );
}

export default function FleetTelemetryStrip({
  telemetry = {},
  healthFilter = "all",
  accountFilter = "all",
  onQuickFilter,
}) {
  const {
    counts = { total: 0, healthy: 0, low: 0, down: 0, disabled: 0 },
    geminiAvgPct = null,
    claudeAvgPct = null,
    earliestResetLabel = "-",
  } = telemetry;

  const isAll = healthFilter === "all" && accountFilter === "all";
  const isHealthy = accountFilter !== "inactive" && healthFilter === "healthy";
  const isLow = accountFilter !== "inactive" && healthFilter === "low";
  const isDown =
    accountFilter !== "inactive" &&
    (healthFilter === "exhausted" || healthFilter === "blocked");
  const isDisabled = accountFilter === "inactive";

  const chips = [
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

  return (
    <div className="px-4 py-2 border-b border-white/[0.08] bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 text-xs">
      {/* Fleet Averages */}
      <div className="flex items-center gap-2 flex-wrap">
        <FleetMiniBar label="Gemini" pct={geminiAvgPct} />
        <FleetMiniBar label="Claude" pct={claudeAvgPct} />
      </div>

      {/* Quick Filter Chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={chip.onClick}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer select-none ${
              chip.active
                ? "bg-sky-400/[0.18] border border-sky-400/60 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.25)]"
                : "glass-well border border-white/[0.06] text-text-muted hover:text-text-main hover:border-white/15"
            }`}
          >
            {chip.led && <span className={`size-1.5 rounded-full shrink-0 ${chip.led}`} />}
            <span>{chip.label}</span>
            <span className="font-mono text-[11px] tabular-nums font-semibold opacity-90">
              {chip.count}
            </span>
          </button>
        ))}
      </div>

      {/* Earliest Reset Status */}
      <div className="flex items-center gap-1.5 text-text-muted font-mono text-[11px] tabular-nums">
        <span
          suppressHydrationWarning
          translate="no"
          className="material-symbols-outlined notranslate text-[14px] text-sky-400/80"
        >
          schedule
        </span>
        <span className="text-[10.5px]">Reset gần nhất:</span>
        <span className="text-text-main font-semibold">{earliestResetLabel}</span>
      </div>
    </div>
  );
}

export { FleetTelemetryStrip };
