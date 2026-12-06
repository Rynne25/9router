"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { NoAuthProxyCard } from "@/shared/components";
import { getScheduleSlotLabels } from "@/shared/services/quotaPingSchedule";
import { cn } from "@/shared/utils/cn";
import ConnectionRow from "../ConnectionRow";
import ConnectionsToolbar from "./ConnectionsToolbar";
import AddConnectionActions from "./AddConnectionActions";
import { AUTO_PING_SETTINGS_KEYS } from "../utils/providerMeta";

/**
 * Render connections card: Luminous Sapphire-Indigo Obsidian Prism Glass toolbar,
 * Antigravity feedback & tier tabs, selection controls, scrollable ConnectionRow list, and add actions.
 */
export default function ConnectionsCard({
  providerId,
  providerMeta,
  connections,
  filteredConnections,
  proxyPools,
  tierCounts,
  antigravityTierFilter,
  setAntigravityTierFilter,
  selectedConnectionIds,
  allFilteredSelected,
  toggleSelectConnection,
  toggleSelectAllConnections,
  providerStrategy,
  providerStickyLimit,
  autoPing,
  oneByOne,
  antigravity,
  actions,
}) {
  const [showHidden, setShowHidden] = useState(false);
  const { isOAuth, isFreeNoAuth, isCompatible, hasDualAuthModes, oauthConnectionLabel, apiKeyConnectionLabel } =
    providerMeta;

  if (isFreeNoAuth) {
    return <NoAuthProxyCard providerId={providerId} />;
  }

  const tierTabs = [
    { key: "all", label: "Tất cả", count: tierCounts.all },
    { key: "pro", label: "Pro", count: tierCounts.pro || 0 },
    { key: "plus", label: "Plus", count: tierCounts.plus || 0 },
    { key: "pro_jiro", label: "Pro Jiro", count: tierCounts.pro_jiro || 0 },
    { key: "ultra", label: "Ultra", count: tierCounts.ultra || 0 },
    { key: "enterprise", label: "Enterprise", count: tierCounts.enterprise || 0 },
    { key: "free", label: "Miễn phí", count: tierCounts.free || 0 },
  ];

  const hiddenCount = connections.filter((c) => Boolean(c.isHidden)).length;
  const visibleConnections = showHidden
    ? filteredConnections
    : filteredConnections.filter((c) => !c.isHidden);

  const selectedSet = new Set(selectedConnectionIds);
  const isAntigravity = providerId === "antigravity";
  const isLongList = filteredConnections.length > 20;

  return (
    <section className="relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-4 sm:p-5 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      <ConnectionsToolbar
        providerId={providerId}
        isOAuth={isOAuth}
        isCompatible={isCompatible}
        connectionsCount={connections.length}
        proxyPoolsCount={proxyPools.length}
        selectedCount={selectedConnectionIds.length}
        providerStrategy={providerStrategy}
        providerStickyLimit={providerStickyLimit}
        oneByOneRunning={oneByOne.oneByOneRunning}
        oneByOneStopping={oneByOne.oneByOneStopping}
        antigravityRefreshingAll={antigravity.antigravityRefreshingAll}
        antigravityWarmingUpAll={antigravity.antigravityWarmingUpAll}
        antigravityExporting={antigravity.antigravityExporting}
        onOpenBulkProxy={actions.onOpenBulkProxy}
        onBulkDelete={actions.onBulkDelete}
        onRunOneByOneTest={oneByOne.handleRunOneByOneTest}
        onStopOneByOneTest={oneByOne.handleStopOneByOneTest}
        onRefreshAllAntigravity={antigravity.handleRefreshAllAntigravity}
        onOpenWarmupConfirm={() => antigravity.setShowAntigravityWarmupConfirm(true)}
        onExportAntigravity={antigravity.handleExportAntigravity}
        onOpenBulkImportAntigravity={() => antigravity.setShowBulkImportAntigravity(true)}
        onTriggerOAuth={actions.onTriggerOAuth}
        onTriggerAdd={actions.onTriggerAdd}
        onRoundRobinToggle={actions.onRoundRobinToggle}
        onSoonestResetToggle={actions.onSoonestResetToggle}
        onStickyLimitChange={actions.onStickyLimitChange}
        autoPingEnabled={autoPing?.enabled === true}
        onToggleAutoPingEnabled={actions.onToggleAutoPingEnabled}
      />

      {connections.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-sky-300/25 bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-4 sm:flex-row sm:items-center sm:justify-between backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/12 text-sky-200">
              <span className="material-symbols-outlined text-[18px]">{isOAuth ? "lock" : "key"}</span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-sky-50">Chưa có kết nối nào</p>
              {hasDualAuthModes && (
                <p className="text-xs text-slate-300">
                  Chọn {oauthConnectionLabel} hoặc {apiKeyConnectionLabel}.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <AddConnectionActions
              providerId={providerId}
              isCompatible={isCompatible}
              hasDualAuthModes={hasDualAuthModes}
              oauthConnectionLabel={oauthConnectionLabel}
              apiKeyConnectionLabel={apiKeyConnectionLabel}
              isEmptyState
              onRefresh={actions.onRefresh}
              onTriggerOAuth={actions.onTriggerOAuth}
              onTriggerApiKey={actions.onTriggerApiKey}
              onTriggerAdd={actions.onTriggerAdd}
              onOpenIFlowCookie={actions.onOpenIFlowCookie}
              onOpenBulkCodex={actions.onOpenBulkCodex}
              onOpenBulkGrokCli={actions.onOpenBulkGrokCli}
              onOpenBulkAntigravity={() => antigravity.setShowBulkImportAntigravity(true)}
            />
          </div>
        </div>
      ) : (
        <>
          {antigravity.antigravityFeedback && (
            <div
              className={cn(
                "mb-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs backdrop-blur-sm",
                antigravity.antigravityFeedback.type === "success"
                  ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                  : "border-rose-400/35 bg-rose-400/12 text-rose-300"
              )}
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">
                  {antigravity.antigravityFeedback.type === "success" ? "check_circle" : "error"}
                </span>
                <span>{antigravity.antigravityFeedback.message}</span>
              </div>
              <button type="button" onClick={antigravity.clearFeedback} className="hover:opacity-75" aria-label="Đóng thông báo">
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            </div>
          )}

          {oneByOne.oneByOneSummary && (
            <div className="mb-4 rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] px-3.5 py-2.5 text-xs text-slate-300 backdrop-blur-xl">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono tabular-nums">Tổng: {oneByOne.oneByOneSummary.total}</span>
                <span className="font-mono tabular-nums">Hoàn tất: {oneByOne.oneByOneSummary.completed}</span>
                <span className="font-mono tabular-nums text-emerald-300">
                  Thành công: {oneByOne.oneByOneSummary.passed}
                </span>
                <span className="font-mono tabular-nums text-rose-300">
                  Thất bại: {oneByOne.oneByOneSummary.failed}
                </span>
                {oneByOne.oneByOneSummary.stopped && (
                  <span className="text-amber-300">Đã dừng</span>
                )}
                {oneByOne.oneByOneRunning && oneByOne.oneByOneCurrentConnectionId && (
                  <span className="text-sky-300">
                    Đang kiểm tra:{" "}
                    {connections.find((conn) => conn.id === oneByOne.oneByOneCurrentConnectionId)?.name ||
                      oneByOne.oneByOneCurrentConnectionId}
                  </span>
                )}
              </div>
            </div>
          )}

          {isAntigravity && connections.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-3">
              {tierTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  data-cursor-target
                  onClick={() => setAntigravityTierFilter(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                    antigravityTierFilter === tab.key
                      ? "border-sky-300/50 bg-sky-400/18 text-sky-100 shadow-[0_0_14px_-4px_rgba(56,189,248,0.45)]"
                      : "border-white/[0.10] bg-white/[0.045] text-slate-300 hover:border-sky-300/35 hover:text-sky-100"
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10.5px] tabular-nums opacity-80">{tab.count}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mb-2.5 flex items-center justify-between gap-2 pb-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-300 transition-colors hover:text-sky-200">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAllConnections}
                className="h-3.5 w-3.5 rounded border-white/25 bg-white/[0.045] accent-sky-400 focus:ring-sky-400"
              />
              <span>Chọn tất cả</span>
            </label>
            <div className="flex items-center gap-2">
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHidden((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                    showHidden
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      : "border-white/[0.12] bg-white/[0.04] text-slate-300 hover:text-white"
                  )}
                  title={showHidden ? "Ẩn lại các tài khoản đã ẩn" : "Hiển thị các tài khoản đã ẩn"}
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {showHidden ? "visibility" : "visibility_off"}
                  </span>
                  <span>Đã ẩn ({hiddenCount})</span>
                </button>
              )}
              {selectedConnectionIds.length > 0 && (
                <span className="rounded-full border border-sky-300/35 bg-sky-400/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sky-200">
                  Đã chọn {selectedConnectionIds.length}
                </span>
              )}
            </div>
          </div>

          <div className="relative transform-gpu isolate flex min-w-0 max-h-[540px] flex-col divide-y divide-white/[0.06] overflow-y-auto overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch] rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-1.5 custom-scrollbar backdrop-blur-xl">
            {visibleConnections.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Không có kết nối nào phù hợp với bộ lọc gói.
              </div>
            ) : (
              visibleConnections.map((conn) => {
                const origIndex = connections.findIndex((c) => c.id === conn.id);
                const disablePriorityMove = isAntigravity && antigravityTierFilter !== "all";
                return (
                  <div key={conn.id} className="flex min-w-0 items-stretch gap-1 py-0.5">
                    <div className="flex shrink-0 items-center pl-1 sm:pl-2">
                      <input
                        type="checkbox"
                        checked={selectedSet.has(conn.id)}
                        onChange={() => toggleSelectConnection(conn.id)}
                        aria-label={`Chọn ${conn.name || conn.email || "kết nối"}`}
                        className="h-4 w-4 rounded border-white/25 bg-white/[0.045] accent-sky-400 focus:ring-sky-400"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <ConnectionRow
                        connection={conn}
                        proxyPools={proxyPools}
                        isOAuth={isOAuth}
                        rowIndex={origIndex}
                        isFirst={origIndex <= 0 || disablePriorityMove}
                        isLast={origIndex >= connections.length - 1 || disablePriorityMove}
                        isLongList={isLongList}
                        onMoveUp={() => origIndex > 0 && actions.onSwapPriority(origIndex, origIndex - 1)}
                        onMoveDown={() =>
                          origIndex < connections.length - 1 && actions.onSwapPriority(origIndex, origIndex + 1)
                        }
                        onToggleActive={(isActive) => actions.onToggleActive(conn.id, isActive)}
                        onToggleHidden={(isHidden) => actions.onToggleHidden?.(conn.id, isHidden)}
                        providerId={providerId}
                        onRefresh={actions.onRefresh}
                        activeClients={antigravity?.activeClients || null}
                        onActiveClientsChange={antigravity?.setActiveClients}
                        autoPing={
                          AUTO_PING_SETTINGS_KEYS[providerId] && conn.authType === "oauth"
                            ? {
                                isActive:
                                  autoPing.connections[conn.id] === true ||
                                  autoPing.schedules?.[conn.id]?.enabled === true,
                                reactiveOn: autoPing.connections[conn.id] === true,
                                provider: providerId,
                                scheduleOn: autoPing.schedules?.[conn.id]?.enabled === true,
                                scheduleSummary: getScheduleSlotLabels(autoPing.schedules?.[conn.id]).join(" / "),
                                onConfigure: () => actions.onConfigureAutoPing(conn),
                              }
                            : null
                        }
                        onUpdateProxy={(proxyPoolId) => actions.onUpdateProxy(conn.id, proxyPoolId)}
                        onEdit={() => actions.onEditConnection(conn)}
                        onDelete={() => actions.onDeleteConnection(conn.id)}
                        oneByOneStatus={oneByOne.oneByOneResults[conn.id] || null}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {!isCompatible && (
            <div className="mt-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              <AddConnectionActions
                providerId={providerId}
                isCompatible={isCompatible}
                hasDualAuthModes={hasDualAuthModes}
                oauthConnectionLabel={oauthConnectionLabel}
                apiKeyConnectionLabel={apiKeyConnectionLabel}
                isEmptyState={false}
                onRefresh={actions.onRefresh}
                onTriggerOAuth={actions.onTriggerOAuth}
                onTriggerApiKey={actions.onTriggerApiKey}
                onTriggerAdd={actions.onTriggerAdd}
                onOpenIFlowCookie={actions.onOpenIFlowCookie}
                onOpenBulkCodex={actions.onOpenBulkCodex}
                onOpenBulkGrokCli={actions.onOpenBulkGrokCli}
                onOpenBulkAntigravity={() => antigravity.setShowBulkImportAntigravity(true)}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

ConnectionsCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  providerMeta: PropTypes.object.isRequired,
  connections: PropTypes.array.isRequired,
  filteredConnections: PropTypes.array.isRequired,
  proxyPools: PropTypes.array.isRequired,
  tierCounts: PropTypes.object.isRequired,
  antigravityTierFilter: PropTypes.string.isRequired,
  setAntigravityTierFilter: PropTypes.func.isRequired,
  selectedConnectionIds: PropTypes.array.isRequired,
  allFilteredSelected: PropTypes.bool.isRequired,
  toggleSelectConnection: PropTypes.func.isRequired,
  toggleSelectAllConnections: PropTypes.func.isRequired,
  providerStrategy: PropTypes.string,
  providerStickyLimit: PropTypes.string.isRequired,
  autoPing: PropTypes.object.isRequired,
  oneByOne: PropTypes.object.isRequired,
  antigravity: PropTypes.object.isRequired,
  actions: PropTypes.object.isRequired,
};
