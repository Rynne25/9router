"use client";

import { useState } from "react";
import ProviderIcon from "@/shared/components/ProviderIcon";
import {
  ACCOUNT_FILTER_OPTIONS,
  QUOTA_SORT_OPTIONS,
  providerLabel,
  shouldResetPage,
} from "../utils";

export default function QuotaFilterToolbar({
  sortedCount,
  providerFilter,
  onProviderFilterChange,
  providerOptions,
  accountFilter,
  onAccountFilterChange,
  quotaSortMode,
  onQuotaSortModeChange,
  expiringFirst,
  onToggleExpiringFirst,
  autoRefresh,
  onToggleAutoRefresh,
  countdown,
  refreshingAll,
  onRefreshAll,
  warmingUpAll,
  onWarmupAll,
  onResetPage,
  columnCount = "auto",
  onColumnCountChange,
}) {
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);

  const selectedProviderLabel =
    providerFilter === "all" ? "All providers" : providerLabel(providerFilter);

  const selectProvider = (nextProvider) => {
    if (shouldResetPage(providerFilter, nextProvider)) {
      onResetPage();
    }
    onProviderFilterChange(nextProvider);
    setProviderMenuOpen(false);
  };

  return (
    <div
      className="liquid-glass-panel rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2"
      suppressHydrationWarning
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="material-symbols-outlined text-[16px] text-primary">data_usage</span>
        <span className="font-bold text-text-main">Theo dõi hạn mức</span>
        <span className="rounded-full bg-primary/10 border border-primary/20 px-2 py-0.5 text-[10px] font-semibold text-primary">
          {sortedCount} tài khoản • Auto-Skip bật
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => setProviderMenuOpen((prev) => !prev)}
            className="flex h-7 items-center justify-between gap-1 rounded-lg border border-black/10 bg-white/60 px-2 text-[11px] font-medium text-text-primary transition-all hover:bg-white/90 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/10"
            aria-haspopup="menu"
            aria-expanded={providerMenuOpen}
            title="Filter quota providers"
          >
            <span className="flex min-w-0 items-center gap-1">
              {providerFilter === "all" ? (
                <span className="material-symbols-outlined text-[13px] text-primary">
                  apps
                </span>
              ) : (
                <ProviderIcon
                  src={`/providers/${providerFilter}.png`}
                  alt={providerFilter}
                  size={15}
                  className="size-[15px] rounded object-contain"
                  fallbackText={providerFilter.slice(0, 2).toUpperCase()}
                />
              )}
              <span className="truncate hidden lg:inline">
                {selectedProviderLabel}
              </span>
            </span>
            <span className="material-symbols-outlined text-[13px] text-text-muted">
              expand_more
            </span>
          </button>

          {providerMenuOpen && (
            <>
              <button
                type="button"
                className="fixed inset-0 z-30 bg-transparent"
                aria-label="Close provider filter"
                onClick={() => setProviderMenuOpen(false)}
              />
              <div className="absolute left-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-black/10 bg-surface/95 p-1.5 shadow-xl shadow-black/10 backdrop-blur dark:border-white/10 dark:bg-surface/95 sm:w-72">
                <button
                  type="button"
                  onClick={() => selectProvider("all")}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${providerFilter === "all" ? "bg-primary/10 text-primary" : "text-text-primary hover:bg-black/5 dark:hover:bg-white/10"}`}
                >
                  <span className="material-symbols-outlined text-[22px]">
                    apps
                  </span>
                  <span className="font-medium">All providers</span>
                  {providerFilter === "all" && (
                    <span className="material-symbols-outlined ml-auto text-[20px]">
                      check
                    </span>
                  )}
                </button>
                <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
                <div className="max-h-72 overflow-y-auto pr-1">
                  {providerOptions.map((provider) => (
                    <button
                      key={provider}
                      type="button"
                      onClick={() => selectProvider(provider)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${providerFilter === provider ? "bg-primary/10 text-primary" : "text-text-primary hover:bg-black/5 dark:hover:bg-white/10"}`}
                    >
                      <ProviderIcon
                        src={`/providers/${provider}.png`}
                        alt={provider}
                        size={24}
                        className="size-6 rounded-md object-contain"
                        fallbackText={provider.slice(0, 2).toUpperCase()}
                      />
                      <span className="font-medium">
                        {providerLabel(provider)}
                      </span>
                      {providerFilter === provider && (
                        <span className="material-symbols-outlined ml-auto text-[20px]">
                          check
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <select
          value={accountFilter}
          onChange={(event) => {
            const nextValue = event.target.value;
            if (shouldResetPage(accountFilter, nextValue)) {
              onResetPage();
            }
            onAccountFilterChange(nextValue);
          }}
          className="h-7 rounded-lg border border-black/10 bg-black/[0.02] px-2 text-[11px] text-text-primary outline-none transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/10"
          aria-label="Filter accounts by status"
          suppressHydrationWarning
        >
          {ACCOUNT_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value} suppressHydrationWarning>
              {option.label}
            </option>
          ))}
        </select>

        {typeof onColumnCountChange === "function" && (
          <div className="flex items-center rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] p-0.5 text-[11px] shrink-0">
            {[
              { id: "auto", label: "Auto" },
              { id: "2", label: "2 cột" },
              { id: "3", label: "3 cột" },
              { id: "4", label: "4 cột" },
            ].map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => onColumnCountChange(col.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                  columnCount === col.id
                    ? "bg-primary/20 text-primary border border-primary/30 shadow-xs"
                    : "text-text-muted hover:text-text-primary"
                }`}
                title={col.id === "auto" ? "Tự động dàn 2-4 cột theo màn hình" : `Hiển thị ${col.id} cột`}
              >
                {col.label}
              </button>
            ))}
          </div>
        )}

        {providerFilter === "codex" && (
          <select
            value={quotaSortMode}
            onChange={(event) => onQuotaSortModeChange(event.target.value)}
            className="h-7 rounded-lg border border-black/10 bg-black/[0.02] px-2 text-[11px] text-text-primary outline-none transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/10"
            aria-label="Sort Codex quotas by remaining"
            suppressHydrationWarning
          >
            {QUOTA_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value} suppressHydrationWarning>
                {option.label}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onToggleExpiringFirst}
          aria-pressed={expiringFirst}
          className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] transition-colors ${expiringFirst ? "border-amber-500/40 bg-amber-500/10 text-amber-500" : "border-black/10 text-text-primary hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5"}`}
          title="Sort accounts by earliest quota reset time"
        >
          <span className="material-symbols-outlined text-[13px]">
            hourglass_top
          </span>
          <span className="hidden sm:inline">Expiring first</span>
        </button>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={refreshingAll}
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-[11px] font-medium text-text-primary transition-colors hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5 disabled:opacity-50"
          title="Làm mới token & hạn mức tất cả tài khoản"
        >
          <span
            className={`material-symbols-outlined text-[13px] ${refreshingAll ? "animate-spin" : ""}`}
          >
            refresh
          </span>
          <span className="hidden sm:inline">
            {refreshingAll ? "Đang làm mới..." : "Làm mới"}
          </span>
        </button>

        <button
          type="button"
          onClick={onWarmupAll}
          disabled={warmingUpAll}
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/30 px-2.5 text-[11px] font-medium text-amber-600 transition-colors hover:bg-amber-500/10 dark:text-amber-400 disabled:opacity-50"
          title="Làm nóng (Warmup) kích hoạt hạn mức tuần cho tất cả tài khoản"
        >
          <span
            className={`material-symbols-outlined text-[13px] ${warmingUpAll ? "animate-spin text-amber-500" : ""}`}
          >
            {warmingUpAll ? "progress_activity" : "whatshot"}
          </span>
          <span className="hidden sm:inline">
            {warmingUpAll ? "Đang làm nóng..." : "Làm nóng"}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleAutoRefresh}
          className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-black/10 px-2 text-[11px] transition-colors hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5"
          title={autoRefresh ? "Disable auto-refresh" : "Enable auto-refresh"}
        >
          <span
            className={`material-symbols-outlined text-[13px] ${
              autoRefresh ? "text-primary" : "text-text-muted"
            }`}
          >
            {autoRefresh ? "toggle_on" : "toggle_off"}
          </span>
          <span className="hidden text-text-primary sm:inline">
            Auto-refresh
          </span>
          {autoRefresh && (
            <span className="text-[10px] text-text-muted tabular-nums">
              ({countdown}s)
            </span>
          )}
        </button>

        {typeof onColumnCountChange === "function" && (
          <div
            className="flex h-7 shrink-0 items-center rounded-lg border border-black/10 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/[0.04]"
            title="Tùy chọn số cột ô tài khoản"
          >
            {["2", "3", "4"].map((cols) => (
              <button
                key={cols}
                type="button"
                onClick={() => onColumnCountChange(cols)}
                className={`flex h-6 items-center gap-0.5 rounded-md px-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                  columnCount === cols
                    ? "bg-primary text-white shadow-xs"
                    : "text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title={`Chia ${cols} cột ô tài khoản`}
              >
                <span className="material-symbols-outlined text-[13px]">view_column</span>
                <span>{cols}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
