"use client";

import { useMemo, useState } from "react";
import { formatResetTime, getRemainingPercentage, pairQuotasByFamily } from "./utils";

const PAGE_SIZE = 10;

/**
 * Format reset time display (Today, 12:00 PM)
 */
function formatResetTimeDisplay(resetTime) {
  if (!resetTime) return null;

  try {
    const date = new Date(resetTime);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    let dayStr = "";
    if (date >= today && date < tomorrow) {
      dayStr = "Today";
    } else if (date >= tomorrow && date < new Date(tomorrow.getTime() + 24 * 60 * 60 * 1000)) {
      dayStr = "Tomorrow";
    } else {
      dayStr = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }

    const timeStr = date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    return `${dayStr}, ${timeStr}`;
  } catch {
    return null;
  }
}

/**
 * Get color classes based on remaining percentage
 */
function getColorClasses(remainingPercentage) {
  if (remainingPercentage > 70) {
    return {
      text: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-gradient-to-r from-emerald-500 to-teal-400 text-emerald-400",
      dot: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]",
      emoji: "🟢",
    };
  }

  if (remainingPercentage >= 30) {
    return {
      text: "text-amber-600 dark:text-amber-400",
      bg: "bg-gradient-to-r from-amber-500 to-yellow-400 text-amber-400",
      dot: "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.7)]",
      emoji: "🟡",
    };
  }

  return {
    text: "text-rose-600 dark:text-rose-400",
    bg: "bg-gradient-to-r from-rose-500 to-red-500 text-rose-400",
    dot: "bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.7)]",
    emoji: "🔴",
  };
}

function sortQuotas(quotas, sortMode) {
  if (sortMode === "remaining-asc") {
    return [...quotas].sort((a, b) => a.remaining - b.remaining || a.name.localeCompare(b.name));
  }

  if (sortMode === "remaining-desc") {
    return [...quotas].sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));
  }

  return quotas;
}

/**
 * Compact Quota Table Component - Flat, high-density Dual-Bar + Single-Bar layout
 */
export default function QuotaTable({
  quotas = [],
  compact = false,
  sortMode = "default",
  showSortLabel = false,
  onHideQuota = null,
}) {
  const [page, setPage] = useState(1);
  const [prevSortMode, setPrevSortMode] = useState(sortMode);

  // Reset page to 1 when sortMode changes (render-phase state adjustment)
  if (prevSortMode !== sortMode) {
    setPrevSortMode(sortMode);
    setPage(1);
  }

  const normalizedQuotas = useMemo(
    () =>
      quotas.map((quota, index) => ({
        ...quota,
        index,
        remaining: getRemainingPercentage(quota),
      })),
    [quotas]
  );

  const sortedQuotas = useMemo(
    () => sortQuotas(normalizedQuotas, sortMode),
    [normalizedQuotas, sortMode]
  );

  const totalPages = Math.max(1, Math.ceil(sortedQuotas.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  if (!quotas || quotas.length === 0) {
    return null;
  }

  const currentPageRows = sortedQuotas.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const { paired: pairedRows, singles: singleRows } = pairQuotasByFamily(currentPageRows);
  const pageStart = sortedQuotas.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(safePage * PAGE_SIZE, sortedQuotas.length);
  const hasHideAction = typeof onHideQuota === "function";

  const renderInlineCell = (quota, badgeLabel, showTitle = false) => {
    const isUnlimited = quota.unlimited === true;
    const isCreditBalance = quota.isCreditBalance === true;
    const colors = isCreditBalance
      ? {
          text: "text-sky-600 dark:text-sky-400",
          bg: "bg-gradient-to-r from-sky-500 to-blue-400 text-sky-400",
          dot: "bg-sky-400",
          emoji: "💰",
        }
      : getColorClasses(quota.colorPercentage ?? quota.remaining);

    const countdown = quota.neverExpires ? "-" : formatResetTime(quota.resetAt);
    const resetDisplay = formatResetTimeDisplay(quota.resetAt);
    const isWeeklyBadge = /tuần|weekly|7d/i.test(badgeLabel || "");
    const isG1Badge = /g1 pro/i.test(badgeLabel || "");

    const badgeClasses = isWeeklyBadge
      ? "border-violet-500/30 bg-violet-500/12 text-violet-600 dark:text-violet-300"
      : isG1Badge
        ? "border-purple-500/35 bg-purple-500/15 text-purple-600 dark:text-purple-300"
        : "border-sky-500/30 bg-sky-500/12 text-sky-600 dark:text-sky-300";

    const usageTooltip = isUnlimited
      ? `${quota.used.toLocaleString()} used · Unlimited`
      : isCreditBalance
        ? `Credit balance: ${quota.total.toFixed(2)} ${quota.currency || ""}`
        : `${quota.used.toLocaleString()} / ${quota.total > 0 ? quota.total.toLocaleString() : "∞"}${
            resetDisplay ? ` • Reset: ${resetDisplay}` : ""
          }`;

    return (
      <div
        key={`${quota.name}-${quota.index}`}
        className="group/cell flex flex-col justify-center gap-1 min-w-0"
        title={usageTooltip}
      >
        <div className="flex items-center justify-between gap-1.5 min-w-0 leading-none">
          <div className="flex items-center gap-1 min-w-0">
            {showTitle && (
              <>
                <span className={`size-1.5 rounded-full shrink-0 ${colors.dot}`} />
                <span
                  className="text-[11px] font-semibold text-text-primary truncate"
                  title={quota.cleanTitle || quota.name}
                >
                  {quota.cleanTitle || quota.name}
                </span>
              </>
            )}
            {badgeLabel && (
              <span
                className={`inline-flex items-center rounded border px-1 py-0.5 text-[9px] font-bold leading-none tracking-tight shrink-0 ${badgeClasses}`}
              >
                {badgeLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {countdown !== "-" && (
              <span className="text-[10px] text-text-muted tabular-nums">
                {countdown}
              </span>
            )}
            <span
              className={`text-[11px] font-bold tabular-nums ${
                isUnlimited
                  ? "text-emerald-600 dark:text-emerald-400"
                  : isCreditBalance
                    ? "text-sky-600 dark:text-sky-400"
                    : colors.text
              }`}
            >
              {isUnlimited ? "∞" : isCreditBalance ? `${quota.total.toFixed(1)}` : `${quota.remaining}%`}
            </span>
            {hasHideAction && (
              <button
                type="button"
                onClick={() => onHideQuota(quota)}
                className="inline-flex size-4 shrink-0 items-center justify-center rounded text-text-muted/50 opacity-0 transition-opacity hover:text-text-primary group-hover/cell:opacity-100"
                title={`Ẩn ${quota.name}`}
                aria-label={`Hide quota ${quota.name}`}
              >
                <span className="material-symbols-outlined text-[12px]">visibility_off</span>
              </button>
            )}
          </div>
        </div>

        {!isUnlimited && !isCreditBalance && (
          <div className="liquid-glass-tube h-[5px] w-full">
            <div
              className={`liquid-glass-fill h-full transition-all duration-500 ${colors.bg}`}
              style={{ width: `${Math.min(Math.max(quota.remaining, 0), 100)}%` }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-1.5">
      {showSortLabel && (
        <div className="flex justify-end px-0.5">
          <span className="rounded border border-black/10 bg-black/[0.02] px-1.5 py-0.5 text-[9px] text-text-muted dark:border-white/10 dark:bg-white/[0.03]">
            Sorted by account remaining
          </span>
        </div>
      )}

      {/* Paired Dual-Bar Rows: Single Flat Row [Model Name | 5h Bar | Weekly Bar] */}
      {pairedRows.map((pair) => {
        const minRemaining = Math.min(pair.daily.remaining ?? 100, pair.weekly.remaining ?? 100);
        const familyColors = getColorClasses(minRemaining);
        return (
          <div
            key={pair.familyKey}
            className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2.5 rounded-lg border border-black/[0.05] bg-white/35 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.02]"
          >
            <div className="flex items-center gap-1.5 sm:w-[125px] shrink-0 min-w-0">
              <span className={`size-1.5 rounded-full shrink-0 ${familyColors.dot}`} />
              <span className="text-[11px] font-bold text-text-primary truncate" title={pair.title}>
                {pair.title}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 flex-1 min-w-0">
              {renderInlineCell(pair.daily, "5h", false)}
              {renderInlineCell(pair.weekly, "Tuần", false)}
            </div>
          </div>
        );
      })}

      {/* Standalone / Single-Cycle Quotas: High-Density Row layout aligned with paired rows */}
      {singleRows.length > 0 && (
        <div className="space-y-1.5">
          {singleRows.map((quota) => {
            const colors = getColorClasses(quota.colorPercentage ?? quota.remaining);
            const title = quota.cleanTitle || quota.name;
            return (
              <div
                key={`${quota.name}-${quota.index}`}
                className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2.5 rounded-lg border border-black/[0.05] bg-white/35 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.02]"
              >
                <div className="flex items-center gap-1.5 sm:w-[125px] shrink-0 min-w-0">
                  <span className={`size-1.5 rounded-full shrink-0 ${colors.dot}`} />
                  <span className="text-[11px] font-bold text-text-primary truncate" title={title}>
                    {title}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  {renderInlineCell(quota, quota.cycleBadge || "Tuần", false)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-md border border-black/10 bg-black/[0.02] px-2 py-1 text-[10px] text-text-muted dark:border-white/10 dark:bg-white/[0.03]">
          <span>
            {pageStart}-{pageEnd} / {sortedQuotas.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
              disabled={page === 1}
              className="rounded border border-black/10 px-1.5 py-0.5 text-[10px] text-text-primary hover:bg-black/5 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setPage((currentPage) => Math.min(totalPages, currentPage + 1))}
              disabled={page === totalPages}
              className="rounded border border-black/10 px-1.5 py-0.5 text-[10px] text-text-primary hover:bg-black/5 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
