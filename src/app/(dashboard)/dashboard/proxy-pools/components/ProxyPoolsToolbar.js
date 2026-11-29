"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button } from "@/shared/components";

export default function ProxyPoolsToolbar({
  totalCount = 0,
  activeCount = 0,
  visibleCount = 0,
  statusFilter = "all",
  onStatusFilterChange,
  allSelected = false,
  onToggleSelectAll,
  selectedCount = 0,
  onClearSelection,
  bulkBusy = false,
  healthChecking = false,
  healthProgress = { current: 0, total: 0 },
  onHealthCheck,
  onBulkSetActive,
  onBulkDelete,
  onOpenCreate,
  onOpenBatchImport,
  onOpenDeployRelay,
  hasVisiblePools = false,
}) {
  const [showRelayMenu, setShowRelayMenu] = useState(false);
  const relayMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (relayMenuRef.current && !relayMenuRef.current.contains(e.target)) {
        setShowRelayMenu(false);
      }
    };
    if (showRelayMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showRelayMenu]);

  return (
    <div className="flex flex-col gap-4">
      {/* Top Header Row */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-text-main sm:text-2xl">Proxy Pools</h1>
          <p className="text-xs text-text-muted mt-1">
            Quản lý danh sách proxy xoay vòng, serverless relay edge (Cloudflare, Vercel, Deno, Netlify) và gán cho các tài khoản kết nối.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center shrink-0">
          <div className="relative" ref={relayMenuRef}>
            <Button
              size="sm"
              variant="secondary"
              icon="rocket_launch"
              onClick={() => setShowRelayMenu(!showRelayMenu)}
            >
              Triển khai Relay
              <span className="material-symbols-outlined ml-1 text-[16px]">
                {showRelayMenu ? "expand_less" : "expand_more"}
              </span>
            </Button>

            {showRelayMenu && (
              <div className="glass-panel-elevated absolute left-0 top-full z-50 mt-1.5 w-52 rounded-xl p-1 shadow-2xl sm:left-auto sm:right-0">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDeployRelay?.("cloudflare");
                    setShowRelayMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-text-main transition-colors hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-amber-400">cloud</span>
                  <span>Cloudflare Relay</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenDeployRelay?.("vercel");
                    setShowRelayMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-text-main transition-colors hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-sky-400">cloud_upload</span>
                  <span>Vercel Relay</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenDeployRelay?.("deno");
                    setShowRelayMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-text-main transition-colors hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-emerald-400">terminal</span>
                  <span>Deno Relay</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenDeployRelay?.("netlify");
                    setShowRelayMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-text-main transition-colors hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-teal-400">deployed_code</span>
                  <span>Netlify Relay</span>
                </button>
              </div>
            )}
          </div>

          <Button size="sm" variant="secondary" icon="upload" onClick={onOpenBatchImport}>
            Nhập hàng loạt
          </Button>
          <Button size="sm" icon="add" onClick={onOpenCreate}>
            Thêm Proxy Pool
          </Button>
        </div>
      </div>

      {/* Filter and Selection Row */}
      <div className="glass-panel flex flex-wrap items-center gap-2 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-1.5 text-xs text-text-muted">
          <span>Trạng thái:</span>
          <div className="glass-well inline-flex rounded-xl p-0.5">
            {[
              { value: "all", label: "Tất cả" },
              { value: "enabled", label: "Đang bật" },
              { value: "disabled", label: "Đã tắt" },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => onStatusFilterChange?.(tab.value)}
                disabled={bulkBusy || healthChecking}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  statusFilter === tab.value
                    ? "bg-sky-400 text-slate-950 font-semibold shadow-xs"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <select
          value={statusFilter}
          disabled={bulkBusy || healthChecking}
          onChange={(event) => onStatusFilterChange?.(event.target.value)}
          className="sr-only"
          aria-label="Lọc trạng thái proxy"
        >
          <option value="all">Tất cả</option>
          <option value="enabled">Đang bật</option>
          <option value="disabled">Đã tắt</option>
        </select>

        {hasVisiblePools && (
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted select-none">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={onToggleSelectAll}
              disabled={bulkBusy || healthChecking}
              className="size-3.5 rounded border-white/20 text-sky-400 focus:ring-sky-400"
            />
            <span>{allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}</span>
          </label>
        )}
        <Badge variant="default">Tổng: {totalCount}</Badge>
        <Badge variant="success">Hoạt động: {activeCount}</Badge>
        <span className="text-xs text-text-muted font-mono tabular-nums">
          Hiển thị {visibleCount}
        </span>
      </div>

      {/* Bulk Action Bar */}
      {(selectedCount > 0 || healthChecking) && (
        <div className="glass-panel flex flex-wrap items-center gap-2 rounded-2xl border-sky-400/35 bg-sky-400/10 px-4 py-2.5">
          <span className="material-symbols-outlined text-[18px] text-sky-300">checklist</span>
          <span className="text-xs font-semibold text-sky-200">
            {selectedCount > 0 ? `Đã chọn ${selectedCount} proxy` : "Các proxy đang hiển thị"}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={healthChecking ? "progress_activity" : "health_and_safety"}
              onClick={onHealthCheck}
              disabled={healthChecking || bulkBusy || !hasVisiblePools}
            >
              {healthChecking ? `Đang kiểm tra ${healthProgress.current}/${healthProgress.total}` : "Kiểm tra sức khỏe"}
            </Button>
            {selectedCount > 0 && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="toggle_on"
                  onClick={() => onBulkSetActive?.(true)}
                  disabled={bulkBusy || healthChecking}
                >
                  Bật
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="toggle_off"
                  onClick={() => onBulkSetActive?.(false)}
                  disabled={bulkBusy || healthChecking}
                >
                  Tắt
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="delete"
                  onClick={onBulkDelete}
                  disabled={bulkBusy || healthChecking}
                >
                  Xóa
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onClearSelection}
                  disabled={bulkBusy || healthChecking}
                >
                  Bỏ chọn
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
