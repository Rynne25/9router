"use client";

import { useEffect, useMemo, useState } from "react";
import {
  formatResetTime,
  getConnectionHealthStatus,
  getConnectionLabel,
  getRemainingPercentage,
  providerLabel,
} from "../../usage/components/ProviderLimits/utils";
import ConcentricArcCore from "./ConcentricArcCore";
import {
  LED_CLASS,
  STATUS_LABEL,
  SUMMARY_KEY,
  extractAccountChannels,
  getTierInfo,
  pctTone,
} from "./quotaTelemetry";

function fmtDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("vi-VN", { hour12: false });
}

function SegGauge({ pct, segments = 24 }) {
  const lit = Math.round((Math.max(0, Math.min(100, pct)) / 100) * segments);
  const tone = pctTone(pct);
  return (
    <div
      className="flex gap-[2px] h-2.5"
      role="meter"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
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
      <span
        suppressHydrationWarning
        translate="no"
        className={`material-symbols-outlined notranslate text-[15px] ${busy ? "animate-spin" : ""}`}
      >
        {busy ? "progress_activity" : icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

export default function InspectorDrawer({
  open = false,
  conn = null,
  quota = null,
  error = null,
  isLoading = false,
  proxyPools = [],
  warmingUp = false,
  warmupFeedback = null,
  toggling = false,
  latency = null,
  testing = false,
  copyBusy = false,
  copied = false,
  assigningProxy = false,
  onWarmup,
  onTest,
  onCopyToken,
  onAssignProxy,
  onToggle,
  onRefresh,
  onClose,
  onPrev,
  onNext,
  indexLabel = "",
}) {
  const [proxyOpen, setProxyOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose?.();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onPrev?.();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onNext?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, onPrev, onNext]);

  const status = conn ? getConnectionHealthStatus(conn, quota, error) : "loading";
  const tier = conn ? getTierInfo(conn, quota) : null;
  const isAntigravity = conn?.provider === "antigravity";
  const isActive = conn?.isActive !== false;
  const proxyPoolId = conn?.providerSpecificData?.proxyPoolId || "";
  const proxyName = proxyPools.find((p) => p.id === proxyPoolId)?.name;

  const channels = useMemo(
    () => (conn ? extractAccountChannels(conn, quota) : null),
    [conn, quota],
  );

  const windows = useMemo(
    () => (quota?.quotas || []).filter((q) => q && q.unlimited !== true && q.total > 0),
    [quota],
  );

  const models = useMemo(() => {
    const raw = conn?.provider === "antigravity" ? quota?.raw?.quotas : null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    return Object.entries(raw)
      .filter(([key, q]) => q && typeof q === "object" && !SUMMARY_KEY.test(key))
      .map(([key, q]) => ({
        key,
        name: q.displayName || key,
        pct: getRemainingPercentage(q),
        resetAt: q.resetAt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [quota, conn]);

  if (!open || !conn) return null;

  const meta = [
    ["Nhà cung cấp", providerLabel(conn.provider)],
    ["Độ ưu tiên", conn.priority ?? "-"],
    ["Lần dùng cuối", fmtDate(conn.lastUsedAt)],
    ["Hết hạn Token", fmtDate(conn.expiresAt)],
    ["Trạng thái kiểm tra", conn.testStatus || "-"],
    ["Project", conn.providerSpecificData?.projectId || conn.projectId || "-"],
    [
      "Proxy",
      proxyPoolId
        ? proxyName || proxyPoolId
        : conn.providerSpecificData?.connectionProxyEnabled
        ? "custom URL"
        : "trực tiếp",
    ],
    ["ID", conn.id.slice(0, 8)],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end animate-in fade-in duration-200">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-[3px] transition-opacity cursor-pointer"
        aria-label="Đóng ngăn chi tiết"
      />

      {/* Slide-over Drawer Panel */}
      <aside
        className="relative z-10 w-full max-w-[480px] h-full glass-panel-elevated border-l border-white/15 flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-right duration-200"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết hạn mức tài khoản"
      >
        {/* Drawer Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-white/[0.02]">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              className={`size-2.5 rounded-full shrink-0 ${
                LED_CLASS[status] || LED_CLASS.loading
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-text-main truncate">
                  {getConnectionLabel(conn) || conn.id}
                </h3>
                {tier && (
                  <span className="px-1.5 py-0.5 rounded border font-mono text-[9.5px] uppercase border-sky-400/40 text-sky-300 bg-sky-400/10">
                    {tier.label}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-text-muted truncate">
                {STATUS_LABEL[status]} · {providerLabel(conn.provider)}
              </div>
            </div>
          </div>

          {/* Stepper & Controls */}
          <div className="flex items-center gap-1 shrink-0">
            {indexLabel && (
              <span className="font-mono text-xs text-text-muted tabular-nums mr-1">
                {indexLabel}
              </span>
            )}
            <button
              type="button"
              onClick={onPrev}
              title="Tài khoản trước (Phím mũi tên lên)"
              className="size-7 rounded-lg glass-well grid place-items-center text-text-muted hover:text-sky-300 cursor-pointer"
            >
              <span
                suppressHydrationWarning
                translate="no"
                className="material-symbols-outlined notranslate text-[16px]"
              >
                chevron_left
              </span>
            </button>
            <button
              type="button"
              onClick={onNext}
              title="Tài khoản sau (Phím mũi tên xuống)"
              className="size-7 rounded-lg glass-well grid place-items-center text-text-muted hover:text-sky-300 cursor-pointer"
            >
              <span
                suppressHydrationWarning
                translate="no"
                className="material-symbols-outlined notranslate text-[16px]"
              >
                chevron_right
              </span>
            </button>
            <button
              type="button"
              onClick={() => onRefresh(conn.id, conn.provider)}
              title="Làm mới hạn mức"
              className="size-7 rounded-lg glass-well grid place-items-center text-text-muted hover:text-sky-300 cursor-pointer ml-1"
            >
              <span
                suppressHydrationWarning
                translate="no"
                className={`material-symbols-outlined notranslate text-[15px] ${
                  isLoading ? "animate-spin text-sky-400" : ""
                }`}
              >
                refresh
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Đóng (Escape)"
              className="size-7 rounded-lg glass-well grid place-items-center text-text-muted hover:text-white cursor-pointer ml-1"
            >
              <span
                suppressHydrationWarning
                translate="no"
                className="material-symbols-outlined notranslate text-[17px]"
              >
                close
              </span>
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5 custom-scrollbar">
          {/* Hero Telemetry Visualizer */}
          <div className="glass-well rounded-2xl p-4 flex flex-col gap-3 border border-white/10">
            <div className="flex items-center gap-4">
              <ConcentricArcCore
                channels={channels}
                status={status}
                size={80}
                className="shrink-0"
              />
              <div className="grid grid-cols-3 gap-2 flex-1 min-w-0">
                <div className="glass-well rounded-xl p-2 text-center">
                  <div className="text-[10px] text-text-muted">Thấp nhất</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-text-main mt-0.5">
                    {channels?.minPct !== null ? `${channels.minPct}%` : "--"}
                  </div>
                </div>
                <div className="glass-well rounded-xl p-2 text-center">
                  <div className="text-[10px] text-text-muted">Trung bình</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-sky-300 mt-0.5">
                    {channels?.avgPct !== null ? `${channels.avgPct}%` : "--"}
                  </div>
                </div>
                <div className="glass-well rounded-xl p-2 text-center">
                  <div className="text-[10px] text-text-muted">Reset gần</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-emerald-300 mt-1 truncate">
                    {channels?.earliestResetLabel || "-"}
                  </div>
                </div>
              </div>
            </div>

            {/* Core Diagram Legend */}
            <div className="flex items-center justify-between text-[10px] font-mono text-text-muted pt-2 border-t border-white/[0.06] flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full border border-sky-400 bg-sky-400/20" />
                <span>Vòng ngoài: Gemini (5h | Tuần)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full border border-purple-400 bg-purple-400/20" />
                <span>Vòng trong: Claude (5h | Tuần)</span>
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap gap-2">
            <ActionButton
              icon="local_fire_department"
              label="Warmup Token"
              onClick={() => onWarmup(conn)}
              disabled={!isAntigravity}
              busy={warmingUp}
              title={isAntigravity ? "Kích hoạt hạn mức tuần" : "Chỉ hỗ trợ Antigravity"}
            />
            <ActionButton
              icon="speed"
              label="Kiểm tra độ trễ"
              onClick={() => onTest(conn)}
              busy={testing}
            />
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

          {/* Status Feedback / Errors */}
          {(proxyOpen || latency || warmupFeedback || error || conn.lastError) && (
            <div className="glass-well rounded-xl divide-y divide-white/[0.07] text-xs">
              {proxyOpen && (
                <div className="flex items-center gap-2 px-3.5 py-2.5">
                  <span className="text-text-muted text-xs">Proxy pool:</span>
                  <select
                    aria-label="Proxy pool"
                    value={proxyPoolId}
                    onChange={(e) => onAssignProxy(conn, e.target.value)}
                    className="glass-well h-8 rounded-xl px-2.5 text-xs text-text-main outline-none focus:border-sky-400/50 flex-1 min-w-0"
                  >
                    <option value="">Trực tiếp (không proxy)</option>
                    {proxyPools.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {latency && (
                <div className="flex items-center gap-2 px-3.5 py-2.5">
                  <span
                    className={`size-2 rounded-full ${
                      latency.valid ? LED_CLASS.healthy : LED_CLASS.error
                    }`}
                  />
                  <span className="text-text-muted">Độ trễ:</span>
                  <span
                    className={
                      latency.valid ? "text-emerald-300 font-mono" : "text-rose-300 font-mono"
                    }
                  >
                    {latency.ms} ms · {latency.valid ? "OK" : latency.error || "Thất bại"}
                    {latency.refreshed ? " · token đã làm mới" : ""}
                  </span>
                </div>
              )}
              {warmupFeedback && (
                <div className="flex items-center gap-2 px-3.5 py-2.5">
                  <span
                    className={`size-2 rounded-full ${
                      warmupFeedback.ok ? LED_CLASS.healthy : LED_CLASS.error
                    }`}
                  />
                  <span className="text-text-muted">Warmup:</span>
                  <span
                    className={`min-w-0 break-words ${
                      warmupFeedback.ok ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {warmupFeedback.message}
                  </span>
                </div>
              )}
              {(error || conn.lastError) && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 text-rose-300">
                  <span className={`size-2 rounded-full mt-1 ${LED_CLASS.error}`} />
                  <span className="min-w-0 break-words">{error || conn.lastError}</span>
                </div>
              )}
            </div>
          )}

          {/* Quota Windows Section */}
          <section className="space-y-3">
            <div className="text-xs font-semibold tracking-wide text-sky-300 flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-400" />
              Cửa sổ hạn mức (Quota windows)
            </div>
            {windows.length === 0 ? (
              <div className="text-xs text-text-muted italic">
                {isLoading ? "Đang tải dữ liệu hạn mức..." : "Không có dữ liệu hạn mức"}
              </div>
            ) : (
              <div className="space-y-3">
                {windows.map((q) => (
                  <GaugeRow
                    key={q.modelKey || q.name}
                    label={q.name}
                    tag={
                      /weekly/.test(q.modelKey || "")
                        ? "Tuần"
                        : /session/.test(q.modelKey || "")
                        ? "5 giờ"
                        : ""
                    }
                    pct={getRemainingPercentage(q)}
                    resetAt={q.resetAt}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Model Breakdown Section */}
          {models.length > 0 && (
            <section className="space-y-3">
              <div className="text-xs font-semibold tracking-wide text-sky-300 flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-sky-400" />
                Chi tiết từng Model
              </div>
              <div className="space-y-3">
                {models.map((m) => (
                  <GaugeRow key={m.key} label={m.name} pct={m.pct} resetAt={m.resetAt} />
                ))}
              </div>
            </section>
          )}

          {/* Technical Specs Section */}
          <section className="space-y-3">
            <div className="text-xs font-semibold tracking-wide text-sky-300 flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-400" />
              Thông số kỹ thuật
            </div>
            <dl className="grid grid-cols-2 gap-2">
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
      </aside>
    </div>
  );
}

export { InspectorDrawer };
