"use client";

import { useCallback, useMemo, useState } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  ACCOUNT_FILTER_OPTIONS,
  HEALTH_FILTER_OPTIONS,
  QUOTA_SORT_OPTIONS,
  TIER_FILTER_OPTIONS,
  formatResetTime,
  getAntigravityEffectiveTier,
  getConnectionHealthStatus,
  getConnectionLabel,
  getConnectionSecondaryLabel,
  getRemainingPercentage,
  getTierBadgeLabel,
  providerLabel,
} from "../usage/components/ProviderLimits/utils";
import { useProviderLimitsData } from "../usage/components/ProviderLimits/hooks/useProviderLimitsData";
import { useQuotaAutoRefresh } from "../usage/components/ProviderLimits/hooks/useQuotaAutoRefresh";
import { useConnectionQuickActions } from "../usage/components/ProviderLimits/hooks/useConnectionQuickActions";

const HAIRLINE = "border-white/[0.07]";
const PANEL = "bg-[#111318]";

const LED_CLASS = {
  healthy: "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.55)]",
  low: "bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.5)]",
  exhausted: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.55)]",
  blocked: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.55)]",
  error: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.55)]",
  disabled: "bg-zinc-600",
  loading: "bg-cyan-400 animate-pulse shadow-[0_0_8px_2px_rgba(34,211,238,0.45)]",
};

const STATUS_LABEL = {
  healthy: "SẴN SÀNG",
  low: "SẮP HẾT",
  exhausted: "HẾT HẠN MỨC",
  blocked: "BỊ CHẶN",
  error: "LỖI",
  disabled: "ĐÃ TẮT",
  loading: "ĐANG TẢI",
};

const TIER_CLASS = {
  free: "border-zinc-500/30 text-zinc-400",
  pro: "border-violet-400/40 text-violet-300",
  plus: "border-sky-400/40 text-sky-300",
  pro_jiro: "border-indigo-400/40 text-indigo-300",
  ultra: "border-amber-400/45 text-amber-300",
  enterprise: "border-emerald-400/40 text-emerald-300",
};

const SUMMARY_KEY = /_(session|weekly)$/;

function pctTone(pct) {
  if (pct > 30) return { bar: "bg-emerald-400", glow: "rgba(52,211,153,0.55)", text: "text-emerald-300" };
  if (pct > 5) return { bar: "bg-amber-400", glow: "rgba(251,191,36,0.5)", text: "text-amber-300" };
  return { bar: "bg-rose-500", glow: "rgba(244,63,94,0.55)", text: "text-rose-300" };
}

function lowestRemaining(quota) {
  const finite = (quota?.quotas || []).filter(
    (q) => q && q.unlimited !== true && q.isCreditBalance !== true && q.total > 0,
  );
  if (finite.length === 0) return null;
  return Math.min(...finite.map(getRemainingPercentage));
}

function getTierInfo(conn, quota) {
  if (conn.provider === "antigravity") {
    const tier = getAntigravityEffectiveTier(conn, quota);
    return { key: tier, label: getTierBadgeLabel(tier) };
  }
  const raw = quota?.plan || conn.subscriptionTier || conn.providerSpecificData?.tier;
  return raw ? { key: String(raw).toLowerCase(), label: String(raw).toUpperCase() } : null;
}

function fmtDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("vi-VN", { hour12: false });
}

function Led({ status, className = "" }) {
  return <span className={`inline-block size-2 rounded-full shrink-0 ${LED_CLASS[status] || LED_CLASS.loading} ${className}`} />;
}

function TierBadge({ tier }) {
  if (!tier) return null;
  return (
    <span className={`px-1.5 py-px rounded-[3px] border font-mono text-[9.5px] leading-4 tracking-wider bg-white/[0.02] ${TIER_CLASS[tier.key] || TIER_CLASS.free}`}>
      {tier.label}
    </span>
  );
}

function SegGauge({ pct, segments = 24 }) {
  const lit = Math.round((Math.max(0, Math.min(100, pct)) / 100) * segments);
  const tone = pctTone(pct);
  return (
    <div className="flex gap-[2px] h-2.5" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: segments }, (_, i) => (
        <span
          key={i}
          className={`flex-1 rounded-[1px] ${i < lit ? tone.bar : "bg-white/[0.06]"}`}
          style={i < lit ? { boxShadow: `0 0 5px ${tone.glow}` } : undefined}
        />
      ))}
    </div>
  );
}

function GaugeRow({ label, tag, pct, resetAt }) {
  const tone = pctTone(pct);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-2 font-mono text-[11px]">
        <span className="text-zinc-200 truncate">{label}</span>
        {tag && <span className="text-[9px] tracking-wider text-zinc-500">{tag}</span>}
        <span className="ml-auto text-zinc-500">reset {formatResetTime(resetAt)}</span>
        <span className={`w-10 text-right tabular-nums ${tone.text}`}>{pct}%</span>
      </div>
      <SegGauge pct={pct} />
    </div>
  );
}

function SectionTitle({ children }) {
  return <div className="font-mono text-[10px] tracking-[0.18em] text-zinc-500 uppercase mb-2.5">{children}</div>;
}

function ActionButton({ icon, label, onClick, disabled, busy, tone = "default", title }) {
  const toneCls =
    tone === "danger"
      ? "text-rose-300 hover:border-rose-400/40 hover:bg-rose-500/[0.06]"
      : "text-zinc-200 hover:border-emerald-400/40 hover:bg-emerald-400/[0.05]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md border ${HAIRLINE} bg-white/[0.02] font-mono text-[11px] transition-colors disabled:opacity-35 disabled:pointer-events-none ${toneCls}`}
    >
      <span className={`material-symbols-outlined text-[15px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : icon}</span>
      {label}
    </button>
  );
}

function Select({ value, onChange, options, label, className = "" }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-8 rounded-md border ${HAIRLINE} bg-[#0A0B0E] px-2 font-mono text-[11px] text-zinc-300 outline-none focus:border-emerald-400/40 ${className}`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function MasterRow({ conn, quota, error, active, onSelect }) {
  const status = getConnectionHealthStatus(conn, quota, error);
  const pct = lowestRemaining(quota);
  const tier = getTierInfo(conn, quota);
  const tone = pct === null ? null : pctTone(pct);
  const secondary = getConnectionSecondaryLabel(conn) || providerLabel(conn.provider);
  return (
    <button
      type="button"
      onClick={() => onSelect(conn.id)}
      className={`w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-2 border-b ${HAIRLINE} border-l-2 transition-colors ${
        active ? "bg-white/[0.045] border-l-emerald-400" : "border-l-transparent hover:bg-white/[0.02]"
      } ${conn.isActive === false ? "opacity-60" : ""}`}
    >
      <Led status={status} />
      <div className="min-w-0">
        <div className="truncate text-[12.5px] text-zinc-100 leading-4">{getConnectionLabel(conn) || conn.id}</div>
        <div className="truncate font-mono text-[10px] text-zinc-500 leading-4">{secondary}</div>
      </div>
      <div className="flex items-center gap-2">
        <TierBadge tier={tier} />
        <div className="w-16 flex flex-col items-end gap-1">
          <span className={`font-mono text-[10.5px] tabular-nums leading-none ${tone ? tone.text : "text-zinc-600"}`}>
            {pct === null ? "--" : `${pct}%`}
          </span>
          <span className="block w-full h-[3px] rounded-full bg-white/[0.07] overflow-hidden">
            {tone && <span className={`block h-full ${tone.bar}`} style={{ width: `${pct}%` }} />}
          </span>
        </div>
      </div>
    </button>
  );
}

function Inspector({
  conn,
  quota,
  error,
  isLoading,
  proxyPools,
  warmingUp,
  warmupFeedback,
  toggling,
  latency,
  testing,
  copyBusy,
  copied,
  assigningProxy,
  onWarmup,
  onTest,
  onCopyToken,
  onAssignProxy,
  onToggle,
  onRefresh,
}) {
  const status = getConnectionHealthStatus(conn, quota, error);
  const tier = getTierInfo(conn, quota);
  const isAntigravity = conn.provider === "antigravity";
  const isActive = conn.isActive !== false;
  const proxyPoolId = conn.providerSpecificData?.proxyPoolId || "";
  const [proxyOpen, setProxyOpen] = useState(false);

  const windows = (quota?.quotas || []).filter((q) => q && q.unlimited !== true && q.total > 0);
  const models = useMemo(() => {
    const raw = conn.provider === "antigravity" ? quota?.raw?.quotas : null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    return Object.entries(raw)
      .filter(([key, q]) => q && typeof q === "object" && !SUMMARY_KEY.test(key))
      .map(([key, q]) => ({ key, name: q.displayName || key, pct: getRemainingPercentage(q), resetAt: q.resetAt }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [quota, conn.provider]);

  const proxyName = proxyPools.find((p) => p.id === proxyPoolId)?.name;
  const meta = [
    ["PROVIDER", providerLabel(conn.provider)],
    ["PRIORITY", conn.priority ?? "-"],
    ["LAST USED", fmtDate(conn.lastUsedAt)],
    ["TOKEN EXPIRES", fmtDate(conn.expiresAt)],
    ["TEST STATUS", conn.testStatus || "-"],
    ["PROJECT", conn.providerSpecificData?.projectId || conn.projectId || "-"],
    ["PROXY", proxyPoolId ? proxyName || proxyPoolId : conn.providerSpecificData?.connectionProxyEnabled ? "custom URL" : "direct"],
    ["ID", conn.id.slice(0, 8)],
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className={`px-5 py-4 border-b ${HAIRLINE} flex items-start gap-3`}>
        <Led status={status} className="mt-1.5 !size-2.5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[15px] text-zinc-50 font-medium truncate">{getConnectionLabel(conn) || conn.id}</h2>
            <TierBadge tier={tier} />
          </div>
          <div className="mt-0.5 font-mono text-[10.5px] tracking-wider text-zinc-500">
            {STATUS_LABEL[status]} · {providerLabel(conn.provider)}
            {quota?.message ? ` · ${quota.message}` : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRefresh(conn.id, conn.provider)}
          title="Làm mới hạn mức"
          className={`size-8 grid place-items-center rounded-md border ${HAIRLINE} text-zinc-400 hover:text-emerald-300 hover:border-emerald-400/40`}
        >
          <span className={`material-symbols-outlined text-[16px] ${isLoading ? "animate-spin" : ""}`}>refresh</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-6">
        <div className="flex flex-wrap gap-2">
          <ActionButton
            icon="local_fire_department"
            label="Warmup Token"
            onClick={() => onWarmup(conn)}
            disabled={!isAntigravity}
            busy={warmingUp}
            title={isAntigravity ? "Kích hoạt hạn mức tuần" : "Chỉ hỗ trợ Antigravity"}
          />
          <ActionButton icon="speed" label="Test Latency" onClick={() => onTest(conn)} busy={testing} />
          <ActionButton
            icon={copied ? "check" : "content_copy"}
            label={copied ? "Đã chép" : "Copy Token"}
            onClick={() => onCopyToken(conn)}
            disabled={!isAntigravity}
            busy={copyBusy}
            title={isAntigravity ? "Chép refresh token" : "Chỉ hỗ trợ Antigravity"}
          />
          <ActionButton
            icon="lan"
            label="Assign Proxy"
            onClick={() => setProxyOpen((v) => !v)}
            busy={assigningProxy}
          />
          <ActionButton
            icon={isActive ? "power_settings_new" : "play_arrow"}
            label={isActive ? "Disable" : "Enable"}
            tone={isActive ? "danger" : "default"}
            onClick={() => onToggle(conn.id, !isActive)}
            busy={toggling}
          />
        </div>

        {(proxyOpen || latency || warmupFeedback || error || conn.lastError) && (
          <div className={`rounded-md border ${HAIRLINE} bg-[#0A0B0E] divide-y divide-white/[0.07] font-mono text-[11px]`}>
            {proxyOpen && (
              <div className="flex items-center gap-2 px-3 py-2">
                <span className="text-zinc-500 tracking-wider text-[10px]">PROXY</span>
                <Select
                  label="Proxy pool"
                  value={proxyPoolId}
                  onChange={(v) => onAssignProxy(conn, v)}
                  options={[{ value: "", label: "Direct (không proxy)" }, ...proxyPools.map((p) => ({ value: p.id, label: p.name }))]}
                  className="flex-1 min-w-0"
                />
              </div>
            )}
            {latency && (
              <div className="flex items-center gap-2 px-3 py-2">
                <Led status={latency.valid ? "healthy" : "error"} />
                <span className="text-zinc-500 tracking-wider text-[10px]">LATENCY</span>
                <span className={latency.valid ? "text-emerald-300" : "text-rose-300"}>
                  {latency.ms} ms · {latency.valid ? "OK" : latency.error || "FAIL"}
                  {latency.refreshed ? " · token refreshed" : ""}
                </span>
              </div>
            )}
            {warmupFeedback && (
              <div className="flex items-center gap-2 px-3 py-2">
                <Led status={warmupFeedback.ok ? "healthy" : "error"} />
                <span className="text-zinc-500 tracking-wider text-[10px]">WARMUP</span>
                <span className={`min-w-0 break-words ${warmupFeedback.ok ? "text-emerald-300" : "text-rose-300"}`}>{warmupFeedback.message}</span>
              </div>
            )}
            {(error || conn.lastError) && (
              <div className="flex items-start gap-2 px-3 py-2 text-rose-300">
                <Led status="error" className="mt-1" />
                <span className="min-w-0 break-words">{error || conn.lastError}</span>
              </div>
            )}
          </div>
        )}

        <section>
          <SectionTitle>Quota windows</SectionTitle>
          {windows.length === 0 ? (
            <div className="font-mono text-[11px] text-zinc-600">{isLoading ? "đang tải telemetry..." : "không có dữ liệu hạn mức"}</div>
          ) : (
            <div className="space-y-3.5">
              {windows.map((q) => (
                <GaugeRow
                  key={q.modelKey || q.name}
                  label={q.name}
                  tag={/weekly/.test(q.modelKey || "") ? "WEEK" : /session/.test(q.modelKey || "") ? "5H" : ""}
                  pct={getRemainingPercentage(q)}
                  resetAt={q.resetAt}
                />
              ))}
            </div>
          )}
        </section>

        {models.length > 0 && (
          <section>
            <SectionTitle>Model breakdown</SectionTitle>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-3.5">
              {models.map((m) => (
                <GaugeRow key={m.key} label={m.name} pct={m.pct} resetAt={m.resetAt} />
              ))}
            </div>
          </section>
        )}

        <section>
          <SectionTitle>Telemetry</SectionTitle>
          <dl className="grid grid-cols-2 xl:grid-cols-4 gap-px rounded-md overflow-hidden bg-white/[0.07] border border-white/[0.07]">
            {meta.map(([k, v]) => (
              <div key={k} className={`${PANEL} px-3 py-2 min-w-0`}>
                <dt className="font-mono text-[9px] tracking-[0.16em] text-zinc-500">{k}</dt>
                <dd className="font-mono text-[11px] text-zinc-200 truncate" title={String(v)}>
                  {String(v)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

export default function FleetDeck() {
  const notify = useNotificationStore();
  const { copied, copy } = useCopyToClipboard();
  const [providerFilter, setProviderFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [latency, setLatency] = useState({});
  const [testingId, setTestingId] = useState(null);
  const [copyBusyId, setCopyBusyId] = useState(null);
  const [assigningId, setAssigningId] = useState(null);
  const [warmingAll, setWarmingAll] = useState(false);

  const data = useProviderLimitsData({ providerFilter });
  const { refreshingAll, refreshAll } = useQuotaAutoRefresh({
    fetchConnections: data.fetchConnections,
    fetchQuota: data.fetchQuota,
    page: data.page,
    setLoading: data.setLoading,
    setErrors: data.setErrors,
    setQuotaData: data.setQuotaData,
    markUpdated: data.markUpdated,
  });
  const actions = useConnectionQuickActions({
    sortedConnections: data.sortedConnections,
    quotaData: data.quotaData,
    errors: data.errors,
    setErrors: data.setErrors,
    autoPingConfigs: data.autoPingConfigs,
    setAutoPingConfigs: data.setAutoPingConfigs,
    page: data.page,
    fetchConnections: data.fetchConnections,
    fetchQuota: data.fetchQuota,
    refreshConnectionAndQuota: data.refreshConnectionAndQuota,
    removeConnectionState: data.removeConnectionState,
    markUpdated: data.markUpdated,
  });

  const list = data.sortedConnections;
  const selected = list.find((c) => c.id === selectedId) || list[0] || null;

  const counts = useMemo(() => {
    const acc = { healthy: 0, low: 0, down: 0, disabled: 0 };
    for (const c of list) {
      const s = getConnectionHealthStatus(c, data.quotaData[c.id], data.errors[c.id]);
      if (s === "healthy" || s === "loading") acc.healthy += 1;
      else if (s === "low") acc.low += 1;
      else if (s === "disabled") acc.disabled += 1;
      else acc.down += 1;
    }
    return acc;
  }, [list, data.quotaData, data.errors]);

  const providerOptions = useMemo(
    () => [{ value: "all", label: "Mọi provider" }, ...data.providerOptions.map((p) => ({ value: p, label: providerLabel(p) }))],
    [data.providerOptions],
  );

  const resetPageThen = (setter) => (value) => {
    data.setPage(1);
    setter(value);
  };

  const handleWarmupAll = useCallback(async () => {
    if (warmingAll) return;
    setWarmingAll(true);
    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Warmup tất cả thất bại");
      notify.success(result.message || "Warmup tất cả thành công");
      await refreshAll(true);
    } catch (err) {
      notify.error(err.message || "Warmup tất cả thất bại");
    } finally {
      setWarmingAll(false);
    }
  }, [notify, refreshAll, warmingAll]);

  const handleTest = useCallback(
    async (conn) => {
      setTestingId(conn.id);
      const started = performance.now();
      try {
        const res = await fetch(`/api/providers/${conn.id}/test`, { method: "POST" });
        const body = await res.json().catch(() => ({}));
        const ms = Math.round(performance.now() - started);
        setLatency((prev) => ({
          ...prev,
          [conn.id]: { ms, valid: res.ok && body.valid === true, error: body.error || null, refreshed: body.refreshed === true },
        }));
        await data.fetchConnections(data.page);
      } catch (err) {
        setLatency((prev) => ({
          ...prev,
          [conn.id]: { ms: Math.round(performance.now() - started), valid: false, error: err.message || "Network error" },
        }));
      } finally {
        setTestingId(null);
      }
    },
    [data],
  );

  const handleCopyToken = useCallback(
    async (conn) => {
      setCopyBusyId(conn.id);
      try {
        const res = await fetch("/api/oauth/antigravity/export");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = await res.json();
        const label = (conn.email || conn.name || "").trim();
        const row = Array.isArray(rows) ? rows.find((r) => r.email === label && r.refresh_token) : null;
        if (!row) throw new Error("Không tìm thấy refresh token của tài khoản này");
        copy(row.refresh_token, conn.id);
      } catch (err) {
        notify.error(err.message || "Không thể chép token");
      } finally {
        setCopyBusyId(null);
      }
    },
    [copy, notify],
  );

  const handleAssignProxy = useCallback(
    async (conn, proxyPoolId) => {
      setAssigningId(conn.id);
      try {
        const res = await fetch(`/api/providers/${conn.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proxyPoolId: proxyPoolId || null }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Gán proxy thất bại");
        notify.success(proxyPoolId ? "Đã gán proxy" : "Đã chuyển sang kết nối trực tiếp");
        await data.fetchConnections(data.page);
      } catch (err) {
        notify.error(err.message || "Gán proxy thất bại");
      } finally {
        setAssigningId(null);
      }
    },
    [data, notify],
  );

  const refreshBusy = refreshingAll || data.isRevalidating;

  return (
    <div className="flex flex-col h-[calc(100dvh-9rem)] min-h-[560px] rounded-lg border border-white/[0.07] bg-[#0A0B0E] overflow-hidden">
      <div className={`flex flex-wrap items-center gap-2 px-3 py-2.5 border-b ${HAIRLINE} ${PANEL}`}>
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <span className="material-symbols-outlined absolute left-2 top-1/2 -translate-y-1/2 text-[15px] text-zinc-500">search</span>
          <input
            value={data.searchQuery}
            onChange={(e) => data.setSearchQuery(e.target.value)}
            placeholder="Tìm email, tên, provider, model..."
            className={`w-full h-8 pl-7 pr-2 rounded-md border ${HAIRLINE} bg-[#0A0B0E] font-mono text-[11px] text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-emerald-400/40`}
          />
        </div>
        <Select label="Gói" value={data.tierFilter} onChange={resetPageThen(data.setTierFilter)} options={TIER_FILTER_OPTIONS} />
        <Select label="Tình trạng" value={data.healthFilter} onChange={resetPageThen(data.setHealthFilter)} options={HEALTH_FILTER_OPTIONS} />
        <Select label="Bật/tắt" value={data.accountFilter} onChange={resetPageThen(data.setAccountFilter)} options={ACCOUNT_FILTER_OPTIONS} />
        <Select label="Provider" value={providerFilter} onChange={resetPageThen(setProviderFilter)} options={providerOptions} />
        <Select label="Sắp xếp" value={data.quotaSortMode} onChange={data.setQuotaSortMode} options={QUOTA_SORT_OPTIONS} />
        <div className="ml-auto flex items-center gap-2">
          <ActionButton icon="local_fire_department" label="Warmup All" onClick={handleWarmupAll} busy={warmingAll} />
          <ActionButton icon="refresh" label="Refresh" onClick={() => refreshAll(true)} busy={refreshBusy} />
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <aside className={`lg:w-[40%] lg:max-w-[560px] min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r ${HAIRLINE} ${PANEL} max-lg:max-h-[45%]`}>
          <div className={`flex items-center gap-3 px-3 py-1.5 border-b ${HAIRLINE} font-mono text-[10px] tracking-wider text-zinc-500`}>
            <span>{list.length}/{data.connections.length} ACC</span>
            <span className="flex items-center gap-1"><Led status="healthy" className="!size-1.5" />{counts.healthy}</span>
            <span className="flex items-center gap-1"><Led status="low" className="!size-1.5" />{counts.low}</span>
            <span className="flex items-center gap-1"><Led status="error" className="!size-1.5" />{counts.down}</span>
            <span className="flex items-center gap-1"><Led status="disabled" className="!size-1.5" />{counts.disabled}</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {data.isInitialLoading ? (
              Array.from({ length: 10 }, (_, i) => (
                <div key={i} className={`h-[49px] border-b ${HAIRLINE} animate-pulse bg-white/[0.015]`} />
              ))
            ) : list.length === 0 ? (
              <div className="p-6 font-mono text-[11px] text-zinc-500">Không có tài khoản khớp bộ lọc.</div>
            ) : (
              list.map((conn) => (
                <MasterRow
                  key={conn.id}
                  conn={conn}
                  quota={data.quotaData[conn.id]}
                  error={data.errors[conn.id]}
                  active={selected?.id === conn.id}
                  onSelect={setSelectedId}
                />
              ))
            )}
          </div>
          {data.pagination.totalPages > 1 && (
            <div className={`flex items-center justify-between px-3 py-1.5 border-t ${HAIRLINE} font-mono text-[10px] text-zinc-500`}>
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => data.setPage(data.page - 1)}
                className="px-2 py-0.5 rounded border border-white/[0.07] disabled:opacity-30 hover:text-zinc-200"
              >
                PREV
              </button>
              <span>{data.page}/{data.pagination.totalPages}</span>
              <button
                type="button"
                disabled={data.page >= data.pagination.totalPages}
                onClick={() => data.setPage(data.page + 1)}
                className="px-2 py-0.5 rounded border border-white/[0.07] disabled:opacity-30 hover:text-zinc-200"
              >
                NEXT
              </button>
            </div>
          )}
        </aside>

        <section className="flex-1 min-w-0 min-h-0 bg-[#0A0B0E]">
          {selected ? (
            <Inspector
              key={selected.id}
              conn={selected}
              quota={data.quotaData[selected.id]}
              error={data.errors[selected.id]}
              isLoading={Boolean(data.loading[selected.id])}
              proxyPools={data.proxyPools}
              warmingUp={Boolean(actions.warmingUpIds[selected.id])}
              warmupFeedback={actions.warmupFeedback[selected.id]}
              toggling={actions.togglingId === selected.id}
              latency={latency[selected.id]}
              testing={testingId === selected.id}
              copyBusy={copyBusyId === selected.id}
              copied={copied === selected.id}
              assigningProxy={assigningId === selected.id}
              onWarmup={actions.handleWarmupConnection}
              onTest={handleTest}
              onCopyToken={handleCopyToken}
              onAssignProxy={handleAssignProxy}
              onToggle={actions.handleToggleConnectionActive}
              onRefresh={data.refreshProvider}
            />
          ) : (
            <div className="h-full grid place-items-center font-mono text-[11px] text-zinc-600">
              {data.isInitialLoading ? "đang tải fleet..." : "chọn một tài khoản"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
