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
  onDisableDepleted,
  onEnableAvailable,
  bulkToggling,
  autoRefresh,
  onToggleAutoRefresh,
  countdown,
  refreshingAll,
  onRefreshAll,
  onResetPage,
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
    <div className="liquid-glass-panel rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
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
        >
          {ACCOUNT_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {providerFilter === "codex" && (
          <select
            value={quotaSortMode}
            onChange={(event) => onQuotaSortModeChange(event.target.value)}
            className="h-7 rounded-lg border border-black/10 bg-black/[0.02] px-2 text-[11px] text-text-primary outline-none transition-colors hover:bg-black/5 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/10"
            aria-label="Sort Codex quotas by remaining"
          >
            {QUOTA_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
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
          onClick={onDisableDepleted}
          disabled={bulkToggling}
          className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-red-500/30 px-2 text-[11px] text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-50"
          title="Disable connections with depleted quota on the current page"
        >
          <span className="material-symbols-outlined text-[13px]">block</span>
          <span className="hidden sm:inline">Turn off Empty</span>
        </button>

        <button
          type="button"
          onClick={onEnableAvailable}
          disabled={bulkToggling}
          className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-emerald-500/30 px-2 text-[11px] text-emerald-500 transition-colors hover:bg-emerald-500/10 disabled:opacity-50"
          title="Enable connections that still have quota on the current page"
        >
          <span className="material-symbols-outlined text-[13px]">
            check_circle
          </span>
          <span className="hidden sm:inline">Turn on Available</span>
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

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={refreshingAll}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10 text-text-primary transition-colors hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5 disabled:opacity-50"
          title="Refresh all"
        >
          <span
            className={`material-symbols-outlined text-[14px] ${refreshingAll ? "animate-spin" : ""}`}
          >
            refresh
          </span>
        </button>
      </div>
    </div>
  );
}
