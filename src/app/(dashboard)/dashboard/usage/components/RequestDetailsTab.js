"use client";

import { useState, useEffect, useCallback } from "react";
import Button from "@/shared/components/Button";
import Drawer from "@/shared/components/Drawer";
import Pagination from "@/shared/components/Pagination";
import { useVirtualList } from "@/shared/hooks/useVirtualList";
import { cn } from "@/shared/utils/cn";
import { AI_PROVIDERS, getProviderByAlias } from "@/shared/constants/providers";
import {
  getInputTokens,
  getOutputTokens,
  getCachedTokens,
  getCacheCreationTokens,
} from "./tokenDisplay";

let providerNameCache = null;
let providerNodesCache = null;

async function fetchProviderNames() {
  if (providerNameCache && providerNodesCache) {
    return { providerNameCache, providerNodesCache };
  }

  const nodesRes = await fetch("/api/provider-nodes");
  const nodesData = await nodesRes.json();
  const nodes = nodesData.nodes || [];
  providerNodesCache = {};

  for (const node of nodes) {
    providerNodesCache[node.id] = node.name;
  }

  providerNameCache = {
    ...AI_PROVIDERS,
    ...providerNodesCache,
  };

  return { providerNameCache, providerNodesCache };
}

function getProviderName(providerId, cache) {
  if (!providerId) return providerId;
  if (!cache) return providerId;

  const cached = cache[providerId];

  if (typeof cached === "string") {
    return cached;
  }

  if (cached?.name) {
    return cached.name;
  }

  const providerConfig = getProviderByAlias(providerId) || AI_PROVIDERS[providerId];
  return providerConfig?.name || providerId;
}

function formatSpanDuration(ms) {
  const val = Number(ms);
  if (!Number.isFinite(val) || val <= 0) return "0ms";
  if (val < 1000) return `${Math.round(val)}ms`;
  return `${(val / 1000).toFixed(2)}s`;
}

function CollapsibleSection({ title, children, defaultOpen = false, icon = null }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="glass-well overflow-hidden rounded-xl">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3.5 py-3 transition-colors hover:bg-white/[0.04] cursor-pointer"
      >
        <div className="flex items-center gap-2">
          {icon && (
            <span className="material-symbols-outlined text-[18px] text-sky-400">
              {icon}
            </span>
          )}
          <span className="font-semibold text-sm text-slate-100">{title}</span>
        </div>
        <span
          className={cn(
            "material-symbols-outlined text-[20px] text-slate-400 transition-transform duration-200",
            isOpen ? "rotate-90 text-sky-400" : ""
          )}
        >
          chevron_right
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-white/10 p-4">{children}</div>
      )}
    </div>
  );
}

export default function RequestDetailsTab() {
  const [details, setDetails] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [providers, setProviders] = useState([]);
  const [providerNameCache, setProviderNameCache] = useState(null);
  const [filters, setFilters] = useState({
    provider: "",
    startDate: "",
    endDate: "",
  });

  const {
    containerRef: detailsTableRef,
    startIndex: detailsStartIndex,
    endIndex: detailsEndIndex,
    topSpacerHeight: detailsTopSpacer,
    bottomSpacerHeight: detailsBottomSpacer,
  } = useVirtualList({
    count: details.length,
    rowHeight: 56,
    overscan: 3,
    threshold: 10,
    defaultViewportHeight: 480,
  });

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      try {
        const res = await fetch("/api/usage/providers");
        const data = await res.json();
        if (!ignore) {
          setProviders(data.providers || []);
        }

        const cache = await fetchProviderNames();
        if (!ignore) {
          setProviderNameCache(cache.providerNameCache);
        }
      } catch (error) {
        console.error("Failed to fetch providers:", error);
      }
    }
    loadData();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    async function loadDetails() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: pagination.page.toString(),
          pageSize: pagination.pageSize.toString(),
        });
        if (filters.provider) params.append("provider", filters.provider);
        if (filters.startDate) params.append("startDate", filters.startDate);
        if (filters.endDate) params.append("endDate", filters.endDate);

        const res = await fetch(`/api/usage/request-details?${params}`);
        const data = await res.json();

        if (!ignore) {
          setDetails(data.details || []);
          setPagination((prev) => ({ ...prev, ...data.pagination }));
        }
      } catch (error) {
        console.error("Failed to fetch request details:", error);
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }
    loadDetails();
    return () => {
      ignore = true;
    };
  }, [pagination.page, pagination.pageSize, filters]);

  const handleViewDetail = (detail) => {
    setSelectedDetail(detail);
    setIsDrawerOpen(true);
  };

  const handlePageChange = (newPage) => {
    setPagination((prev) => ({ ...prev, page: newPage }));
  };

  const handlePageSizeChange = (newPageSize) => {
    setPagination((prev) => ({ ...prev, pageSize: newPageSize, page: 1 }));
  };

  const handleClearFilters = () => {
    setFilters({ provider: "", startDate: "", endDate: "" });
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Filter Bento Glass Bar */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="provider-filter"
              className="text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Nhà cung cấp (Provider)
            </label>
            <select
              id="provider-filter"
              value={filters.provider}
              onChange={(e) => setFilters({ ...filters, provider: e.target.value })}
              className={cn(
                "glass-well h-9.5 px-3 rounded-xl",
                "text-sm text-slate-100 focus:outline-none focus:border-sky-400/60 focus:ring-2 focus:ring-sky-400/20",
                "w-full min-w-0 cursor-pointer"
              )}
              style={{ colorScheme: "dark" }}
            >
              <option value="">Tất cả Provider</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="start-date-filter"
              className="text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Từ thời điểm
            </label>
            <input
              id="start-date-filter"
              type="datetime-local"
              value={filters.startDate}
              onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
              style={{ colorScheme: "dark" }}
              className={cn(
                "glass-well h-9.5 px-3 rounded-xl",
                "w-full min-w-0 font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400/60 focus:ring-2 focus:ring-sky-400/20"
              )}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="end-date-filter"
              className="text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Đến thời điểm
            </label>
            <input
              id="end-date-filter"
              type="datetime-local"
              value={filters.endDate}
              onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
              style={{ colorScheme: "dark" }}
              className={cn(
                "glass-well h-9.5 px-3 rounded-xl",
                "w-full min-w-0 font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400/60 focus:ring-2 focus:ring-sky-400/20"
              )}
            />
          </div>

          <div className="flex min-w-0 flex-col justify-end gap-1.5 sm:col-span-2 lg:col-span-1">
            <Button
              variant="ghost"
              icon="filter_alt_off"
              onClick={handleClearFilters}
              disabled={!filters.provider && !filters.startDate && !filters.endDate}
              className="w-full h-9.5"
            >
              Xóa bộ lọc
            </Button>
          </div>
        </div>
      </div>

      {/* Request Details Table */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div
          ref={detailsTableRef}
          className="max-h-[520px] overflow-x-auto overflow-y-auto custom-scrollbar"
        >
          <table className="w-full min-w-[920px]">
            <thead className="sticky top-0 z-10 bg-[#0d101b]">
              <tr className="border-b border-white/10 bg-white/[0.03] font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
                <th className="p-4 text-left font-semibold">Thời gian</th>
                <th className="p-4 text-left font-semibold">Model</th>
                <th className="p-4 text-left font-semibold">Provider</th>
                <th className="p-4 text-right font-semibold">Input Token</th>
                <th className="p-4 text-right font-semibold">Cache</th>
                <th className="p-4 text-right font-semibold">Tạo Cache</th>
                <th className="p-4 text-right font-semibold">Output Token</th>
                <th className="p-4 text-left font-semibold">Latency</th>
                <th className="p-4 text-center font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-10 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2 text-xs">
                      <span className="material-symbols-outlined animate-spin text-[20px] text-sky-400">
                        progress_activity
                      </span>
                      Đang tải chi tiết Request...
                    </div>
                  </td>
                </tr>
              ) : details.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-10 text-center text-xs text-slate-400">
                    Chưa có dữ liệu chi tiết Request nào
                  </td>
                </tr>
              ) : (
                <>
                  {detailsTopSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={9}
                        style={{
                          height: detailsTopSpacer,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  )}
                  {details
                    .slice(detailsStartIndex, detailsEndIndex)
                    .map((detail, localIdx) => {
                      const index = detailsStartIndex + localIdx;
                      return (
                        <tr
                          key={`${detail.id}-${index}`}
                          className="transition-colors hover:bg-white/[0.04]"
                        >
                          <td className="whitespace-nowrap p-4 font-mono text-xs text-slate-300 tabular-nums">
                            {new Date(detail.timestamp).toLocaleString("vi-VN")}
                          </td>
                          <td className="max-w-[240px] truncate p-4 font-mono text-xs font-semibold text-slate-100">
                            {detail.model}
                          </td>
                          <td className="max-w-[180px] truncate p-4 text-xs text-slate-200">
                            <span className="inline-flex items-center rounded-full border border-indigo-400/25 bg-indigo-500/12 px-2.5 py-0.5 font-medium text-indigo-200">
                              {getProviderName(detail.provider, providerNameCache)}
                            </span>
                          </td>
                          <td className="p-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                            {getInputTokens(detail.tokens).toLocaleString()}
                          </td>
                          <td className="p-4 text-right font-mono text-xs text-sky-300 tabular-nums">
                            {getCachedTokens(detail.tokens) > 0
                              ? getCachedTokens(detail.tokens).toLocaleString()
                              : "—"}
                          </td>
                          <td className="p-4 text-right font-mono text-xs text-slate-400 tabular-nums">
                            {getCacheCreationTokens(detail.tokens) > 0
                              ? getCacheCreationTokens(detail.tokens).toLocaleString()
                              : "—"}
                          </td>
                          <td className="p-4 text-right font-mono text-xs text-emerald-300 tabular-nums">
                            {getOutputTokens(detail.tokens).toLocaleString()}
                          </td>
                          <td className="p-4 text-xs text-slate-400">
                            <div className="flex flex-col gap-0.5 font-mono text-[11px] tabular-nums">
                              <div>
                                TTFT:{" "}
                                <span className="text-sky-300">
                                  {detail.latency?.ttft || 0}ms
                                </span>
                              </div>
                              <div>
                                Tổng:{" "}
                                <span className="text-slate-200">
                                  {detail.latency?.total || 0}ms
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 text-center">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleViewDetail(detail)}
                            >
                              Chi tiết
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  {detailsBottomSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={9}
                        style={{
                          height: detailsBottomSpacer,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>

        {!loading && details.length > 0 && (
          <div className="border-t border-white/10 bg-white/[0.02]">
            <Pagination
              currentPage={pagination.page}
              pageSize={pagination.pageSize}
              totalItems={pagination.totalItems}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          </div>
        )}
      </div>

      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Chi tiết Request"
        width="lg"
      >
        {selectedDetail && (
          <div className="space-y-5">
            <div className="glass-well grid min-w-0 grid-cols-1 gap-3.5 rounded-xl p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-400">ID:</span>{" "}
                <span className="break-all font-mono text-slate-100">
                  {selectedDetail.id}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Thời điểm:</span>{" "}
                <span className="font-mono text-slate-100">
                  {new Date(selectedDetail.timestamp).toLocaleString("vi-VN")}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Provider:</span>{" "}
                <span className="font-semibold text-sky-300">
                  {getProviderName(selectedDetail.provider, providerNameCache)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Model:</span>{" "}
                <span className="font-mono text-slate-100">
                  {selectedDetail.model}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Trạng thái:</span>{" "}
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase",
                    selectedDetail.status === "success"
                      ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300"
                      : "border-rose-400/30 bg-rose-400/12 text-rose-300"
                  )}
                >
                  {selectedDetail.status}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Latency:</span>{" "}
                <span className="font-mono text-slate-100 tabular-nums">
                  TTFT {selectedDetail.latency?.ttft || 0}ms / Tổng{" "}
                  {selectedDetail.latency?.total || 0}ms
                </span>
              </div>
              <div>
                <span className="text-slate-400">Input Token:</span>{" "}
                <span className="font-mono text-slate-100 tabular-nums">
                  {getInputTokens(selectedDetail.tokens).toLocaleString()}
                </span>
              </div>
              {getCachedTokens(selectedDetail.tokens) > 0 && (
                <div>
                  <span className="text-slate-400">Cached Token:</span>{" "}
                  <span className="font-mono text-sky-300 tabular-nums">
                    {getCachedTokens(selectedDetail.tokens).toLocaleString()}
                  </span>
                </div>
              )}
              {getCacheCreationTokens(selectedDetail.tokens) > 0 && (
                <div>
                  <span className="text-slate-400">Tạo Cache:</span>{" "}
                  <span className="font-mono text-slate-200 tabular-nums">
                    {getCacheCreationTokens(selectedDetail.tokens).toLocaleString()}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-400">Output Token:</span>{" "}
                <span className="font-mono text-emerald-300 tabular-nums">
                  {getOutputTokens(selectedDetail.tokens).toLocaleString()}
                </span>
              </div>
            </div>

            {selectedDetail.spans && typeof selectedDetail.spans === "object" && (() => {
              const spanDefs = [
                { key: "compressMs", label: "Compress", barClass: "bg-sky-400", dotClass: "bg-sky-400 text-sky-300" },
                { key: "authMs", label: "Auth", barClass: "bg-amber-400", dotClass: "bg-amber-400 text-amber-300" },
                { key: "connectMs", label: "Connect", barClass: "bg-cyan-400", dotClass: "bg-cyan-400 text-cyan-300" },
                { key: "ttftMs", label: "TTFT", barClass: "bg-indigo-400", dotClass: "bg-indigo-400 text-indigo-300" },
                { key: "streamMs", label: "Stream", barClass: "bg-emerald-400", dotClass: "bg-emerald-400 text-emerald-300" },
              ];
              const segments = spanDefs
                .map((def) => ({
                  ...def,
                  ms: Number(selectedDetail.spans[def.key] || 0),
                }))
                .filter((seg) => Number.isFinite(seg.ms) && seg.ms > 0);
              const totalSpanMs = segments.reduce((acc, seg) => acc + seg.ms, 0);
              if (segments.length === 0 || totalSpanMs <= 0) return null;

              return (
                <div className="glass-well rounded-xl p-4 min-w-0">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-indigo-400">
                        waterfall_chart
                      </span>
                      <span className="font-semibold text-sm text-slate-100">
                        Waterfall Span Breakdown
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      Tổng: {formatSpanDuration(totalSpanMs)}
                    </span>
                  </div>

                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-white/10">
                    {segments.map((seg) => {
                      const pct = Math.max(2, (seg.ms / totalSpanMs) * 100);
                      return (
                        <div
                          key={seg.key}
                          style={{ width: `${pct}%` }}
                          title={`${seg.label}: ${formatSpanDuration(seg.ms)} (${Math.round((seg.ms / totalSpanMs) * 100)}%)`}
                          className={`${seg.barClass} h-full border-r border-slate-950/60 last:border-r-0 transition-all`}
                        />
                      );
                    })}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    {segments.map((seg) => (
                      <div key={seg.key} className="inline-flex items-center gap-1.5">
                        <span className={`size-2 rounded-full ${seg.dotClass.split(" ")[0]}`} />
                        <span className="text-slate-400">{seg.label}:</span>
                        <span className="font-mono font-semibold text-slate-200 tabular-nums">
                          {formatSpanDuration(seg.ms)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {selectedDetail.pxpipe && (
              <div className="glass-well rounded-xl p-4">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-sky-400">
                    image
                  </span>
                  <span className="font-semibold text-sm text-slate-100">
                    PXPIPE
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold",
                      selectedDetail.pxpipe.applied
                        ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300"
                        : "border-amber-400/30 bg-amber-400/12 text-amber-300"
                    )}
                  >
                    {selectedDetail.pxpipe.applied ? "Đã kích hoạt" : "Đã bỏ qua"}
                  </span>
                </div>
                {selectedDetail.pxpipe.applied ? (
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <span className="block text-[11px] text-slate-400">
                        Gốc (ước tính)
                      </span>
                      <span className="font-mono text-slate-100">
                        {(selectedDetail.pxpipe.tokensBeforeEst || 0).toLocaleString()} Token
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">
                        Sau nén (ước tính)
                      </span>
                      <span className="font-mono text-slate-100">
                        {(selectedDetail.pxpipe.tokensAfterEst || 0).toLocaleString()} Token
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">
                        Tiết kiệm
                      </span>
                      <span className="font-mono font-semibold text-emerald-300">
                        {selectedDetail.pxpipe.savedPct || 0}%
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">
                        Ảnh xử lý
                      </span>
                      <span className="font-mono text-slate-100">
                        {selectedDetail.pxpipe.imageCount || 0} ({selectedDetail.pxpipe.durationMs || 0}ms)
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Lý do:{" "}
                    <span className="font-mono text-slate-200">
                      {selectedDetail.pxpipe.reason}
                    </span>
                    {selectedDetail.pxpipe.detail
                      ? ` — ${selectedDetail.pxpipe.detail}`
                      : ""}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3.5">
              <CollapsibleSection
                title="1. Request từ Client (Đầu vào)"
                defaultOpen={true}
                icon="input"
              >
                <pre className="max-h-[300px] max-w-full overflow-auto rounded-lg border border-white/10 bg-[#040712]/80 p-3 font-mono text-xs text-slate-200 sm:p-4">
                  {JSON.stringify(selectedDetail.request, null, 2)}
                </pre>
              </CollapsibleSection>

              {selectedDetail.providerRequest && (
                <CollapsibleSection
                  title="2. Request tới Provider (Đã chuyển đổi)"
                  icon="translate"
                >
                  <pre className="max-h-[300px] max-w-full overflow-auto rounded-lg border border-white/10 bg-[#040712]/80 p-3 font-mono text-xs text-slate-200 sm:p-4">
                    {JSON.stringify(selectedDetail.providerRequest, null, 2)}
                  </pre>
                </CollapsibleSection>
              )}

              {selectedDetail.providerResponse && (
                <CollapsibleSection
                  title="3. Response từ Provider (Gốc)"
                  icon="data_object"
                >
                  <pre className="max-h-[300px] max-w-full overflow-auto rounded-lg border border-white/10 bg-[#040712]/80 p-3 font-mono text-xs text-slate-200 sm:p-4">
                    {typeof selectedDetail.providerResponse === "object"
                      ? JSON.stringify(selectedDetail.providerResponse, null, 2)
                      : selectedDetail.providerResponse}
                  </pre>
                </CollapsibleSection>
              )}

              <CollapsibleSection
                title="4. Response trả Client (Cuối cùng)"
                defaultOpen={true}
                icon="output"
              >
                {selectedDetail.response?.thinking && (
                  <div className="mb-4">
                    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-300">
                      <span className="material-symbols-outlined text-[16px]">
                        psychology
                      </span>
                      Luồng suy nghĩ (Thinking)
                    </h4>
                    <pre className="max-h-[200px] max-w-full overflow-auto rounded-lg border border-amber-400/25 bg-amber-950/30 p-3 font-mono text-xs text-amber-100 sm:p-4">
                      {selectedDetail.response.thinking}
                    </pre>
                  </div>
                )}

                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Nội dung
                </h4>
                <pre className="max-h-[300px] max-w-full overflow-auto rounded-lg border border-white/10 bg-[#040712]/80 p-3 font-mono text-xs text-slate-200 sm:p-4">
                  {selectedDetail.response?.content || "[Không có nội dung]"}
                </pre>
              </CollapsibleSection>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
