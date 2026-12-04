"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
      ? "text-rose-200 hover:border-rose-400/45 hover:bg-rose-500/15"
      : "text-sky-100 hover:border-sky-300/45 hover:from-[rgba(24,38,82,0.90)] hover:to-[rgba(15,25,56,0.94)]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`flex items-center gap-1.5 h-8 px-3 rounded-xl bg-gradient-to-b from-[rgba(18,30,66,0.82)] to-[rgba(12,20,46,0.88)] border border-white/[0.12] shadow-[inset_0_1px_0_rgba(186,230,253,0.14)] text-xs font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${toneCls}`}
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
      className={`h-8 rounded-xl px-2.5 text-xs bg-[rgba(14,22,48,0.75)] border border-white/[0.14] text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] outline-none hover:border-sky-300/35 focus:border-sky-300/55 cursor-pointer [&>option]:bg-[#0c142e] [&>option]:text-sky-100 ${className}`}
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
  const [searchInput, setSearchInput] = useState("");
  const [showHidden, setShowHidden] = useState(false);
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
    startTransition(() => {
      setViewMode(mode);
    });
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

  // Stable action refs so AccountCoreTile & EqualizerMatrixRow React.memo never bust on selection change
  const handlersRef = useRef({
    warmup: actions.handleWarmupConnection,
    toggle: actions.handleToggleConnectionActive,
    toggleHidden: actions.handleToggleConnectionHidden,
    refresh: data.refreshProvider,
  });
  handlersRef.current.warmup = actions.handleWarmupConnection;
  handlersRef.current.toggle = actions.handleToggleConnectionActive;
  handlersRef.current.toggleHidden = actions.handleToggleConnectionHidden;
  handlersRef.current.refresh = data.refreshProvider;

  const stableWarmup = useCallback((conn) => handlersRef.current.warmup(conn), []);
  const stableToggle = useCallback((id, next) => handlersRef.current.toggle(id, next), []);
  const stableToggleHidden = useCallback((id, next) => handlersRef.current.toggleHidden(id, next), []);
  const stableRefresh = useCallback(
    (id, provider) => handlersRef.current.refresh(id, provider),
    [],
  );

  const hiddenCount = useMemo(
    () => data.sortedConnections.filter((c) => c.isHidden === true).length,
    [data.sortedConnections],
  );
  const list = useMemo(
    () => (showHidden ? data.sortedConnections : data.sortedConnections.filter((c) => c.isHidden !== true)),
    [data.sortedConnections, showHidden],
  );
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
    startTransition(() => {
      data.setPage(1);
      setter(value);
    });
  };

  const handleSearchChange = useCallback(
    (e) => {
      const val = e.target.value;
      setSearchInput(val);
      startTransition(() => {
        data.setSearchQuery(val);
      });
    },
    [data],
  );

  const handleSortChange = useCallback(
    (val) => {
      startTransition(() => {
        data.setQuotaSortMode(val);
      });
    },
    [data],
  );

  const handleQuickFilter = useCallback(
    ({ health, account }) => {
      startTransition(() => {
        data.setPage(1);
        if (health !== undefined) data.setHealthFilter(health);
        if (account !== undefined) data.setAccountFilter(account);
      });
    },
    [data],
  );

  const handleTierQuickFilter = useCallback(
    (tier) => {
      startTransition(() => {
        data.setPage(1);
        data.setTierFilter(tier);
      });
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
    <div className="relative flex flex-col h-[calc(100dvh-8.5rem)] min-h-[560px] rounded-2xl overflow-hidden bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] backdrop-blur-xl transform-gpu isolate">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent z-20" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent z-20" aria-hidden="true" />

      {/* 1. Fleet Telemetry Strip */}
      <FleetTelemetryStrip
        telemetry={telemetry}
        healthFilter={data.healthFilter}
        accountFilter={data.accountFilter}
        tierFilter={data.tierFilter}
        onQuickFilter={handleQuickFilter}
        onTierFilter={handleTierQuickFilter}
      />

      {/* 2. Top Filter & View Mode Rail */}
      <div className="relative z-10 flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-white/[0.10] bg-[rgba(12,20,46,0.55)]">
        <div className="relative flex-1 min-w-[170px] max-w-xs">
          <span
            suppressHydrationWarning
            translate="no"
            className="material-symbols-outlined notranslate absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-sky-200/70"
          >
            search
          </span>
          <input
            value={searchInput}
            onChange={handleSearchChange}
            placeholder="Tìm email, provider, model..."
            className="w-full h-8 pl-8 pr-2.5 rounded-xl text-xs bg-[rgba(14,22,48,0.75)] border border-white/[0.14] text-sky-100 placeholder:text-slate-400/75 shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] outline-none focus:border-sky-300/55"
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
          onChange={handleSortChange}
          options={QUOTA_SORT_OPTIONS}
        />

        {/* View Mode Toggle (Lưới Lõi / Ma Trận) */}
        <div className="flex items-center p-0.5 rounded-xl bg-[rgba(14,22,48,0.75)] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] select-none">
          <button
            type="button"
            onClick={() => handleSetViewMode("grid")}
            title="Chế độ Lưới Lõi Đồng Tâm"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              viewMode === "grid"
                ? "bg-gradient-to-b from-sky-400/[0.24] to-indigo-500/[0.18] text-sky-100 border border-sky-300/45 shadow-[0_2px_10px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.22)]"
                : "border border-transparent text-slate-300/80 hover:text-sky-100 hover:bg-white/[0.04]"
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
                ? "bg-gradient-to-b from-sky-400/[0.24] to-indigo-500/[0.18] text-sky-100 border border-sky-300/45 shadow-[0_2px_10px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.22)]"
                : "border border-transparent text-slate-300/80 hover:text-sky-100 hover:bg-white/[0.04]"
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
          {hiddenCount > 0 && (
            <ActionButton
              icon={showHidden ? "visibility" : "visibility_off"}
              label={showHidden ? `Ẩn bớt (${hiddenCount})` : `Đã ẩn (${hiddenCount})`}
              onClick={() => setShowHidden((v) => !v)}
              title={showHidden ? "Ẩn các tài khoản đã đánh dấu ẩn" : "Hiện các tài khoản đã ẩn"}
            />
          )}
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

      {/* 3. Main Fleet View Area (Full Viewport, 0ms instant Grid/Matrix switching) */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
        {data.isInitialLoading ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
            {Array.from({ length: 15 }, (_, i) => (
              <div
                key={i}
                className="h-[88px] rounded-2xl bg-gradient-to-b from-[rgba(16,26,56,0.72)] to-[rgba(10,18,40,0.82)] animate-pulse border border-white/[0.09]"
              />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="p-16 text-center text-xs text-slate-300/80">
            Không có tài khoản nào khớp với bộ lọc.
          </div>
        ) : (
          <>
            <div
              className={
                viewMode === "grid"
                  ? "p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 min-[1800px]:grid-cols-5 gap-3"
                  : "hidden"
              }
            >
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
                  onWarmup={stableWarmup}
                  onToggle={stableToggle}
                  onToggleHidden={stableToggleHidden}
                  onRefresh={stableRefresh}
                />
              ))}
            </div>
            <div className={viewMode === "matrix" ? "block" : "hidden"}>
              <EqualizerMatrix
                list={list}
                quotaData={data.quotaData}
                errors={data.errors}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onWarmup={stableWarmup}
                onToggle={stableToggle}
                onToggleHidden={stableToggleHidden}
                onRefresh={stableRefresh}
                warmingUpIds={actions.warmingUpIds}
                togglingId={actions.togglingId}
                loadingMap={data.loading}
                proxyPools={data.proxyPools}
              />
            </div>
          </>
        )}
      </div>

      {/* 4. Pagination Footer */}
      {data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-white/[0.10] text-xs text-slate-300/80 bg-[rgba(12,20,46,0.60)]">
          <button
            type="button"
            disabled={data.page <= 1}
            onClick={() => startTransition(() => data.setPage(data.page - 1))}
            className="px-3 py-1 rounded-lg text-xs bg-[rgba(14,22,48,0.75)] border border-white/[0.14] text-sky-100 disabled:opacity-30 hover:border-sky-300/40 cursor-pointer"
          >
            Trước
          </button>
          <span className="font-mono tabular-nums">
            Trang {data.page} / {data.pagination.totalPages} · {list.length} tài khoản
          </span>
          <button
            type="button"
            disabled={data.page >= data.pagination.totalPages}
            onClick={() => startTransition(() => data.setPage(data.page + 1))}
            className="px-3 py-1 rounded-lg text-xs bg-[rgba(14,22,48,0.75)] border border-white/[0.14] text-sky-100 disabled:opacity-30 hover:border-sky-300/40 cursor-pointer"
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
        onWarmup={stableWarmup}
        onTest={handleTest}
        onCopyToken={handleCopyToken}
        onAssignProxy={handleAssignProxy}
        onToggle={stableToggle}
        onToggleHidden={stableToggleHidden}
        onRefresh={stableRefresh}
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
