"use client";

import { Button } from "@/shared/components";

const STRATEGY_BADGES = [
  { name: "Ưu tiên Fallback", desc: "cạn tài khoản #1 trước", primary: true },
  { name: "Dự phòng tuần tự", desc: "thử lần lượt #1 → #2" },
  { name: "Xoay vòng", desc: "luân phiên tải đều" },
  { name: "Smart", desc: "System One định tuyến" },
  { name: "Fusion", desc: "hội đồng + giám khảo" },
];

export default function ComboStrategyBar({
  searchQuery,
  onSearchChange,
  onCreateClick,
}) {
  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-text-main sm:text-2xl">
          Kết hợp Model & Định tuyến (Combos)
        </h1>
        <p className="mt-1 text-xs text-text-muted">
          Gom nhiều model dưới một tên gọi endpoint duy nhất và thiết lập chiến lược dự phòng failover / xoay vòng.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {STRATEGY_BADGES.map((item) => (
            <span
              key={item.name}
              className={
                item.primary
                  ? "inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-400/12 px-2.5 py-0.5 text-xs text-sky-300"
                  : "glass-well inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs text-text-muted"
              }
            >
              <span className={item.primary ? "font-semibold" : "font-medium text-text-main"}>{item.name}</span>
              <span className="opacity-70">· {item.desc}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-stretch shrink-0">
        <div className="relative w-full sm:w-64">
          <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[17px] text-text-muted">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm kiếm combo..."
            aria-label="Tìm kiếm combo"
            className="glass-well w-full rounded-xl py-2 pl-9 pr-8 text-xs text-text-main placeholder:text-text-muted focus:border-sky-400/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          )}
        </div>

        <Button icon="add" onClick={onCreateClick} className="w-full sm:w-auto whitespace-nowrap">
          Tạo Combo
        </Button>
      </div>
    </div>
  );
}
