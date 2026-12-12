"use client";

import { useState, useEffect, useRef, memo } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { Tooltip, Modal, Button } from "@/shared/components";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";
import { getAntigravityEffectiveTier, getTierBadgeLabel } from "@/shared/utils/antigravityTier";
import CooldownTimer from "../CooldownTimer";
import {
  extractAntigravityQuotaTelemetry,
  formatResetCountdown,
  getTierFoilStyle,
} from "./antigravityQuotaHelpers";
import {
  FamilyQuotaStack,
  QuotaEmptyState,
} from "./AntigravityQuotaGauges";

export { formatResetCountdown };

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
 * AntigravityAccountCard dual renderer:
 * - mode="vault": calm Obsidian Prism Glass hangar card
 * - mode="tactical": serene high-density table row for rapid fleet management
 */
function AntigravityAccountCard({
  connection,
  rowIndex,
  isFirst,
  isLast,
  isSelected,
  onToggleSelect,
  proxyPools = [],
  activeClients = null,
  onActiveClientsChange = null,
  quotaEntry = null,
  isQuotaLoading = false,
  oneByOneStatus = null,
  autoPing = null,
  nowMs = 0,
  onMoveUp,
  onMoveDown,
  onToggleActive,
  onToggleHidden,
  onUpdateProxy,
  onEdit,
  onDelete,
  onRefresh = null,
  mode = "vault",
}) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);
  const proxyBtnRef = useRef(null);
  const proxyDropdownRef = useRef(null);

  const [switchingTarget, setSwitchingTarget] = useState(null);
  const [warmingUp, setWarmingUp] = useState(false);
  const [actionToast, setActionToast] = useState(null);

  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [copiedFixCmd, setCopiedFixCmd] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showRawReason, setShowRawReason] = useState(false);
  const [showQuickFix, setShowQuickFix] = useState(false);

  const [isCooldown, setIsCooldown] = useState(false);

  useEffect(() => {
    if (!actionToast) return undefined;
    const timer = setTimeout(() => setActionToast(null), 3500);
    return () => clearTimeout(timer);
  }, [actionToast]);

  // Model lock cooldown calculation (useEffect checks Date.now() and only starts 1s timer when active)
  const modelLockUntil =
    Object.entries(connection)
      .filter(([k]) => k.startsWith("modelLock_"))
      .map(([, v]) => v)
      .filter(Boolean)
      .sort()[0] || null;

  useEffect(() => {
    let interval = null;
    const checkCooldown = () => {
      const until =
        Object.entries(connection)
          .filter(([k]) => k.startsWith("modelLock_"))
          .map(([, v]) => v)
          .filter((v) => v && new Date(v).getTime() > Date.now())
          .sort()[0] || null;
      const active = Boolean(until);
      setIsCooldown(active);
      if (!active && interval) {
        clearInterval(interval);
        interval = null;
      }
      return active;
    };

    const raf = window.requestAnimationFrame(() => {
      if (checkCooldown() && !interval) {
        interval = setInterval(checkCooldown, 1000);
      }
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (interval) clearInterval(interval);
    };
  }, [modelLockUntil, connection]);

  // Proxy state derivation
  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy =
    connection.providerSpecificData?.connectionProxyEnabled === true &&
    Boolean(connection.providerSpecificData?.connectionProxyUrl);
  const hasAnyProxy = Boolean(boundProxyPoolId || hasLegacyProxy);
  const proxyQuotaInfo = boundProxyPool?.sharedQuota || (boundProxyPool?.quotaLimitBytes
    ? {
        usedBytes: boundProxyPool.usedBytes || 0,
        quotaLimitBytes: boundProxyPool.quotaLimitBytes,
        remainingBytes: boundProxyPool.remainingBytes,
        remainingPct: boundProxyPool.remainingPct,
      }
    : null);
  const proxyQuotaSuffix = proxyQuotaInfo?.quotaLimitBytes
    ? ` · Còn ${(proxyQuotaInfo.remainingBytes / 1_000_000).toFixed(1)} MB (${proxyQuotaInfo.remainingPct}%)`
    : boundProxyPool?.usedBytes > 0
      ? ` · Đã dùng ${(boundProxyPool.usedBytes / 1_000_000).toFixed(2)} MB`
      : "";
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}${proxyQuotaSuffix}`
    : boundProxyPoolId
      ? `Pool: ${boundProxyPoolId} (tạm tắt)`
      : hasLegacyProxy
        ? `Legacy: ${connection.providerSpecificData?.connectionProxyUrl}`
        : "Trực tiếp";

  let proxyToneClass = "border-white/[0.08] bg-white/[0.03] text-slate-300";
  if (boundProxyPool?.isActive === true) {
    proxyToneClass = "border-emerald-300/20 bg-emerald-400/[0.07] text-emerald-200/85";
  } else if (boundProxyPoolId || hasLegacyProxy) {
    proxyToneClass = "border-rose-300/25 bg-rose-400/10 text-rose-200/85";
  }

  const autoPingTooltip = (() => {
    if (!autoPing) return "";
    const activeModes = [];
    if (autoPing.reactiveOn) activeModes.push("Khi reset");
    if (autoPing.scheduleOn) activeModes.push(`Theo lịch (${autoPing.scheduleSummary || "đang bật"})`);
    if (activeModes.length > 0) {
      return `Auto-Ping đang bật: ${activeModes.join(" + ")}. Bấm để cấu hình.`;
    }
    return "Tự động mở cửa sổ Quota 5h khi reset hoặc theo lịch cố định. Bấm để cấu hình.";
  })();

  // Active client matching (2.0 / IDE / CLI)
  const matchActiveClient = (connId, email) => {
    if (connId) return connId === connection.id;
    if (!email) return false;
    const targetEmail = email.toLowerCase().trim();
    const connEmail = (connection.email || connection.name || "").toLowerCase().trim();
    return Boolean(connEmail && connEmail === targetEmail);
  };

  const isActive20 = matchActiveClient(activeClients?.classicConnectionId, activeClients?.classicEmail);
  const isActiveIde = matchActiveClient(activeClients?.ideConnectionId, activeClients?.ideEmail);
  const isActiveCli = matchActiveClient(activeClients?.agyConnectionId, activeClients?.agyEmail);

  // 403 Validation blocked state
  const isValidationBlocked = Boolean(
    connection.validationBlocked ||
      connection.providerSpecificData?.validationBlocked ||
      connection.providerSpecificData?.isValidationBlocked
  );
  const validationReason =
    connection.validationReason ||
    connection.providerSpecificData?.validationReason ||
    "Tài khoản cần hoàn thành bước xác minh danh tính hoặc bị hạn chế bởi Google Cloud.";
  const validationUrl =
    connection.validationUrl ||
    connection.providerSpecificData?.validationUrl ||
    connection.providerSpecificData?.appealUrl ||
    null;

  // Tier info & calm foil styling
  const effectiveTier = getAntigravityEffectiveTier(connection, quotaEntry);
  const tier = getTierBadgeLabel(effectiveTier);
  const foilStyle = getTierFoilStyle(effectiveTier);

  // Calm inline status computation
  const effectiveStatus =
    connection.testStatus === "unavailable" && !isCooldown ? "active" : connection.testStatus;
  const statusDisplayLabel = isValidationBlocked
    ? "Xác minh 403"
    : connection.isActive === false
      ? "Đang tắt"
      : isCooldown
        ? "Cooldown"
        : effectiveStatus === "error"
          ? "Lỗi"
          : "Hoạt động";

  const statusTone =
    connection.isActive === false
      ? { dot: "bg-slate-500/70", text: "text-slate-400/80" }
      : isCooldown
        ? { dot: "bg-amber-300/75", text: "text-amber-200/80" }
        : effectiveStatus === "error"
          ? { dot: "bg-rose-300/75", text: "text-rose-200/85" }
          : { dot: "bg-emerald-300/75", text: "text-emerald-200/80" };

  // Telemetry: separate Gemini & Claude 5h/weekly windows + available model chips
  const telemetry = extractAntigravityQuotaTelemetry(connection, quotaEntry, nowMs);

  // Display names
  const displayName =
    connection.name?.trim() ||
    connection.email?.trim() ||
    connection.displayName?.trim() ||
    "Tài khoản Antigravity";
  const secondaryDisplayName =
    connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()
      ? connection.email.trim()
      : null;

  // Handlers
  const handleSwitch = async (target) => {
    if (switchingTarget) return;
    setSwitchingTarget(target);
    setActionToast(null);
    try {
      const res = await fetch("/api/oauth/antigravity/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: connection.id, target }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionToast({ type: "error", text: data?.error || `Chuyển sang ${target} thất bại` });
      } else {
        if (data.activeClients && typeof onActiveClientsChange === "function") {
          onActiveClientsChange(data.activeClients);
        }
        let msg;
        if (target === "2.0" || target === "classic") {
          msg = data.hotSwitched
            ? "Đã chuyển Antigravity 2.0 (Hot reload)!"
            : data.restarted
              ? "Đã chuyển Antigravity 2.0 & khởi động lại!"
              : "Đã nạp vào Antigravity 2.0 (Keyring)!";
        } else if (target === "ide") {
          msg = data.restarted
            ? "Đã chuyển Antigravity IDE & khởi động lại!"
            : "Đã nạp vào Antigravity IDE (state.vscdb)!";
        } else {
          msg = "Đã chuyển Antigravity CLI (agy)!";
        }
        setActionToast({ type: "success", text: msg });
        if (typeof onRefresh === "function") onRefresh();
      }
    } catch (err) {
      setActionToast({ type: "error", text: err.message || "Lỗi khi chuyển tài khoản" });
    } finally {
      setSwitchingTarget(null);
    }
  };

  const handleWarmup = async () => {
    if (warmingUp) return;
    setWarmingUp(true);
    setActionToast(null);
    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: connection.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || data.result?.ok === false) {
        const errMsg = data?.error || data?.result?.error || "Làm nóng tài khoản thất bại";
        setActionToast({ type: "error", text: errMsg });
      } else {
        setActionToast({ type: "success", text: "Warmup thành công! Quota tuần đã kích hoạt." });
      }
      if (typeof onRefresh === "function") onRefresh();
    } catch (err) {
      setActionToast({ type: "error", text: err.message || "Lỗi mạng khi gọi Warmup" });
    } finally {
      setWarmingUp(false);
    }
  };

  const toggleProxyDropdown = () => {
    if (showProxyDropdown) {
      setShowProxyDropdown(false);
      return;
    }
    const rect = proxyBtnRef.current?.getBoundingClientRect();
    if (!rect) {
      setShowProxyDropdown(true);
      return;
    }
    const estimatedHeight = ((proxyPools?.length || 0) + 1) * 34 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setProxyDropdownStyle({
      position: "fixed",
      right: window.innerWidth - rect.right,
      ...(flipUp
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 4, maxHeight: Math.max(spaceBelow - 8, 120) }),
    });
    setShowProxyDropdown(true);
  };

  useEffect(() => {
    if (!showProxyDropdown) return undefined;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      ) {
        return;
      }
      setShowProxyDropdown(false);
    };
    const close = () => setShowProxyDropdown(false);
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [showProxyDropdown]);

  const handleSelectProxy = async (poolId) => {
    setUpdatingProxy(true);
    try {
      await onUpdateProxy(poolId === "__none__" ? null : poolId);
    } finally {
      setUpdatingProxy(false);
      setShowProxyDropdown(false);
    }
  };

  const handleCopyFixCmd = async () => {
    try {
      await navigator.clipboard.writeText("gcloud auth login --update-adc");
      setCopiedFixCmd(true);
      setTimeout(() => setCopiedFixCmd(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleCopyLink = async () => {
    if (!validationUrl) return;
    try {
      await navigator.clipboard.writeText(validationUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore
    }
  };

  const oneByOneBadge = (() => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") {
      return (
        <span className="inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
          đang chờ
        </span>
      );
    }
    if (oneByOneStatus.state === "testing") {
      return (
        <span className="inline-flex items-center rounded-md border border-sky-300/25 bg-sky-400/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-200/90">
          đang test
        </span>
      );
    }
    if (oneByOneStatus.state === "success") {
      return (
        <span className="inline-flex items-center rounded-md border border-emerald-300/20 bg-emerald-400/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-emerald-200/90">
          thành công
        </span>
      );
    }
    if (oneByOneStatus.state === "failed") {
      return (
        <span className="inline-flex items-center rounded-md border border-rose-300/25 bg-rose-400/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-200/90">
          {oneByOneStatus.error ? `lỗi: ${oneByOneStatus.error}` : "thất bại"}
        </span>
      );
    }
    return null;
  })();

  const proxyPortal =
    showProxyDropdown &&
    createPortal(
      <div
        ref={proxyDropdownRef}
        style={proxyDropdownStyle}
        className="z-50 min-w-[172px] max-w-[78vw] overflow-y-auto rounded-xl border border-white/[0.12] bg-[rgba(12,15,23,0.82)] py-1 shadow-[0_12px_36px_rgba(0,0,0,0.6)] backdrop-blur-xl"
      >
        <button
          type="button"
          onClick={() => handleSelectProxy("__none__")}
          className={cn(
            "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-white/[0.06] cursor-pointer",
            !boundProxyPoolId ? "font-medium text-sky-200" : "text-slate-300"
          )}
        >
          Không dùng Proxy
        </button>
        {proxyPools.map((pool) => (
          <button
            key={pool.id}
            type="button"
            onClick={() => handleSelectProxy(pool.id)}
            className={cn(
              "w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-white/[0.06] cursor-pointer",
              boundProxyPoolId === pool.id ? "font-medium text-sky-200" : "text-slate-300"
            )}
          >
            {pool.name}
          </button>
        ))}
      </div>,
      document.body
    );

  const blockedModal = showBlockedModal ? (
    <Modal
      isOpen={showBlockedModal}
      onClose={() => setShowBlockedModal(false)}
      title="Chi tiết lỗi xác minh (403)"
      size="md"
    >
      <div className="flex flex-col gap-3.5 text-xs">
        <div className="-mt-1 mb-1 flex justify-center">
          <div className="flex size-12 items-center justify-center rounded-full border border-rose-300/25 bg-rose-400/10 text-rose-200">
            <span className="material-symbols-outlined text-[26px]">lock</span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Tài khoản
          </label>
          <div className="rounded-lg border border-white/[0.10] bg-white/[0.045] px-3 py-2 font-mono text-xs text-slate-100">
            {displayName}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Trạng thái lỗi
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-200/90">
              <span className="material-symbols-outlined text-[13px]">block</span>
              Proxy bị vô hiệu hóa
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/25 bg-rose-400/10 px-2.5 py-1 text-[11px] font-medium text-rose-200">
              <span className="material-symbols-outlined text-[13px]">warning</span>
              Cần xác minh tài khoản
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Chi tiết lý do
            </label>
            <button
              type="button"
              onClick={() => setShowRawReason(!showRawReason)}
              className="flex cursor-pointer items-center gap-1 text-[11px] text-sky-200/90 hover:underline"
            >
              <span className="material-symbols-outlined text-[12px]">description</span>
              {showRawReason ? "Thu gọn" : "Xem chi tiết"}
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-rose-300/25 bg-[rgba(12,15,23,0.82)] p-3 font-mono text-xs text-rose-200/90">
            {showRawReason
              ? connection.lastError || validationReason
              : "Vui lòng xác minh tài khoản để tiếp tục."}
          </div>
        </div>

        {validationUrl && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={validationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300/30 bg-sky-400/14 px-3.5 py-2 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/22"
            >
              <span className="material-symbols-outlined text-[14px]">open_in_new</span>
              <span>Mở trang xác minh</span>
            </a>
            <Button
              size="sm"
              variant="secondary"
              icon={copiedLink ? "check" : "content_copy"}
              onClick={handleCopyLink}
            >
              {copiedLink ? "Đã sao chép link" : "Chép link xác minh"}
            </Button>
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-white/[0.10] bg-white/[0.045]">
          <button
            type="button"
            onClick={() => setShowQuickFix(!showQuickFix)}
            className="flex w-full cursor-pointer items-center justify-between p-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.04]"
          >
            <span className="flex items-center gap-1.5 text-sky-200/90">
              <span className="material-symbols-outlined text-[14px]">terminal</span>
              <span>Sửa nhanh qua Terminal (Xử lý lỗi 403 nội bộ)</span>
            </span>
            <span className="material-symbols-outlined text-[16px] text-slate-400">
              {showQuickFix ? "expand_less" : "expand_more"}
            </span>
          </button>
          {showQuickFix && (
            <div className="flex flex-col gap-2 border-t border-white/[0.07] p-3 pt-2">
              <div className="flex items-center justify-between rounded border border-white/[0.10] bg-white/[0.045] p-2 font-mono text-[11px]">
                <code className="truncate text-sky-200/90">gcloud auth login --update-adc</code>
                <Button
                  size="xs"
                  variant="ghost"
                  icon={copiedFixCmd ? "check" : "content_copy"}
                  onClick={handleCopyFixCmd}
                >
                  {copiedFixCmd ? "Đã chép" : "Chép"}
                </Button>
              </div>
              <p className="text-[10px] text-slate-400">
                Lệnh trên sẽ mở trình duyệt để xác thực lại Google Cloud Application Default Credentials (ADC).
              </p>
            </div>
          )}
        </div>

        {connection.providerSpecificData?.lastVerificationDetectedAt && (
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <span className="material-symbols-outlined text-[13px]">schedule</span>
            <span>
              Thời gian phát hiện:{" "}
              {new Date(connection.providerSpecificData.lastVerificationDetectedAt).toLocaleString("vi-VN")}
            </span>
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowBlockedModal(false)}
            className="w-full cursor-pointer rounded-xl border border-sky-300/30 bg-sky-400/14 py-2 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/22"
          >
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  ) : null;

  const switchControls = (
    <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/[0.06] bg-white/[0.02] p-0.5">
      <Tooltip
        text={
          isActive20
            ? "Đang chạy trên Antigravity 2.0 (Bấm để nạp lại)"
            : "Chuyển sang Antigravity 2.0 (Keyring + Hot reload)"
        }
      >
        <button
          type="button"
          onClick={() => handleSwitch("2.0")}
          disabled={switchingTarget !== null}
          className={cn(
            "rounded border px-1 py-0.5 font-mono text-[9.5px] font-medium transition-colors cursor-pointer disabled:opacity-50",
            isActive20
              ? "border-sky-300/25 bg-sky-400/12 text-sky-200"
              : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
          )}
        >
          {switchingTarget === "2.0" || switchingTarget === "classic" ? "..." : "2.0"}
        </button>
      </Tooltip>
      <Tooltip
        text={
          isActiveIde
            ? "Đang chạy trên Antigravity IDE (Bấm để nạp lại)"
            : "Chuyển sang Antigravity IDE (state.vscdb + Keyring)"
        }
      >
        <button
          type="button"
          onClick={() => handleSwitch("ide")}
          disabled={switchingTarget !== null}
          className={cn(
            "rounded border px-1 py-0.5 font-mono text-[9.5px] font-medium transition-colors cursor-pointer disabled:opacity-50",
            isActiveIde
              ? "border-sky-300/25 bg-sky-400/12 text-sky-200"
              : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
          )}
        >
          {switchingTarget === "ide" ? "..." : "IDE"}
        </button>
      </Tooltip>
      <Tooltip
        text={
          isActiveCli
            ? "Đang chạy trên Antigravity CLI (Bấm để nạp lại)"
            : "Chuyển sang Antigravity CLI (Keyring session)"
        }
      >
        <button
          type="button"
          onClick={() => handleSwitch("agy")}
          disabled={switchingTarget !== null}
          className={cn(
            "rounded border px-1 py-0.5 font-mono text-[9.5px] font-medium transition-colors cursor-pointer disabled:opacity-50",
            isActiveCli
              ? "border-sky-300/25 bg-sky-400/12 text-sky-200"
              : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
          )}
        >
          {switchingTarget === "agy" ? "..." : "CLI"}
        </button>
      </Tooltip>
    </div>
  );

  // Render Tactical Table Row
  if (mode === "tactical") {
    return (
      <tr
        className={cn(
          "group border-b border-white/[0.06] text-xs transition-colors even:bg-white/[0.045] odd:bg-white/[0.045] hover:bg-sky-500/[0.12]",
          connection.isActive === false && "opacity-55",
          isSelected && "bg-sky-500/[0.10] border-l-2 border-l-sky-400"
        )}
      >
        {/* Checkbox */}
        <td className="w-7 px-1 py-2 text-center">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            aria-label={`Chọn ${displayName}`}
            className="size-3.5 rounded border-white/20 accent-sky-300 focus:ring-sky-300/40"
          />
        </td>

        {/* Priority Rank */}
        <td className="w-8 px-1 py-2 font-mono tabular-nums text-slate-400">
          <div className="flex items-center gap-0.5">
            <span className="text-[11px] font-medium text-slate-200">#{connection.priority ?? rowIndex + 1}</span>
            <div className="flex flex-col">
              <button
                type="button"
                onClick={onMoveUp}
                disabled={isFirst}
                aria-label="Tăng ưu tiên"
                className={cn(
                  "leading-none transition-colors",
                  isFirst ? "cursor-not-allowed opacity-20" : "cursor-pointer text-slate-400/75 hover:text-slate-100"
                )}
              >
                <span className="material-symbols-outlined text-[12px]">keyboard_arrow_up</span>
              </button>
              <button
                type="button"
                onClick={onMoveDown}
                disabled={isLast}
                aria-label="Giảm ưu tiên"
                className={cn(
                  "leading-none transition-colors",
                  isLast ? "cursor-not-allowed opacity-20" : "cursor-pointer text-slate-400/75 hover:text-slate-100"
                )}
              >
                <span className="material-symbols-outlined text-[12px]">keyboard_arrow_down</span>
              </button>
            </div>
          </div>
        </td>

        {/* Account & Tier */}
        <td className="min-w-[150px] max-w-[172px] px-1.5 py-2.5 align-middle">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className={cn("h-5 w-[2px] shrink-0 rounded-full", foilStyle.strip)} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 max-w-[164px] items-center gap-1.5">
                <span className="truncate font-medium text-slate-100" title={displayName}>
                  {displayName}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-wide",
                    foilStyle.chip
                  )}
                >
                  {tier}
                </span>
              </div>
              {secondaryDisplayName && (
                <p className="truncate text-[10.5px] text-slate-400/80" title={secondaryDisplayName}>
                  {secondaryDisplayName}
                </p>
              )}
              {actionToast && (
                <p
                  className={cn(
                    "mt-0.5 truncate font-mono text-[10px] font-medium",
                    actionToast.type === "success" ? "text-emerald-200/85" : "text-rose-200/85"
                  )}
                >
                  {actionToast.text}
                </p>
              )}
            </div>
          </div>
        </td>

        {/* Status & Active IDE */}
        <td className="w-[82px] px-1 py-2.5 align-middle">
          <div className="flex flex-wrap items-center gap-1">
            {isValidationBlocked ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowBlockedModal(true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-300/25 bg-rose-400/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 transition-colors hover:bg-rose-400/18"
                  title="Bấm để xem lý do và giải pháp mở khóa 403"
                >
                  <span className="material-symbols-outlined text-[11px]">lock</span>
                  <span>403</span>
                </button>
                {connection.isActive === false && (
                  <span className="rounded border border-white/15 bg-white/[0.05] px-1 py-0.5 font-mono text-[9px] text-slate-400">
                    Tắt
                  </span>
                )}
              </>
            ) : (
              <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-medium", statusTone.text)}>
                <span className={cn("size-1.5 shrink-0 rounded-full", statusTone.dot)} aria-hidden="true" />
                <span className="whitespace-nowrap">{statusDisplayLabel}</span>
              </span>
            )}

            {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
            {oneByOneBadge}

            {isActive20 && (
              <span className="rounded border border-sky-300/25 bg-sky-400/10 px-1 py-0.5 font-mono text-[9px] font-medium leading-none text-sky-200/90">
                2.0
              </span>
            )}
            {isActiveIde && (
              <span className="rounded border border-indigo-300/25 bg-indigo-400/10 px-1 py-0.5 font-mono text-[9px] font-medium leading-none text-indigo-200/90">
                IDE
              </span>
            )}
            {isActiveCli && (
              <span className="rounded border border-emerald-300/25 bg-emerald-400/10 px-1 py-0.5 font-mono text-[9px] font-medium leading-none text-emerald-200/90">
                CLI
              </span>
            )}
          </div>
        </td>

        {/* Gemini & Claude Dual Family Quota Columns */}
        {!telemetry.hasAnyData ? (
          <td colSpan={2} className="px-1.5 py-2.5 align-middle">
            <QuotaEmptyState compact isLoading={isQuotaLoading} />
          </td>
        ) : (
          <>
            <td className="w-[138px] px-1.5 py-2.5 align-middle whitespace-nowrap">
              <FamilyQuotaStack
                family="gemini"
                session={telemetry.gemini.session}
                weekly={telemetry.gemini.weekly}
                nowMs={nowMs}
                isLoading={isQuotaLoading}
                compact
              />
            </td>
            <td className="w-[138px] px-1.5 py-2.5 align-middle whitespace-nowrap">
              <FamilyQuotaStack
                family="claude"
                session={telemetry.claude.session}
                weekly={telemetry.claude.weekly}
                nowMs={nowMs}
                isLoading={isQuotaLoading}
                compact
              />
            </td>
          </>
        )}

        {/* Proxy Pool Dropdown */}
        <td className="w-10 px-1 py-2.5 align-middle text-center">
          {proxyPools.length > 0 ? (
            <div>
              <button
                ref={proxyBtnRef}
                type="button"
                onClick={toggleProxyDropdown}
                disabled={updatingProxy}
                title={proxyDisplayText}
                className={cn(
                  "inline-flex max-w-[58px] items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[10px] transition-colors cursor-pointer",
                  hasAnyProxy
                    ? "border-sky-300/25 bg-sky-400/10 text-sky-200/90"
                    : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/[0.15] hover:text-slate-200"
                )}
              >
                <span className="material-symbols-outlined shrink-0 text-[12px]">lan</span>
                <span className="truncate">{updatingProxy ? "..." : boundProxyPool ? boundProxyPool.name : "Direct"}</span>
              </button>
              {proxyPortal}
            </div>
          ) : (
            <span className="font-mono text-[10.5px] text-slate-500/60">—</span>
          )}
        </td>

        {/* Actions Strip */}
        <td className="px-1.5 py-2 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-0.5">
            {validationUrl && (
              <Tooltip text="Mở liên kết xác minh">
                <a
                  href={validationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Mở liên kết xác minh"
                  className="flex size-[22px] items-center justify-center rounded-md border border-amber-300/25 bg-amber-400/10 text-amber-200/90 transition-colors hover:bg-amber-400/18"
                >
                  <span className="material-symbols-outlined text-[13px]">verified_user</span>
                </a>
              </Tooltip>
            )}

            {switchControls}

            <Tooltip text="Warmup kích hoạt Quota tuần">
              <button
                type="button"
                onClick={handleWarmup}
                disabled={warmingUp}
                aria-label="Warmup tài khoản"
                className="flex size-[22px] items-center justify-center rounded-md border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-amber-400/[0.08] hover:text-amber-200/90 cursor-pointer disabled:opacity-50"
              >
                <span className={cn("material-symbols-outlined text-[13px]", warmingUp && "animate-spin")}>
                  {warmingUp ? "progress_activity" : "local_fire_department"}
                </span>
              </button>
            </Tooltip>

            {autoPing && (
              <Tooltip text={autoPingTooltip}>
                <button
                  type="button"
                  onClick={autoPing.onConfigure}
                  aria-label="Cấu hình Auto-Ping"
                  className={cn(
                    "flex size-[22px] items-center justify-center rounded-md border transition-colors cursor-pointer",
                    autoPing.isActive
                      ? "border-sky-300/25 bg-sky-400/12 text-sky-200/90 hover:bg-sky-400/18"
                      : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
                  )}
                >
                  <span className="material-symbols-outlined text-[13px]">bolt</span>
                </button>
              </Tooltip>
            )}

            <Tooltip text={connection.isHidden ? "Hiện lại tài khoản" : "Ẩn tài khoản khỏi danh sách"}>
              <button
                type="button"
                onClick={() => onToggleHidden?.(!connection.isHidden)}
                aria-label={connection.isHidden ? `Hiện ${displayName}` : `Ẩn ${displayName}`}
                className={cn(
                  "flex size-[22px] items-center justify-center rounded-md border transition-colors cursor-pointer",
                  connection.isHidden
                    ? "border-sky-300/30 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25"
                    : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
                )}
              >
                <span className="material-symbols-outlined text-[13px]">
                  {connection.isHidden ? "visibility" : "visibility_off"}
                </span>
              </button>
            </Tooltip>

            <Tooltip text="Chỉnh sửa">
              <button
                type="button"
                onClick={onEdit}
                aria-label={`Sửa ${displayName}`}
                className="flex size-[22px] items-center justify-center rounded-md border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-white/[0.06] hover:text-slate-200 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[13px]">edit</span>
              </button>
            </Tooltip>

            <Tooltip text="Xóa tài khoản">
              <button
                type="button"
                onClick={onDelete}
                aria-label={`Xóa ${displayName}`}
                className="flex size-[22px] items-center justify-center rounded-md border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-rose-400/[0.08] hover:text-rose-200/90 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[13px]">delete</span>
              </button>
            </Tooltip>

            <SoftToggle
              className="ml-0.5"
              checked={connection.isActive ?? true}
              onChange={onToggleActive}
              ariaLabel={connection.isActive !== false ? `Tắt ${displayName}` : `Bật ${displayName}`}
            />
          </div>
          {blockedModal}
        </td>
      </tr>
    );
  }

  // Render Vault Hangar Bay Card
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col justify-between rounded-xl bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.14)] hover:border-sky-300/35 hover:shadow-[0_12px_36px_-6px_rgba(56,189,248,0.18)] transition-all p-3.5 pl-4 backdrop-blur-md transform-gpu isolate",
        foilStyle.cardGlow,
        connection.isActive === false && "opacity-55",
        isSelected && "border-sky-300/40 bg-sky-400/[0.12] ring-1 ring-sky-300/30",
        showProxyDropdown && "z-30"
      )}
    >
      {/* Prismatic Sheen signature token top hairline & right edge */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      {/* Delicate 2px Frosted Tier Left-Accent Strip */}
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-y-3 left-0 w-[2px] rounded-r-full transition-colors", foilStyle.strip)}
      />

      {/* Top Header Row */}
      <div className="relative z-10 flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            aria-label={`Chọn ${displayName}`}
            className="mt-0.5 size-4 shrink-0 rounded border-white/20 accent-sky-300 focus:ring-sky-300/40"
          />

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400/80">
                #{connection.priority ?? rowIndex + 1}
              </span>
              <p className="truncate text-sm font-medium tracking-tight text-slate-100" title={displayName}>
                {displayName}
              </p>
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none",
                  foilStyle.chip
                )}
              >
                {tier}
              </span>
            </div>

            {secondaryDisplayName && (
              <p className="truncate text-xs text-slate-400/80" title={secondaryDisplayName}>
                {secondaryDisplayName}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {isValidationBlocked ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowBlockedModal(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-300/25 bg-rose-400/10 px-2 py-0.5 text-[10px] font-medium text-rose-200 transition-colors hover:bg-rose-400/18"
                    title="Bấm để xem lý do và cách xử lý 403"
                  >
                    <span className="material-symbols-outlined text-[12px]">lock</span>
                    <span>Xác minh 403</span>
                  </button>
                  {connection.isActive === false && (
                    <span className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-slate-400">
                      Đang tắt
                    </span>
                  )}
                </>
              ) : (
                <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-medium", statusTone.text)}>
                  <span className={cn("size-1.5 shrink-0 rounded-full", statusTone.dot)} aria-hidden="true" />
                  <span>{statusDisplayLabel}</span>
                </span>
              )}

              {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
              {oneByOneBadge}

              {hasAnyProxy && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none",
                    proxyToneClass
                  )}
                >
                  {boundProxyPool ? boundProxyPool.name : "Proxy"}
                </span>
              )}

              {isActive20 && (
                <span className="rounded border border-sky-300/25 bg-sky-400/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none text-sky-200/90">
                  AGY 2.0
                </span>
              )}
              {isActiveIde && (
                <span className="rounded border border-indigo-300/25 bg-indigo-400/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none text-indigo-200/90">
                  AGY IDE
                </span>
              )}
              {isActiveCli && (
                <span className="rounded border border-emerald-300/25 bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none text-emerald-200/90">
                  AGY CLI
                </span>
              )}
            </div>

              {connection.lastError && !isValidationBlocked && (
                <p className="truncate font-mono text-[10.5px] text-rose-200/85" title={connection.lastError}>
                  {connection.lastError}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 pt-0.5">
            <SoftToggle
              checked={connection.isActive ?? true}
              onChange={onToggleActive}
              ariaLabel={connection.isActive !== false ? `Tắt ${displayName}` : `Bật ${displayName}`}
            />
          </div>
        </div>

        {/* Dual-Family (Gemini & Claude) 5h + Weekly Telemetry Deck */}
        <div className="relative z-10 my-3">
          {!telemetry.hasAnyData ? (
            <QuotaEmptyState
              isLoading={isQuotaLoading}
              onWarmup={handleWarmup}
              warmingUp={warmingUp}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FamilyQuotaStack
                family="gemini"
                session={telemetry.gemini.session}
                weekly={telemetry.gemini.weekly}
                nowMs={nowMs}
                isLoading={isQuotaLoading}
              />
              <FamilyQuotaStack
                family="claude"
                session={telemetry.claude.session}
                weekly={telemetry.claude.weekly}
                nowMs={nowMs}
                isLoading={isQuotaLoading}
              />
            </div>
          )}
        </div>

      {/* Inline Switch / Warmup Feedback Toast */}
      {actionToast && (
        <div
          className={cn(
            "relative z-10 mb-2 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10.5px] font-medium",
            actionToast.type === "success"
              ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200/90"
              : "border-rose-300/25 bg-rose-400/10 text-rose-200/90"
          )}
        >
          <span>{actionToast.type === "success" ? "✓" : "✗"}</span>
          <span className="truncate">{actionToast.text}</span>
        </div>
      )}

      {/* Footer Hardware Control Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 text-xs">
        {/* Left: Priority ▲▼ & Proxy Pool */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-white/[0.06] bg-white/[0.02] p-0.5">
            <button
              type="button"
              onClick={onMoveUp}
              disabled={isFirst}
              aria-label="Tăng ưu tiên"
              title="Tăng độ ưu tiên"
              className={cn(
                "p-0.5 transition-colors",
                isFirst ? "cursor-not-allowed opacity-20" : "cursor-pointer text-slate-400/80 hover:text-slate-100"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">keyboard_arrow_up</span>
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={isLast}
              aria-label="Giảm ưu tiên"
              title="Giảm độ ưu tiên"
              className={cn(
                "p-0.5 transition-colors",
                isLast ? "cursor-not-allowed opacity-20" : "cursor-pointer text-slate-400/80 hover:text-slate-100"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">keyboard_arrow_down</span>
            </button>
          </div>

          {proxyPools.length > 0 && (
            <div>
              <button
                ref={proxyBtnRef}
                type="button"
                onClick={toggleProxyDropdown}
                disabled={updatingProxy}
                title={proxyDisplayText}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10.5px] transition-colors cursor-pointer",
                  hasAnyProxy
                    ? "border-sky-300/25 bg-sky-400/10 text-sky-200/90"
                    : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/[0.15] hover:text-slate-200"
                )}
              >
                <span className="material-symbols-outlined text-[13px]">lan</span>
                <span className="max-w-[72px] truncate">{updatingProxy ? "..." : boundProxyPool ? boundProxyPool.name : "Proxy"}</span>
              </button>
              {proxyPortal}
            </div>
          )}

          {validationUrl && (
            <a
              href={validationUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Mở liên kết xác minh tài khoản"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2 text-[10.5px] font-medium text-amber-200/90 transition-colors hover:bg-amber-400/18"
            >
              <span className="material-symbols-outlined text-[13px]">verified_user</span>
              <span>Xác minh</span>
            </a>
          )}
        </div>

        {/* Right: Switch IDE + Warmup + Auto-Ping + Edit/Delete */}
        <div className="flex items-center gap-0.5">
          {switchControls}

          <Tooltip text="Warmup kích hoạt Quota tuần">
            <button
              type="button"
              onClick={handleWarmup}
              disabled={warmingUp}
              aria-label="Warmup tài khoản"
              className="flex size-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-amber-400/[0.08] hover:text-amber-200/90 cursor-pointer disabled:opacity-50"
            >
              <span className={cn("material-symbols-outlined text-[15px]", warmingUp && "animate-spin")}>
                {warmingUp ? "progress_activity" : "local_fire_department"}
              </span>
            </button>
          </Tooltip>

          {autoPing && (
            <Tooltip text={autoPingTooltip}>
              <button
                type="button"
                onClick={autoPing.onConfigure}
                aria-label="Cấu hình Auto-Ping"
                className={cn(
                  "flex size-7 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                  autoPing.isActive
                    ? "border-sky-300/25 bg-sky-400/12 text-sky-200/90 hover:bg-sky-400/18"
                    : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
                )}
              >
                <span className="material-symbols-outlined text-[15px]">bolt</span>
              </button>
            </Tooltip>
          )}

          <Tooltip text={connection.isHidden ? "Hiện lại tài khoản" : "Ẩn tài khoản khỏi danh sách"}>
            <button
              type="button"
              onClick={() => onToggleHidden?.(!connection.isHidden)}
              aria-label={connection.isHidden ? `Hiện ${displayName}` : `Ẩn ${displayName}`}
              className={cn(
                "flex size-7 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                connection.isHidden
                  ? "border-sky-300/30 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25"
                  : "border-transparent bg-transparent text-slate-400/80 hover:bg-white/[0.06] hover:text-slate-200"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">
                {connection.isHidden ? "visibility" : "visibility_off"}
              </span>
            </button>
          </Tooltip>

          <Tooltip text="Chỉnh sửa">
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Sửa ${displayName}`}
              className="flex size-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-white/[0.06] hover:text-slate-200 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">edit</span>
            </button>
          </Tooltip>

          <Tooltip text="Xóa tài khoản">
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Xóa ${displayName}`}
              className="flex size-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-slate-400/80 transition-colors hover:bg-rose-400/[0.08] hover:text-rose-200/90 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">delete</span>
            </button>
          </Tooltip>
        </div>
      </div>

      {blockedModal}
    </article>
  );
}

AntigravityAccountCard.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    authType: PropTypes.string,
    priority: PropTypes.number,
    isActive: PropTypes.bool,
    testStatus: PropTypes.string,
    lastError: PropTypes.string,
    subscriptionTier: PropTypes.string,
    validationBlocked: PropTypes.bool,
    validationReason: PropTypes.string,
    validationUrl: PropTypes.string,
    providerSpecificData: PropTypes.object,
  }).isRequired,
  rowIndex: PropTypes.number.isRequired,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  isSelected: PropTypes.bool.isRequired,
  onToggleSelect: PropTypes.func.isRequired,
  proxyPools: PropTypes.array,
  activeClients: PropTypes.object,
  onActiveClientsChange: PropTypes.func,
  quotaEntry: PropTypes.object,
  isQuotaLoading: PropTypes.bool,
  oneByOneStatus: PropTypes.object,
  autoPing: PropTypes.object,
  nowMs: PropTypes.number,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onRefresh: PropTypes.func,
  mode: PropTypes.oneOf(["vault", "tactical"]),
};

/**
 * High-performance memo comparator for Antigravity Account Cards.
 * Isolates re-renders so clicking 1 checkbox or toggle only re-renders that exact card,
 * keeping the remaining 26 cards untouched and maintaining locked 60/120fps touchpad scrolling.
 */
function areCardPropsEqual(prev, next) {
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

export default memo(AntigravityAccountCard, areCardPropsEqual);
