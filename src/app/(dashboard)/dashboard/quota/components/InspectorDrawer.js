"use client";

import { memo, useEffect, useMemo, useState } from "react";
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
  TIER_CLASS,
  extractAccountChannels,
  getLocked403Details,
  getTierInfo,
  groupAntigravityModels,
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
          className={`flex-1 rounded-[1.5px] ${
            i < lit
              ? tone.bar
              : "bg-[rgba(16,26,56,0.80)] border border-white/[0.08]"
          }`}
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
        <span className="text-slate-100 truncate">{label}</span>
        {tag && <span className="text-[9.5px] tracking-wide text-sky-300 font-semibold">{tag}</span>}
        <span className="ml-auto text-slate-400/85 shrink-0">reset {formatResetTime(resetAt)}</span>
        <span className={`w-10 text-right tabular-nums font-semibold shrink-0 ${tone.text}`}>
          {pct}%
        </span>
      </div>
      <SegGauge pct={pct} />
    </div>
  );
}

function UnavailableModelRow({ name, reason }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 px-2 rounded-lg bg-[rgba(14,22,48,0.55)] border border-white/[0.06] opacity-50">
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          suppressHydrationWarning
          translate="no"
          className="material-symbols-outlined notranslate text-[13px] text-slate-400 shrink-0"
        >
          {reason === "disabled" ? "block" : "lock"}
        </span>
        <span className="font-mono text-[11px] text-slate-300 truncate">{name}</span>
      </div>
      <span className="px-1.5 py-0.5 rounded bg-[rgba(16,26,56,0.80)] border border-white/[0.08] font-mono text-[9.5px] text-slate-400 shrink-0">
        {reason === "disabled" ? "Đã tắt" : "Không khả dụng"}
      </span>
    </div>
  );
}

function ActionButton({ icon, label, onClick, disabled, busy, tone = "default", title }) {
  const toneCls =
    tone === "danger"
      ? "text-rose-200 hover:border-rose-400/45 hover:bg-rose-500/15"
      : "text-sky-100 hover:border-sky-300/45 hover:from-[rgba(24,38,82,0.90)] hover:to-[rgba(15,25,56,0.94)]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`flex items-center gap-1.5 h-8 px-3 rounded-xl bg-gradient-to-b from-[rgba(18,30,66,0.82)] to-[rgba(12,20,46,0.88)] border border-white/[0.12] shadow-[inset_0_1px_0_rgba(186,230,253,0.14)] text-xs font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${toneCls}`}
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

const InspectorDrawer = memo(function InspectorDrawer({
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
  onToggleHidden,
  onRefresh,
  onClose,
  onPrev,
  onNext,
  indexLabel = "",
}) {
  const [proxyOpen, setProxyOpen] = useState(false);
  const [hideUnavailable, setHideUnavailable] = useState(false);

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
  const locked403 = conn ? getLocked403Details(conn) : null;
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

  const modelGroups = useMemo(
    () => (conn ? groupAntigravityModels(conn, quota) : []),
    [conn, quota],
  );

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
        className="absolute inset-0 bg-[rgba(6,11,28,0.68)] backdrop-blur-sm transition-opacity cursor-pointer"
        aria-label="Đóng ngăn chi tiết"
      />

      {/* Slide-over Drawer Panel */}
      <aside
        className="relative z-10 w-full max-w-[480px] h-full bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] backdrop-blur-2xl border-l border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] flex flex-col overflow-hidden animate-in slide-in-from-right duration-200 transform-gpu isolate"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết hạn mức tài khoản"
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent z-30"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent z-30"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-px bg-gradient-to-b from-sky-300/30 via-indigo-400/15 to-transparent z-30"
          aria-hidden="true"
        />

        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-20 shrink-0 px-5 py-3.5 border-b border-white/[0.11] flex items-center justify-between gap-3 bg-gradient-to-r from-[rgba(22,34,74,0.92)] via-[rgba(15,25,56,0.90)] to-[rgba(12,20,46,0.92)] backdrop-blur-xl">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              className={`size-2.5 rounded-full shrink-0 ${
                locked403 ? LED_CLASS.blocked : LED_CLASS[status] || LED_CLASS.loading
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-100 truncate">
                  {getConnectionLabel(conn) || conn.id}
                </h3>
                {tier && (
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono text-[9.5px] font-semibold uppercase shrink-0 ${
                      TIER_CLASS[tier.key] || TIER_CLASS.free
                    }`}
                  >
                    {tier.label}
                  </span>
                )}
                {locked403 && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-rose-400/45 bg-rose-500/20 font-mono text-[9.5px] font-bold text-rose-200 shrink-0">
                    <span className="material-symbols-outlined notranslate text-[11px]">lock</span>
                    <span>{locked403.shortLabel}</span>
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-300/80 truncate">
                {locked403 ? (isActive ? locked403.shortLabel : `${locked403.shortLabel} · Đã tắt`) : STATUS_LABEL[status]} · {providerLabel(conn.provider)}
              </div>
            </div>
          </div>

          {/* Stepper & Controls */}
          <div className="flex items-center gap-1 shrink-0">
            {indexLabel && (
              <span className="font-mono text-xs text-slate-300/80 tabular-nums mr-1">
                {indexLabel}
              </span>
            )}
            <button
              type="button"
              onClick={onPrev}
              title="Tài khoản trước (Phím mũi tên lên)"
              className="size-7 rounded-lg bg-[rgba(16,26,58,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] grid place-items-center text-slate-300 hover:text-sky-200 hover:border-sky-300/40 cursor-pointer"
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
              className="size-7 rounded-lg bg-[rgba(16,26,58,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] grid place-items-center text-slate-300 hover:text-sky-200 hover:border-sky-300/40 cursor-pointer"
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
              className="size-7 rounded-lg bg-[rgba(16,26,58,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] grid place-items-center text-slate-300 hover:text-sky-200 hover:border-sky-300/40 cursor-pointer ml-1"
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
              className="size-7 rounded-lg bg-[rgba(16,26,58,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] grid place-items-center text-slate-300 hover:text-white hover:border-sky-300/40 cursor-pointer ml-1"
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
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5 custom-scrollbar transform-gpu isolate overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
          {/* Hero Telemetry Visualizer */}
          <div className="relative overflow-hidden rounded-2xl p-4 flex flex-col gap-3 bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] border border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
              aria-hidden="true"
            />

            <div className="flex items-center gap-4">
              <ConcentricArcCore
                channels={channels}
                status={status}
                size={80}
                className="shrink-0"
              />
              <div className="grid grid-cols-3 gap-2 flex-1 min-w-0">
                <div className="rounded-xl p-2 text-center bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]">
                  <div className="text-[10px] text-slate-300/80">Thấp nhất</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-100 mt-0.5">
                    {channels?.minPct !== null ? `${channels.minPct}%` : "--"}
                  </div>
                </div>
                <div className="rounded-xl p-2 text-center bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]">
                  <div className="text-[10px] text-slate-300/80">Trung bình</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-sky-300 mt-0.5">
                    {channels?.avgPct !== null ? `${channels.avgPct}%` : "--"}
                  </div>
                </div>
                <div className="rounded-xl p-2 text-center bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]">
                  <div className="text-[10px] text-slate-300/80">Reset gần</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-emerald-300 mt-1 truncate">
                    {channels?.earliestResetLabel || "-"}
                  </div>
                </div>
              </div>
            </div>

            {/* Core Diagram Legend */}
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-300/80 pt-2 border-t border-white/[0.08] flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full border border-sky-300 bg-sky-400/25" />
                <span>Vòng ngoài: Gemini (5h | Tuần)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full border border-indigo-300 bg-indigo-400/25" />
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
              icon={conn.isHidden ? "visibility" : "visibility_off"}
              label={conn.isHidden ? "Hiện tài khoản" : "Ẩn tài khoản"}
              onClick={() => onToggleHidden?.(conn.id, !conn.isHidden)}
              busy={toggling}
            />
            <ActionButton
              icon={isActive ? "power_settings_new" : "play_arrow"}
              label={isActive ? "Tắt kết nối" : "Bật kết nối"}
              tone={isActive ? "danger" : "default"}
              onClick={() => onToggle(conn.id, !isActive)}
              busy={toggling}
            />
          </div>

          {/* 403 Lock / Verification Banner */}
          {locked403 && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined notranslate text-[16px] text-rose-300 shrink-0 mt-0.5">
                  lock
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-rose-100">{locked403.shortLabel}</p>
                  <p className="mt-0.5 text-[11px] text-rose-200/85 leading-snug">
                    {locked403.summary}
                  </p>
                </div>
              </div>
              {locked403.url && (
                <div className="flex items-center gap-2 pl-6">
                  <a
                    href={locked403.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/85 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-rose-500 transition-colors"
                  >
                    <span className="material-symbols-outlined notranslate text-[13px]">open_in_new</span>
                    <span>{locked403.actionLabel}</span>
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Status Feedback / Errors */}
          {(proxyOpen || latency || warmupFeedback || error || conn.lastError) && (
            <div className="rounded-xl divide-y divide-white/[0.08] text-xs bg-[rgba(14,22,48,0.78)] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]">
              {proxyOpen && (
                <div className="flex items-center gap-2 px-3.5 py-2.5">
                  <span className="text-slate-300/80 text-xs">Proxy pool:</span>
                  <select
                    aria-label="Proxy pool"
                    value={proxyPoolId}
                    onChange={(e) => onAssignProxy(conn, e.target.value)}
                    className="h-8 rounded-xl px-2.5 text-xs bg-[rgba(14,22,48,0.85)] border border-white/[0.14] text-sky-100 outline-none focus:border-sky-300/55 flex-1 min-w-0 [&>option]:bg-[#0c142e] [&>option]:text-sky-100"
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
                  <span className="text-slate-300/80">Độ trễ:</span>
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
                  <span className="text-slate-300/80">Warmup:</span>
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
          <section className="rounded-2xl p-3.5 space-y-3 bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)]">
            <div className="text-xs font-semibold tracking-wide text-sky-200 flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-300" />
              Cửa sổ hạn mức (Quota windows)
            </div>
            {windows.length === 0 ? (
              <div className="rounded-xl p-3 bg-[rgba(16,26,56,0.80)] border border-white/[0.08] space-y-2 text-xs text-slate-300/85">
                <div>
                  {isLoading
                    ? "Đang tải dữ liệu hạn mức..."
                    : "Chưa có dữ liệu quota — bấm Làm mới hoặc Warmup để tải dữ liệu."}
                </div>
                {!isLoading && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onRefresh(conn.id, conn.provider)}
                      className="px-2.5 py-1 rounded-lg bg-[rgba(14,22,48,0.85)] border border-sky-300/35 text-sky-200 hover:bg-sky-500/15 text-[11px] font-medium cursor-pointer"
                    >
                      Làm mới ngay
                    </button>
                    {isAntigravity && (
                      <button
                        type="button"
                        onClick={() => onWarmup(conn)}
                        disabled={warmingUp}
                        className="px-2.5 py-1 rounded-lg bg-[rgba(14,22,48,0.85)] border border-amber-400/35 text-amber-200 hover:bg-amber-500/15 text-[11px] font-medium cursor-pointer disabled:opacity-40"
                      >
                        Warmup
                      </button>
                    )}
                  </div>
                )}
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

          {/* Grouped Per-Model Breakdown Section */}
          {modelGroups.length > 0 && (
            <section className="rounded-2xl p-3.5 space-y-3 bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold tracking-wide text-sky-200 flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-sky-300" />
                  Chi tiết theo nhóm Model
                </div>
                <button
                  type="button"
                  onClick={() => setHideUnavailable((v) => !v)}
                  className="px-2 py-0.5 rounded-lg bg-[rgba(16,26,56,0.80)] border border-white/[0.10] text-[10px] font-medium text-slate-300 hover:text-sky-200 hover:border-sky-300/35 cursor-pointer"
                >
                  {hideUnavailable ? "Hiện model bị khóa" : "Ẩn model bị khóa"}
                </button>
              </div>

              <div className="space-y-3">
                {modelGroups.map((group) => {
                  const visibleItems = hideUnavailable
                    ? group.items.filter((m) => !m.unavailable)
                    : group.items;
                  if (hideUnavailable && visibleItems.length === 0) return null;

                  const allLocked = group.availableCount === 0;
                  return (
                    <div
                      key={group.id}
                      className={`rounded-xl p-2.5 space-y-2 border ${
                        allLocked
                          ? "bg-[rgba(12,20,44,0.55)] border-white/[0.06]"
                          : "bg-[rgba(16,26,56,0.68)] border-white/[0.09]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`size-2 rounded-full shrink-0 ${group.dot}`} />
                          <span
                            className={`text-[11px] font-semibold truncate ${
                              allLocked ? "text-slate-400" : "text-sky-100"
                            }`}
                          >
                            {group.label}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-[1px] rounded font-mono text-[10px] tabular-nums border ${
                            allLocked
                              ? "bg-slate-500/10 border-slate-500/25 text-slate-400"
                              : group.availableCount === group.totalCount
                              ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-300"
                              : "bg-sky-500/10 border-sky-400/30 text-sky-200"
                          }`}
                        >
                          {group.availableCount}/{group.totalCount}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {visibleItems.map((m) =>
                          m.unavailable ? (
                            <UnavailableModelRow
                              key={m.key}
                              name={m.name}
                              reason={m.reason}
                            />
                          ) : (
                            <GaugeRow
                              key={m.key}
                              label={m.name}
                              pct={m.pct}
                              resetAt={m.resetAt}
                            />
                          ),
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Technical Specs Section */}
          <section className="space-y-3">
            <div className="text-xs font-semibold tracking-wide text-sky-200 flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-300" />
              Thông số kỹ thuật
            </div>
            <dl className="grid grid-cols-2 gap-2">
              {meta.map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-xl px-3 py-2 min-w-0 bg-[rgba(14,22,48,0.75)] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(186,230,253,0.08)]"
                >
                  <dt className="text-[10px] text-slate-300/75">{k}</dt>
                  <dd className="font-mono text-xs text-slate-100 truncate" title={String(v)}>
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
});

export default InspectorDrawer;
export { InspectorDrawer };
