"use client";

import ProviderIcon from "@/shared/components/ProviderIcon";
import Toggle from "@/shared/components/Toggle";
import Tooltip from "@/shared/components/Tooltip";
import { getScheduleSlotLabels } from "@/shared/services/quotaPingSchedule";
import { cn } from "@/shared/utils/cn";
import {
  AUTO_PING_SETTINGS_KEYS,
  formatClaudeResetClears,
  formatCreditDate,
  getAntigravityEffectiveTier,
  getAntigravityTierBadgeClass,
  getCodexResetCreditCount,
  getConnectionLabel,
  getConnectionSecondaryLabel,
  getTierBadgeLabel,
  kiroMethodLabel,
  kiroRegion,
  providerLabel,
} from "../utils";

function KiroConnectionBadges({ conn, isInactive, copied, onCopy }) {
  const statusClass = isInactive
    ? "bg-surface-2 text-text-muted"
    : conn.testStatus === "active" || conn.testStatus === "success"
      ? "bg-green-500/10 text-green-600 dark:text-green-400"
      : conn.testStatus === "error" ||
          conn.testStatus === "expired" ||
          conn.testStatus === "unavailable"
        ? "bg-red-500/10 text-red-600 dark:text-red-400"
        : "bg-surface-2 text-text-muted";

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className="rounded-full bg-brand-500/10 px-2 py-0.5 text-[10px] font-semibold text-brand-600 dark:text-brand-300">
        {kiroMethodLabel(conn)}
      </span>
      {kiroRegion(conn) && (
        <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
          {kiroRegion(conn)}
        </span>
      )}
      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}>
        {isInactive ? "disabled" : conn.testStatus || "unknown"}
      </span>
      {conn.providerSpecificData?.profileArn && (
        <button
          type="button"
          onClick={() => onCopy(conn.providerSpecificData.profileArn, conn.id)}
          title={conn.providerSpecificData.profileArn}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-border-subtle px-2 py-0.5 text-[10px] text-text-muted transition-colors hover:text-primary"
        >
          <span className="material-symbols-outlined text-[12px]">
            {copied === conn.id ? "check" : "content_copy"}
          </span>
          <code className="truncate font-mono">
            {conn.providerSpecificData.profileArn}
          </code>
        </button>
      )}
    </div>
  );
}

function AutoPingActionButton({ conn, autoPingConfigs, onOpenSchedule }) {
  const cfg = autoPingConfigs[conn.provider] || {};
  const isReactive = cfg.connections?.[conn.id] === true;
  const schedule = cfg.schedules?.[conn.id];
  const isSchedule = schedule?.enabled === true;
  const isActive = isReactive || isSchedule;

  const activeModes = [];
  if (isReactive) activeModes.push("On reset");
  if (isSchedule) {
    const summary = getScheduleSlotLabels(schedule).join(" / ");
    activeModes.push(`Scheduled (${summary || "active"})`);
  }

  const tooltipText =
    activeModes.length > 0
      ? `Auto-ping active: ${activeModes.join(" + ")}. Click to configure.`
      : conn.provider === "codex"
        ? "Auto-starts the next 5h Codex window after reset or on schedule. Click to configure."
        : "Auto-starts a new window on quota reset or fixed schedule. Click to configure.";

  return (
    <Tooltip text={tooltipText}>
      <button
        type="button"
        onClick={() => onOpenSchedule(conn)}
        aria-label="Configure auto-ping"
        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${isActive ? "text-primary" : "text-text-muted"}`}
      >
        <span className="material-symbols-outlined text-[18px]">bolt</span>
      </button>
    </Tooltip>
  );
}

export default function ProviderLimitHeader({
  conn,
  quota,
  isLoading,
  isInactive,
  isDeleting,
  isResettingLimit,
  rowBusy,
  autoPingConfigs,
  copied,
  onCopy,
  onOpenResetConfirm,
  onViewResetCredits,
  onOpenSchedule,
  onRefresh,
  onEdit,
  onDelete,
  onToggleActive,
}) {
  const isCodex = conn.provider === "codex";
  const claudeReset = conn.provider === "claude" ? quota?.raw?.resetCredits : null;
  const resetLabel = isCodex ? "Codex reset credit" : "Claude limit reset";
  const resetCreditCount = getCodexResetCreditCount(quota);
  const primaryLabel = getConnectionLabel(conn);
  const secondaryLabel = getConnectionSecondaryLabel(conn);

  const effectiveTier =
    conn.provider === "antigravity" ? getAntigravityEffectiveTier(conn, quota) : null;

  return (
    <div className="px-2.5 py-1.5 border-b border-black/[0.06] dark:border-white/[0.08] bg-white/30 dark:bg-white/[0.02]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="size-6 shrink-0 rounded-md bg-white/60 dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center overflow-hidden">
            <ProviderIcon
              src={`/providers/${conn.provider}.png`}
              alt={conn.provider}
              size={20}
              className="object-contain"
              fallbackText={conn.provider?.slice(0, 2).toUpperCase() || "PR"}
            />
          </div>
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
            <h3
              className="text-xs font-bold text-text-primary truncate"
              title={primaryLabel || providerLabel(conn.provider)}
            >
              {primaryLabel || providerLabel(conn.provider)}
            </h3>
            {primaryLabel && (
              <span className="text-[10px] text-text-muted/75 hidden 2xl:inline shrink-0">
                ({providerLabel(conn.provider)})
              </span>
            )}
            {effectiveTier && (
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider leading-none border",
                  getAntigravityTierBadgeClass(effectiveTier),
                )}
              >
                {getTierBadgeLabel(effectiveTier)}
              </span>
            )}
            {conn.provider === "antigravity" && (conn.providerSpecificData?.validationBlocked || conn.providerSpecificData?.isValidationBlocked || conn.validationBlocked) && (
              <span
                className="shrink-0 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[8.5px] font-bold bg-red-500/15 text-red-500 border border-red-500/30"
                title={conn.providerSpecificData?.validationReason || conn.lastError || "Tài khoản cần hoàn thành xác minh danh tính với Google"}
              >
                <span className="material-symbols-outlined text-[10px]">lock</span>
                403 Bị cấm
              </span>
            )}
            {secondaryLabel ? (
              <span className="text-[10px] text-text-muted/70 truncate">
                • {secondaryLabel}
              </span>
            ) : null}
            {conn.provider === "kiro" && (
              <KiroConnectionBadges
                conn={conn}
                isInactive={isInactive}
                copied={copied}
                onCopy={onCopy}
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(isCodex || claudeReset) && (
            <>
              <Tooltip
                text={
                  resetCreditCount > 0
                    ? claudeReset
                      ? `Use your reset now (${resetCreditCount} left, use by ${formatCreditDate(claudeReset.expiresAt)}) · refills ${formatClaudeResetClears(claudeReset.clears)}`
                      : `Use one ${resetLabel}. Available: ${resetCreditCount}`
                    : `No ${resetLabel}s available`
                }
              >
                <button
                  type="button"
                  onClick={() => onOpenResetConfirm({ connection: conn, resetCreditCount })}
                  disabled={resetCreditCount <= 0 || isLoading || rowBusy}
                  aria-label={
                    resetCreditCount > 0
                      ? `Use one ${resetLabel}. ${resetCreditCount} available.`
                      : `No ${resetLabel}s available`
                  }
                  className={`flex h-8 min-w-10 items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-medium tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60 disabled:cursor-not-allowed disabled:opacity-60 ${
                    resetCreditCount > 0
                      ? "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10"
                      : "border-black/10 bg-black/[0.02] text-text-muted dark:border-white/10 dark:bg-white/[0.03]"
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[15px] ${isResettingLimit ? "animate-spin" : ""}`}
                  >
                    {isResettingLimit ? "progress_activity" : "restart_alt"}
                  </span>
                  <span>{resetCreditCount}</span>
                </button>
              </Tooltip>
              <Tooltip
                text={
                  isCodex
                    ? "View Codex reset credit expiry"
                    : "View Claude Code reset expiry"
                }
              >
                <button
                  type="button"
                  onClick={() => onViewResetCredits(conn, claudeReset)}
                  disabled={isLoading || rowBusy}
                  aria-label={
                    isCodex
                      ? "View Codex reset credit expiry"
                      : "View Claude Code reset expiry"
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 text-text-muted transition-colors hover:bg-black/5 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <span className="material-symbols-outlined text-[17px]">schedule</span>
                </button>
              </Tooltip>
            </>
          )}

          {AUTO_PING_SETTINGS_KEYS[conn.provider] && conn.authType === "oauth" && (
            <AutoPingActionButton
              conn={conn}
              autoPingConfigs={autoPingConfigs}
              onOpenSchedule={onOpenSchedule}
            />
          )}

          <Tooltip text="Refresh quota">
            <button
              type="button"
              onClick={() => onRefresh(conn.id, conn.provider)}
              disabled={isLoading || rowBusy}
              aria-label="Refresh quota"
              className="flex size-6.5 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <span
                className={`material-symbols-outlined text-[15px] text-text-muted ${isLoading ? "animate-spin" : ""}`}
              >
                refresh
              </span>
            </button>
          </Tooltip>

          <Tooltip text="Edit connection">
            <button
              type="button"
              onClick={() => onEdit(conn)}
              disabled={rowBusy}
              aria-label="Edit connection"
              className="flex size-6.5 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/5 text-text-muted hover:text-primary transition-colors disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[15px]">edit</span>
            </button>
          </Tooltip>

          <Tooltip text="Delete connection">
            <button
              type="button"
              onClick={() => onDelete(conn.id)}
              disabled={rowBusy}
              aria-label="Delete connection"
              className="flex size-6.5 items-center justify-center rounded-md hover:bg-red-500/10 text-red-500 transition-colors disabled:opacity-50"
            >
              <span
                className={`material-symbols-outlined text-[15px] ${isDeleting ? "animate-pulse" : ""}`}
              >
                delete
              </span>
            </button>
          </Tooltip>

          <div
            className="inline-flex items-center pl-0.5"
            title={(conn.isActive ?? true) ? "Disable connection" : "Enable connection"}
          >
            <Toggle
              size="sm"
              checked={conn.isActive ?? true}
              disabled={rowBusy}
              onChange={(nextActive) => onToggleActive(conn.id, nextActive)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
