"use client";

import Card from "@/shared/components/Card";
import { filterQuotasByVisibility, getHiddenQuotaRows } from "../utils";
import ProviderLimitHeader from "./ProviderLimitHeader";
import QuotaRow from "./QuotaRow";

export default function ProviderLimitCard({
  conn,
  quota,
  isLoading,
  error,
  quotaVisibility,
  quotaSortMode,
  deletingId,
  togglingId,
  resettingLimitId,
  autoPingConfigs,
  copied,
  onCopy,
  onOpenResetConfirm,
  onViewResetCredits,
  onOpenSchedule,
  onRefresh,
  onEdit,
  onDelete,
  onToggleActive,
  onHideQuota,
  onShowQuota,
}) {
  const isInactive = conn.isActive === false;
  const isDeleting = deletingId === conn.id;
  const isResettingLimit = resettingLimitId === conn.id;
  const rowBusy = isDeleting || togglingId === conn.id || isResettingLimit;
  const rawQuotas = quota?.quotas || [];
  const visibleQuotas = filterQuotasByVisibility(conn.provider, rawQuotas, quotaVisibility);
  const hiddenQuotaRows = getHiddenQuotaRows(conn.provider, rawQuotas, quotaVisibility);

  return (
    <Card
      padding="none"
      className={`min-w-0 overflow-hidden transition-all duration-200 ${isInactive ? "opacity-60" : ""}`}
    >
      <ProviderLimitHeader
        conn={conn}
        quota={quota}
        isLoading={isLoading}
        isInactive={isInactive}
        isDeleting={isDeleting}
        isResettingLimit={isResettingLimit}
        rowBusy={rowBusy}
        autoPingConfigs={autoPingConfigs}
        copied={copied}
        onCopy={onCopy}
        onOpenResetConfirm={onOpenResetConfirm}
        onViewResetCredits={onViewResetCredits}
        onOpenSchedule={onOpenSchedule}
        onRefresh={onRefresh}
        onEdit={onEdit}
        onDelete={onDelete}
        onToggleActive={onToggleActive}
      />

      <QuotaRow
        provider={conn.provider}
        quota={quota}
        visibleQuotas={visibleQuotas}
        hiddenQuotaRows={hiddenQuotaRows}
        isLoading={isLoading}
        error={error}
        quotaSortMode={quotaSortMode}
        onHideQuota={onHideQuota}
        onShowQuota={onShowQuota}
      />
    </Card>
  );
}
