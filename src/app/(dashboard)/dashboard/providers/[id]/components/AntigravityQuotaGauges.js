"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import { formatResetCountdown } from "./antigravityQuotaHelpers";

const MINI_CELLS = 6;

function getCellTone(pct) {
  if (pct >= 50) return "bg-emerald-300/85 shadow-[0_0_6px_rgba(52,211,153,0.45)]";
  if (pct >= 20) return "bg-amber-300/85 shadow-[0_0_6px_rgba(251,191,36,0.45)]";
  return "bg-rose-300/90 shadow-[0_0_6px_rgba(251,113,133,0.50)]";
}

function getPctTextTone(pct, hasPct) {
  if (!hasPct) return "text-slate-500";
  if (pct >= 50) return "text-emerald-200";
  if (pct >= 20) return "text-amber-200";
  return "text-rose-200";
}

/**
 * Compact 6-cell Luminous Sapphire-Indigo fuel gauge row for a single window (5h or Tuần).
 */
export function MiniQuotaWindowRow({
  windowLabel,
  windowData = null,
  nowMs = 0,
  isLoading = false,
  compact = false,
}) {
  const pct = windowData?.percentage;
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const clamped = hasPct ? Math.max(0, Math.min(100, pct)) : 0;
  const activeCells = hasPct ? Math.round((clamped / 100) * MINI_CELLS) : 0;
  const resetLabel = formatResetCountdown(windowData?.resetAt, nowMs);

  return (
    <div
      className={cn(
        "flex items-center min-w-0",
        compact ? "gap-1" : "gap-1.5"
      )}
    >
      <span
        className={cn(
          "shrink-0 font-mono uppercase tracking-wider text-slate-400/85",
          compact ? "w-4 text-[9.5px]" : "w-7 text-[10px]"
        )}
      >
        {windowLabel}
      </span>

      <div
        className="inline-flex shrink-0 items-center gap-[2px] rounded border border-white/[0.08] bg-[rgba(14,22,48,0.75)] px-[3px] py-[2px]"
        role="meter"
        aria-label={`Quota ${windowLabel}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hasPct ? clamped : undefined}
      >
        {Array.from({ length: MINI_CELLS }, (_, idx) => {
          const isActive = idx < activeCells;
          return (
            <span
              key={idx}
              className={cn(
                "h-2 w-[4px] rounded-[1px] transition-colors duration-300",
                isLoading && !hasPct
                  ? "animate-pulse bg-sky-400/25"
                  : isActive
                    ? getCellTone(clamped)
                    : "border border-white/[0.08] bg-[rgba(16,26,56,0.80)]"
              )}
            />
          );
        })}
      </div>

      <span
        className={cn(
          "shrink-0 font-mono tabular-nums font-medium leading-none",
          compact ? "w-[27px] text-[10.5px]" : "w-[30px] text-[11px]",
          getPctTextTone(clamped, hasPct)
        )}
      >
        {hasPct ? `${clamped}%` : isLoading ? "..." : "—"}
      </span>

      {resetLabel && (
        <span
          className="truncate font-mono text-[9.5px] tabular-nums text-slate-400/80 leading-none"
          title={`Reset sau ${resetLabel}`}
        >
          {resetLabel}
        </span>
      )}
    </div>
  );
}

MiniQuotaWindowRow.propTypes = {
  windowLabel: PropTypes.string.isRequired,
  windowData: PropTypes.shape({
    percentage: PropTypes.number,
    resetAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
  }),
  nowMs: PropTypes.number,
  isLoading: PropTypes.bool,
  compact: PropTypes.bool,
};

/**
 * Stacked 5h + Tuần mini-gauges for a single family (Gemini or Claude).
 */
export function FamilyQuotaStack({
  family,
  session = null,
  weekly = null,
  nowMs = 0,
  isLoading = false,
  compact = false,
}) {
  const hasFamilyData = Boolean(session || weekly);
  const isGemini = family === "gemini";

  if (compact) {
    if (!hasFamilyData && !isLoading) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-[rgba(14,22,48,0.55)] px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
          Không có
        </span>
      );
    }

    return (
      <div className="flex flex-col gap-1">
        <MiniQuotaWindowRow
          windowLabel="5h"
          windowData={session}
          nowMs={nowMs}
          isLoading={isLoading}
          compact
        />
        <MiniQuotaWindowRow
          windowLabel="7d"
          windowData={weekly}
          nowMs={nowMs}
          isLoading={isLoading}
          compact
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-white/[0.08] bg-[rgba(14,22,48,0.75)] px-2.5 py-2">
      <div className="flex items-center justify-between gap-1.5">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider leading-none",
            isGemini
              ? "border border-sky-300/25 bg-sky-400/12 text-sky-200"
              : "border border-amber-300/25 bg-amber-400/12 text-amber-200"
          )}
        >
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full", isGemini ? "bg-sky-300" : "bg-amber-300")}
          />
          {isGemini ? "Gemini" : "Claude"}
        </span>
        {!hasFamilyData && !isLoading && (
          <span className="font-mono text-[9.5px] text-slate-500">Không hỗ trợ</span>
        )}
      </div>

      {hasFamilyData || isLoading ? (
        <div className="flex flex-col gap-1">
          <MiniQuotaWindowRow
            windowLabel="5h"
            windowData={session}
            nowMs={nowMs}
            isLoading={isLoading}
          />
          <MiniQuotaWindowRow
            windowLabel="Tuần"
            windowData={weekly}
            nowMs={nowMs}
            isLoading={isLoading}
          />
        </div>
      ) : (
        <p className="text-[10.5px] text-slate-500/90">Chưa có cửa sổ quota</p>
      )}
    </div>
  );
}

FamilyQuotaStack.propTypes = {
  family: PropTypes.oneOf(["gemini", "claude"]).isRequired,
  session: PropTypes.shape({
    percentage: PropTypes.number,
    resetAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
  }),
  weekly: PropTypes.shape({
    percentage: PropTypes.number,
    resetAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
  }),
  nowMs: PropTypes.number,
  isLoading: PropTypes.bool,
  compact: PropTypes.bool,
};

/**
 * Compact "Models Available" chip strip (Argon / Neon / Carbon / Hydrogen / Claude 5.5 / Claude 4.6).
 */
export function ModelAvailabilityChips({ models = [], compact = false }) {
  if (!Array.isArray(models) || models.length === 0) return null;

  return (
    <div
      className={cn("flex flex-wrap items-center gap-1", compact ? "mt-1" : "pt-0.5")}
      aria-label="Các dòng model khả dụng"
    >
      {models.map((m) => (
        <span
          key={m.id}
          className={cn(
            "inline-flex items-center rounded border font-mono font-medium leading-none whitespace-nowrap",
            compact ? "px-1 py-[2px] text-[9px]" : "px-1.5 py-0.5 text-[9.5px]",
            m.tone
          )}
        >
          {m.label}
        </span>
      ))}
    </div>
  );
}

ModelAvailabilityChips.propTypes = {
  models: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      tone: PropTypes.string.isRequired,
    })
  ),
  compact: PropTypes.bool,
};

/**
 * Clear empty state when an account has no quota / per-model data yet.
 */
export function QuotaEmptyState({
  isLoading = false,
  compact = false,
  onWarmup = null,
  warmingUp = false,
}) {
  if (isLoading) {
    return (
      <div
        className={cn(
          "flex items-center gap-1.5 rounded-lg border border-sky-300/15 bg-[rgba(14,22,48,0.65)] text-sky-200/80",
          compact ? "px-2 py-1 text-[10.5px]" : "px-3 py-2.5 text-xs"
        )}
      >
        <span className="size-1.5 rounded-full bg-sky-300 animate-pulse" />
        <span className="font-mono">Đang nạp dữ liệu quota...</span>
      </div>
    );
  }

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-white/[0.12] bg-[rgba(14,22,48,0.55)] px-2 py-1 text-[10.5px] text-slate-400">
        <span className="material-symbols-outlined text-[13px] text-slate-400/80">hourglass_empty</span>
        <span className="whitespace-nowrap">Chưa có dữ liệu quota</span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-white/[0.12] bg-[rgba(14,22,48,0.65)] px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="material-symbols-outlined shrink-0 text-[16px] text-slate-400/80">
          hourglass_empty
        </span>
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium text-slate-300">Chưa có dữ liệu quota</p>
          <p className="text-[10px] text-slate-400/85">Bấm Làm mới hoặc Warmup để tải hạn mức model</p>
        </div>
      </div>
      {typeof onWarmup === "function" && (
        <button
          type="button"
          onClick={onWarmup}
          disabled={warmingUp}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2 py-1 text-[10.5px] font-medium text-amber-200 transition-colors hover:bg-amber-400/18 cursor-pointer disabled:opacity-50"
        >
          <span className={cn("material-symbols-outlined text-[13px]", warmingUp && "animate-spin")}>
            {warmingUp ? "progress_activity" : "local_fire_department"}
          </span>
          <span>Warmup</span>
        </button>
      )}
    </div>
  );
}

QuotaEmptyState.propTypes = {
  isLoading: PropTypes.bool,
  compact: PropTypes.bool,
  onWarmup: PropTypes.func,
  warmingUp: PropTypes.bool,
};
