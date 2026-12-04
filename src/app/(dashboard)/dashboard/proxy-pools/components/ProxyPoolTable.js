"use client";

import { Badge, Button, Toggle } from "@/shared/components";

function getStatusVariant(status) {
  if (status === "active") return "success";
  if (status === "error") return "error";
  return "default";
}

function formatDateTime(value) {
  if (!value) return "Chưa kiểm tra";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa kiểm tra";
  return date.toLocaleString("vi-VN");
}

function formatTraffic(bytes) {
  const v = Number(bytes) || 0;
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)} GB`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)} MB`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)} KB`;
  return `${Math.round(v)} B`;
}

export default function ProxyPoolTable({
  pools = [],
  allPoolsCount = 0,
  selectedIds = [],
  onToggleSelect,
  onToggleActive,
  onTest,
  testingId = null,
  onEdit,
  onDelete,
  onOpenCreate,
  bulkBusy = false,
  healthChecking = false,
}) {
  if (allPoolsCount === 0) {
    return (
      <div className="py-10 text-center">
        <p className="mb-1 font-semibold text-text-main">Chưa có proxy pool nào</p>
        <p className="mb-4 text-xs text-text-muted">
          Tạo một mục proxy pool, sau đó gán vào các tài khoản kết nối.
        </p>
        <Button icon="add" onClick={onOpenCreate}>
          Thêm Proxy Pool
        </Button>
      </div>
    );
  }

  if (pools.length === 0) {
    return (
      <p className="py-10 text-center text-xs text-text-muted">
        Không có proxy pool nào khớp với bộ lọc trạng thái.
      </p>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-white/[0.06]">
      {pools.map((pool) => (
        <div
          key={pool.id}
          className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <input
              type="checkbox"
              checked={selectedIds.includes(pool.id)}
              onChange={(event) =>
                onToggleSelect?.(
                  pool.id,
                  event.target.checked,
                  event.nativeEvent.shiftKey === true
                )
              }
              disabled={bulkBusy || healthChecking}
              aria-label={`Chọn ${pool.name}`}
              className="mt-1 size-3.5 shrink-0 rounded border-white/20 text-sky-400 focus:ring-sky-400"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 max-w-full break-words text-sm font-semibold text-text-main">
                  {pool.name}
                </p>
                <Badge variant={getStatusVariant(pool.testStatus)} size="sm" dot>
                  {pool.testStatus === "active" ? "sẵn sàng" : pool.testStatus === "error" ? "lỗi" : (pool.testStatus || "chưa rõ")}
                </Badge>
                {pool.latencyMs != null && (
                  <Badge
                    variant={
                      pool.latencyMs < 500
                        ? "success"
                        : pool.latencyMs < 1500
                          ? "default"
                          : "warning"
                    }
                    size="sm"
                  >
                    {pool.latencyMs}ms
                  </Badge>
                )}
                <Badge variant={pool.isActive ? "success" : "default"} size="sm">
                  {pool.isActive ? "đang bật" : "đã tắt"}
                </Badge>
                {pool.type === "vercel" && (
                  <Badge variant="default" size="sm">
                    Vercel Relay
                  </Badge>
                )}
                {pool.type === "cloudflare" && (
                  <Badge variant="default" size="sm">
                    Cloudflare Relay
                  </Badge>
                )}
                {pool.type === "deno" && (
                  <Badge variant="default" size="sm">
                    Deno Relay
                  </Badge>
                )}
                {pool.type === "netlify" && (
                  <Badge variant="default" size="sm">
                    Netlify Relay
                  </Badge>
                )}
                <Badge variant="default" size="sm">
                  {pool.boundConnectionCount || 0} tài khoản
                </Badge>
              </div>
              <p className="mt-1 truncate font-mono text-xs text-text-muted">{pool.proxyUrl}</p>
              {pool.noProxy ? (
                <p className="truncate text-xs text-text-muted">
                  Bỏ qua proxy: {pool.noProxy}
                </p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted font-mono tabular-nums">
                <span>Kiểm tra cuối: {formatDateTime(pool.lastTestedAt)}</span>
                <span className="text-white/20">·</span>
                <span>
                  {pool.requestCount || 0} req · Đã dùng {formatTraffic(pool.usedBytes)}
                  {(pool.txBytes || pool.rxBytes)
                    ? ` (↑ ${formatTraffic(pool.txBytes)} / ↓ ${formatTraffic(pool.rxBytes)})`
                    : ""}
                </span>
                {pool.quotaLimitBytes != null && pool.remainingBytes != null && (
                  <>
                    <span className="text-white/20">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.08]">
                        <span
                          className={`block h-full rounded-full ${
                            pool.remainingPct > 30
                              ? "bg-emerald-400"
                              : pool.remainingPct > 10
                                ? "bg-amber-400"
                                : "bg-rose-400"
                          }`}
                          style={{ width: `${Math.max(4, Math.min(100, pool.remainingPct ?? 100))}%` }}
                        />
                      </span>
                      <span
                        className={
                          pool.remainingPct > 30
                            ? "text-emerald-300"
                            : pool.remainingPct > 10
                              ? "text-amber-300"
                              : "text-rose-300"
                        }
                      >
                        Còn {formatTraffic(pool.remainingBytes)} ({pool.remainingPct}%)
                        {pool.sharedQuota?.poolCount > 1 ? " chung" : ""}
                      </span>
                    </span>
                  </>
                )}
              </div>
              {pool.lastError && (
                <p className="mt-1 truncate font-mono text-[11px] text-rose-300/90">
                  {pool.lastError}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-1.5">
            <Toggle
              size="sm"
              checked={pool.isActive === true}
              onChange={() => onToggleActive?.(pool)}
              title={pool.isActive ? "Tắt proxy" : "Bật proxy"}
              ariaLabel={pool.isActive ? `Tắt proxy ${pool.name}` : `Bật proxy ${pool.name}`}
            />
            <button
              type="button"
              onClick={() => onTest?.(pool.id)}
              className="rounded-lg p-2 text-text-muted hover:bg-white/5 hover:text-sky-300 transition-colors cursor-pointer"
              title="Kiểm tra proxy"
              aria-label={`Kiểm tra proxy ${pool.name}`}
              disabled={testingId === pool.id}
            >
              <span
                className="material-symbols-outlined text-[18px]"
                style={
                  testingId === pool.id
                    ? { animation: "spin 1s linear infinite" }
                    : undefined
                }
              >
                {testingId === pool.id ? "progress_activity" : "science"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onEdit?.(pool)}
              className="rounded-lg p-2 text-text-muted hover:bg-white/5 hover:text-sky-300 transition-colors cursor-pointer"
              title="Sửa"
              aria-label={`Chỉnh sửa proxy ${pool.name}`}
            >
              <span className="material-symbols-outlined text-[18px]">edit</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete?.(pool)}
              className="rounded-lg p-2 text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              title="Xóa"
              aria-label={`Xóa proxy ${pool.name}`}
            >
              <span className="material-symbols-outlined text-[18px]">delete</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
