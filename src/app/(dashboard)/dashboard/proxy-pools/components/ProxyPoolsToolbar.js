"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button } from "@/shared/components";

function formatQuotaBytes(bytes) {
  const v = Number(bytes) || 0;
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)} GB`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)} MB`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)} KB`;
  return `${Math.round(v)} B`;
}

export default function ProxyPoolsToolbar({
  totalCount = 0,
  activeCount = 0,
  visibleCount = 0,
  sharedQuotaGroups = [],
  onResetGroupUsage,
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

      {/* Shared Proxy Bandwidth & Remaining Quota Summary */}
      {sharedQuotaGroups.length > 0 && (
        <div
          className={
            sharedQuotaGroups.length === 1
              ? "grid grid-cols-1 gap-3"
              : "grid grid-cols-1 gap-3 lg:grid-cols-2"
          }
        >
          {sharedQuotaGroups.map((grp) => {
            const hasLimit = grp.quotaLimitBytes != null && grp.quotaLimitBytes > 0;
            const pct = grp.remainingPct ?? 100;
            const usedPct = Math.max(0, Math.min(100, Number((100 - pct).toFixed(1))));
            const displayTitle =
              grp.host && grp.label?.endsWith(` (${grp.host})`)
                ? grp.label.slice(0, -(grp.host.length + 3))
                : grp.label;
            const barTone = !hasLimit
              ? "bg-sky-400"
              : pct > 30
                ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.45)]"
                : pct > 10
                  ? "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.45)]"
                  : "bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.45)]";
            const textTone = !hasLimit
              ? "text-sky-300"
              : pct > 30
                ? "text-emerald-300"
                : pct > 10
                  ? "text-amber-300"
                  : "text-rose-300";

            return (
              <div
                key={grp.key}
                className="glass-panel flex flex-col gap-3.5 rounded-2xl border border-white/[0.08] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/20 bg-sky-400/10 text-sky-300">
                      <span className="material-symbols-outlined text-[18px]">monitoring</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-text-main">
                          {displayTitle}
                        </span>
                        {grp.host && (
                          <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-text-muted">
                            {grp.host}
                          </span>
                        )}
                        {grp.poolCount > 1 && (
                          <span className="rounded-md border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                            {grp.poolCount} pools dùng chung
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-text-muted">
                        Đo lưu lượng thực tế qua proxy + mốc khởi tạo từ nhà cung cấp
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => onResetGroupUsage?.(grp.poolIds)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-text-muted transition-colors hover:border-white/20 hover:bg-white/[0.09] hover:text-text-main cursor-pointer disabled:opacity-40"
                    title="Đặt lại bộ đếm đã dùng về 0"
                  >
                    <span className="material-symbols-outlined text-[15px]">restart_alt</span>
                    Đặt lại
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
                      Đã dùng
                    </p>
                    <p className="mt-1 font-mono text-base font-semibold text-text-main tabular-nums">
                      {formatQuotaBytes(grp.usedBytes)}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-text-muted tabular-nums">
                      ↑ {formatQuotaBytes(grp.txBytes)} · ↓ {formatQuotaBytes(grp.rxBytes)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
                      Còn lại
                    </p>
                    <p className={`mt-1 font-mono text-base font-semibold tabular-nums ${textTone}`}>
                      {hasLimit ? formatQuotaBytes(grp.remainingBytes) : "Không giới hạn"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-text-muted tabular-nums">
                      {hasLimit ? `${pct}% dung lượng còn` : "Chưa đặt hạn mức"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
                      Giới hạn gói
                    </p>
                    <p className="mt-1 font-mono text-base font-semibold text-text-main tabular-nums">
                      {hasLimit ? formatQuotaBytes(grp.quotaLimitBytes) : "—"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {hasLimit ? "Hạn mức chung nhóm" : "Sửa pool để đặt MB"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
                      Yêu cầu
                    </p>
                    <p className="mt-1 font-mono text-base font-semibold text-text-main tabular-nums">
                      {(grp.requestCount || 0).toLocaleString("vi-VN")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {grp.poolCount > 1 ? `Trên ${grp.poolCount} proxy pools` : "1 proxy pool"}
                    </p>
                  </div>
                </div>

                {hasLimit && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-text-muted">
                        Đã tiêu thụ {usedPct}% ({formatQuotaBytes(grp.usedBytes)})
                      </span>
                      <span className={`font-semibold ${textTone}`}>
                        Còn {pct}% ({formatQuotaBytes(grp.remainingBytes)})
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07] ring-1 ring-inset ring-white/[0.05]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barTone}`}
                        style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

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
