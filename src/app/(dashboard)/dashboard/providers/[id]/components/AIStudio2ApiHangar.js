"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Image from "next/image";
import PropTypes from "prop-types";
import { Button, Input, Badge, Toggle } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import { cn } from "@/shared/utils/cn";
import ProviderModelsCard from "./ProviderModelsCard";
import CustomConfigCard from "../CustomConfigCard";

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
  const [serverStatus, setServerStatus] = useState(null);
  const [serviceInfo, setServiceInfo] = useState(null);
  const [serviceActionLoading, setServiceActionLoading] = useState(null);
  const [serviceError, setServiceError] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [disablingVerifying, setDisablingVerifying] = useState(false);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [actionLoadingMap, setActionLoadingMap] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [viewMode, setViewMode] = useState("table"); // "table" | "cards"
  const [activeTasks, setActiveTasks] = useState([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState(new Set());

  // Fetch status, local process manager state, and accounts from AIStudio2API
  const fetchAIStudioData = useCallback(async () => {
    try {
      const [statusRes, svcRes, accRes, taskRes] = await Promise.all([
        fetch("/api/aistudio2api/status").then((r) => r.json()).catch(() => null),
        fetch("/api/aistudio2api/service").then((r) => r.json()).catch(() => null),
        fetch("/api/aistudio2api/accounts").then((r) => r.json()).catch(() => null),
        fetch("/api/aistudio2api/tasks").then((r) => r.json()).catch(() => null),
      ]);

      if (statusRes) setServerStatus(statusRes);
      if (svcRes) setServiceInfo(svcRes);
      if (accRes && Array.isArray(accRes.accounts)) {
        setAccounts(accRes.accounts);
      }
      if (taskRes && Array.isArray(taskRes.tasks)) {
        setActiveTasks(taskRes.tasks.filter((t) => t.state === "running"));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAIStudioData();
    const interval = setInterval(fetchAIStudioData, serviceInfo?.installing ? 900 : 10000);
    return () => clearInterval(interval);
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
    const nextState = account.enabled && account.state === "ready" ? "disabled" : "ready";
    setActionLoadingMap((prev) => ({ ...prev, [`${account.id}_toggle`]: true }));
    try {
      const res = await fetch(`/api/aistudio2api/accounts/${encodeURIComponent(account.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: nextState }),
      });
      if (res.ok) {
        await fetchAIStudioData();
        actions.onRefresh?.();
      }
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

  const isConnected =
    (serverStatus?.connected !== false && Boolean(serverStatus?.running)) ||
    Boolean(serviceInfo?.running);
  const isInstalled = Boolean(serviceInfo?.installed) || isConnected;
  const isInstalling = Boolean(serviceInfo?.installing) || serviceActionLoading === "setup";

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      {/* AIStudio2API Header Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.12] bg-gradient-to-b from-[rgba(18,28,62,0.85)] via-[rgba(12,20,46,0.90)] to-[rgba(8,15,35,0.95)] p-5 backdrop-blur-xl shadow-xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="relative size-12 shrink-0 rounded-2xl border border-sky-400/30 bg-sky-500/10 p-2 flex items-center justify-center shadow-inner">
              <Image
                src="/providers/aistudio2api.png"
                alt="AIStudio2API"
                width={32}
                height={32}
                className="object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <span className="material-symbols-outlined text-sky-300 text-[26px] hidden only:block">
                auto_awesome
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-sky-50 sm:text-xl tracking-tight">AIStudio2API</h1>
                <Badge variant={isConnected ? "success" : isInstalling ? "default" : "error"} className="text-[11px] gap-1 font-mono">
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      isConnected
                        ? "bg-emerald-400 animate-pulse"
                        : isInstalling
                          ? "bg-sky-400 animate-ping"
                          : "bg-rose-400"
                    )}
                  />
                  {isConnected ? "RUNNING" : isInstalling ? "SETTING UP" : isInstalled ? "STOPPED" : "NOT INSTALLED"}
                </Badge>
                {(serverStatus?.version || serviceInfo?.installedVersion) && (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {serverStatus?.version || serviceInfo?.installedVersion}
                  </span>
                )}
                {isConnected && serviceInfo?.camoufoxReady && (
                  <span className="rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                    Camoufox Ready
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 mt-1">
                <span>
                  Host: <span className="font-mono text-sky-200">{serverStatus?.origin || serviceInfo?.origin || "http://127.0.0.1:2048"}</span>
                </span>
                <span>• {accounts.length} tài khoản Google trong Pool</span>
                {serviceInfo?.isLoopback !== false && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(serviceInfo?.autoStart)}
                      onChange={(e) => handleServiceAction("toggle-autostart", { autoStart: e.target.checked })}
                      disabled={serviceActionLoading !== null}
                      className="size-3.5 rounded border-white/25 bg-white/5 accent-sky-400 cursor-pointer"
                    />
                    <span>Tự động bật cùng 9Router</span>
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {serviceInfo?.isLoopback !== false && (
              <>
                {!isConnected ? (
                  <Button
                    size="sm"
                    icon={isInstalling ? "hourglass_top" : "play_arrow"}
                    onClick={() => handleServiceAction(isInstalled ? "start" : "setup", { async: !isInstalled })}
                    disabled={isInstalling || serviceActionLoading !== null}
                    className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-lg shadow-emerald-500/20 font-semibold"
                  >
                    {isInstalling
                      ? "Đang cài đặt..."
                      : isInstalled
                        ? serviceActionLoading === "start"
                          ? "Đang bật..."
                          : "Bật AIStudio2API"
                        : "Cài đặt & Bật ngay"}
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="restart_alt"
                      onClick={() => handleServiceAction("restart")}
                      disabled={serviceActionLoading !== null}
                      title="Khởi động lại dịch vụ AIStudio2API"
                    >
                      {serviceActionLoading === "restart" ? "Đang khởi động lại..." : "Khởi động lại"}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon="stop_circle"
                      onClick={() => handleServiceAction("stop", { disableAutoStart: false })}
                      disabled={serviceActionLoading !== null}
                      title="Tắt dịch vụ AIStudio2API"
                    >
                      {serviceActionLoading === "stop" ? "Đang tắt..." : "Tắt dịch vụ"}
                    </Button>
                  </>
                )}
              </>
            )}

            <Button
              size="sm"
              icon="person_add"
              onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
              disabled={!isConnected}
              className="bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white shadow-lg shadow-sky-500/20 font-semibold disabled:opacity-50"
            >
              Thêm tài khoản Google
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={handleBulkRefresh}
              disabled={refreshing || !isConnected}
            >
              {refreshing ? "Đang làm mới..." : "Làm mới tất cả"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="settings"
              onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
              title="Cấu hình Host URL và API Key của AIStudio2API"
            >
              Cấu hình
            </Button>
          </div>
        </div>

        {/* Service error message */}
        {(serviceError || serviceInfo?.installError) && (
          <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-rose-300">error</span>
              <span>{serviceError || serviceInfo?.installError}</span>
            </div>
            <Button size="xs" variant="secondary" onClick={() => handleServiceAction("setup", { async: true })}>
              Thử lại
            </Button>
          </div>
        )}

        {/* First-time Onboarding / Auto-Install Progress Banner */}
        {(!isInstalled || isInstalling) && !isConnected && (
          <div className="mt-4 rounded-xl border border-sky-400/30 bg-sky-500/10 p-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-[24px] text-sky-300 shrink-0 mt-0.5">
                  {isInstalling ? "downloading" : "rocket_launch"}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-sky-100">
                    {isInstalling
                      ? "Đang tự động cài đặt & thiết lập AIStudio2API..."
                      : "Thiết lập tự động AIStudio2API cho máy mới"}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {isInstalling
                      ? serviceInfo?.installMessage || "Đang tải gói cài đặt từ GitHub Releases..."
                      : "Máy này chưa cài đặt AIStudio2API. Nhấn nút bên cạnh để 9Router tự động tải bản mới nhất, cấu hình thư mục và khởi chạy trên cổng 2048."}
                  </p>
                </div>
              </div>
              {!isInstalling && (
                <Button
                  size="sm"
                  icon="download"
                  onClick={() => handleServiceAction("setup", { async: true })}
                  className="bg-sky-500 hover:bg-sky-400 text-white font-semibold shrink-0"
                >
                  Cài đặt & Khởi chạy (1-Click)
                </Button>
              )}
            </div>
            {isInstalling && (
              <div className="w-full">
                <div className="flex items-center justify-between text-[11px] font-mono text-sky-200 mb-1">
                  <span>{serviceInfo?.installStage || "installing"}</span>
                  <span>{serviceInfo?.installProgress || 10}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.max(8, Number(serviceInfo?.installProgress || 10))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* HUD Numbers Bar */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-4 border-t border-white/[0.08]">
          <div className="flex flex-col p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            <span className="text-[11px] font-medium text-slate-400">Tổng tài khoản</span>
            <span className="text-xl font-bold font-mono text-sky-100">
              <NumberTicker value={counts.all} />
            </span>
          </div>
          <div className="flex flex-col p-2.5 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/20">
            <span className="text-[11px] font-medium text-emerald-300">Sẵn sàng (Ready)</span>
            <span className="text-xl font-bold font-mono text-emerald-200">
              <NumberTicker value={counts.ready} />
            </span>
          </div>
          <div className="flex flex-col p-2.5 rounded-xl bg-indigo-500/[0.04] border border-indigo-500/20">
            <span className="text-[11px] font-medium text-indigo-300">Gói Pro</span>
            <span className="text-xl font-bold font-mono text-indigo-200">
              <NumberTicker value={counts.pro} />
            </span>
          </div>
          <div className="flex flex-col p-2.5 rounded-xl bg-sky-500/[0.04] border border-sky-500/20">
            <span className="text-[11px] font-medium text-sky-300">Số Model</span>
            <span className="text-xl font-bold font-mono text-sky-200">
              <NumberTicker value={modelsState.models?.length || 46} />
            </span>
          </div>
        </div>

        {/* Verification Required Alert Banner */}
        {(counts.verification_required > 0 || counts.restricted > 0) && (
          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <span className="material-symbols-outlined text-[18px] text-amber-300">verified_user</span>
              <span>
                Phát hiện <strong>{counts.verification_required}</strong> tài khoản cần xác minh (Verification required)
                {counts.restricted > 0 ? <> và <strong>{counts.restricted}</strong> tài khoản bị hạn chế</> : null}.
                {" "}9Router tự động bỏ qua và <strong>không gửi request</strong> tới các tài khoản này.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {counts.verification_required > 0 && (
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => setActiveFilter("verification_required")}
                >
                  Xem danh sách ({counts.verification_required})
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

      {/* Accounts Fleet Manager */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 sm:p-5 backdrop-blur-xl shadow-xl">
        {/* Toolbar: Filters, Search, View switch */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab.key;
              const count = counts[tab.key] || 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "bg-sky-400/20 text-sky-100 border border-sky-300/35 shadow-sm font-semibold"
                      : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent"
                  )}
                >
                  <span>{tab.label}</span>
                  <span className={cn("px-1.5 py-0.2 rounded-md font-mono text-[10px]", active ? "bg-sky-400/30 text-sky-100" : "bg-white/[0.06] text-slate-400")}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                search
              </span>
              <input
                type="text"
                placeholder="Tìm email tài khoản..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/20 pl-9 pr-3 py-1.5 text-xs text-text-main focus:border-sky-400/50 focus:outline-none"
              />
            </div>
            <div className="flex items-center rounded-xl border border-white/10 bg-black/20 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={cn(
                  "p-1.5 rounded-lg text-slate-400 transition-all",
                  viewMode === "table" ? "bg-white/10 text-sky-200 shadow-sm" : "hover:text-slate-200"
                )}
                title="Dạng bảng"
              >
                <span className="material-symbols-outlined text-[18px]">table_rows</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={cn(
                  "p-1.5 rounded-lg text-slate-400 transition-all",
                  viewMode === "cards" ? "bg-white/10 text-sky-200 shadow-sm" : "hover:text-slate-200"
                )}
                title="Dạng thẻ"
              >
                <span className="material-symbols-outlined text-[18px]">grid_view</span>
              </button>
            </div>
          </div>
        </div>

        {/* Accounts Content */}
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Đang tải danh sách tài khoản AIStudio2API...</div>
        ) : filteredAccounts.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
            <div className="size-12 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-slate-400">
              <span className="material-symbols-outlined text-[24px]">account_circle</span>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">Không tìm thấy tài khoản Google nào</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {searchQuery ? "Không có kết quả khớp với tìm kiếm." : "Hãy bấm 'Thêm tài khoản Google' để đăng nhập bằng Trình duyệt, Chrome, Cookie hoặc Antidetect."}
              </p>
            </div>
            {!searchQuery && (
              <Button
                size="sm"
                icon="person_add"
                onClick={() => modalState.setShowAIStudio2ApiModal?.(true)}
              >
                Thêm tài khoản ngay
              </Button>
            )}
          </div>
        ) : viewMode === "table" ? (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 font-medium">
                  <th className="py-2.5 px-3">Tài khoản</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  <th className="py-2.5 px-3">Cấp độ</th>
                  <th className="py-2.5 px-3">Egress / Proxy</th>
                  <th className="py-2.5 px-3">Múi giờ / Ngôn ngữ</th>
                  <th className="py-2.5 px-3">Số Model</th>
                  <th className="py-2.5 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredAccounts.map((acc) => {
                  const isVerif = Boolean(acc.verification_required);
                  const isDisabled = acc.enabled === false || acc.state === "disabled";
                  const isRestricted = !isVerif && (acc.state === "restricted" || (acc.message && acc.message.includes("受限")));
                  const isReady = acc.enabled !== false && acc.state === "ready" && !isVerif;
                  const isRefreshing = actionLoadingMap[`${acc.id}_refresh`];
                  const isLoggingIn = actionLoadingMap[`${acc.id}_login`];
                  const isVerifying = actionLoadingMap[`${acc.id}_verify`];
                  const isToggling = actionLoadingMap[`${acc.id}_toggle`];
                  const isDeleting = actionLoadingMap[`${acc.id}_delete`];
                  const showReason = expandedReasonId === acc.id;

                  return (
                    <tr key={acc.id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="size-8 rounded-full bg-gradient-to-tr from-sky-500/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center font-bold text-sky-200 text-xs shrink-0">
                            {acc.id.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-sky-100 truncate">{acc.label || acc.id}</p>
                            {acc.note && <p className="text-[10px] text-slate-400 truncate">{acc.note}</p>}
                            {showReason && acc.message && (
                              <p className="text-[11px] text-amber-300/90 mt-1 max-w-md break-words bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
                                {acc.message}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isDisabled ? (
                            <Badge variant="outline" className="text-[10px] text-slate-400">
                              Đã tắt{isVerif ? " (Verify)" : ""}
                            </Badge>
                          ) : isVerif ? (
                            <Badge variant="warning" className="text-[10px]">Verification required</Badge>
                          ) : isRestricted ? (
                            <Badge variant="error" className="text-[10px]">Bị hạn chế</Badge>
                          ) : isReady ? (
                            <Badge variant="success" className="text-[10px]">Ready</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-slate-400">{acc.state || "Unknown"}</Badge>
                          )}
                          {acc.message && (
                            <button
                              type="button"
                              onClick={() => setExpandedReasonId(showReason ? null : acc.id)}
                              className="text-[10px] text-sky-300 underline hover:text-sky-200 cursor-pointer"
                              title={acc.message}
                            >
                              {showReason ? "Ẩn lý do" : "Reason"}
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <Badge variant={acc.benefit_tier === "Pro" ? "success" : "default"} className="text-[10px] font-medium">
                          {acc.benefit_tier === "Pro" ? "★ Pro" : "Free"}
                        </Badge>
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px] text-slate-300">
                        {acc.proxy || "Trực tiếp (Direct)"}
                      </td>

                      <td className="py-3 px-3 text-[11px] text-slate-400">
                        {acc.locale || "vi-VN"} • {acc.timezone || "Asia/Ho_Chi_Minh"}
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px] text-sky-200">
                        {Array.isArray(acc.models) ? acc.models.length : 0} models
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {(isVerif || isRestricted) && (
                            <Button
                              size="xs"
                              onClick={() => handleAccountAction(acc.id, "verify")}
                              disabled={isVerifying}
                              className="bg-sky-600 hover:bg-sky-500 text-white text-[11px] px-2.5"
                              title="Mở trang xác minh tài khoản Google"
                            >
                              {isVerifying ? "Đang mở..." : "Verify"}
                            </Button>
                          )}
                          <Button
                            size="xs"
                            variant="ghost"
                            icon="refresh"
                            onClick={() => handleAccountAction(acc.id, "refresh")}
                            disabled={isRefreshing}
                            title="Làm mới token và models"
                          />
                          <Button
                            size="xs"
                            variant="ghost"
                            icon="login"
                            onClick={() => handleAccountAction(acc.id, "login")}
                            disabled={isLoggingIn}
                            title="Đăng nhập lại qua trình duyệt Camoufox"
                          />
                          <Button
                            size="xs"
                            variant="ghost"
                            icon={!isDisabled ? "toggle_on" : "toggle_off"}
                            onClick={() => handleToggleState(acc)}
                            disabled={isToggling}
                            className={!isDisabled ? "text-emerald-400" : "text-slate-500"}
                            title={!isDisabled ? "Tắt tài khoản (không gửi request tới)" : "Bật lại tài khoản"}
                          />
                          <Button
                            size="xs"
                            variant="ghost"
                            icon="delete"
                            onClick={() => handleDeleteAccount(acc.id)}
                            disabled={isDeleting}
                            className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                            title="Xóa tài khoản"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-2">
            {filteredAccounts.map((acc) => {
              const isVerif = Boolean(acc.verification_required);
              const isDisabled = acc.enabled === false || acc.state === "disabled";
              const isRestricted = !isVerif && (acc.state === "restricted" || (acc.message && acc.message.includes("受限")));
              const isReady = acc.enabled !== false && acc.state === "ready" && !isVerif;
              const isRefreshing = actionLoadingMap[`${acc.id}_refresh`];
              const isLoggingIn = actionLoadingMap[`${acc.id}_login`];
              const isVerifying = actionLoadingMap[`${acc.id}_verify`];
              const isToggling = actionLoadingMap[`${acc.id}_toggle`];
              const isDeleting = actionLoadingMap[`${acc.id}_delete`];

              return (
                <div
                  key={acc.id}
                  className={cn(
                    "flex flex-col justify-between p-3.5 rounded-xl border transition-all",
                    isReady
                      ? "bg-white/[0.02] border-white/10 hover:border-sky-400/30"
                      : "bg-white/[0.01] border-white/[0.05] opacity-75"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="size-9 rounded-xl bg-gradient-to-tr from-sky-500/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center font-bold text-sky-200 text-sm shrink-0">
                        {acc.id.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-sky-100 truncate">{acc.label || acc.id}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Badge variant={acc.benefit_tier === "Pro" ? "success" : "default"} className="text-[10px]">
                            {acc.benefit_tier === "Pro" ? "★ Pro" : "Free"}
                          </Badge>
                          {isDisabled ? (
                            <Badge variant="outline" className="text-[10px] text-slate-400">
                              Đã tắt{isVerif ? " (Verify)" : ""}
                            </Badge>
                          ) : isVerif ? (
                            <Badge variant="warning" className="text-[10px]">Verification required</Badge>
                          ) : isRestricted ? (
                            <Badge variant="error" className="text-[10px]">Bị hạn chế</Badge>
                          ) : isReady ? (
                            <Badge variant="success" className="text-[10px]">Ready</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-slate-400">{acc.state || "Unknown"}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="my-3 pt-2 border-t border-white/[0.06] text-[11px] space-y-1 text-slate-400">
                    <div className="flex justify-between">
                      <span>Proxy / Xuất:</span>
                      <span className="font-mono text-slate-300">{acc.proxy || "Trực tiếp"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Múi giờ / Ngôn ngữ:</span>
                      <span>{acc.locale || "vi-VN"} • {acc.timezone || "Asia/Ho_Chi_Minh"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Số Model:</span>
                      <span className="font-mono text-sky-200">{Array.isArray(acc.models) ? acc.models.length : 0} models</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="refresh"
                        onClick={() => handleAccountAction(acc.id, "refresh")}
                        disabled={isRefreshing}
                        title="Làm mới"
                      />
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="login"
                        onClick={() => handleAccountAction(acc.id, "login")}
                        disabled={isLoggingIn}
                        title="Đăng nhập lại qua trình duyệt"
                      />
                      {(isVerif || isRestricted) && (
                        <Button
                          size="xs"
                          variant="ghost"
                          icon="verified_user"
                          onClick={() => handleAccountAction(acc.id, "verify")}
                          disabled={isVerifying}
                          className="text-amber-300"
                          title="Xác minh"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        icon={isReady ? "toggle_on" : "toggle_off"}
                        onClick={() => handleToggleState(acc)}
                        disabled={isToggling}
                        className={isReady ? "text-emerald-400" : "text-slate-500"}
                      />
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="delete"
                        onClick={() => handleDeleteAccount(acc.id)}
                        disabled={isDeleting}
                        className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
