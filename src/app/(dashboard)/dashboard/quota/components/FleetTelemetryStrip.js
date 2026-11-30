"use client";

import { memo } from "react";
import { LED_CLASS, pctTone } from "./quotaTelemetry";

function FleetMiniBar({ label, pct }) {
  const tone = pctTone(pct);
  return (
    <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[rgba(14,23,52,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] text-[11px] font-mono tabular-nums">
      <span className="text-sky-200/75 text-[10px] uppercase font-semibold">{label}</span>
      <span className={`font-bold ${pct !== null ? tone.text : "text-slate-400/75"}`}>
        {pct !== null ? `${pct}%` : "--"}
      </span>
      <div className="w-14 h-1.5 rounded-full bg-[rgba(16,26,56,0.82)] border border-white/[0.08] overflow-hidden">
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

const FleetTelemetryStrip = memo(function FleetTelemetryStrip({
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
    <div className="relative overflow-hidden px-4 py-2.5 bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border-b border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] flex flex-wrap items-center justify-between gap-3 text-xs transform-gpu isolate">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent" aria-hidden="true" />

      {/* Fleet Averages */}
      <div className="relative z-10 flex items-center gap-2 flex-wrap">
        <FleetMiniBar label="Gemini" pct={geminiAvgPct} />
        <FleetMiniBar label="Claude" pct={claudeAvgPct} />
      </div>

      {/* Quick Filter Chips */}
      <div className="relative z-10 flex items-center gap-1.5 flex-wrap">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={chip.onClick}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer select-none ${
              chip.active
                ? "bg-gradient-to-b from-sky-400/[0.22] to-indigo-500/[0.16] border border-sky-300/55 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.22)]"
                : "bg-[rgba(14,22,48,0.74)] border border-white/[0.10] text-slate-300/85 hover:text-sky-100 hover:border-sky-300/35 hover:bg-[rgba(18,28,62,0.84)]"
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
      <div className="relative z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[rgba(14,23,52,0.72)] border border-white/[0.09] text-slate-300/85 font-mono text-[11px] tabular-nums">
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
  );
});

export default FleetTelemetryStrip;
export { FleetTelemetryStrip };
