"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";
import { extractAntigravityQuotaTelemetry } from "./antigravityQuotaHelpers";

/**
 * Unified Soft Toggle Switch (Obsidian Mist Glass).
 * Shared styling across Antigravity Fleet Hangar, MITM, and Token Saver.
 */
export function SoftToggle({
  checked = false,
  onChange,
  ariaLabel,
  title,
  disabled = false,
  className,
}) {
  const handleClick = () => {
    if (!disabled && onChange) {
      playHudSound("toggle");
      onChange(!checked);
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || title || "Chuyển đổi"}
      title={title}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border p-[2px] transition-colors duration-200 ease-out cursor-pointer",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/40",
        checked
          ? "border-sky-300/35 bg-sky-400/20"
          : "border-white/[0.10] bg-white/[0.05] hover:border-white/[0.18]",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block size-3 rounded-full transition-transform duration-200 ease-out",
          checked ? "translate-x-3.5 bg-sky-100" : "translate-x-0 bg-slate-400"
        )}
      />
    </button>
  );
}

SoftToggle.propTypes = {
  checked: PropTypes.bool,
  onChange: PropTypes.func,
  ariaLabel: PropTypes.string,
  title: PropTypes.string,
  disabled: PropTypes.bool,
  className: PropTypes.string,
};

/**
 * Backwards-compatible helper extracting 5h session & weekly summary windows.
 * @param {object|null} quotaEntry
 */
export function getFuelCellTelemetry(quotaEntry) {
  const full = extractAntigravityQuotaTelemetry(null, quotaEntry);
  return {
    session: full.session,
    weekly: full.weekly,
  };
}

/**
 * 8-cell Thermal Fuel-Cell micro-bar (Calm Frosted Obsidian Mist palette).
 * Sage >= 50%, Warm Sand 20-49%, Dusty Coral < 20%, Quiet Glass loading/unknown.
 */
export function ThermalFuelCellBar({
  label,
  percentage,
  resetLabel,
  isLoading = false,
  hideLabel = false,
  stacked = false,
}) {
  const TOTAL_CELLS = 8;
  const hasPct = typeof percentage === "number" && !Number.isNaN(percentage);
  const clamped = hasPct ? Math.max(0, Math.min(100, percentage)) : 0;
  const activeCells = hasPct ? Math.round((clamped / 100) * TOTAL_CELLS) : 0;

  const getCellColor = (pct) => {
    if (pct >= 50) return "bg-emerald-300/80 shadow-[0_0_8px_rgba(168,85,247,0.45)]";
    if (pct >= 20) return "bg-amber-300/80 shadow-[0_0_8px_rgba(251,191,36,0.45)]";
    return "bg-rose-300/85 shadow-[0_0_8px_rgba(251,113,133,0.45)]";
  };

  const getTextTone = (pct) => {
    if (!hasPct) return "text-slate-400/75";
    if (pct >= 50) return "text-emerald-200/90";
    if (pct >= 20) return "text-amber-200/90";
    return "text-rose-200/90";
  };

  return (
    <div
      className={cn(
        "text-xs",
        stacked ? "flex flex-col items-start gap-1" : "flex items-center gap-2"
      )}
    >
      {!hideLabel && (
        <span className="w-8 shrink-0 font-mono text-[10.5px] font-medium uppercase tracking-wider text-slate-300/80">
          {label}
        </span>
      )}
      <div
        className="inline-flex w-fit items-center gap-[2px] rounded border border-white/[0.08] bg-white/[0.045] px-1 py-0.5"
        role="meter"
        aria-label={`${label} Fuel-Cell`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hasPct ? clamped : undefined}
      >
        {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
          const isActive = idx < activeCells;
          return (
            <span
              key={idx}
              className={cn(
                "h-2.5 w-1 rounded-[1.5px] transition-colors duration-300",
                isLoading && !hasPct
                  ? "animate-pulse bg-sky-400/20"
                  : isActive
                    ? getCellColor(clamped)
                    : "bg-white/[0.045] border border-white/[0.08]"
              )}
            />
          );
        })}
      </div>
      <div
        className={cn(
          "flex items-center gap-1 whitespace-nowrap font-mono tabular-nums shrink-0",
          stacked ? "text-[10px] leading-none" : "text-[11px]"
        )}
      >
        <span className={cn("font-medium", getTextTone(clamped))}>
          {hasPct ? `${clamped}%` : isLoading ? "..." : "--%"}
        </span>
        {resetLabel && (
          <span className="text-[10px] text-slate-400/75" title={`Reset sau ${resetLabel}`}>
            · {resetLabel}
          </span>
        )}
      </div>
    </div>
  );
}

ThermalFuelCellBar.propTypes = {
  label: PropTypes.string.isRequired,
  percentage: PropTypes.number,
  resetLabel: PropTypes.string,
  isLoading: PropTypes.bool,
  hideLabel: PropTypes.bool,
  stacked: PropTypes.bool,
};

/**
 * High-performance memo comparator for Antigravity Account Cards.
 * Isolates re-renders so clicking 1 checkbox or toggle only re-renders that exact card,
 * keeping the remaining 26 cards untouched and maintaining locked 60/120fps touchpad scrolling.
 */
export function areCardPropsEqual(prev, next) {
  if (prev.mode !== next.mode) return false;
  if (prev.rowIndex !== next.rowIndex) return false;
  if (prev.isFirst !== next.isFirst) return false;
  if (prev.isLast !== next.isLast) return false;
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.isQuotaLoading !== next.isQuotaLoading) return false;

  // Quota entry data comparison
  if (prev.quotaEntry !== next.quotaEntry) {
    if (!prev.quotaEntry || !next.quotaEntry) return false;
    if (prev.quotaEntry.plan !== next.quotaEntry.plan) return false;
    if (prev.quotaEntry.message !== next.quotaEntry.message) return false;
    const pQuotas = prev.quotaEntry.quotas;
    const nQuotas = next.quotaEntry.quotas;
    if (Array.isArray(pQuotas) && Array.isArray(nQuotas)) {
      if (pQuotas.length !== nQuotas.length) return false;
      for (let i = 0; i < pQuotas.length; i += 1) {
        if (
          pQuotas[i]?.modelKey !== nQuotas[i]?.modelKey ||
          pQuotas[i]?.remainingPercentage !== nQuotas[i]?.remainingPercentage ||
          pQuotas[i]?.resetAt !== nQuotas[i]?.resetAt
        ) {
          return false;
        }
      }
    } else if (pQuotas !== nQuotas) {
      return false;
    }
  }

  // Testing & One-by-One state
  if (prev.oneByOneStatus !== next.oneByOneStatus) {
    if (
      prev.oneByOneStatus?.state !== next.oneByOneStatus?.state ||
      prev.oneByOneStatus?.error !== next.oneByOneStatus?.error
    ) {
      return false;
    }
  }

  // Auto-Ping prop comparison
  if (prev.autoPing !== next.autoPing) {
    if (
      prev.autoPing?.isActive !== next.autoPing?.isActive ||
      prev.autoPing?.reactiveOn !== next.autoPing?.reactiveOn ||
      prev.autoPing?.scheduleOn !== next.autoPing?.scheduleOn ||
      prev.autoPing?.scheduleSummary !== next.autoPing?.scheduleSummary
    ) {
      return false;
    }
  }

  // Proxy pool list reference check
  if (prev.proxyPools !== next.proxyPools) {
    if (prev.proxyPools?.length !== next.proxyPools?.length) return false;
    const pPoolId = prev.connection?.providerSpecificData?.proxyPoolId;
    const nPoolId = next.connection?.providerSpecificData?.proxyPoolId;
    if (pPoolId && pPoolId === nPoolId) {
      const pPool = prev.proxyPools?.find((p) => p.id === pPoolId);
      const nPool = next.proxyPools?.find((p) => p.id === nPoolId);
      if (pPool?.usedBytes !== nPool?.usedBytes || pPool?.quotaLimitBytes !== nPool?.quotaLimitBytes) {
        return false;
      }
    }
  }

  // Active client matching (2.0 / IDE / CLI)
  const prevActiveClients = prev.activeClients;
  const nextActiveClients = next.activeClients;
  if (prevActiveClients !== nextActiveClients) {
    const connId = prev.connection.id;
    const email = (prev.connection.email || prev.connection.name || "").toLowerCase().trim();
    const wasClassic =
      prevActiveClients?.classicConnectionId === connId ||
      Boolean(email && prevActiveClients?.classicEmail?.toLowerCase().trim() === email);
    const isClassic =
      nextActiveClients?.classicConnectionId === connId ||
      Boolean(email && nextActiveClients?.classicEmail?.toLowerCase().trim() === email);
    if (wasClassic !== isClassic) return false;

    const wasIde =
      prevActiveClients?.ideConnectionId === connId ||
      Boolean(email && prevActiveClients?.ideEmail?.toLowerCase().trim() === email);
    const isIde =
      nextActiveClients?.ideConnectionId === connId ||
      Boolean(email && nextActiveClients?.ideEmail?.toLowerCase().trim() === email);
    if (wasIde !== isIde) return false;

    const wasCli =
      prevActiveClients?.agyConnectionId === connId ||
      Boolean(email && prevActiveClients?.agyEmail?.toLowerCase().trim() === email);
    const isCli =
      nextActiveClients?.agyConnectionId === connId ||
      Boolean(email && nextActiveClients?.agyEmail?.toLowerCase().trim() === email);
    if (wasCli !== isCli) return false;
  }

  // Clock nowMs: only trigger re-render if minute bucket changed
  if (prev.nowMs !== next.nowMs) {
    const prevMinute = Math.floor(prev.nowMs / 60000);
    const nextMinute = Math.floor(next.nowMs / 60000);
    if (prevMinute !== nextMinute) return false;
  }

  // Connection data comparison
  const pConn = prev.connection;
  const nConn = next.connection;
  if (pConn !== nConn) {
    if (pConn.id !== nConn.id) return false;
    if (pConn.isActive !== nConn.isActive) return false;
    if (pConn.priority !== nConn.priority) return false;
    if (pConn.testStatus !== nConn.testStatus) return false;
    if (pConn.lastError !== nConn.lastError) return false;
    if (pConn.subscriptionTier !== nConn.subscriptionTier) return false;
    if (pConn.validationBlocked !== nConn.validationBlocked) return false;
    if (pConn.validationReason !== nConn.validationReason) return false;
    if (pConn.validationUrl !== nConn.validationUrl) return false;
    if (pConn.name !== nConn.name) return false;
    if (pConn.email !== nConn.email) return false;
    if (pConn.displayName !== nConn.displayName) return false;

    const pData = pConn.providerSpecificData;
    const nData = nConn.providerSpecificData;
    if (pData !== nData) {
      if (pData?.proxyPoolId !== nData?.proxyPoolId) return false;
      if (pData?.connectionProxyEnabled !== nData?.connectionProxyEnabled) return false;
      if (pData?.connectionProxyUrl !== nData?.connectionProxyUrl) return false;
      if (pData?.validationBlocked !== nData?.validationBlocked) return false;
      if (pData?.isValidationBlocked !== nData?.isValidationBlocked) return false;
      if (pData?.quotas !== nData?.quotas) return false;
      if (pData?.rawQuotas !== nData?.rawQuotas) return false;
      if (pData?.subscriptionInfo !== nData?.subscriptionInfo) return false;
    }

    const pKeys = Object.keys(pConn).filter((k) => k.startsWith("modelLock_"));
    const nKeys = Object.keys(nConn).filter((k) => k.startsWith("modelLock_"));
    if (pKeys.length !== nKeys.length) return false;
    for (const k of pKeys) {
      if (pConn[k] !== nConn[k]) return false;
    }
  }

  return true;
}
