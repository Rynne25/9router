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

const LED_CLASS = {
  healthy: "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.65)]",
  low: "bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.6)]",
  exhausted: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  blocked: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  error: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  disabled: "bg-zinc-600",
  loading: "bg-sky-400 animate-pulse shadow-[0_0_8px_2px_rgba(56,189,248,0.55)]",
};

const STATUS_LABEL = {
  healthy: "Sẵn sàng",
  low: "Sắp hết",
  exhausted: "Hết hạn mức",
  blocked: "Bị chặn",
  error: "Lỗi",
  disabled: "Đã tắt",
  loading: "Đang tải",
};

const TIER_CLASS = {
  free: "border-zinc-500/30 text-zinc-400",
  pro: "border-purple-400/40 text-purple-300",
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
    <span className={`px-1.5 py-0.5 rounded-md border font-mono text-[9.5px] tabular-nums tracking-wide bg-white/[0.03] ${TIER_CLASS[tier.key] || TIER_CLASS.free}`}>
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
          className={`flex-1 rounded-[1.5px] ${i < lit ? tone.bar : "bg-white/[0.08]"}`}
          style={i < lit ? { boxShadow: `0 0 5px ${tone.glow}` } : undefined}
        />
      ))}
    </div>
  );
}

function GaugeRow({ label, tag, pct, resetAt }) {
  const tone = pctTone(pct);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2 font-mono text-[11px]">
        <span className="text-text-main truncate">{label}</span>
        {tag && <span className="text-[9.5px] tracking-wide text-sky-300 font-semibold">{tag}</span>}
        <span className="ml-auto text-text-muted">reset {formatResetTime(resetAt)}</span>
        <span className={`w-10 text-right tabular-nums font-semibold ${tone.text}`}>{pct}%</span>
      </div>
      <SegGauge pct={pct} />
    </div>
  );
}

function SectionTitle({ children }) {
  return <div className="text-xs font-semibold tracking-wide text-sky-300 mb-2.5 flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-sky-400" />{children}</div>;
}

function ActionButton({ icon, label, onClick, disabled, busy, tone = "default", title }) {
  const toneCls =
    tone === "danger"
      ? "text-rose-300 hover:border-rose-400/40 hover:bg-rose-500/12"
      : "text-text-main hover:border-sky-400/45 hover:bg-sky-400/10 hover:text-sky-200";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`glass-well flex items-center gap-1.5 h-8 px-3 rounded-xl border border-white/10 text-xs font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${toneCls}`}
    >
      <span suppressHydrationWarning translate="no" className={`material-symbols-outlined notranslate text-[15px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : icon}</span>
      <span>{label}</span>
    </button>
  );
}

function SelectField({ value, onChange, options, label, className = "" }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`glass-well h-8 rounded-xl px-2.5 text-xs text-text-main outline-none focus:border-sky-400/50 ${className}`}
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
      className={`w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-2.5 border-b border-white/[0.06] border-l-2 transition-colors cursor-pointer ${
        active
          ? "bg-sky-400/12 border-l-sky-400"
          : "border-l-transparent hover:bg-white/[0.03]"
      } ${conn.isActive === false ? "opacity-60" : ""}`}
    >
      <Led status={status} />
      <div className="min-w-0">
        <div className="truncate text-xs font-medium text-text-main leading-snug">{getConnectionLabel(conn) || conn.id}</div>
        <div className="truncate font-mono text-[10.5px] text-text-muted leading-tight">{secondary}</div>
      </div>
      <div className="flex items-center gap-2.5">
        <TierBadge tier={tier} />
        <div className="w-16 flex flex-col items-end gap-1">
          <span className={`font-mono text-[11px] tabular-nums font-semibold leading-none ${tone ? tone.text : "text-text-muted"}`}>
            {pct === null ? "--" : `${pct}%`}
          </span>
          <span className="block w-full h-[3.5px] rounded-full bg-white/[0.08] overflow-hidden">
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
    ["Nhà cung cấp", providerLabel(conn.provider)],
    ["Độ ưu tiên", conn.priority ?? "-"],
    ["Lần dùng cuối", fmtDate(conn.lastUsedAt)],
    ["Hết hạn Token", fmtDate(conn.expiresAt)],
    ["Trạng thái kiểm tra", conn.testStatus || "-"],
    ["Project", conn.providerSpecificData?.projectId || conn.projectId || "-"],
    ["Proxy", proxyPoolId ? proxyName || proxyPoolId : conn.providerSpecificData?.connectionProxyEnabled ? "custom URL" : "trực tiếp"],
    ["ID", conn.id.slice(0, 8)],
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-5 py-4 border-b border-white/[0.08] flex items-start gap-3.5 bg-white/[0.015]">
        <Led status={status} className="mt-1.5 !size-2.5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base text-text-main font-semibold truncate">{getConnectionLabel(conn) || conn.id}</h2>
            <TierBadge tier={tier} />
          </div>
          <div className="mt-0.5 text-xs text-text-muted">
            {STATUS_LABEL[status]} · {providerLabel(conn.provider)}
            {quota?.message ? ` · ${quota.message}` : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRefresh(conn.id, conn.provider)}
          title="Làm mới hạn mức"
          className="size-8 grid place-items-center rounded-xl glass-well text-text-muted hover:text-sky-300 hover:border-sky-400/40 cursor-pointer"
        >
          <span suppressHydrationWarning translate="no" className={`material-symbols-outlined notranslate text-[17px] ${isLoading ? "animate-spin" : ""}`}>refresh</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-6 custom-scrollbar">
        <div className="flex flex-wrap gap-2">
          <ActionButton
            icon="local_fire_department"
            label="Warmup Token"
            onClick={() => onWarmup(conn)}
            disabled={!isAntigravity}
            busy={warmingUp}
            title={isAntigravity ? "Kích hoạt hạn mức tuần" : "Chỉ hỗ trợ Antigravity"}
          />
          <ActionButton icon="speed" label="Kiểm tra độ trễ" onClick={() => onTest(conn)} busy={testing} />
          <ActionButton
            icon={copied ? "check" : "content_copy"}
            label={copied ? "Đã chép" : "Sao chép Token"}
            onClick={() => onCopyToken(conn)}
            disabled={!isAntigravity}
            busy={copyBusy}
            title={isAntigravity ? "Chép refresh token" : "Chỉ hỗ trợ Antigravity"}
          />
          <ActionButton
            icon="lan"
            label="Gán Proxy"
            onClick={() => setProxyOpen((v) => !v)}
            busy={assigningProxy}
          />
          <ActionButton
            icon={isActive ? "power_settings_new" : "play_arrow"}
            label={isActive ? "Tắt kết nối" : "Bật kết nối"}
            tone={isActive ? "danger" : "default"}
            onClick={() => onToggle(conn.id, !isActive)}
            busy={toggling}
          />
        </div>

        {(proxyOpen || latency || warmupFeedback || error || conn.lastError) && (
          <div className="glass-well rounded-xl divide-y divide-white/[0.07] text-xs">
            {proxyOpen && (
              <div className="flex items-center gap-2 px-3.5 py-2.5">
                <span className="text-text-muted text-xs">Proxy pool:</span>
                <SelectField
                  label="Proxy pool"
                  value={proxyPoolId}
                  onChange={(v) => onAssignProxy(conn, v)}
                  options={[{ value: "", label: "Trực tiếp (không proxy)" }, ...proxyPools.map((p) => ({ value: p.id, label: p.name }))]}
                  className="flex-1 min-w-0"
                />
              </div>
            )}
            {latency && (
              <div className="flex items-center gap-2 px-3.5 py-2.5">
                <Led status={latency.valid ? "healthy" : "error"} />
                <span className="text-text-muted">Độ trễ:</span>
                <span className={latency.valid ? "text-emerald-300 font-mono" : "text-rose-300 font-mono"}>
                  {latency.ms} ms · {latency.valid ? "OK" : latency.error || "Thất bại"}
                  {latency.refreshed ? " · token đã làm mới" : ""}
                </span>
              </div>
            )}
            {warmupFeedback && (
              <div className="flex items-center gap-2 px-3.5 py-2.5">
                <Led status={warmupFeedback.ok ? "healthy" : "error"} />
                <span className="text-text-muted">Warmup:</span>
                <span className={`min-w-0 break-words ${warmupFeedback.ok ? "text-emerald-300" : "text-rose-300"}`}>{warmupFeedback.message}</span>
              </div>
            )}
            {(error || conn.lastError) && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 text-rose-300">
                <Led status="error" className="mt-1" />
                <span className="min-w-0 break-words">{error || conn.lastError}</span>
              </div>
            )}
          </div>
        )}

        <section>
          <SectionTitle>Cửa sổ hạn mức (Quota windows)</SectionTitle>
          {windows.length === 0 ? (
            <div className="text-xs text-text-muted italic">{isLoading ? "Đang tải dữ liệu hạn mức..." : "Không có dữ liệu hạn mức"}</div>
          ) : (
            <div className="space-y-3.5">
              {windows.map((q) => (
                <GaugeRow
                  key={q.modelKey || q.name}
                  label={q.name}
                  tag={/weekly/.test(q.modelKey || "") ? "Tuần" : /session/.test(q.modelKey || "") ? "5 giờ" : ""}
                  pct={getRemainingPercentage(q)}
                  resetAt={q.resetAt}
                />
              ))}
            </div>
          )}
        </section>

        {models.length > 0 && (
          <section>
            <SectionTitle>Chi tiết từng Model</SectionTitle>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-3.5">
              {models.map((m) => (
                <GaugeRow key={m.key} label={m.name} pct={m.pct} resetAt={m.resetAt} />
              ))}
            </div>
          </section>
        )}

        <section>
          <SectionTitle>Thông số kỹ thuật</SectionTitle>
          <dl className="grid grid-cols-2 xl:grid-cols-4 gap-2">
            {meta.map(([k, v]) => (
              <div key={k} className="glass-well rounded-xl px-3 py-2 min-w-0">
                <dt className="text-[10px] text-text-muted">{k}</dt>
                <dd className="font-mono text-xs text-text-main truncate" title={String(v)}>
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
    () => [{ value: "all", label: "Mọi nhà cung cấp" }, ...data.providerOptions.map((p) => ({ value: p, label: providerLabel(p) }))],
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
          [conn.id]: { ms: Math.round(performance.now() - started), valid: false, error: err.message || "Lỗi mạng" },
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
    <div className="glass-panel-elevated flex flex-col h-[calc(100dvh-9rem)] min-h-[560px] rounded-2xl overflow-hidden">
      {/* Top Filter Rail */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-white/[0.08] bg-white/[0.015]">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <span suppressHydrationWarning translate="no" className="material-symbols-outlined notranslate absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted">search</span>
          <input
            value={data.searchQuery}
            onChange={(e) => data.setSearchQuery(e.target.value)}
            placeholder="Tìm email, tên, provider, model..."
            className="glass-well w-full h-8 pl-8 pr-2.5 rounded-xl text-xs text-text-main placeholder:text-text-muted outline-none focus:border-sky-400/50"
          />
        </div>
        <SelectField label="Gói" value={data.tierFilter} onChange={resetPageThen(data.setTierFilter)} options={TIER_FILTER_OPTIONS} />
        <SelectField label="Tình trạng" value={data.healthFilter} onChange={resetPageThen(data.setHealthFilter)} options={HEALTH_FILTER_OPTIONS} />
        <SelectField label="Bật/tắt" value={data.accountFilter} onChange={resetPageThen(data.setAccountFilter)} options={ACCOUNT_FILTER_OPTIONS} />
        <SelectField label="Provider" value={providerFilter} onChange={resetPageThen(setProviderFilter)} options={providerOptions} />
        <SelectField label="Sắp xếp" value={data.quotaSortMode} onChange={data.setQuotaSortMode} options={QUOTA_SORT_OPTIONS} />
        <div className="ml-auto flex items-center gap-2">
          <ActionButton icon="local_fire_department" label="Warmup tất cả" onClick={handleWarmupAll} busy={warmingAll} />
          <ActionButton icon="refresh" label="Làm mới" onClick={() => refreshAll(true)} busy={refreshBusy} />
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left Master List */}
        <aside className="lg:w-[40%] lg:max-w-[560px] min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-white/[0.08] max-lg:max-h-[45%]">
          <div className="flex items-center gap-3 px-4 py-2 border-b border-white/[0.06] text-xs font-mono tabular-nums text-text-muted bg-white/[0.01]">
            <span>{list.length}/{data.connections.length} tài khoản</span>
            <span className="flex items-center gap-1.5 ml-auto"><Led status="healthy" className="!size-1.5" />{counts.healthy}</span>
            <span className="flex items-center gap-1.5"><Led status="low" className="!size-1.5" />{counts.low}</span>
            <span className="flex items-center gap-1.5"><Led status="error" className="!size-1.5" />{counts.down}</span>
            <span className="flex items-center gap-1.5"><Led status="disabled" className="!size-1.5" />{counts.disabled}</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
            {data.isInitialLoading ? (
              Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="h-[52px] border-b border-white/[0.05] animate-pulse bg-white/[0.015]" />
              ))
            ) : list.length === 0 ? (
              <div className="p-8 text-xs text-text-muted text-center">Không có tài khoản nào khớp với bộ lọc.</div>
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
            <div className="flex items-center justify-between px-4 py-2 border-t border-white/[0.08] text-xs text-text-muted bg-white/[0.01]">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => data.setPage(data.page - 1)}
                className="glass-well px-2.5 py-1 rounded-lg text-xs disabled:opacity-30 hover:text-sky-300 cursor-pointer"
              >
                Trước
              </button>
              <span className="font-mono tabular-nums">{data.page} / {data.pagination.totalPages}</span>
              <button
                type="button"
                disabled={data.page >= data.pagination.totalPages}
                onClick={() => data.setPage(data.page + 1)}
                className="glass-well px-2.5 py-1 rounded-lg text-xs disabled:opacity-30 hover:text-sky-300 cursor-pointer"
              >
                Sau
              </button>
            </div>
          )}
        </aside>

        {/* Right Inspector Panel */}
        <section className="flex-1 min-w-0 min-h-0 bg-white/[0.005]">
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
            <div className="h-full grid place-items-center text-xs text-text-muted">
              {data.isInitialLoading ? "Đang nạp danh sách tài khoản..." : "Chọn một tài khoản để xem chi tiết"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
