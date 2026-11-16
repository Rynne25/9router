"use client";

import { useState, useEffect, useRef, memo } from "react";
import { createPortal } from "react-dom";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import { getAntigravityEffectiveTier, getTierBadgeLabel } from "@/shared/utils/antigravityTier";
import PropTypes from "prop-types";
import { Badge, Toggle, Tooltip, Modal, Button } from "@/shared/components";
import { cn } from "@/shared/utils/cn";
import CooldownTimer from "./CooldownTimer";

function ConnectionRow({
  connection,
  proxyPools,
  isOAuth,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onToggleActive,
  onUpdateProxy,
  onEdit,
  onDelete,
  oneByOneStatus = null,
  autoPing = null,
  providerId = null,
  onRefresh = null,
}) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const proxyDropdownRef = useRef(null);
  const proxyBtnRef = useRef(null);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);

  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy = connection.providerSpecificData?.connectionProxyEnabled === true && !!connection.providerSpecificData?.connectionProxyUrl;
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId
      ? `Pool: ${boundProxyPoolId} (inactive/missing)`
      : hasLegacyProxy
        ? `Legacy: ${connection.providerSpecificData?.connectionProxyUrl}`
        : "";
  const autoPingTooltip = (() => {
    if (!autoPing) return "";
    const activeModes = [];
    if (autoPing.reactiveOn) activeModes.push("On reset");
    if (autoPing.scheduleOn) activeModes.push(`Scheduled (${autoPing.scheduleSummary || "active"})`);
    if (activeModes.length > 0) {
      return `Auto-ping active: ${activeModes.join(" + ")}. Click to configure.`;
    }
    return autoPing.provider === "codex"
      ? "Auto-starts the next 5h Codex window after reset or on schedule. Click to configure."
      : "Auto-starts a new window on quota reset or fixed schedule. Click to configure.";
  })();

  let maskedProxyUrl = "";
  if (boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl) {
    const rawProxyUrl = boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl;
    try {
      const parsed = new URL(rawProxyUrl);
      maskedProxyUrl = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
    } catch {
      maskedProxyUrl = rawProxyUrl;
    }
  }

  const noProxyText = boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";

  let proxyBadgeVariant = "default";
  if (boundProxyPool?.isActive === true) {
    proxyBadgeVariant = "success";
  } else if (boundProxyPoolId || hasLegacyProxy) {
    proxyBadgeVariant = "error";
  }

  // Render via portal + fixed positioning so ancestor overflow (scrollable
  // connections list) can't clip the dropdown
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

  // Close dropdown when clicking outside, scrolling, or resizing
  useEffect(() => {
    if (!showProxyDropdown) return;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      ) return;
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

  // Antigravity specific state & data
  const isAntigravity = providerId === "antigravity" || connection.provider === "antigravity";
  const effectiveTier = isAntigravity
    ? getAntigravityEffectiveTier(connection)
    : (connection.subscriptionTier || connection.providerSpecificData?.tier || "free").toLowerCase();
  const tier = getTierBadgeLabel(effectiveTier);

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

  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [copiedFixCmd, setCopiedFixCmd] = useState(false);
  const [switchingTarget, setSwitchingTarget] = useState(null);
  const [warmingUp, setWarmingUp] = useState(false);
  const [actionToast, setActionToast] = useState(null);

  useEffect(() => {
    if (!actionToast) return;
    const timer = setTimeout(() => setActionToast(null), 3500);
    return () => clearTimeout(timer);
  }, [actionToast]);

  const handleCopyFixCmd = async () => {
    try {
      await navigator.clipboard.writeText("gcloud auth login --update-adc");
      setCopiedFixCmd(true);
      setTimeout(() => setCopiedFixCmd(false), 2000);
    } catch {
      // Ignore clipboard write failure
    }
  };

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
      if (!res.ok) {
        setActionToast({ type: "error", text: data?.error || `Chuyển sang ${target} thất bại` });
      } else {
        const targetNames = { ide: "IDE", agy: "CLI agy", classic: "Classic JetSki" };
        setActionToast({ type: "success", text: `Đã chuyển sang ${targetNames[target] || target} thành công!` });
        if (typeof onRefresh === "function") {
          onRefresh();
        }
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
      if (!res.ok) {
        setActionToast({ type: "error", text: data?.error || "Làm nóng tài khoản thất bại" });
      } else {
        setActionToast({ type: "success", text: "Làm nóng tài khoản thành công! Weekly quota đã kích hoạt." });
        if (typeof onRefresh === "function") {
          onRefresh();
        }
      }
    } catch (err) {
      setActionToast({ type: "error", text: err.message || "Lỗi mạng khi gọi warmup" });
    } finally {
      setWarmingUp(false);
    }
  };

  const rowAuthType = connection.authType || (isOAuth ? "oauth" : "apikey");
  const isOAuthConnection = rowAuthType === "oauth";
  const isCookieConnection = rowAuthType === "cookie";
  const isLeaseConnection = rowAuthType === "mcode-lease";
  const authIcon = isLeaseConnection ? "desktop_windows" : isCookieConnection ? "cookie" : isOAuthConnection ? "lock" : "key";
  const authLabel = isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth" : isCookieConnection ? "Cookie" : "API Key";
  const displayName = connection.name?.trim()
    || connection.email?.trim()
    || connection.displayName?.trim()
    || (isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth Account" : isCookieConnection ? "Cookie Account" : "API Key");
  const secondaryDisplayName = connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()
    ? connection.email.trim()
    : connection.name?.trim() && connection.displayName?.trim() && connection.name.trim() !== connection.displayName.trim()
      ? connection.displayName.trim()
      : null;

  // Use useState + useEffect for impure Date.now() to avoid calling during render
  const [isCooldown, setIsCooldown] = useState(false);

  // Get earliest model lock timestamp (useEffect handles the Date.now() comparison)
  const modelLockUntil = Object.entries(connection)
    .filter(([k]) => k.startsWith("modelLock_"))
    .map(([, v]) => v)
    .filter(v => !!v)
    .sort()[0] || null;

  useEffect(() => {
    const checkCooldown = () => {
      const until = Object.entries(connection)
        .filter(([k]) => k.startsWith("modelLock_"))
        .map(([, v]) => v)
        .filter(v => v && new Date(v).getTime() > Date.now())
        .sort()[0] || null;
      setIsCooldown(!!until);
    };

    checkCooldown();
    const interval = modelLockUntil ? setInterval(checkCooldown, 1000) : null;
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [modelLockUntil, connection]);

  // Determine effective status (override unavailable if cooldown expired)
  const effectiveStatus = (connection.testStatus === "unavailable" && !isCooldown)
    ? "active"  // Cooldown expired u2192 treat as active
    : connection.testStatus;

  const getStatusVariant = () => getConnectionStatusVariant(connection.isActive, effectiveStatus);

  const getOneByOneVariant = () => {
    if (!oneByOneStatus) return "default";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return "error";
    if (oneByOneStatus.state === "testing") return "primary";
    return "default";
  };

  const getOneByOneLabel = () => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") return "queued";
    if (oneByOneStatus.state === "testing") return "testing";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return oneByOneStatus.error ? `failed: ${oneByOneStatus.error}` : "failed";
    return null;
  };

  return (
    <div className={`group flex min-w-0 flex-col gap-3 rounded-lg p-2 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between ${connection.isActive === false ? "opacity-60" : ""}`}>
      <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center sm:gap-3">
        {/* Priority arrows */}
        <div className="flex shrink-0 flex-col">
          <button
            onClick={onMoveUp}
            disabled={isFirst}
            className={`p-0.5 rounded ${isFirst ? "text-text-muted/30 cursor-not-allowed" : "hover:bg-sidebar text-text-muted hover:text-primary"}`}
          >
            <span className="material-symbols-outlined text-sm">keyboard_arrow_up</span>
          </button>
          <button
            onClick={onMoveDown}
            disabled={isLast}
            className={`p-0.5 rounded ${isLast ? "text-text-muted/30 cursor-not-allowed" : "hover:bg-sidebar text-text-muted hover:text-primary"}`}
          >
            <span className="material-symbols-outlined text-sm">keyboard_arrow_down</span>
          </button>
        </div>
        <span className="material-symbols-outlined shrink-0 text-base text-text-muted">
          {authIcon}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{displayName}</p>
          {secondaryDisplayName && (
            <p className="text-xs text-text-muted truncate">{secondaryDisplayName}</p>
          )}
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <Badge variant={getStatusVariant()} size="sm" dot>
              {connection.isActive === false ? "disabled" : (effectiveStatus || "Unknown")}
            </Badge>
            <Badge variant="default" size="sm">
              {authLabel}
            </Badge>
            {isAntigravity && (
              <span
                className={cn(
                  "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase",
                  effectiveTier === "pro" && "bg-gradient-to-r from-purple-500/15 to-pink-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30",
                  effectiveTier === "pro_jiro" && "bg-gradient-to-r from-cyan-500/15 to-indigo-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30",
                  effectiveTier === "ultra" && "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30",
                  effectiveTier === "enterprise" && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30",
                  effectiveTier === "free" && "bg-gray-500/15 text-gray-600 dark:text-gray-400 border border-gray-500/20"
                )}
              >
                {tier}
              </span>
            )}
            {isAntigravity && isValidationBlocked && (
              <button
                type="button"
                onClick={() => setShowBlockedModal(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 hover:bg-red-500/25 transition-colors cursor-pointer"
                title="Nhấp để xem lý do và cách khắc phục"
              >
                <span className="material-symbols-outlined text-[12px]">lock</span>
                <span>Bị cấm, bỏ qua tự động làm mới | Xem lý do</span>
              </button>
            )}
            {actionToast && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium",
                  actionToast.type === "success"
                    ? "bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20"
                    : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                )}
              >
                <span>{actionToast.type === "success" ? "✓" : "✗"}</span>
                <span>{actionToast.text}</span>
              </span>
            )}
            {hasAnyProxy && (
              <Badge variant={proxyBadgeVariant} size="sm">
                Proxy
              </Badge>
            )}
            {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
            {connection.lastError && connection.isActive !== false && (
              <span className="max-w-full truncate text-xs text-red-500 sm:max-w-[300px]" title={connection.lastError}>
                {connection.lastError}
              </span>
            )}
            <span className="text-xs text-text-muted">#{connection.priority}</span>
            {connection.globalPriority && (
              <span className="text-xs text-text-muted">Auto: {connection.globalPriority}</span>
            )}
            {getOneByOneLabel() && (
              <Badge variant={getOneByOneVariant()} size="sm">
                {getOneByOneLabel()}
              </Badge>
            )}
          </div>
          {hasAnyProxy && (
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <span className="max-w-full truncate text-[11px] text-text-muted sm:max-w-[420px]" title={proxyDisplayText}>
                {proxyDisplayText}
              </span>
              {maskedProxyUrl && (
                <code className="max-w-full truncate rounded bg-black/5 px-1 py-0.5 font-mono text-[10px] text-text-muted dark:bg-white/5 sm:max-w-[260px]">
                  {maskedProxyUrl}
                </code>
              )}
              {noProxyText && (
                <span className="max-w-full truncate text-[11px] text-text-muted sm:max-w-[320px]" title={noProxyText}>
                  no_proxy: {noProxyText}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
        {isAntigravity && (
          <div className="flex items-center gap-1.5 border-r border-black/10 dark:border-white/10 pr-2 mr-1">
            <div className="inline-flex items-center rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-0.5 shadow-sm gap-0.5">
              <Tooltip text="Chuyển sang Antigravity IDE (state.vscdb)">
                <button
                  type="button"
                  onClick={() => handleSwitch("ide")}
                  disabled={switchingTarget !== null}
                  className="px-2 py-1 text-[11px] font-medium rounded hover:bg-white dark:hover:bg-white/10 text-text-muted hover:text-text-primary transition-all disabled:opacity-50"
                >
                  {switchingTarget === "ide" ? "..." : "IDE"}
                </button>
              </Tooltip>

              <Tooltip text="Chuyển sang Antigravity CLI (agy)">
                <button
                  type="button"
                  onClick={() => handleSwitch("agy")}
                  disabled={switchingTarget !== null}
                  className="px-2 py-1 text-[11px] font-medium rounded hover:bg-white dark:hover:bg-white/10 text-text-muted hover:text-text-primary transition-all disabled:opacity-50"
                >
                  {switchingTarget === "agy" ? "..." : "CLI"}
                </button>
              </Tooltip>

              <Tooltip text="Chuyển sang Classic JetSki 2.0">
                <button
                  type="button"
                  onClick={() => handleSwitch("classic")}
                  disabled={switchingTarget !== null}
                  className="px-2 py-1 text-[11px] font-medium rounded hover:bg-white dark:hover:bg-white/10 text-text-muted hover:text-text-primary transition-all disabled:opacity-50"
                >
                  {switchingTarget === "classic" ? "..." : "Classic"}
                </button>
              </Tooltip>
            </div>

            <Tooltip text="Làm nóng (Warmup) kích hoạt hạn mức tuần">
              <button
                type="button"
                onClick={handleWarmup}
                disabled={warmingUp}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-amber-500 hover:bg-amber-500/10 hover:text-amber-600 transition-colors disabled:opacity-50"
              >
                <span className={cn("material-symbols-outlined text-[16px]", warmingUp && "animate-spin")}>
                  {warmingUp ? "progress_activity" : "local_fire_department"}
                </span>
              </button>
            </Tooltip>
          </div>
        )}
        <div className="grid flex-1 grid-cols-3 gap-1 sm:flex sm:flex-none">
          {/* Proxy button with inline dropdown */}
          {(proxyPools || []).length > 0 && (
            <div>
              <button
                ref={proxyBtnRef}
                onClick={toggleProxyDropdown}
                className={`flex w-full flex-col items-center rounded px-2 py-1 transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${hasAnyProxy ? "text-primary" : "text-text-muted hover:text-primary"}`}
                disabled={updatingProxy}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {updatingProxy ? "progress_activity" : "lan"}
                </span>
                <span className="text-[10px] leading-tight">Proxy</span>
              </button>
              {showProxyDropdown && createPortal(
                <div
                  ref={proxyDropdownRef}
                  style={proxyDropdownStyle}
                  className="z-50 max-w-[78vw] min-w-[160px] overflow-y-auto rounded-lg border border-border bg-bg py-1 shadow-lg"
                >
                  <button
                    onClick={() => handleSelectProxy("__none__")}
                    className={`w-full text-left px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5 ${!boundProxyPoolId ? "text-primary font-medium" : "text-text-main"}`}
                  >
                    None
                  </button>
                  {(proxyPools || []).map((pool) => (
                    <button
                      key={pool.id}
                      onClick={() => handleSelectProxy(pool.id)}
                      className={`w-full text-left px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5 ${boundProxyPoolId === pool.id ? "text-primary font-medium" : "text-text-main"}`}
                    >
                      {pool.name}
                    </button>
                  ))}
                </div>,
                document.body
              )}
            </div>
          )}
          {autoPing && (
            <Tooltip text={autoPingTooltip}>
              <button
                onClick={autoPing.onConfigure}
                className={`flex w-full flex-col items-center rounded px-2 py-1 transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${autoPing.isActive ? "text-primary" : "text-text-muted hover:text-primary"}`}
              >
                <span className="material-symbols-outlined text-[18px]">bolt</span>
                <span className="text-[10px] leading-tight">Auto-ping</span>
              </button>
            </Tooltip>
          )}
          <button onClick={onEdit} className="flex flex-col items-center rounded px-2 py-1 text-text-muted hover:bg-black/5 hover:text-primary dark:hover:bg-white/5">
            <span className="material-symbols-outlined text-[18px]">edit</span>
            <span className="text-[10px] leading-tight">Edit</span>
          </button>
          <button onClick={onDelete} className="flex flex-col items-center rounded px-2 py-1 text-red-500 hover:bg-red-500/10">
            <span className="material-symbols-outlined text-[18px]">delete</span>
            <span className="text-[10px] leading-tight">Delete</span>
          </button>
        </div>
        <Toggle
          size="sm"
          checked={connection.isActive ?? true}
          onChange={onToggleActive}
          title={(connection.isActive ?? true) ? "Disable connection" : "Enable connection"}
        />
      </div>

      {showBlockedModal && (
        <Modal
          isOpen={showBlockedModal}
          onClose={() => setShowBlockedModal(false)}
          title="Tài khoản bị cấm hoặc cần xác minh"
          size="md"
        >
          <div className="flex flex-col gap-4 text-xs">
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-3 text-red-500 dark:text-red-400 flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5">lock</span>
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-sm">Tài khoản này đã bị khóa hoặc chặn tự động làm mới</p>
                <p className="text-xs text-text-muted dark:text-red-300">
                  {validationReason}
                </p>
              </div>
            </div>

            {validationUrl && (
              <div className="flex flex-col gap-1.5">
                <label className="font-medium text-text-main">Liên kết xác minh / kháng cáo:</label>
                <a
                  href={validationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-white text-xs font-medium hover:bg-primary/90 transition-colors self-start"
                >
                  <span>Nhấp để xác minh</span>
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="font-medium text-text-main">Lệnh sửa nhanh trong Terminal:</label>
              <div className="flex items-center justify-between rounded-lg bg-surface-2 p-2 border border-border-subtle font-mono text-[11px]">
                <code className="text-primary truncate">gcloud auth login --update-adc</code>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={copiedFixCmd ? "check" : "content_copy"}
                  onClick={handleCopyFixCmd}
                >
                  {copiedFixCmd ? "Đã sao chép" : "Sao chép"}
                </Button>
              </div>
              <p className="text-[10px] text-text-muted">
                Chạy lệnh trên trong Terminal / CMD để đăng nhập lại Google Cloud ADC và giải phóng trạng thái chặn.
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-border-subtle">
              <Button onClick={() => setShowBlockedModal(false)} variant="secondary">
                Đóng
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
    provider: PropTypes.string,
    subscriptionTier: PropTypes.string,
    validationBlocked: PropTypes.bool,
    validationReason: PropTypes.string,
    validationUrl: PropTypes.string,
    providerSpecificData: PropTypes.object,
  }).isRequired,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    proxyUrl: PropTypes.string,
    noProxy: PropTypes.string,
    isActive: PropTypes.bool,
  })),
  isOAuth: PropTypes.bool.isRequired,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  oneByOneStatus: PropTypes.shape({
    state: PropTypes.string,
    error: PropTypes.string,
  }),
  autoPing: PropTypes.shape({
    isActive: PropTypes.bool,
    provider: PropTypes.string,
    reactiveOn: PropTypes.bool,
    scheduleOn: PropTypes.bool,
    scheduleSummary: PropTypes.string,
    onConfigure: PropTypes.func,
  }),
  providerId: PropTypes.string,
  onRefresh: PropTypes.func,
};

function areConnectionRowPropsEqual(prev, next) {
  return (
    prev.connection === next.connection &&
    prev.rowIndex === next.rowIndex &&
    prev.isFirst === next.isFirst &&
    prev.isLast === next.isLast &&
    prev.isOAuth === next.isOAuth &&
    prev.proxyPools === next.proxyPools &&
    prev.providerId === next.providerId &&
    prev.oneByOneStatus === next.oneByOneStatus &&
    prev.autoPing?.isActive === next.autoPing?.isActive &&
    prev.autoPing?.scheduleSummary === next.autoPing?.scheduleSummary
  );
}

export default memo(ConnectionRow, areConnectionRowPropsEqual);
