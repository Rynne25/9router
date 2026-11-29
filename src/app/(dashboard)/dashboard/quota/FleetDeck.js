"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  ACCOUNT_FILTER_OPTIONS,
  HEALTH_FILTER_OPTIONS,
  QUOTA_SORT_OPTIONS,
  TIER_FILTER_OPTIONS,
  providerLabel,
} from "../usage/components/ProviderLimits/utils";
import { useProviderLimitsData } from "../usage/components/ProviderLimits/hooks/useProviderLimitsData";
import { useQuotaAutoRefresh } from "../usage/components/ProviderLimits/hooks/useQuotaAutoRefresh";
import { useConnectionQuickActions } from "../usage/components/ProviderLimits/hooks/useConnectionQuickActions";
import FleetTelemetryStrip from "./components/FleetTelemetryStrip";
import AccountCoreTile from "./components/AccountCoreTile";
import EqualizerMatrix from "./components/EqualizerMatrix";
import InspectorDrawer from "./components/InspectorDrawer";
import { computeFleetTelemetry } from "./components/quotaTelemetry";

const VIEW_MODE_STORAGE_KEY = "9r_quota_deck_view_v2";

function ActionButton({ icon, label, onClick, disabled, busy, tone = "default", title }) {
  const toneCls =
    tone === "danger"
      ? "text-rose-300 hover:border-rose-400/40 hover:bg-rose-500/12"
      : "text-text-main hover:border-sky-400/45 hover:bg-sky-400/10 hover:text-sky-200";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`glass-well flex items-center gap-1.5 h-8 px-3 rounded-xl border border-white/10 text-xs font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${toneCls}`}
    >
      <span
        suppressHydrationWarning
        translate="no"
        className={`material-symbols-outlined notranslate text-[15px] ${busy ? "animate-spin" : ""}`}
      >
        {busy ? "progress_activity" : icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

function SelectField({ value, onChange, options, label, className = "" }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`glass-well h-8 rounded-xl px-2.5 text-xs text-text-main outline-none focus:border-sky-400/50 ${className}`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export default function FleetDeck() {
  const notify = useNotificationStore();
  const { copied, copy } = useCopyToClipboard();
  const [providerFilter, setProviderFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [latency, setLatency] = useState({});
  const [testingId, setTestingId] = useState(null);
  const [copyBusyId, setCopyBusyId] = useState(null);
  const [assigningId, setAssigningId] = useState(null);
  const [warmingAll, setWarmingAll] = useState(false);
  const [viewMode, setViewMode] = useState("grid");

  // Hydrate view mode from localStorage without hydration mismatch
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === "grid" || saved === "matrix") {
        setViewMode(saved);
      }
    } catch {}
  }, []);

  const handleSetViewMode = useCallback((mode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {}
  }, []);

  const data = useProviderLimitsData({ providerFilter });
  const { refreshingAll, refreshAll } = useQuotaAutoRefresh({
    fetchConnections: data.fetchConnections,
    fetchQuota: data.fetchQuota,
    page: data.page,
    setLoading: data.setLoading,
    setErrors: data.setErrors,
    setQuotaData: data.setQuotaData,
    markUpdated: data.markUpdated,
  });
  const actions = useConnectionQuickActions({
    sortedConnections: data.sortedConnections,
    quotaData: data.quotaData,
    errors: data.errors,
    setErrors: data.setErrors,
    autoPingConfigs: data.autoPingConfigs,
    setAutoPingConfigs: data.setAutoPingConfigs,
    page: data.page,
    fetchConnections: data.fetchConnections,
    fetchQuota: data.fetchQuota,
    refreshConnectionAndQuota: data.refreshConnectionAndQuota,
    removeConnectionState: data.removeConnectionState,
    markUpdated: data.markUpdated,
  });

  const list = data.sortedConnections;
  const selectedIndex = list.findIndex((c) => c.id === selectedId);
  const selected = selectedIndex >= 0 ? list[selectedIndex] : null;

  // Aggregate fleet telemetry across all loaded connections
  const telemetry = useMemo(
    () => computeFleetTelemetry(data.connections, data.quotaData, data.errors),
    [data.connections, data.quotaData, data.errors],
  );

  const providerOptions = useMemo(
    () => [
      { value: "all", label: "Mọi nhà cung cấp" },
      ...data.providerOptions.map((p) => ({ value: p, label: providerLabel(p) })),
    ],
    [data.providerOptions],
  );

  const resetPageThen = (setter) => (value) => {
    data.setPage(1);
    setter(value);
  };

  const handleQuickFilter = useCallback(
    ({ health, account }) => {
      data.setPage(1);
      if (health !== undefined) data.setHealthFilter(health);
      if (account !== undefined) data.setAccountFilter(account);
    },
    [data],
  );

  const handleWarmupAll = useCallback(async () => {
    if (warmingAll) return;
    setWarmingAll(true);
    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Warmup tất cả thất bại");
      notify.success(result.message || "Warmup tất cả thành công");
      await refreshAll(true);
    } catch (err) {
      notify.error(err.message || "Warmup tất cả thất bại");
    } finally {
      setWarmingAll(false);
    }
  }, [notify, refreshAll, warmingAll]);

  const handleTest = useCallback(
    async (conn) => {
      setTestingId(conn.id);
      const started = performance.now();
      try {
        const res = await fetch(`/api/providers/${conn.id}/test`, { method: "POST" });
        const body = await res.json().catch(() => ({}));
        const ms = Math.round(performance.now() - started);
        setLatency((prev) => ({
          ...prev,
          [conn.id]: {
            ms,
            valid: res.ok && body.valid === true,
            error: body.error || null,
            refreshed: body.refreshed === true,
          },
        }));
        await data.fetchConnections(data.page);
      } catch (err) {
        setLatency((prev) => ({
          ...prev,
          [conn.id]: {
            ms: Math.round(performance.now() - started),
            valid: false,
            error: err.message || "Lỗi mạng",
          },
        }));
      } finally {
        setTestingId(null);
      }
    },
    [data],
  );

  const handleCopyToken = useCallback(
    async (conn) => {
      setCopyBusyId(conn.id);
      try {
        const res = await fetch("/api/oauth/antigravity/export");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = await res.json();
        const label = (conn.email || conn.name || "").trim();
        const row = Array.isArray(rows)
          ? rows.find((r) => r.email === label && r.refresh_token)
          : null;
        if (!row) throw new Error("Không tìm thấy refresh token của tài khoản này");
        copy(row.refresh_token, conn.id);
      } catch (err) {
        notify.error(err.message || "Không thể chép token");
      } finally {
        setCopyBusyId(null);
      }
    },
    [copy, notify],
  );

  const handleAssignProxy = useCallback(
    async (conn, proxyPoolId) => {
      setAssigningId(conn.id);
      try {
        const res = await fetch(`/api/providers/${conn.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proxyPoolId: proxyPoolId || null }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Gán proxy thất bại");
        notify.success(proxyPoolId ? "Đã gán proxy" : "Đã chuyển sang kết nối trực tiếp");
        await data.fetchConnections(data.page);
      } catch (err) {
        notify.error(err.message || "Gán proxy thất bại");
      } finally {
        setAssigningId(null);
      }
    },
    [data, notify],
  );

  const handleStepPrev = useCallback(() => {
    if (list.length === 0) return;
    const prevIdx = selectedIndex <= 0 ? list.length - 1 : selectedIndex - 1;
    setSelectedId(list[prevIdx].id);
  }, [list, selectedIndex]);

  const handleStepNext = useCallback(() => {
    if (list.length === 0) return;
    const nextIdx = selectedIndex >= list.length - 1 ? 0 : selectedIndex + 1;
    setSelectedId(list[nextIdx].id);
  }, [list, selectedIndex]);

  const refreshBusy = refreshingAll || data.isRevalidating;

  return (
    <div className="glass-panel-elevated flex flex-col h-[calc(100dvh-8.5rem)] min-h-[560px] rounded-2xl overflow-hidden">
      {/* 1. Fleet Telemetry Strip */}
      <FleetTelemetryStrip
        telemetry={telemetry}
        healthFilter={data.healthFilter}
        accountFilter={data.accountFilter}
        onQuickFilter={handleQuickFilter}
      />

      {/* 2. Top Filter & View Mode Rail */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-white/[0.015]">
        <div className="relative flex-1 min-w-[170px] max-w-xs">
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted"
          >
            search
          </span>
          <input
            value={data.searchQuery}
            onChange={(e) => data.setSearchQuery(e.target.value)}
            placeholder="Tìm email, provider, model..."
            className="glass-well w-full h-8 pl-8 pr-2.5 rounded-xl text-xs text-text-main placeholder:text-text-muted outline-none focus:border-sky-400/50"
          />
        </div>

        <SelectField
          label="Gói"
          value={data.tierFilter}
          onChange={resetPageThen(data.setTierFilter)}
          options={TIER_FILTER_OPTIONS}
        />
        <SelectField
          label="Tình trạng"
          value={data.healthFilter}
          onChange={resetPageThen(data.setHealthFilter)}
          options={HEALTH_FILTER_OPTIONS}
        />
        <SelectField
          label="Bật/tắt"
          value={data.accountFilter}
          onChange={resetPageThen(data.setAccountFilter)}
          options={ACCOUNT_FILTER_OPTIONS}
        />
        <SelectField
          label="Provider"
          value={providerFilter}
          onChange={resetPageThen(setProviderFilter)}
          options={providerOptions}
        />
        <SelectField
          label="Sắp xếp"
          value={data.quotaSortMode}
          onChange={data.setQuotaSortMode}
          options={QUOTA_SORT_OPTIONS}
        />

        {/* View Mode Toggle (Lưới Lõi / Ma Trận) */}
        <div className="flex items-center p-0.5 rounded-xl glass-well border border-white/10 select-none">
          <button
            type="button"
            onClick={() => handleSetViewMode("grid")}
            title="Chế độ Lưới Lõi Đồng Tâm"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              viewMode === "grid"
                ? "bg-sky-400/20 text-sky-200 border border-sky-400/40 shadow-[0_0_8px_rgba(56,189,248,0.25)]"
                : "text-text-muted hover:text-text-main"
            }`}
          >
            <span
              suppressHydrationWarning
              translate="no"
              className="material-symbols-outlined notranslate text-[14px]"
            >
              grid_view
            </span>
            <span className="hidden sm:inline">Lưới Lõi</span>
          </button>
          <button
            type="button"
            onClick={() => handleSetViewMode("matrix")}
            title="Chế độ Ma Trận Thanh Nhiên Liệu"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              viewMode === "matrix"
                ? "bg-sky-400/20 text-sky-200 border border-sky-400/40 shadow-[0_0_8px_rgba(56,189,248,0.25)]"
                : "text-text-muted hover:text-text-main"
            }`}
          >
            <span
              suppressHydrationWarning
              translate="no"
              className="material-symbols-outlined notranslate text-[14px]"
            >
              view_stream
            </span>
            <span className="hidden sm:inline">Ma Trận</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="ml-auto flex items-center gap-2">
          <ActionButton
            icon="local_fire_department"
            label="Warmup tất cả"
            onClick={handleWarmupAll}
            busy={warmingAll}
          />
          <ActionButton
            icon="refresh"
            label="Làm mới"
            onClick={() => refreshAll(true)}
            busy={refreshBusy}
          />
        </div>
      </div>

      {/* 3. Main Fleet View Area (Full Viewport, Grid or Matrix) */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {data.isInitialLoading ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
            {Array.from({ length: 15 }, (_, i) => (
              <div
                key={i}
                className="h-[88px] rounded-2xl glass-well animate-pulse border border-white/[0.05]"
              />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="p-16 text-center text-xs text-text-muted">
            Không có tài khoản nào khớp với bộ lọc.
          </div>
        ) : viewMode === "grid" ? (
          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 min-[1800px]:grid-cols-5 gap-3">
            {list.map((conn) => (
              <AccountCoreTile
                key={conn.id}
                conn={conn}
                quota={data.quotaData[conn.id]}
                error={data.errors[conn.id]}
                selected={selectedId === conn.id}
                isLoading={Boolean(data.loading[conn.id])}
                warmingUp={Boolean(actions.warmingUpIds[conn.id])}
                toggling={actions.togglingId === conn.id}
                proxyPools={data.proxyPools}
                onSelect={setSelectedId}
                onWarmup={actions.handleWarmupConnection}
                onToggle={actions.handleToggleConnectionActive}
                onRefresh={data.refreshProvider}
              />
            ))}
          </div>
        ) : (
          <EqualizerMatrix
            list={list}
            quotaData={data.quotaData}
            errors={data.errors}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onWarmup={actions.handleWarmupConnection}
            onToggle={actions.handleToggleConnectionActive}
            onRefresh={data.refreshProvider}
            warmingUpIds={actions.warmingUpIds}
            togglingId={actions.togglingId}
            loadingMap={data.loading}
            proxyPools={data.proxyPools}
          />
        )}
      </div>

      {/* 4. Pagination Footer */}
      {data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-white/[0.08] text-xs text-text-muted bg-white/[0.01]">
          <button
            type="button"
            disabled={data.page <= 1}
            onClick={() => data.setPage(data.page - 1)}
            className="glass-well px-3 py-1 rounded-lg text-xs disabled:opacity-30 hover:text-sky-300 cursor-pointer"
          >
            Trước
          </button>
          <span className="font-mono tabular-nums">
            Trang {data.page} / {data.pagination.totalPages} · {list.length} tài khoản
          </span>
          <button
            type="button"
            disabled={data.page >= data.pagination.totalPages}
            onClick={() => data.setPage(data.page + 1)}
            className="glass-well px-3 py-1 rounded-lg text-xs disabled:opacity-30 hover:text-sky-300 cursor-pointer"
          >
            Sau
          </button>
        </div>
      )}

      {/* 5. Slide-over Inspector Drawer */}
      <InspectorDrawer
        open={Boolean(selectedId && selected)}
        conn={selected}
        quota={selected ? data.quotaData[selected.id] : null}
        error={selected ? data.errors[selected.id] : null}
        isLoading={Boolean(selected && data.loading[selected.id])}
        proxyPools={data.proxyPools}
        warmingUp={Boolean(selected && actions.warmingUpIds[selected.id])}
        warmupFeedback={selected ? actions.warmupFeedback[selected.id] : null}
        toggling={Boolean(selected && actions.togglingId === selected.id)}
        latency={selected ? latency[selected.id] : null}
        testing={Boolean(selected && testingId === selected.id)}
        copyBusy={Boolean(selected && copyBusyId === selected.id)}
        copied={Boolean(selected && copied === selected.id)}
        assigningProxy={Boolean(selected && assigningId === selected.id)}
        onWarmup={actions.handleWarmupConnection}
        onTest={handleTest}
        onCopyToken={handleCopyToken}
        onAssignProxy={handleAssignProxy}
        onToggle={actions.handleToggleConnectionActive}
        onRefresh={data.refreshProvider}
        onClose={() => setSelectedId(null)}
        onPrev={handleStepPrev}
        onNext={handleStepNext}
        indexLabel={
          selectedIndex >= 0 ? `${selectedIndex + 1} / ${list.length}` : ""
        }
      />
    </div>
  );
}
