"use client";

import PropTypes from "prop-types";
import { Button, Toggle } from "@/shared/components";
import { MagneticButton } from "@/shared/components/hud";

/**
 * Compact Bento connections toolbar with quick actions, proxy assignment,
 * bulk delete, Test All (One-by-One), Antigravity batch actions, and routing strategy toggles.
 */
export default function ConnectionsToolbar({
  providerId,
  isOAuth = false,
  isCompatible = false,
  connectionsCount,
  proxyPoolsCount,
  selectedCount,
  providerStrategy,
  providerStickyLimit,
  oneByOneRunning,
  oneByOneStopping,
  antigravityRefreshingAll,
  antigravityWarmingUpAll,
  antigravityExporting,
  onOpenBulkProxy,
  onBulkDelete,
  onRunOneByOneTest,
  onStopOneByOneTest,
  onRefreshAllAntigravity,
  onOpenWarmupConfirm,
  onExportAntigravity,
  onOpenBulkImportAntigravity,
  onTriggerOAuth,
  onTriggerAdd,
  onRoundRobinToggle,
  onSoonestResetToggle,
  onStickyLimitChange,
  autoPingEnabled = false,
  onToggleAutoPingEnabled,
}) {
  const isAntigravity = providerId === "antigravity";

  return (
    <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-text-main">Danh sách kết nối</h2>
        {!isCompatible && isOAuth && typeof onTriggerOAuth === "function" && (
          <MagneticButton strength={4}>
            <Button
              size="xs"
              variant="primary"
              icon="lock"
              onClick={onTriggerOAuth}
              data-cursor-target
              className="whitespace-nowrap"
              title="Kết nối tài khoản mới qua OAuth"
            >
              Kết nối OAuth
            </Button>
          </MagneticButton>
        )}
        {!isCompatible && !isOAuth && typeof onTriggerAdd === "function" && (
          <MagneticButton strength={4}>
            <Button
              size="xs"
              variant="primary"
              icon="add"
              onClick={onTriggerAdd}
              data-cursor-target
              className="whitespace-nowrap"
              title="Thêm kết nối mới"
            >
              Thêm kết nối
            </Button>
          </MagneticButton>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        {connectionsCount > 0 && proxyPoolsCount > 0 && (
          <Button
            size="sm"
            variant="secondary"
            icon="lan"
            onClick={onOpenBulkProxy}
            data-cursor-target
            className="whitespace-nowrap"
          >
            Gán Proxy
          </Button>
        )}

        {connectionsCount > 0 && (
          <>
            {selectedCount > 0 && (
              <Button
                size="sm"
                variant="danger"
                icon="delete"
                onClick={onBulkDelete}
                data-cursor-target
                className="whitespace-nowrap"
              >
                Xóa đã chọn ({selectedCount})
              </Button>
            )}

            <div className="glass-well flex flex-wrap items-center gap-1 rounded-xl p-1">
              <Button
                size="xs"
                variant="ghost"
                icon="sync"
                onClick={onRunOneByOneTest}
                disabled={oneByOneRunning}
                data-cursor-target
                className="h-7 whitespace-nowrap px-2.5 text-xs hover:bg-sky-400/12 hover:text-sky-300"
                title="Kiểm tra kết nối tuần tự từng tài khoản"
              >
                {oneByOneRunning ? "Đang kiểm tra..." : "Kiểm tra tất cả"}
              </Button>

              {oneByOneRunning && (
                <Button
                  size="xs"
                  variant="ghost"
                  icon="stop"
                  onClick={onStopOneByOneTest}
                  disabled={oneByOneStopping}
                  data-cursor-target
                  className="h-7 whitespace-nowrap px-2 text-xs text-rose-400 hover:bg-rose-500/12"
                  title="Dừng kiểm tra"
                >
                  {oneByOneStopping ? "Đang dừng..." : "Dừng"}
                </Button>
              )}

              {isAntigravity && (
                <>
                  <div className="mx-0.5 hidden h-4 w-px bg-white/10 sm:block" />
                  <Button
                    size="xs"
                    variant="ghost"
                    icon="refresh"
                    onClick={onRefreshAllAntigravity}
                    disabled={antigravityRefreshingAll}
                    data-cursor-target
                    className="h-7 whitespace-nowrap px-2.5 text-xs hover:bg-sky-400/12 hover:text-sky-300"
                    title="Làm mới tất cả Quota và thông tin tài khoản"
                  >
                    {antigravityRefreshingAll ? "Đang làm mới..." : "Làm mới"}
                  </Button>

                  <Button
                    size="xs"
                    variant="ghost"
                    icon="local_fire_department"
                    onClick={onOpenWarmupConfirm}
                    disabled={antigravityWarmingUpAll}
                    data-cursor-target
                    className="h-7 whitespace-nowrap px-2.5 text-xs text-amber-300 hover:bg-amber-400/12"
                    title="Làm nóng (Warmup) tất cả tài khoản"
                  >
                    {antigravityWarmingUpAll ? "Đang Warmup..." : "Warmup"}
                  </Button>

                  <Button
                    size="xs"
                    variant="ghost"
                    icon="file_download"
                    onClick={onExportAntigravity}
                    disabled={antigravityExporting}
                    data-cursor-target
                    className="h-7 whitespace-nowrap px-2.5 text-xs hover:bg-sky-400/12 hover:text-sky-300"
                    title="Xuất toàn bộ Token ra file JSON"
                  >
                    {antigravityExporting ? "Đang xuất..." : "Xuất Token"}
                  </Button>

                  <Button
                    size="xs"
                    variant="ghost"
                    icon="playlist_add"
                    onClick={onOpenBulkImportAntigravity}
                    data-cursor-target
                    className="h-7 whitespace-nowrap px-2.5 text-xs text-indigo-300 hover:bg-indigo-500/15"
                    title="Nhập hàng loạt tài khoản từ JSON hoặc DB IDE"
                  >
                    Nhập hàng loạt
                  </Button>
                </>
              )}
            </div>
          </>
        )}

        <div className="glass-well flex flex-wrap items-center gap-3 rounded-xl px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-xs font-medium text-text-muted">Round-Robin</span>
            <Toggle
              checked={providerStrategy === "round-robin"}
              onChange={onRoundRobinToggle}
              ariaLabel="Chế độ xoay vòng Round-Robin"
            />
          </div>
          <div
            className="flex items-center gap-2 border-l border-white/10 pl-2.5"
            title="Ưu tiên tài khoản có cửa sổ Quota reset sớm nhất; tài khoản cạn Quota xếp cuối"
          >
            <span className="whitespace-nowrap text-xs font-medium text-text-muted">Reset sớm nhất</span>
            <Toggle
              checked={providerStrategy === "soonest-reset"}
              onChange={onSoonestResetToggle}
              ariaLabel="Ưu tiên tài khoản Reset sớm nhất"
            />
          </div>
          {isAntigravity && typeof onToggleAutoPingEnabled === "function" && (
            <div
              className="flex items-center gap-2 border-l border-white/10 pl-2.5"
              title="Tự động giữ nóng cửa sổ Quota 5h cho các tài khoản Antigravity (Opt-in)"
            >
              <span className="whitespace-nowrap text-xs font-medium text-text-muted">Auto-Ping (5h)</span>
              <Toggle
                checked={autoPingEnabled}
                onChange={onToggleAutoPingEnabled}
                ariaLabel="Bật Antigravity Auto-Ping 5h"
              />
            </div>
          )}
          {providerStrategy === "round-robin" && (
            <div className="flex items-center gap-1.5 border-l border-white/10 pl-2.5">
              <span className="text-xs text-text-muted">Sticky:</span>
              <input
                type="number"
                min={1}
                value={providerStickyLimit}
                onChange={(e) => onStickyLimitChange(e.target.value)}
                aria-label="Số lượt Sticky Round-Robin"
                placeholder="1"
                className="glass-well w-14 rounded-lg px-2 py-1 font-mono text-xs tabular-nums focus:border-sky-400/50 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

ConnectionsToolbar.propTypes = {
  providerId: PropTypes.string.isRequired,
  isOAuth: PropTypes.bool,
  isCompatible: PropTypes.bool,
  connectionsCount: PropTypes.number.isRequired,
  proxyPoolsCount: PropTypes.number.isRequired,
  selectedCount: PropTypes.number.isRequired,
  providerStrategy: PropTypes.string,
  providerStickyLimit: PropTypes.string.isRequired,
  oneByOneRunning: PropTypes.bool.isRequired,
  oneByOneStopping: PropTypes.bool.isRequired,
  antigravityRefreshingAll: PropTypes.bool.isRequired,
  antigravityWarmingUpAll: PropTypes.bool.isRequired,
  antigravityExporting: PropTypes.bool.isRequired,
  onOpenBulkProxy: PropTypes.func.isRequired,
  onBulkDelete: PropTypes.func.isRequired,
  onRunOneByOneTest: PropTypes.func.isRequired,
  onStopOneByOneTest: PropTypes.func.isRequired,
  onRefreshAllAntigravity: PropTypes.func.isRequired,
  onOpenWarmupConfirm: PropTypes.func.isRequired,
  onExportAntigravity: PropTypes.func.isRequired,
  onOpenBulkImportAntigravity: PropTypes.func.isRequired,
  onTriggerOAuth: PropTypes.func,
  onTriggerAdd: PropTypes.func,
  onRoundRobinToggle: PropTypes.func.isRequired,
  onSoonestResetToggle: PropTypes.func,
  onStickyLimitChange: PropTypes.func.isRequired,
  autoPingEnabled: PropTypes.bool,
  onToggleAutoPingEnabled: PropTypes.func,
};
