"use client";

import { Button, Select } from "@/shared/components";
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
    <div className="glass-panel flex min-w-0 flex-col gap-2.5 rounded-2xl px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <label className="flex cursor-pointer items-center gap-2 text-xs text-text-muted hover:text-sky-300 select-none">
        <input
          type="checkbox"
          checked={allSelected}
          ref={(el) => {
            if (el) el.indeterminate = someSelected && !allSelected;
          }}
          onChange={onToggleSelectAll}
          className="size-3.5 rounded border-white/20 text-sky-400 focus:ring-sky-400"
        />
        <span>{someSelected ? `Đã chọn ${selectedCount}` : `Chọn tất cả (${filteredCount})`}</span>
      </label>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {normalizedQuery && (
          <span className="text-xs text-text-muted font-mono tabular-nums">
            Hiển thị {filteredCount} / {totalCount} combo
          </span>
        )}
        {someSelected && (
          <>
            <div className="w-full min-w-[170px] sm:w-[220px]">
              <Select
                options={STRATEGY_OPTIONS}
                value=""
                placeholder="Gán chiến lược hàng loạt..."
                disabled={bulkBusy}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v) onBulkSetStrategy(v);
                }}
                selectClassName="py-1.5 text-xs"
              />
            </div>
            <Button
              size="sm"
              variant="danger"
              icon="delete"
              disabled={bulkBusy}
              loading={bulkBusy}
              onClick={onBulkDelete}
              className="whitespace-nowrap"
            >
              Xóa ({selectedCount})
            </Button>
            <Button size="sm" variant="ghost" onClick={onClearSelection} disabled={bulkBusy}>
              Bỏ chọn
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
