"use client";

import { Select } from "@/shared/components";
import { STRATEGY_OPTIONS } from "../constants";

export default function ComboSelectionToolbar({
  allSelected,
  someSelected,
  selectedCount,
  filteredCount,
  totalCount,
  normalizedQuery,
  bulkBusy,
  onToggleSelectAll,
  onBulkSetStrategy,
  onBulkDelete,
  onClearSelection,
}) {
  return (
    <div className="relative overflow-hidden transform-gpu isolate flex min-w-0 flex-col gap-2.5 rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] px-4 py-2.5 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] sm:flex-row sm:items-center sm:justify-between [touch-action:pan-y]">
      {/* Signature Prismatic Edge Sheens */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-wrap items-center gap-3 min-w-0">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300 hover:text-sky-200 select-none">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected && !allSelected;
            }}
            onChange={onToggleSelectAll}
            className="size-4 rounded border-white/25 bg-[rgba(14,22,48,0.80)] text-sky-400 focus:ring-sky-400/40 cursor-pointer"
          />
          <span className="font-medium">
            {someSelected ? `Đã chọn ${selectedCount} combo` : `Chọn tất cả (${filteredCount})`}
          </span>
        </label>

        <span className="hidden sm:inline text-slate-600">·</span>
        <span className="text-[11px] text-slate-400">
          Nhấp vào thẻ combo bất kỳ để soi mạch quang học phía trên
        </span>
      </div>

      <div className="relative z-10 flex min-w-0 flex-wrap items-center gap-2">
        {normalizedQuery && (
          <span className="rounded-lg border border-white/[0.11] bg-[rgba(14,22,48,0.75)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-sky-200/90">
            Hiển thị {filteredCount}/{totalCount}
          </span>
        )}
        {someSelected && (
          <>
            <div className="w-full min-w-[180px] sm:w-[230px]">
              <Select
                options={STRATEGY_OPTIONS}
                value=""
                placeholder="Gán chiến lược hàng loạt..."
                disabled={bulkBusy}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v) onBulkSetStrategy(v);
                }}
                selectClassName="!bg-[rgba(14,22,48,0.80)] !border-white/[0.13] py-1.5 text-xs text-sky-50 hover:!border-sky-300/35"
              />
            </div>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={onBulkDelete}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-300/45 hover:bg-rose-500/24 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]">
                {bulkBusy ? "progress_activity" : "delete"}
              </span>
              <span>Xóa ({selectedCount})</span>
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              disabled={bulkBusy}
              className="inline-flex items-center rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-300/30 hover:text-sky-100 disabled:opacity-50 cursor-pointer"
            >
              Bỏ chọn
            </button>
          </>
        )}
      </div>
    </div>
  );
}
