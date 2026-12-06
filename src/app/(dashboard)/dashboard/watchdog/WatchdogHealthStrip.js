"use client";

import Link from "next/link";
import { cn } from "@/shared/utils/cn";

function formatLatency(ms) {
  const n = Number(ms || 0);
  if (n <= 0) return "—";
  if (n >= 1000) return `${(n / 1000).toFixed(1)}s`;
  return `${Math.round(n)}ms`;
}

function formatRelativeTime(iso) {
  if (!iso) return "Chưa quét";
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 10) return "Vừa xong";
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr} giờ trước`;
}

export default function WatchdogHealthStrip({
  status,
  scanning,
  refreshing,
  showConfig,
  onScanNow,
  onRefreshLive,
  onToggleConfig,
}) {
  const live = status?.live || null;
  const summary = status?.summary || null;
  const config = status?.config || {};
  const metrics = live?.metrics || {};
  const sources = config.sources || {};

  const effectiveSeverity =
    summary?.highestSeverity && summary.highestSeverity !== "ok"
      ? summary.highestSeverity
      : live?.severity || "ok";

  const statusMeta =
    effectiveSeverity === "critical"
      ? {
          label: "Nghiêm trọng",
          badge: "bg-rose-500/18 text-rose-200 border-rose-400/35",
          dot: "bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)] animate-pulse",
          ring: "border-rose-400/30",
        }
      : effectiveSeverity === "warning"
        ? {
            label: "Cảnh báo",
            badge: "bg-amber-500/16 text-amber-200 border-amber-400/35",
            dot: "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.85)]",
            ring: "border-amber-400/25",
          }
        : {
            label: "Ổn định",
            badge: "bg-emerald-500/16 text-emerald-200 border-emerald-400/30",
            dot: "bg-emerald-400 shadow-[0_0_10px_rgba(168,85,247,0.85)]",
            ring: "border-white/[0.09]",
          };

  const layerCards = [
    {
      key: "console",
      title: "Lớp 1 · Console Logs",
      icon: "terminal",
      route: "/dashboard/console-log",
      enabled: sources.consoleLogs !== false,
      value: `${metrics.consoleErrors || 0} lỗi`,
      sub: `${metrics.consoleWarns || 0} cảnh báo (15 phút)`,
      alert: (metrics.consoleErrors || 0) > 0,
    },
    {
      key: "requests",
      title: "Lớp 2 · API & Upstream",
      icon: "monitoring",
      route: "/dashboard/usage",
      enabled: sources.requestErrors !== false,
      value: `${metrics.recentRequests || 0} req`,
      sub: `5xx: ${metrics.count5xx || 0} · 429: ${metrics.count429 || 0} · p95 ${formatLatency(metrics.p95LatencyMs)}`,
      alert: (metrics.count5xx || 0) >= 3 || (metrics.count429 || 0) >= 3,
    },
    {
      key: "providers",
      title: "Lớp 3 · Tài khoản Provider",
      icon: "dns",
      route: "/dashboard/providers",
      enabled: sources.providers !== false,
      value:
        (metrics.fullyDownProviders || 0) > 0
          ? `${metrics.fullyDownProviders} provider sập`
          : `${metrics.brokenAccounts || 0} lỗi`,
      sub:
        (metrics.brokenAccounts || 0) > 0
          ? `${metrics.brokenAccounts} tài khoản đang lỗi`
          : "Các tài khoản khả dụng",
      alert: (metrics.fullyDownProviders || 0) > 0 || (metrics.brokenAccounts || 0) > 0,
    },
    {
      key: "sidecars",
      title: "Lớp 4 · Sidecar & Runtime",
      icon: "memory",
      route: "/dashboard/providers/aistudio2api",
      enabled: sources.sidecars !== false,
      value: metrics.aistudio2apiOnline ? "AIStudio2API Bật" : "AIStudio2API Tắt",
      sub: `MITM: ${metrics.mitmRunning ? "Bật" : "Tắt"} · Headroom: ${metrics.headroomRunning ? "Bật" : "Tắt"} · ${metrics.rssMB || 0}MB`,
      alert: !metrics.aistudio2apiOnline,
    },
  ];

  return (
    <div className="space-y-3" data-i18n-skip="true">
      {/* Main Hero Command Bar */}
      <div className={cn("glass-surface rounded-2xl p-4 sm:p-5 border transition-colors", statusMeta.ring)}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#6c93ff]/14 border border-[#6c93ff]/28 text-[#9bb8ff] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
              <span className="material-symbols-outlined text-[24px]">health_and_safety</span>
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-text-main tracking-tight">
                  Trung tâm Giám sát AI 9Router
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    statusMeta.badge
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", statusMeta.dot)} />
                  <span>{statusMeta.label}</span>
                  {(summary?.openCount || 0) > 0 && (
                    <span className="font-mono tabular-nums">({summary.openCount})</span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.10] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-mono text-text-muted">
                  <span className="material-symbols-outlined text-[13px] text-[#85a6ff]">auto_awesome</span>
                  <span>{config.model || "gemini-3.8-flash"}</span>
                </span>
              </div>
              <p className="text-xs text-text-muted">
                Chế độ Hybrid 0-token quét nền mỗi{" "}
                <span className="font-mono text-text-main">{config.checkIntervalSec || 90}s</span> ·
                Kiểm tra cục bộ: <span className="text-text-main">{formatRelativeTime(live?.checkedAt)}</span> ·
                {config.enabled === false ? (
                  <span className="text-amber-300"> Đang tạm tắt chạy nền</span>
                ) : (
                  <span className="text-emerald-300"> Đang canh gác chủ động</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshLive}
              disabled={refreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.10] bg-white/[0.04] px-3 text-xs font-medium text-text-muted hover:bg-white/[0.09] hover:text-text-main transition-all cursor-pointer disabled:opacity-50"
              title="Làm mới chỉ số 4 lớp (0 tốn token)"
            >
              <span className={cn("material-symbols-outlined text-[16px]", refreshing && "animate-spin")}>
                refresh
              </span>
              <span>Cập nhật 4 lớp</span>
            </button>

            <button
              type="button"
              onClick={onToggleConfig}
              aria-expanded={showConfig}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all cursor-pointer",
                showConfig
                  ? "border-[#6c93ff]/45 bg-[#6c93ff]/16 text-[#dbe7ff]"
                  : "border-white/[0.10] bg-white/[0.04] text-text-muted hover:bg-white/[0.09] hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined text-[16px]">tune</span>
              <span>Cấu hình</span>
            </button>

            <button
              type="button"
              onClick={onScanNow}
              disabled={scanning}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#85a6ff]/40 bg-gradient-to-b from-[#6c93ff] to-[#4f78f0] px-4 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(88,128,255,0.28),inset_0_1px_0_rgba(255,255,255,0.26)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              <span className={cn("material-symbols-outlined text-[16px]", scanning && "animate-spin")}>
                {scanning ? "progress_activity" : "radar"}
              </span>
              <span>{scanning ? "AI đang phân tích..." : "Quét & Phân tích ngay"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Layer Live Telemetry Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {layerCards.map((card) => (
          <Link
            key={card.key}
            href={card.route}
            className={cn(
              "glass-surface glass-surface-interactive rounded-2xl p-3.5 flex flex-col justify-between gap-2 transition-all",
              !card.enabled && "opacity-55",
              card.enabled && card.alert && "border-amber-400/30 bg-amber-500/[0.04]"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "material-symbols-outlined text-[16px] shrink-0",
                    card.enabled && card.alert ? "text-amber-300" : "text-[#85a6ff]"
                  )}
                >
                  {card.icon}
                </span>
                <span className="text-[11.5px] font-medium text-text-muted truncate">{card.title}</span>
              </div>
              <span
                className={cn(
                  "size-1.5 rounded-full shrink-0",
                  !card.enabled
                    ? "bg-slate-500/70"
                    : card.alert
                      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                      : "bg-emerald-400 shadow-[0_0_8px_rgba(168,85,247,0.75)]"
                )}
              />
            </div>

            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-text-main font-mono tabular-nums truncate">
                {card.enabled ? card.value : "Đã tắt nguồn"}
              </div>
              <div className="text-[11px] text-text-subtle truncate">{card.sub}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
