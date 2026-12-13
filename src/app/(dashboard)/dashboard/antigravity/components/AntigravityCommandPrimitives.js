"use client";

import { memo } from "react";
import { cn } from "@/shared/utils/cn";
import { V25TooltipIcon } from "@/shared/components/v25/V25Widgets";
import { SoftToggle } from "../AntigravityFlowBeam";
import { NESTED_WELL_CLASS } from "../antigravityCommandUtils";

export function PrismaticSheen() {
  return null;
}

export const LED_TONES = {
  emerald: "bg-violet-400",
  amber: "bg-fuchsia-400",
  rose: "bg-rose-400",
  sky: "bg-blue-400",
  indigo: "bg-violet-400",
  off: "bg-zinc-500",
};

export const StatusDot = memo(function StatusDot({ tone = "off", pulse = false }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        LED_TONES[tone] || LED_TONES.off,
        pulse && "animate-pulse"
      )}
    />
  );
});

export const SapphireButton = memo(function SapphireButton({
  children,
  icon,
  onClick,
  busy = false,
  disabled = false,
  tone = "default",
  className,
}) {
  const isDisabled = busy || disabled;
  return (
    <button
      type="button"
      data-cursor-target
      disabled={isDisabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors duration-150 select-none",
        tone === "primary"
          ? "border-violet-300/25 bg-gradient-to-b from-[#7265db] to-[#594ec2] text-white hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
          : tone === "emerald"
            ? "border-violet-300/24 bg-violet-500/[0.14] text-violet-100 hover:bg-violet-500/22"
            : "border-white/[0.09] bg-white/[0.045] text-zinc-200 hover:border-violet-300/25 hover:text-white",
        isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className
      )}
    >
      {icon ? (
        <span className={cn("material-symbols-outlined text-[15px]", busy && "animate-spin")}>
          {icon}
        </span>
      ) : null}
      <span className="whitespace-nowrap">{children}</span>
    </button>
  );
});

export const TierChip = memo(function TierChip({ tier, label }) {
  const key = String(tier || label || "").toLowerCase();
  const cls = key.includes("ultra")
    ? "border-indigo-300/35 bg-indigo-400/14 text-indigo-200"
    : key.includes("enterprise")
      ? "border-emerald-300/35 bg-emerald-400/14 text-emerald-200"
      : key.includes("pro") || key.includes("plus")
        ? "border-sky-300/30 bg-sky-400/12 text-sky-200"
        : "border-white/[0.10] bg-white/[0.04] text-slate-300";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-1.5 py-[1px] font-mono text-[9.5px] font-semibold uppercase tracking-wide whitespace-nowrap",
        cls
      )}
    >
      {label}
    </span>
  );
});

/**
 * 8-cell Thermal Fuel-Cell micro-bar (v0.5.148 Luminous Sapphire standard).
 * Empty cells: bg-white/[0.045] border border-white/[0.08] (NEVER flat black).
 */
export const CompactFuelCell = memo(function CompactFuelCell({
  label,
  percentage,
  resetLabel,
  isLoading = false,
}) {
  const TOTAL_CELLS = 8;
  const hasPct = typeof percentage === "number" && Number.isFinite(percentage);
  const clamped = hasPct ? Math.max(0, Math.min(100, Math.round(percentage))) : 0;
  const activeCells = hasPct ? Math.round((clamped / 100) * TOTAL_CELLS) : 0;

  const activeCellClass =
    clamped >= 50
      ? "bg-violet-400/75"
      : clamped >= 20
        ? "bg-indigo-300/70"
        : "bg-rose-400/75";

  const textTone = !hasPct
    ? "text-slate-400"
    : clamped >= 50
      ? "text-violet-200"
      : clamped >= 20
        ? "text-indigo-200"
        : "text-rose-200";

  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      title={resetLabel ? `${label}: ${clamped}% · Reset sau ${resetLabel}` : `${label}: ${hasPct ? `${clamped}%` : "Chưa đồng bộ"}`}
    >
      <span className="font-mono text-[10px] font-medium text-slate-400 whitespace-nowrap">
        {label}
      </span>
      <div
        className="inline-flex items-center gap-[2px] rounded border border-white/[0.08] bg-white/[0.045] px-1 py-0.5"
        role="meter"
        aria-label={`${label} Quota`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hasPct ? clamped : undefined}
      >
        {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
          const isLit = idx < activeCells;
          return (
            <span
              key={idx}
              className={cn(
                "h-2 w-[3.5px] rounded-[1px] transition-colors duration-200",
                isLoading && !hasPct
                  ? "animate-pulse bg-sky-400/25"
                  : isLit
                    ? activeCellClass
                    : "bg-white/[0.045] border border-white/[0.08]"
              )}
            />
          );
        })}
      </div>
      <span className={cn("w-8 font-mono text-[10.5px] font-semibold tabular-nums text-right", textTone)}>
        {hasPct ? `${clamped}%` : isLoading ? "…" : "--"}
      </span>
    </div>
  );
});

export const STAGE_THEMES = {
  rtkEnabled: {
    edge: "border-l-2 border-l-violet-400/45",
    iconActive: "border-violet-300/22 bg-violet-400/[0.11] text-violet-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-violet-300/22 bg-violet-400/[0.09] text-violet-200",
  },
  toonEnabled: {
    edge: "border-l-2 border-l-blue-400/45",
    iconActive: "border-blue-300/22 bg-blue-400/[0.11] text-blue-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-blue-300/22 bg-blue-400/[0.09] text-blue-200",
  },
  toolDedupEnabled: {
    edge: "border-l-2 border-l-indigo-400/45",
    iconActive: "border-indigo-300/22 bg-indigo-400/[0.11] text-indigo-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-indigo-300/22 bg-indigo-400/[0.09] text-indigo-200",
  },
  headroomEnabled: {
    edge: "border-l-2 border-l-violet-400/45",
    iconActive: "border-violet-300/22 bg-violet-400/[0.11] text-violet-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-violet-300/22 bg-violet-400/[0.09] text-violet-200",
  },
  cavemanEnabled: {
    edge: "border-l-2 border-l-indigo-400/45",
    iconActive: "border-indigo-300/22 bg-indigo-400/[0.11] text-indigo-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-indigo-300/22 bg-indigo-400/[0.09] text-indigo-200",
  },
  ponytailEnabled: {
    edge: "border-l-2 border-l-blue-400/45",
    iconActive: "border-blue-300/22 bg-blue-400/[0.11] text-blue-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-blue-300/22 bg-blue-400/[0.09] text-blue-200",
  },
};

export const CompressionStageRow = memo(function CompressionStageRow({
  settingKey,
  code,
  name,
  subtitle,
  icon,
  badgeText,
  warn = false,
  checked = false,
  busy = false,
  onToggle,
}) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-between gap-1.5 rounded-2xl border px-2.5 py-2 transition-colors duration-150 min-w-0",
        NESTED_WELL_CLASS,
        warn
          ? "border-rose-500/35"
          : checked
            ? "border-white/[0.12]"
            : "opacity-85 hover:opacity-100"
      )}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <span
          className={cn(
            "flex size-6.5 shrink-0 items-center justify-center rounded-lg border transition-colors",
            checked
              ? "border-[#6c93ff]/40 bg-[#6c93ff]/15 text-[#9cb7ff]"
              : "border-white/[0.08] bg-white/[0.04] text-zinc-400"
          )}
        >
          <span className="material-symbols-outlined text-[14px]">{icon}</span>
        </span>
        <div className="min-w-0 flex items-center gap-1" data-i18n-skip="true">
          <span className="text-[11.5px] font-semibold text-text-main truncate">{name}</span>
          <V25TooltipIcon text={subtitle ? `${code}: ${subtitle}` : code} />
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {badgeText ? (
          <span
            className={cn(
              "hidden sm:inline-flex items-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap",
              warn
                ? "border-rose-500/30 bg-rose-500/12 text-rose-300"
                : checked
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : "border-white/[0.07] bg-white/[0.03] text-zinc-400"
            )}
          >
            {badgeText}
          </span>
        ) : null}
        <SoftToggle
          checked={checked}
          busy={busy}
          label={`Bật hoặc tắt ${code} ${name}`}
          onClick={() => onToggle(settingKey, name)}
        />
      </div>
    </div>
  );
});

export function getTierLeftEdge(tier) {
  switch (tier) {
    case "ultra":
      return "border-l-2 border-l-indigo-400/80";
    case "pro":
    case "plus":
    case "pro_jiro":
      return "border-l-2 border-l-sky-300/75";
    case "enterprise":
      return "border-l-2 border-l-emerald-400/75";
    default:
      return "border-l-2 border-l-white/20";
  }
}

export const FleetRosterRow = memo(function FleetRosterRow({
  row,
  pulse = false,
  warmingUp = false,
  refreshing = false,
  onWarmup,
  onRefresh,
}) {
  const healthDot = row.health === "blocked"
    ? "rose"
    : !row.isActive
      ? "off"
      : row.health === "healthy"
        ? "emerald"
        : row.health === "low"
          ? "amber"
          : row.health === "exhausted" || row.health === "error"
            ? "rose"
            : "sky";

  return (
    <div
      className={cn(
        "relative flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl px-3 py-2 transition-colors duration-150 min-w-0",
        NESTED_WELL_CLASS,
        getTierLeftEdge(row.tierKey),
        row.health === "blocked"
          ? "border-rose-300/30 hover:border-rose-300/45"
          : "hover:border-sky-300/30"
      )}
    >
      {/* Identity + Tier + Active IDE Badges */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <StatusDot tone={healthDot} pulse={healthDot === "emerald" && pulse} />
        <span
          className={cn(
            "font-mono text-xs font-semibold truncate min-w-0",
            row.isActive ? "text-slate-100" : "text-slate-400"
          )}
          title={row.label}
        >
          {row.label}
        </span>

        {row.tierLabel ? <TierChip tier={row.tierKey} label={row.tierLabel} /> : null}

        {row.activeIdeBadges.map((badge) => (
          <span
            key={badge}
            className="shrink-0 rounded-full border border-emerald-300/35 bg-emerald-400/14 px-1.5 py-[1px] font-mono text-[9.5px] font-semibold text-emerald-200 whitespace-nowrap"
            title={`Đang hoạt động trực tiếp trên Antigravity ${badge}`}
          >
            • {badge}
          </span>
        ))}

        {row.validationUrl ? (
          <a
            href={row.validationUrl}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-full border border-rose-300/35 bg-rose-400/14 px-1.5 py-[1px] text-[9.5px] font-semibold text-rose-200 hover:underline whitespace-nowrap"
          >
            403 Xác minh →
          </a>
        ) : row.health === "blocked" ? (
          <span className="shrink-0 rounded-full border border-rose-300/35 bg-rose-400/14 px-1.5 py-[1px] text-[9.5px] font-semibold text-rose-200 whitespace-nowrap">
            403 Khóa
          </span>
        ) : null}

        {!row.isActive && (
          <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-1.5 py-[1px] font-mono text-[9.5px] text-slate-300/80 whitespace-nowrap">
            Tắt
          </span>
        )}
      </div>

      {/* 8-cell 5h & Tuần Thermal Fuel-Cells + Quick Warmup / Refresh Icons */}
      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <CompactFuelCell
            label="5h"
            percentage={row.sessionPct}
            resetLabel={row.sessionReset}
            isLoading={row.loading}
          />
          <CompactFuelCell
            label="Tuần"
            percentage={row.weeklyPct}
            resetLabel={row.weeklyReset}
            isLoading={row.loading}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-cursor-target
            disabled={warmingUp}
            onClick={() => onWarmup(row.id, row.label)}
            title="Làm nóng nhanh tài khoản này"
            aria-label={`Warmup ${row.label}`}
            className={cn(
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.045] text-slate-300 hover:border-amber-300/40 hover:text-amber-200 transition-colors cursor-pointer",
              warmingUp && "opacity-50 cursor-not-allowed"
            )}
          >
            <span
              className={cn(
                "material-symbols-outlined text-[14px]",
                warmingUp && "animate-spin text-amber-200"
              )}
            >
              local_fire_department
            </span>
          </button>

          <button
            type="button"
            data-cursor-target
            disabled={refreshing || row.loading}
            onClick={() => onRefresh(row.id, row.label)}
            title="Đồng bộ lại Quota của tài khoản này"
            aria-label={`Làm mới quota ${row.label}`}
            className={cn(
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.045] text-slate-300 hover:border-sky-300/40 hover:text-sky-200 transition-colors cursor-pointer",
              (refreshing || row.loading) && "opacity-50 cursor-not-allowed"
            )}
          >
            <span
              className={cn(
                "material-symbols-outlined text-[14px]",
                (refreshing || row.loading) && "animate-spin text-sky-200"
              )}
            >
              sync
            </span>
          </button>
        </div>
      </div>
    </div>
  );
});

export function toStreamRow(d) {
  const t = d?.tokens || {};
  const saved =
    Number(t.cached_tokens || t.cache_read_input_tokens || 0) ||
    Number(d?.pxpipe?.tokensSavedEst || 0);
  const total = Number(d?.latency?.total);
  return {
    id: d.id || `${d.timestamp}-${d.model}`,
    model: d.model || "unknown",
    ok: !d.status || /^(ok|success|2\d\d)/i.test(String(d.status)),
    latencyMs: Number.isFinite(total) && total > 0 ? Math.round(total) : null,
    saved,
  };
}
