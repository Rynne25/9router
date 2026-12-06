"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";
import { useVirtualList } from "@/shared/hooks/useVirtualList";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function fmtTime(iso) {
  if (!iso) return "Chưa dùng";
  const diffMins = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (diffMins < 1) return "Vừa xong";
  if (diffMins < 60) return `${diffMins}p trước`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}g trước`;
  return new Date(iso).toLocaleDateString("vi-VN");
}

function SortIcon({ field, currentSort, currentOrder }) {
  if (currentSort !== field) return <span className="ml-1 opacity-25">↕</span>;
  return <span className="ml-1 text-sky-400">{currentOrder === "asc" ? "↑" : "↓"}</span>;
}

SortIcon.propTypes = {
  field: PropTypes.string.isRequired,
  currentSort: PropTypes.string.isRequired,
  currentOrder: PropTypes.string.isRequired,
};

/**
 * Render 4 token or cost cells based on viewMode
 */
function ValueCells({ item, viewMode, isSummary = false }) {
  if (viewMode === "tokens") {
    return (
      <>
        <td className="px-5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
          {isSummary && item.promptTokens === undefined ? "—" : fmt(item.promptTokens)}
        </td>
        <td className="px-5 py-3 text-right font-mono text-xs text-sky-300/90 tabular-nums">
          {item.cachedTokens ? fmt(item.cachedTokens) : "—"}
        </td>
        <td className="px-5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
          {isSummary && item.completionTokens === undefined ? "—" : fmt(item.completionTokens)}
        </td>
        <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-100 tabular-nums">
          {fmt(item.totalTokens)}
        </td>
      </>
    );
  }
  return (
    <>
      <td className="px-5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
        {isSummary && item.inputCost === undefined ? "—" : fmtCost(item.inputCost)}
      </td>
      <td className="px-5 py-3 text-right font-mono text-xs text-sky-300/90 tabular-nums">
        {item.cachedCost ? fmtCost(item.cachedCost) : "—"}
      </td>
      <td className="px-5 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
        {isSummary && item.outputCost === undefined ? "—" : fmtCost(item.outputCost)}
      </td>
      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-amber-300 tabular-nums">
        {fmtCost(item.totalCost || item.cost)}
      </td>
    </>
  );
}

ValueCells.propTypes = {
  item: PropTypes.object.isRequired,
  viewMode: PropTypes.string.isRequired,
  isSummary: PropTypes.bool,
};

/**
 * Reusable sortable usage table with expandable group rows.
 */
export default function UsageTable({
  title,
  columns,
  groupedData,
  tableType,
  sortBy,
  sortOrder,
  onToggleSort,
  viewMode,
  storageKey,
  renderDetailCells,
  renderSummaryCells,
  emptyMessage,
}) {
  const [expanded, setExpanded] = useState(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...expanded]));
    } catch (e) {
      console.error(`Failed to save ${storageKey}:`, e);
    }
  }, [expanded, storageKey]);

  const toggleGroup = useCallback((groupKey) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(groupKey) ? next.delete(groupKey) : next.add(groupKey);
      return next;
    });
  }, []);

  const valueColumns = useMemo(() => {
    if (viewMode === "tokens") {
      return [
        { field: "promptTokens", label: "Input Token" },
        { field: "cachedTokens", label: "Cache" },
        { field: "completionTokens", label: "Output Token" },
        { field: "totalTokens", label: "Tổng Token" },
      ];
    }
    return [
      { field: "promptTokens", label: "Chi phí Input" },
      { field: "cachedCost", label: "Chi phí Cache" },
      { field: "completionTokens", label: "Chi phí Output" },
      { field: "cost", label: "Tổng chi phí" },
    ];
  }, [viewMode]);

  const totalColSpan = columns.length + valueColumns.length;

  const flatRows = useMemo(() => {
    const rows = [];
    for (const group of groupedData) {
      const isExpanded = expanded.has(group.groupKey);
      rows.push({
        type: "summary",
        key: `summary-${group.groupKey}`,
        group,
        isExpanded,
      });
      if (isExpanded && Array.isArray(group.items)) {
        for (const item of group.items) {
          rows.push({
            type: "detail",
            key: `detail-${group.groupKey}-${item.key}`,
            item,
          });
        }
      }
    }
    return rows;
  }, [groupedData, expanded]);

  const {
    containerRef: usageTableRef,
    startIndex: usageStartIndex,
    endIndex: usageEndIndex,
    topSpacerHeight: usageTopSpacer,
    bottomSpacerHeight: usageBottomSpacer,
  } = useVirtualList({
    count: flatRows.length,
    rowHeight: 46,
    overscan: 3,
    threshold: 10,
    defaultViewportHeight: 440,
  });

  return (
    <Card className="overflow-hidden rounded-2xl">
      {title ? (
        <div className="border-b border-white/10 bg-white/[0.03] px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-100">{title}</h3>
        </div>
      ) : null}
      <div
        ref={usageTableRef}
        className="max-h-[480px] overflow-x-auto overflow-y-auto custom-scrollbar"
      >
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-white/10 bg-[#0d101b] font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.field}
                  className={`px-5 py-3 font-semibold transition-colors hover:bg-white/[0.04] hover:text-slate-100 cursor-pointer select-none ${
                    col.align === "right" ? "text-right" : ""
                  }`}
                  onClick={() => onToggleSort(tableType, col.field)}
                >
                  {col.label}{" "}
                  <SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} />
                </th>
              ))}
              {valueColumns.map((col) => (
                <th
                  key={col.field}
                  className="px-5 py-3 text-right font-semibold transition-colors hover:bg-white/[0.04] hover:text-slate-100 cursor-pointer select-none"
                  onClick={() => onToggleSort(tableType, col.field)}
                >
                  {col.label}{" "}
                  <SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {usageTopSpacer > 0 && (
              <tr aria-hidden="true">
                <td
                  colSpan={totalColSpan}
                  style={{
                    height: usageTopSpacer,
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>
            )}
            {flatRows
              .slice(usageStartIndex, usageEndIndex)
              .map((row) => {
                if (row.type === "detail") {
                  return (
                    <tr
                      key={row.key}
                      className="group-detail bg-[#040814]/55 transition-colors hover:bg-sky-500/[0.06]"
                    >
                      {renderDetailCells(row.item)}
                      <ValueCells item={row.item} viewMode={viewMode} />
                    </tr>
                  );
                }
                const { group, isExpanded } = row;
                return (
                  <tr
                    key={row.key}
                    className="group-summary cursor-pointer transition-colors hover:bg-white/[0.04]"
                    onClick={() => toggleGroup(group.groupKey)}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`material-symbols-outlined text-[18px] text-slate-400 transition-transform ${
                            isExpanded ? "rotate-90 text-sky-400" : ""
                          }`}
                        >
                          chevron_right
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold transition-colors ${
                            group.summary.pending > 0 ? "text-sky-300" : "text-slate-100"
                          }`}
                        >
                          {group.groupKey}
                        </span>
                      </div>
                    </td>
                    {renderSummaryCells(group)}
                    <ValueCells item={group.summary} viewMode={viewMode} isSummary />
                  </tr>
                );
              })}
            {usageBottomSpacer > 0 && (
              <tr aria-hidden="true">
                <td
                  colSpan={totalColSpan}
                  style={{
                    height: usageBottomSpacer,
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>
            )}
            {groupedData.length === 0 && (
              <tr>
                <td colSpan={totalColSpan} className="px-6 py-10 text-center text-xs text-slate-400">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

UsageTable.propTypes = {
  title: PropTypes.string.isRequired,
  columns: PropTypes.arrayOf(
    PropTypes.shape({
      field: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      align: PropTypes.string,
    })
  ).isRequired,
  groupedData: PropTypes.array.isRequired,
  tableType: PropTypes.string.isRequired,
  sortBy: PropTypes.string.isRequired,
  sortOrder: PropTypes.string.isRequired,
  onToggleSort: PropTypes.func.isRequired,
  viewMode: PropTypes.string.isRequired,
  storageKey: PropTypes.string.isRequired,
  renderDetailCells: PropTypes.func.isRequired,
  renderSummaryCells: PropTypes.func.isRequired,
  emptyMessage: PropTypes.string.isRequired,
};

export { fmt, fmtCost, fmtTime };
