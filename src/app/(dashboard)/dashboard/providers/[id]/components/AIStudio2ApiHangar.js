"use client";

import { useState, useEffect, useMemo, useCallback, useRef, memo } from "react";
import Image from "next/image";
import PropTypes from "prop-types";
import { Button, Input, Badge, Toggle } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import { useVirtualList } from "@/shared/hooks/useVirtualList";
import { cn } from "@/shared/utils/cn";
import { getCachedData, setCachedData } from "@/shared/utils/swrCache";
import ProviderModelsCard from "./ProviderModelsCard";
import CustomConfigCard from "../CustomConfigCard";

const AISTUDIO_BUNDLE_CACHE_KEY = "/api/aistudio2api/bundle";
const AVATAR_COLORS = [
  "#3355ff",
  "#2dd4bf",
  "#38bdf8",
  "#f59e0b",
  "#ec4899",
  "#a855f7",
  "#6366f1",
];

const AccountTableRow = memo(function AccountTableRow({
  acc,
  idx,
  isSelected,
  onSelect,
}) {
  const isVerif = Boolean(acc.verification_required);
  const isDisabled = acc.enabled === false || acc.state === "disabled";
  const isRestricted =
    !isVerif &&
    (acc.state === "restricted" ||
      (acc.message && acc.message.includes("受限")));
  const isReady = acc.enabled !== false && acc.state === "ready" && !isVerif;
  const avatarBg = AVATAR_COLORS[idx % AVATAR_COLORS.length];
  const rawName = String(acc.label || acc.id || "AC");
  const initials = rawName.slice(0, 2).toUpperCase();

  return (
    <tr
      onClick={() => onSelect(acc.id)}
      className={cn(
        "cursor-pointer transition-colors",
        isSelected ? "bg-white/[0.13]" : "hover:bg-white/[0.05]"
      )}
    >
      <td className="py-2.5 px-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="size-6 rounded-full flex items-center justify-center font-bold text-[10px] text-white shrink-0 shadow-sm"
            style={{ backgroundColor: avatarBg }}
          >
            {initials}
          </span>
          <span
            className={cn(
              "font-medium truncate max-w-[220px] sm:max-w-[260px]",
              isSelected ? "text-white font-semibold" : "text-white/85"
            )}
          >
            {acc.label || acc.id}
          </span>
        </div>
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <span
          className={cn(
            "text-[11px] font-medium",
            acc.benefit_tier === "Pro" ? "text-emerald-300" : "text-white/55"
          )}
        >
          {acc.benefit_tier === "Pro" ? "Pro" : "Free"}
        </span>
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        {isDisabled ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-white/60">
            <span className="size-1.5 rounded-full bg-white/45" />
            Đã tắt
          </span>
        ) : isVerif ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#3355ff]/25 border border-[#5c82ff]/35 px-2 py-0.5 text-[10.5px] font-medium text-[#b8caff]">
            <span className="size-1.5 rounded-full bg-[#5c82ff]" />
            Verify
          </span>
        ) : isRestricted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#ff5c7c]/20 border border-[#ff5c7c]/35 px-2 py-0.5 text-[10.5px] font-medium text-[#ff9eb0]">
            <span className="size-1.5 rounded-full bg-[#ff5c7c]" />
            Hạn chế
          </span>
        ) : isReady ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#7c3aed]/20 border border-[#7c3aed]/35 px-2 py-0.5 text-[10.5px] font-medium text-[#c084fc]">
            <span className="size-1.5 rounded-full bg-violet-400" />
            Sẵn sàng
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2 py-0.5 text-[10.5px] text-white/70">
            {acc.state || "—"}
          </span>
        )}
      </td>
      <td className="py-2.5 px-3 text-right font-mono text-xs font-bold text-white tabular-nums">
        {Array.isArray(acc.models) ? acc.models.length : 52}
      </td>
    </tr>
  );
});

AccountTableRow.propTypes = {
  acc: PropTypes.object.isRequired,
  idx: PropTypes.number.isRequired,
  isSelected: PropTypes.bool.isRequired,
  onSelect: PropTypes.func.isRequired,
};

const FILTER_TABS = [
  { key: "all", label: "Tất cả" },
  { key: "ready", label: "Sẵn sàng" },
  { key: "pro", label: "Gói Pro" },
  { key: "verification_required", label: "Cần xác minh" },
  { key: "restricted", label: "Bị hạn chế" },
  { key: "disabled", label: "Đã tắt" },
];

export default function AIStudio2ApiHangar({
  providerId = "aistudio2api",
  providerMeta = {},
  connections = [],
  modelsState = {},
  modalState = {},
  copied = null,
  copy = () => {},
  getCaps = () => {},
  actions = {},
}) {
  const cachedBundle = getCachedData(AISTUDIO_BUNDLE_CACHE_KEY);
  const [serverStatus, setServerStatus] = useState(() => cachedBundle?.statusRes || null);
  const [serviceInfo, setServiceInfo] = useState(() => cachedBundle?.svcRes || null);
  const [serviceActionLoading, setServiceActionLoading] = useState(null);
  const [serviceError, setServiceError] = useState("");
  const [showManualInstall, setShowManualInstall] = useState(false);
  const [manualFilePath, setManualFilePath] = useState("");
  const [accounts, setAccounts] = useState(() => cachedBundle?.accounts || []);
  const [loading, setLoading] = useState(() => !cachedBundle);
  const [refreshing, setRefreshing] = useState(false);
  const [disablingVerifying, setDisablingVerifying] = useState(false);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [actionLoadingMap, setActionLoadingMap] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [viewMode, setViewMode] = useState("table"); // "table" | "cards"
  const [iconError, setIconError] = useState(false);
  const [activeTasks, setActiveTasks] = useState([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState(new Set());
  const [selectedId, setSelectedId] = useState(null);
  const lastMutationAtRef = useRef(0);

  // Fetch local process manager state first; only query accounts/tasks when service is actually running
  // to avoid flooding DevTools console with 502 Bad Gateway when NOT INSTALLED or STOPPED.
  const fetchAIStudioData = useCallback(async () => {
    const startEpoch = lastMutationAtRef.current;
    try {
      const svcRes = await fetch("/api/aistudio2api/service").then((r) => r.json()).catch(() => null);
      if (svcRes) {
        setServiceInfo(svcRes);
        if (svcRes.serviceStatus) {
          setServerStatus({
            running: Boolean(svcRes.running),
            origin: svcRes.origin,
            version: svcRes.installedVersion,
            ...svcRes.serviceStatus,
          });
        } else if (!svcRes.running) {
          setServerStatus({ running: false, origin: svcRes.origin });
        }
      }

      const isApiReachable = Boolean(svcRes?.reachable || svcRes?.running);
      if (!isApiReachable) {
        if (startEpoch === lastMutationAtRef.current) {
          setAccounts([]);
          setActiveTasks([]);
        }
        if (svcRes) {
          setCachedData(AISTUDIO_BUNDLE_CACHE_KEY, {
            statusRes: { running: false, reachable: false, origin: svcRes.origin },
            svcRes,
            accounts: [],
          });
        }
        return;
      }

      const [statusRes, accRes, taskRes] = await Promise.all([
        fetch("/api/aistudio2api/status").then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch("/api/aistudio2api/accounts").then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch("/api/aistudio2api/tasks").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      if (statusRes) setServerStatus(statusRes);
      const nextAccounts = Array.isArray(accRes?.accounts) ? accRes.accounts : null;
      if (nextAccounts) {
        if (startEpoch === lastMutationAtRef.current) {
          setAccounts(nextAccounts);
        }
      }
      if (taskRes && Array.isArray(taskRes.tasks)) {
        setActiveTasks(taskRes.tasks.filter((t) => t.state === "running"));
      }
      if (statusRes || svcRes || nextAccounts) {
        setCachedData(AISTUDIO_BUNDLE_CACHE_KEY, {
          statusRes: statusRes || null,
          svcRes: svcRes || null,
          accounts: nextAccounts || [],
        });
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAIStudioData();
    const isInstalling = Boolean(serviceInfo?.installing);
    const interval = setInterval(() => {
      if (!isInstalling && typeof document !== "undefined" && document.hidden) return;
      fetchAIStudioData();
    }, isInstalling ? 900 : 10000);
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) fetchAIStudioData();
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      clearInterval(interval);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [fetchAIStudioData, serviceInfo?.installing]);

  const handleServiceAction = async (action, extraBody = {}) => {
    setServiceError("");
    setServiceActionLoading(action);
    try {
      const res = await fetch("/api/aistudio2api/service", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extraBody }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServiceError(data?.error || `Không thể thực hiện thao tác "${action}"`);
      } else {
        setServiceInfo((prev) => ({ ...(prev || {}), ...data }));
      }
      await fetchAIStudioData();
      if (action === "setup" || action === "start" || action === "restart") {
        actions.onRefresh?.();
      }
    } catch (err) {
      setServiceError(err?.message || "Lỗi kết nối tới dịch vụ 9Router");
    } finally {
      setServiceActionLoading(null);
    }
  };

  // Account individual action: refresh | login | verify
  const handleAccountAction = async (accountId, action) => {
    setActionLoadingMap((prev) => ({ ...prev, [`${accountId}_${action}`]: true }));
    try {
      const res = await fetch(`/api/aistudio2api/accounts/${encodeURIComponent(accountId)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await fetchAIStudioData();
        actions.onRefresh?.();
      }
    } catch (err) {
      console.error(`Action ${action} on ${accountId} failed:`, err);
    } finally {
      setActionLoadingMap((prev) => ({ ...prev, [`${accountId}_${action}`]: false }));
    }
  };

  // Toggle account enable/disable (state: ready vs disabled)
  const handleToggleState = async (account) => {
    lastMutationAtRef.current += 1;
    const nextState = account.enabled && account.state === "ready" ? "disabled" : "ready";
    const nextEnabled = nextState === "ready";
    const prevEnabled = account.enabled;
    const prevState = account.state;

    // Optimistic UI: flip enabled and state immediately
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === account.id ? { ...acc, enabled: nextEnabled, state: nextState } : acc
      )
    );
    setActionLoadingMap((prev) => ({ ...prev, [`${account.id}_toggle`]: true }));

    const rollback = () => {
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === account.id ? { ...acc, enabled: prevEnabled, state: prevState } : acc
        )
      );
    };

    try {
      const res = await fetch(`/api/aistudio2api/accounts/${encodeURIComponent(account.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: nextState }),
      });
      if (res.ok) {
        // Refresh in the background without blocking the toggle visual flip
        fetchAIStudioData().catch(() => {});
        actions.onRefresh?.();
      } else {
        rollback();
      }
    } catch {
      rollback();
    } finally {
      setActionLoadingMap((prev) => ({ ...prev, [`${account.id}_toggle`]: false }));
    }
  };

  // Delete account
  const handleDeleteAccount = async (accountId) => {
    if (!window.confirm(`Bạn có chắc muốn xóa tài khoản ${accountId} khỏi AIStudio2API?`)) return;
    setActionLoadingMap((prev) => ({ ...prev, [`${accountId}_delete`]: true }));
    try {
      const res = await fetch(`/api/aistudio2api/accounts/${encodeURIComponent(accountId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchAIStudioData();
        actions.onRefresh?.();
      }
    } finally {
      setActionLoadingMap((prev) => ({ ...prev, [`${accountId}_delete`]: false }));
    }
  };

  // Bulk refresh
  const handleBulkRefresh = async () => {
    setRefreshing(true);
    try {
      const ids = accounts.map((a) => a.id);
      await fetch("/api/aistudio2api/accounts/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      await fetchAIStudioData();
      actions.onRefresh?.();
    } finally {
      setRefreshing(false);
    }
  };

  // Bulk disable accounts that require verification or are restricted
  const handleDisableAllVerifying = async () => {
    const targets = accounts.filter(
      (a) =>
        a.enabled !== false &&
        a.state !== "disabled" &&
        (Boolean(a.verification_required) || a.state === "restricted")
    );
    if (!targets.length) return;
    setDisablingVerifying(true);
    try {
      await Promise.allSettled(
        targets.map((acc) =>
          fetch(`/api/aistudio2api/accounts/${encodeURIComponent(acc.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: "disabled" }),
          })
        )
      );
      await fetchAIStudioData();
      actions.onRefresh?.();
    } finally {
      setDisablingVerifying(false);
    }
  };

  // Counts for filter chips
  const counts = useMemo(() => {
    return {
      all: accounts.length,
      ready: accounts.filter((a) => a.enabled && a.state === "ready" && !a.verification_required).length,
      pro: accounts.filter((a) => a.benefit_tier === "Pro").length,
      verification_required: accounts.filter((a) => Boolean(a.verification_required)).length,
      restricted: accounts.filter((a) => !a.verification_required && (a.state === "restricted" || (a.message && a.message.includes("受限")))).length,
      disabled: accounts.filter((a) => !a.enabled || a.state === "disabled").length,
      verifyingEnabled: accounts.filter(
        (a) =>
          a.enabled !== false &&
          a.state !== "disabled" &&
          (Boolean(a.verification_required) || a.state === "restricted")
      ).length,
    };
  }, [accounts]);

  // Filtered accounts
  const filteredAccounts = useMemo(() => {
    let result = accounts;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((a) => a.id.toLowerCase().includes(q) || (a.label && a.label.toLowerCase().includes(q)));
    }
    if (activeFilter === "ready") {
      result = result.filter((a) => a.enabled && a.state === "ready");
    } else if (activeFilter === "pro") {
      result = result.filter((a) => a.benefit_tier === "Pro");
    } else if (activeFilter === "verification_required") {
      result = result.filter((a) => Boolean(a.verification_required));
    } else if (activeFilter === "restricted") {
      result = result.filter((a) => a.state === "restricted" || (a.message && a.message.includes("受限")));
    } else if (activeFilter === "disabled") {
      result = result.filter((a) => !a.enabled || a.state === "disabled");
    }
    return result;
  }, [accounts, searchQuery, activeFilter]);

  const selectedAccount = useMemo(() => {
    if (filteredAccounts.length === 0) return null;
    return filteredAccounts.find((a) => a.id === selectedId) || filteredAccounts[0];
  }, [filteredAccounts, selectedId]);

  const {
    containerRef: accountTableRef,
    startIndex: accountStartIndex,
    endIndex: accountEndIndex,
    topSpacerHeight: accountTopSpacer,
    bottomSpacerHeight: accountBottomSpacer,
  } = useVirtualList({
    count: filteredAccounts.length,
    rowHeight: 45,
    overscan: 2,
    threshold: 8,
    defaultViewportHeight: 380,
  });

  const isProbing = loading && !serverStatus && !serviceInfo;
  const isConnected =
    (serverStatus?.connected !== false && Boolean(serverStatus?.running)) ||
    Boolean(serviceInfo?.running);
  const isReachable = Boolean(serviceInfo?.reachable) || isConnected;
  const isLaunching = String(serviceInfo?.serviceState || serverStatus?.state || "").toUpperCase() === "LAUNCHING";
  const isInstalled = Boolean(serviceInfo?.installed) || isReachable;
  const isInstalling = Boolean(serviceInfo?.installing) || serviceActionLoading === "setup";

  return (
    <div className="flex min-w-0 flex-col gap-5 px-1 sm:px-0">
      {/* AIStudio2API V25 Header Bento */}
      <section className="v25-bento p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative size-12 shrink-0 rounded-2xl border border-white/[0.10] bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center justify-center overflow-hidden">
              {!iconError ? (
                <Image
                  src="/providers/aistudio2api.png"
                  alt="AIStudio2API"
                  width={30}
                  height={30}
                  className="size-7.5 rounded-lg object-contain"
                  unoptimized
                  onError={() => setIconError(true)}
                />
              ) : (
                <span className="material-symbols-outlined text-violet-200/90 text-[24px]">
                  auto_awesome
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[19px] sm:text-[21px] font-semibold text-white tracking-tight leading-tight">
                  AIStudio2API
                </h1>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide",
                    isConnected
                      ? "border-violet-400/25 bg-violet-500/12 text-violet-200"
                      : isInstalling || isProbing || isLaunching
                        ? "border-indigo-400/28 bg-indigo-500/12 text-indigo-200"
                        : isReachable
                          ? "border-amber-400/25 bg-amber-500/10 text-amber-200"
                          : "border-rose-400/25 bg-rose-500/10 text-rose-200"
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full shrink-0",
                      isConnected
                        ? "bg-violet-400"
                        : isInstalling || isProbing || isLaunching
                          ? "bg-indigo-400 animate-pulse"
                          : isReachable
                            ? "bg-amber-400"
                            : "bg-rose-400"
                    )}
                  />
                  {isConnected
                    ? "Đang chạy"
                    : isInstalling
                      ? "Đang cài đặt"
                      : isLaunching
                        ? "Đang khởi động"
                        : isProbing
                          ? "Đang đồng bộ"
                          : isReachable
                            ? "Chế độ chờ"
                            : isInstalled
                              ? "Đang tắt"
                              : "Chưa cài đặt"}
                </span>
                {(serverStatus?.version || serviceInfo?.installedVersion) && (
                  <span className="font-mono text-[11px] text-slate-400">
                    {serverStatus?.version || serviceInfo?.installedVersion}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-slate-400">
                <span className="font-mono text-slate-300/95">
                  {serverStatus?.origin || serviceInfo?.origin || "http://127.0.0.1:2048"}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>
                  <span className="tabular-nums text-slate-200 font-medium">{accounts.length}</span> tài khoản
                </span>
                {isConnected && serviceInfo?.camoufoxReady && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 text-slate-300/90">
                      <span className="size-1.5 rounded-full bg-violet-400/80 shrink-0" />
                      <span>Camoufox</span>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {serviceInfo?.isLoopback !== false && (
              <>
                <div
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[12px] text-slate-300"
                  title="Tự động khởi chạy AIStudio2API cùng 9Router"
                >
                  <span className="select-none text-slate-300/90">Tự động bật</span>
                  <Toggle
                    size="sm"
                    checked={Boolean(serviceInfo?.autoStart)}
                    disabled={serviceActionLoading !== null}
                    ariaLabel="Tự động bật AIStudio2API"
                    onChange={(nextVal) =>
                      handleServiceAction("toggle-autostart", { autoStart: nextVal })
                    }
                  />
                </div>
                <span className="hidden sm:block h-5 w-px bg-white/[0.08] mx-0.5" aria-hidden="true" />
                {!isConnected ? (
                  <Button
                    size="sm"
                    variant="success"
                    icon={isInstalling ? "hourglass_top" : "play_arrow"}
                    onClick={() => handleServiceAction(isInstalled ? "start" : "setup", { async: !isInstalled })}
                    disabled={isInstalling || serviceActionLoading !== null}
                  >
                    {isInstalling
                      ? "Đang cài đặt..."
                      : isInstalled
                        ? serviceActionLoading === "start"
                          ? "Đang bật..."
                          : "Bật AIStudio2API"
                        : "Cài đặt & Bật"}
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="restart_alt"
                      onClick={() => handleServiceAction("restart")}
                      disabled={isInstalling || serviceActionLoading !== null}
                      title="Khởi động lại AIStudio2API"
                    >
                      {serviceActionLoading === "restart" ? "Đang chạy lại..." : "Khởi động lại"}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon="stop_circle"
                      onClick={() => handleServiceAction("stop", { disableAutoStart: false })}
                      disabled={isInstalling || serviceActionLoading !== null}
                      title="Tắt AIStudio2API"
                    >
                      {serviceActionLoading === "stop" ? "Đang tắt..." : "Tắt"}
                    </Button>
                  </>
                )}
                {isInstalled && (
                  <Button
                    size="sm"
                    variant={serviceInfo?.upgradeRecommended ? "primary" : "secondary"}
                    icon={isInstalling ? "hourglass_top" : "system_update_alt"}
                    onClick={() => handleServiceAction("upgrade", { async: true })}
                    disabled={isInstalling || serviceActionLoading !== null}
                    title={
                      serviceInfo?.upgradeRecommended
                        ? `Nâng cấp AIStudio2API lên bản fork tối ưu ${serviceInfo?.recommendedVersion || "v0.4.1"} (giữ nguyên toàn bộ tài khoản)`
                        : `Kiểm tra & cập nhật lại AIStudio2API từ ${serviceInfo?.githubRepo || "Rynne25/AIStudio2API"}`
                    }
                  >
                    {isInstalling
                      ? "Đang cập nhật..."
                      : serviceInfo?.upgradeRecommended
                        ? `Cập nhật ${serviceInfo?.recommendedVersion || "v0.4.1"}`
                        : "Cập nhật"}
                  </Button>
                )}
              </>
            )}

            <Button
              size="sm"
              icon="person_add"
              onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
              disabled={!isReachable}
            >
              Thêm Google
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={handleBulkRefresh}
              disabled={refreshing || !isReachable}
            >
              {refreshing ? "Đang quét..." : "Làm mới"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="settings"
              onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
              title="Cấu hình AIStudio2API"
            />
          </div>
        </div>

        {/* Service error message */}
        {(serviceError || serviceInfo?.installError) && (
          <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-500 dark:text-rose-200 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-rose-500 dark:text-rose-300 shrink-0 mt-0.5">error</span>
                <span className="whitespace-pre-wrap break-words">{serviceError || serviceInfo?.installError}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button size="xs" variant="secondary" onClick={() => setShowManualInstall((v) => !v)}>
                  Cài file cục bộ
                </Button>
                <Button size="xs" variant="secondary" onClick={() => handleServiceAction("setup", { async: true })}>
                  Thử lại
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* First-time Onboarding / Auto-Install & Upgrade Progress Banner */}
        {!isProbing && ((!isInstalled && !isConnected) || isInstalling) && (
          <div className="mt-4 rounded-xl border border-indigo-400/22 bg-indigo-500/[0.08] p-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-[24px] text-indigo-300 shrink-0 mt-0.5">
                  {isInstalling ? "downloading" : "rocket_launch"}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {isInstalling
                      ? "Đang tự động cài đặt & thiết lập AIStudio2API..."
                      : "Thiết lập tự động AIStudio2API cho máy mới"}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isInstalling
                      ? serviceInfo?.installMessage || "Đang tải gói cài đặt trực tiếp từ GitHub Releases..."
                      : "Nhấn nút bên cạnh để 9Router tự tải bản mới nhất (không qua API rate-limit), giải nén và khởi chạy trên cổng 2048."}
                  </p>
                </div>
              </div>
              {!isInstalling && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="folder_open"
                    onClick={() => setShowManualInstall((v) => !v)}
                  >
                    File cục bộ
                  </Button>
                  <Button
                    size="sm"
                    icon="download"
                    onClick={() => handleServiceAction("setup", { async: true })}
                    className="shrink-0"
                  >
                    Cài đặt & Khởi chạy (1-Click)
                  </Button>
                </div>
              )}
            </div>
            {showManualInstall && !isInstalling && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/[0.08]">
                <Input
                  value={manualFilePath}
                  onChange={(e) => setManualFilePath(e.target.value)}
                  placeholder="Dán đường dẫn tệp .zip hoặc aistudio2api.exe trên máy (VD: C:\Users\...\aistudio2api-windows-amd64.zip)"
                  className="flex-1 text-xs font-mono"
                />
                <Button
                  size="sm"
                  icon="install_desktop"
                  disabled={!manualFilePath.trim() || serviceActionLoading !== null}
                  onClick={async () => {
                    await handleServiceAction("install-manual", { filePath: manualFilePath.trim(), autoStart: true });
                    setManualFilePath("");
                    setShowManualInstall(false);
                  }}
                >
                  Cài từ tệp này
                </Button>
              </div>
            )}
            {isInstalling && (
              <div className="w-full">
                <div className="flex items-center justify-between text-[11px] font-mono text-sky-500 dark:text-sky-200 mb-1">
                  <span>{serviceInfo?.installStage || "installing"}</span>
                  <span>{serviceInfo?.installProgress || 10}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.max(8, Number(serviceInfo?.installProgress || 10))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3 Compact Horizontal Frosted Glass KPI Wells (Zero verbose subtitle) */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3.5 border-t border-white/[0.09]">
          <div className="v25-well rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.09] border border-white/[0.14] text-white/85">
              <span className="material-symbols-outlined text-[17px]">
                group
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] text-white/55">
                Tổng tài khoản
              </span>
              <span className="text-xl font-bold tracking-tight text-white tabular-nums">
                <NumberTicker value={counts.all} />
              </span>
            </div>
          </div>

          <div className="v25-well rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#ff5c7c]/20 border border-[#ff5c7c]/35 text-[#ff758f]">
              <span className="material-symbols-outlined text-[17px]">
                gpp_maybe
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] text-white/55">
                Cần xác minh
              </span>
              <span className="text-xl font-bold tracking-tight text-white tabular-nums">
                <NumberTicker value={counts.verification_required + counts.restricted} />
              </span>
            </div>
          </div>

          <div className="v25-well rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#7c3aed]/22 border border-[#7c3aed]/40 text-[#c084fc]">
              <span className="material-symbols-outlined text-[17px]">
                check
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] text-white/55">
                Sẵn sàng ({counts.ready}/{counts.all})
              </span>
              <span className="text-xl font-bold tracking-tight text-white tabular-nums">
                {counts.all > 0 ? Math.round((counts.ready / counts.all) * 100) : 0}%
              </span>
            </div>
          </div>
        </div>

        {/* Verification Required Alert Banner */}
        {(counts.verification_required > 0 || counts.restricted > 0) && (
          <div className="mt-3 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <span className="material-symbols-outlined text-[17px] text-amber-300">verified_user</span>
              <span>
                <strong>{counts.verification_required}</strong> cần xác minh
                {counts.restricted > 0 ? <> · <strong>{counts.restricted}</strong> bị hạn chế</> : null}
                {" "}(tự động bỏ qua)
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {counts.verification_required > 0 && (
                <Button size="xs" variant="secondary" onClick={() => setActiveFilter("verification_required")}>
                  Lọc ({counts.verification_required})
                </Button>
              )}
              {counts.verifyingEnabled > 0 && (
                <Button
                  size="xs"
                  variant="danger"
                  icon="power_settings_new"
                  onClick={handleDisableAllVerifying}
                  disabled={disablingVerifying}
                >
                  {disablingVerifying ? "Đang tắt..." : `Tắt hết (${counts.verifyingEnabled})`}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Active task alert if any */}
        {activeTasks.length > 0 && (
          <div className="mt-4 p-3 rounded-xl bg-sky-500/10 border border-sky-400/30 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-sky-200">
              <span className="size-2 rounded-full bg-sky-400 animate-ping" />
              <span className="font-semibold">Nhiệm vụ đang chạy ({activeTasks[0].kind}):</span>
              <span>
                {activeTasks[0].items?.map((i) => i.label || i.step || "Đang xử lý").join(", ")}
              </span>
            </div>
            <Badge variant="default" className="text-[10px]">
              {activeTasks[0].state}
            </Badge>
          </div>
        )}
      </section>

      {/* V25 Screenshot 5 Master-Detail Accounts Workspace */}
      <section className="v25-bento p-3.5 sm:p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
          {/* LEFT MASTER COLUMN (8 cols): White Active Pill Tabs + Frosted Glass Table */}
          <div className="md:col-span-8 flex flex-col gap-3 min-w-0">
            {/* Toolbar: Smoked Frosted Glass Pill Filter + Compact Search */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-white/[0.10] bg-white/[0.03] p-1">
                {FILTER_TABS.map((tab) => {
                  const active = activeFilter === tab.key;
                  const count = counts[tab.key] || 0;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveFilter(tab.key)}
                      className={cn(
                        "flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-all cursor-pointer",
                        active
                          ? "border border-violet-400/32 bg-violet-500/22 text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                          : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          "font-mono text-[10px] tabular-nums",
                          active ? "text-violet-200" : "text-slate-500"
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="relative w-full sm:w-44">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-white/45 text-[15px]">
                    search
                  </span>
                  <input
                    type="text"
                    placeholder="Tìm email..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="v25-well w-full rounded-full pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-white/30 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Table Area */}
            {loading ? (
              <div className="py-12 text-center text-xs text-white/55">
                Đang tải danh sách tài khoản...
              </div>
            ) : filteredAccounts.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <span className="material-symbols-outlined text-[28px] text-white/45">
                  account_circle
                </span>
                <p className="text-sm font-medium text-white/85">
                  {searchQuery ? "Không có kết quả khớp" : "Chưa có tài khoản Google nào"}
                </p>
                {!searchQuery && (
                  <Button
                    size="sm"
                    icon="person_add"
                    onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
                  >
                    Thêm tài khoản
                  </Button>
                )}
              </div>
            ) : (
              <div
                ref={accountTableRef}
                className="max-h-[420px] overflow-x-auto overflow-y-auto custom-scrollbar rounded-2xl v25-well"
              >
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#0d101b]">
                    <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-white/50 font-semibold">
                      <th className="py-2.5 px-3.5">Tài khoản</th>
                      <th className="py-2.5 px-3">Gói</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 px-3 text-right">Models</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {accountTopSpacer > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={4}
                          style={{
                            height: accountTopSpacer,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                    {filteredAccounts
                      .slice(accountStartIndex, accountEndIndex)
                      .map((acc, localIdx) => {
                        const idx = accountStartIndex + localIdx;
                        return (
                          <AccountTableRow
                            key={acc.id}
                            acc={acc}
                            idx={idx}
                            isSelected={selectedAccount?.id === acc.id}
                            onSelect={setSelectedId}
                          />
                        );
                      })}
                    {accountBottomSpacer > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={4}
                          style={{
                            height: accountBottomSpacer,
                            padding: 0,
                            border: 0,
                          }}
                        />
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* RIGHT DETAIL PANEL (4 cols): Luminous Elevated Frosted Glass Inspector Card */}
          <aside className="md:col-span-4 v25-card-elev p-4 flex flex-col gap-3.5">
            {selectedAccount ? (
              (() => {
                const acc = selectedAccount;
                const isVerif = Boolean(acc.verification_required);
                const isDisabled = acc.enabled === false || acc.state === "disabled";
                const isRestricted =
                  !isVerif &&
                  (acc.state === "restricted" ||
                    (acc.message && acc.message.includes("受限")));
                const isReady = acc.enabled !== false && acc.state === "ready" && !isVerif;
                const isRefreshing = actionLoadingMap[`${acc.id}_refresh`];
                const isLoggingIn = actionLoadingMap[`${acc.id}_login`];
                const isVerifying = actionLoadingMap[`${acc.id}_verify`];
                const isToggling = actionLoadingMap[`${acc.id}_toggle`];
                const isDeleting = actionLoadingMap[`${acc.id}_delete`];
                const modelCount = Array.isArray(acc.models) ? acc.models.length : 52;

                return (
                  <>
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.10]">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/50">
                          Chi tiết tài khoản
                        </span>
                        <h3
                          className="mt-0.5 text-sm font-bold text-white break-all leading-snug"
                          title={acc.id}
                        >
                          {acc.label || acc.id}
                        </h3>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
                          isReady
                            ? "bg-emerald-500/20 border border-emerald-400/35 text-emerald-200"
                            : isVerif
                              ? "bg-[#3355ff]/25 border border-[#5c82ff]/40 text-sky-200"
                              : "bg-rose-500/20 border border-rose-400/35 text-rose-200"
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            isReady
                              ? "bg-emerald-400"
                              : isVerif
                                ? "bg-sky-400"
                                : "bg-rose-400"
                          )}
                        />
                        {isReady
                          ? "Sẵn sàng"
                          : isVerif
                            ? "Verify"
                            : isDisabled
                              ? "Đã tắt"
                              : "Hạn chế"}
                      </span>
                    </div>

                    {/* Recessed Glass Metric Grid */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="v25-well rounded-xl p-2.5">
                        <span className="block text-[10px] text-white/50">Gói</span>
                        <span className="mt-0.5 block font-mono text-xs font-bold text-white">
                          {acc.benefit_tier === "Pro" ? "★ Google Pro" : "Free"}
                        </span>
                      </div>
                      <div className="v25-well rounded-xl p-2.5">
                        <span className="block text-[10px] text-white/50">Models</span>
                        <span className="mt-0.5 block font-mono text-xs font-bold text-white tabular-nums">
                          {modelCount}
                        </span>
                      </div>
                      <div className="v25-well rounded-xl p-2.5">
                        <span className="block text-[10px] text-white/50">Proxy</span>
                        <span className="mt-0.5 block font-mono text-xs font-bold text-white truncate">
                          {acc.proxy || "Direct"}
                        </span>
                      </div>
                      <div className="v25-well rounded-xl p-2.5">
                        <span className="block text-[10px] text-white/50">Vùng</span>
                        <span className="mt-0.5 block font-mono text-xs font-bold text-white">
                          {acc.locale || "vi-VN"}
                        </span>
                      </div>
                    </div>

                    {/* Frosted Action Pills */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleState(acc)}
                        disabled={isToggling}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-full bg-[#7c3aed] hover:bg-[#6d28d9] px-3 py-1.5 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(124,58,237,0.32)] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {isDisabled ? "play_arrow" : "check"}
                        </span>
                        <span>{isDisabled ? "Bật" : "Đang bật"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleAccountAction(
                            acc.id,
                            isVerif || isRestricted ? "verify" : "login"
                          )
                        }
                        disabled={isVerifying || isLoggingIn}
                        className="v25-well hover:bg-white/[0.12] inline-flex items-center justify-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-white/85 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          verified_user
                        </span>
                        <span>{isVerif ? "Verify" : "Login"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAccountAction(acc.id, "refresh")}
                        disabled={isRefreshing}
                        title="Làm mới tài khoản"
                        className="v25-well hover:bg-white/[0.12] inline-flex size-7.5 items-center justify-center rounded-full text-white/80 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span
                          className={cn(
                            "material-symbols-outlined text-[14px]",
                            isRefreshing && "animate-spin"
                          )}
                        >
                          refresh
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAccount(acc.id)}
                        disabled={isDeleting}
                        title="Xóa tài khoản"
                        className="v25-well hover:bg-rose-500/20 hover:text-rose-200 inline-flex size-7.5 items-center justify-center rounded-full text-white/60 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          delete
                        </span>
                      </button>
                    </div>
                  </>
                );
              })()
            ) : (
              <div className="v25-well rounded-2xl p-6 text-center text-xs text-white/55">
                Chọn tài khoản để xem chi tiết.
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* Model Catalog and Capabilities */}
      <CustomConfigCard providerId={providerId} />

      <ProviderModelsCard
        providerId={providerId}
        providerMeta={providerMeta}
        connections={connections}
        copied={copied}
        onCopy={copy}
        getCaps={getCaps}
        modelsState={modelsState}
        thinkingMode="auto"
        onOpenAddCustomModel={() => modalState.setShowAddCustomModel?.(true)}
      />
    </div>
  );
}

AIStudio2ApiHangar.propTypes = {
  providerId: PropTypes.string,
  providerMeta: PropTypes.object,
  connections: PropTypes.array,
  modelsState: PropTypes.object,
  modalState: PropTypes.object,
  copied: PropTypes.string,
  copy: PropTypes.func,
  getCaps: PropTypes.func,
  actions: PropTypes.object,
};
