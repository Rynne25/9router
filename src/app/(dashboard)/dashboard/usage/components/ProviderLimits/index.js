"use client";

import { useState, useCallback } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { ConfirmModal, EditConnectionModal } from "@/shared/components";
import AutoPingScheduleModal from "@/app/(dashboard)/dashboard/providers/[id]/AutoPingScheduleModal";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useNotificationStore } from "@/store/notificationStore";
import {
  formatClaudeResetClears,
  formatCreditDate,
  getConnectionLabel,
  getConnectionsEmptyMessage,
} from "./utils";
import { useProviderLimitsData } from "./hooks/useProviderLimitsData";
import { useQuotaAutoRefresh } from "./hooks/useQuotaAutoRefresh";
import { useConnectionQuickActions } from "./hooks/useConnectionQuickActions";
import QuotaEmptyState from "./components/QuotaEmptyState";
import QuotaFilterToolbar from "./components/QuotaFilterToolbar";
import ProviderLimitCard from "./components/ProviderLimitCard";
import QuotaPaginationBar from "./components/QuotaPaginationBar";
import ResetCreditsModal from "./components/ResetCreditsModal";

export default function ProviderLimits() {
  const { copied, copy } = useCopyToClipboard();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // Initialize providerFilter from URL ?provider= param so the page
  // can be bookmarked / deep-linked to a specific provider (#4217).
  const [providerFilter, _setProviderFilter] = useState(
    () => searchParams?.get("provider") || "all",
  );

  // Wrapper: keeps URL in sync with the selected provider so the view can be
  // bookmarked. Replaces the URL without adding to browser history.
  const setProviderFilter = useCallback(
    (value) => {
      _setProviderFilter(value);
      try {
        const params = new URLSearchParams(searchParams?.toString() || "");
        if (value === "all") {
          params.delete("provider");
        } else {
          params.set("provider", value);
        }
        const newUrl = params.toString() ? `${pathname}?${params.toString()}` : pathname;
        router.replace(newUrl, { scroll: false });
      } catch {
        /* non-fatal: URL sync is best-effort */
      }
    },
    [pathname, router, searchParams],
  );

  const data = useProviderLimitsData({ providerFilter });

  const {
    autoRefresh,
    setAutoRefresh,
    refreshingAll,
    countdown,
    refreshAll,
  } = useQuotaAutoRefresh({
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
    removeConnectionState: data.removeConnectionState,
    markUpdated: data.markUpdated,
  });

  const notify = useNotificationStore();
  const [warmingUpAll, setWarmingUpAll] = useState(false);
  const [refreshingWithTokens, setRefreshingWithTokens] = useState(false);
  const [columnCount, setColumnCount] = useState(() => {
    if (typeof window === "undefined") return "auto";
    try {
      return localStorage.getItem("9r_quota_cols") || "auto";
    } catch {
      return "auto";
    }
  });

  const handleColumnCountChange = useCallback((val) => {
    setColumnCount(val);
    try {
      localStorage.setItem("9r_quota_cols", val);
    } catch {}
  }, []);

  const gridClass = useMemo(() => {
    if (columnCount === "2") return "grid grid-cols-1 md:grid-cols-2 gap-2.5";
    if (columnCount === "3") return "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5";
    if (columnCount === "4") return "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5";
    return "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5";
  }, [columnCount]);

  const handleWarmupAll = useCallback(async () => {
    if (warmingUpAll) return;
    setWarmingUpAll(true);
    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        notify.success(result.message || "Làm nóng (Warmup) kích hoạt hạn mức tuần thành công!");
        await refreshAll(true);
      } else {
        notify.error(result.error || "Làm nóng thất bại");
      }
    } catch (err) {
      notify.error(err.message || "Lỗi khi gửi yêu cầu làm nóng");
    } finally {
      setWarmingUpAll(false);
    }
  }, [notify, refreshAll, warmingUpAll]);

  const handleRefreshAllWithTokens = useCallback(async () => {
    if (refreshingWithTokens || refreshingAll) return;
    setRefreshingWithTokens(true);
    try {
      if (providerFilter === "all" || providerFilter === "antigravity") {
        await fetch("/api/oauth/antigravity/refresh-all", { method: "POST" }).catch(() => {});
      }
      await refreshAll(true);
      notify.success("Đã làm mới thông tin hạn mức và token tất cả tài khoản!");
    } catch (err) {
      notify.error(err.message || "Lỗi khi làm mới hạn mức");
    } finally {
      setRefreshingWithTokens(false);
    }
  }, [notify, providerFilter, refreshAll, refreshingAll, refreshingWithTokens]);

  const hasEligibleConnections = data.totals.eligibleConnections > 0;
  const hasVisibleConnections = data.sortedConnections.length > 0;

  if (!data.connectionsLoading && !hasEligibleConnections) {
    return (
      <QuotaEmptyState
        icon="cloud_off"
        title="No Providers Connected"
        description="Connect to providers with OAuth to track your API quota limits and usage."
      />
    );
  }

  if (!data.connectionsLoading && !hasVisibleConnections) {
    const emptyState = getConnectionsEmptyMessage(
      data.totals,
      providerFilter,
      data.accountFilter,
    );
    return (
      <QuotaEmptyState
        icon={emptyState.icon}
        title={emptyState.title}
        description={emptyState.description}
      />
    );
  }

  const resetConn = actions.resetConfirmState?.connection;
  const isResetClaude = resetConn?.provider === "claude";
  const claudeResetCredits = resetConn ? data.quotaData[resetConn.id]?.raw?.resetCredits : null;

  return (
    <div className="space-y-3">
      <QuotaFilterToolbar
        sortedCount={data.sortedConnections.length}
        providerFilter={providerFilter}
        onProviderFilterChange={setProviderFilter}
        providerOptions={data.providerOptions}
        accountFilter={data.accountFilter}
        onAccountFilterChange={data.setAccountFilter}
        quotaSortMode={data.quotaSortMode}
        onQuotaSortModeChange={data.setQuotaSortMode}
        expiringFirst={data.expiringFirst}
        onToggleExpiringFirst={() => data.setExpiringFirst((prev) => !prev)}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={() => setAutoRefresh((prev) => !prev)}
        countdown={countdown}
        refreshingAll={refreshingAll || refreshingWithTokens}
        onRefreshAll={handleRefreshAllWithTokens}
        warmingUpAll={warmingUpAll}
        onWarmupAll={handleWarmupAll}
        onResetPage={() => data.setPage(1)}
        columnCount={columnCount}
        onColumnCountChange={handleColumnCountChange}
      />

      {data.expiringFirst && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          Expiring-first currently reorders accounts inside the current page.
          Cross-page ordering still follows backend pagination.
        </div>
      )}

      <div className={gridClass}>
        {data.sortedConnections.map((conn) => (
          <ProviderLimitCard
            key={conn.id}
            conn={conn}
            quota={data.quotaData[conn.id]}
            isLoading={data.loading[conn.id]}
            error={data.errors[conn.id]}
            quotaVisibility={data.quotaVisibility}
            quotaSortMode={data.quotaSortMode}
            deletingId={actions.deletingId}
            togglingId={actions.togglingId}
            resettingLimitId={actions.resettingLimitId}
            autoPingConfigs={data.autoPingConfigs}
            copied={copied}
            onCopy={copy}
            onOpenResetConfirm={actions.setResetConfirmState}
            onViewResetCredits={(connection, claudeReset) =>
              connection.provider === "codex"
                ? actions.handleViewCodexResetCredits(connection)
                : actions.handleViewClaudeResets(connection, claudeReset)
            }
            onOpenSchedule={actions.setScheduleConnection}
            onRefresh={data.refreshProvider}
            onEdit={(connection) => {
              actions.setSelectedConnection(connection);
              actions.setShowEditModal(true);
            }}
            onDelete={actions.handleDeleteConnection}
            onToggleActive={actions.handleToggleConnectionActive}
            onHideQuota={data.handleHideQuota}
            onShowQuota={data.handleShowQuota}
          />
        ))}
      </div>

      <QuotaPaginationBar
        pagination={data.pagination}
        pageSize={data.pageSize}
        customPageSizeInput={data.customPageSizeInput}
        onCustomPageSizeInputChange={data.setCustomPageSizeInput}
        onPageChange={data.setPage}
        onPageSizeChange={data.setPageSize}
        connectionsLoading={data.connectionsLoading}
        refreshingAll={refreshingAll || refreshingWithTokens}
      />

      <ConfirmModal
        isOpen={Boolean(actions.resetConfirmState)}
        onClose={() => {
          if (!actions.resettingLimitId) actions.setResetConfirmState(null);
        }}
        onConfirm={async () => {
          if (!resetConn) return;
          await actions.handleResetCodexLimit(resetConn.id, resetConn.provider);
          actions.setResetConfirmState(null);
        }}
        title={isResetClaude ? "Reset Claude limits?" : "Reset Codex limit?"}
        message={
          isResetClaude
            ? `Refills your ${formatClaudeResetClears(claudeResetCredits?.clears)} now for ${getConnectionLabel(resetConn) || "this account"} · your weekly reset day stays ${formatCreditDate(claudeResetCredits?.weeklyResetsAt)}. This cannot be undone. Resets left: ${actions.resetConfirmState?.resetCreditCount ?? 0}.`
            : `Use 1 Codex reset credit for ${getConnectionLabel(resetConn || {}) || "this account"}. This cannot be undone. Remaining credits: ${actions.resetConfirmState?.resetCreditCount ?? 0}.`
        }
        confirmText="Reset limit"
        cancelText="Cancel"
        variant="danger"
        loading={Boolean(actions.resettingLimitId)}
      />

      <ResetCreditsModal
        resetCreditsState={actions.resetCreditsState}
        onClose={() => actions.setResetCreditsState(null)}
      />

      <EditConnectionModal
        isOpen={actions.showEditModal}
        connection={actions.selectedConnection}
        proxyPools={data.proxyPools}
        onSave={actions.handleUpdateConnection}
        onClose={() => {
          actions.setShowEditModal(false);
          actions.setSelectedConnection(null);
        }}
      />

      {actions.scheduleConnection && (
        <AutoPingScheduleModal
          isOpen={Boolean(actions.scheduleConnection)}
          onClose={() => actions.setScheduleConnection(null)}
          connection={actions.scheduleConnection}
          reactive={
            data.autoPingConfigs[actions.scheduleConnection.provider]?.connections?.[
              actions.scheduleConnection.id
            ] === true
          }
          schedule={
            data.autoPingConfigs[actions.scheduleConnection.provider]?.schedules?.[
              actions.scheduleConnection.id
            ] || null
          }
          onSave={(result) =>
            actions.handleSaveAutoPing(
              actions.scheduleConnection.id,
              actions.scheduleConnection.provider,
              result,
            )
          }
        />
      )}
    </div>
  );
}
