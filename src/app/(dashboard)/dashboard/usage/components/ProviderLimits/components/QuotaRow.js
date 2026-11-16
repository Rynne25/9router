"use client";

import QuotaTable from "../QuotaTable";
import { getQuotaVisibilityKey } from "../utils";

export default function QuotaRow({
  provider,
  quota,
  visibleQuotas,
  hiddenQuotaRows,
  isLoading,
  error,
  quotaSortMode,
  onHideQuota,
  onShowQuota,
}) {
  return (
    <div className="px-2 py-1.5">
      {!quota && isLoading ? (
        <div className="text-center py-5 text-text-muted">
          <span className="material-symbols-outlined text-[28px] animate-spin">
            progress_activity
          </span>
        </div>
      ) : error ? (
        <div className="text-center py-5">
          <span className="material-symbols-outlined text-[28px] text-red-500">
            error
          </span>
          <p className="mt-1.5 text-xs text-text-muted">{error}</p>
        </div>
      ) : visibleQuotas.length === 0 && quota?.message ? (
        <div className="text-center py-5">
          <p className="text-xs text-text-muted">{quota.message}</p>
        </div>
      ) : (
        <QuotaTable
          quotas={visibleQuotas}
          compact
          sortMode="default"
          showSortLabel={provider === "codex" && quotaSortMode !== "default"}
          onHideQuota={(quotaRow) => onHideQuota(provider, quotaRow)}
        />
      )}

      {quota?.message && visibleQuotas.length > 0 && !error && !isLoading && (
        <p className="mt-2 px-1 text-[10px] leading-relaxed text-text-muted">
          {quota.message}
        </p>
      )}

      {hiddenQuotaRows.length > 0 && (
        <div className="mt-1.5 flex min-w-0 items-center gap-1 border-t border-black/5 pt-1 text-[9.5px] text-text-muted dark:border-white/5">
          <span className="material-symbols-outlined shrink-0 text-[12px]">
            visibility_off
          </span>
          <span className="shrink-0">Hidden:</span>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap">
            {hiddenQuotaRows.map((quotaRow) => (
              <button
                key={getQuotaVisibilityKey(quotaRow)}
                type="button"
                onClick={() => onShowQuota(provider, quotaRow)}
                className="shrink-0 rounded border border-black/10 px-1 py-0.5 transition-colors hover:bg-black/5 hover:text-text-primary dark:border-white/10 dark:hover:bg-white/5"
                title="Show this quota row"
              >
                {quotaRow.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
