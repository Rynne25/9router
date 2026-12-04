"use client";

import {
  memo,
  useState,
  useEffect,
  useCallback,
  useMemo,
  startTransition,
} from "react";
import Link from "next/link";
import { OAuthModal } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import {
  getCachedData,
  fetchWithCache,
  fetchJson,
  invalidateCache,
} from "@/shared/utils/swrCache";
import { useNotificationStore } from "@/store/notificationStore";
import { parseQuotaData } from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaParsers";
import {
  getQuotaCache,
  setQuotaCache,
  isQuotaCacheFresh,
  QUOTA_FRESH_TTL_MS,
} from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/connectionFilterUtils";
import {
  getConnectionAverageRemaining,
  getConnectionHealthStatus,
  isConnectionValidationBlocked,
  getConnectionValidationUrl,
} from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaSummaryUtils";
import {
  getAntigravityEffectiveTier,
  getTierBadgeLabel,
} from "@/shared/utils/antigravityTier";
import AntigravityFlowBeam, { SoftToggle } from "./AntigravityFlowBeam";
import OrbitalQuotaRing from "./OrbitalQuotaRing";

const PROVIDERS_CACHE_KEY = "/api/providers";
const COMBOS_CACHE_KEY = "/api/combos";
const MITM_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const SETTINGS_CACHE_KEY = "/api/settings";
const HEADROOM_CACHE_KEY = "/api/headroom/status";
const TOKEN_SAVER_STATS_KEY = "/api/token-saver/stats?period=7d&limit=10";

const PRIMARY_CARD_CLASS =
  "relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.82)] via-[rgba(12,20,46,0.86)] to-[rgba(8,15,35,0.92)] backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.18)]";

const NESTED_WELL_CLASS =
  "bg-gradient-to-b from-[rgba(16,26,56,0.65)] via-[rgba(11,18,40,0.72)] to-[rgba(8,14,32,0.82)] border border-white/[0.09]";

const DEFAULT_MITM_STATUS = {
  running: false,
  mode: "off",
  bypass: false,
  h2: true,
  guardianAlive: false,
  routerHealthy: true,
  certExists: false,
  certTrusted: false,
  dnsStatus: {},
  isWin: false,
  hasCachedPassword: false,
  needsSudoPassword: true,
  mitmRouterBaseUrl: "http://localhost:20128",
};

const DEFAULT_SAVERS = {
  rtkEnabled: true,
  toonEnabled: true,
  toolDedupEnabled: true,
  headroomEnabled: false,
  cavemanEnabled: false,
  ponytailEnabled: false,
  cavemanLevel: "full",
  ponytailLevel: "full",
  toolDedupMode: "cache-safe",
};

function safePlaySound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking audio feedback
    }
  });
}

function fmtCompact(num) {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatGatewayUrl(mitmRouterBaseUrl) {
  const raw = String(mitmRouterBaseUrl || "http://localhost:20128")
    .trim()
    .replace(/\/+$/, "");
  return `${raw}/v1`;
}

function formatResetCountdown(resetAt, nowMs) {
  if (!resetAt || !nowMs) return null;
  const diffMs = new Date(resetAt).getTime() - nowMs;
  if (diffMs <= 0 || !Number.isFinite(diffMs)) return null;
  const totalMins = Math.ceil(diffMs / 60000);
  if (totalMins < 60) return `${totalMins}p`;
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return remMins > 0 ? `${totalHours}h${remMins}p` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d${remHours}h` : `${days}d`;
}

function extractFuelCellWindows(quotaEntry) {
  if (!quotaEntry) return { session: null, weekly: null };
  const quotas = Array.isArray(quotaEntry.quotas)
    ? quotaEntry.quotas
    : quotaEntry.quotas && typeof quotaEntry.quotas === "object"
      ? Object.entries(quotaEntry.quotas).map(([k, v]) => ({ modelKey: k, ...v }))
      : [];

  const sessionQuota =
    quotas.find((q) => q.modelKey === "gemini_session") ||
    quotas.find((q) => q.modelKey?.includes("session")) ||
    quotas.find(
      (q) =>
        q.name?.toLowerCase().includes("session") ||
        q.name?.toLowerCase().includes("5h")
    ) ||
    null;

  const weeklyQuota =
    quotas.find((q) => q.modelKey === "gemini_weekly") ||
    quotas.find((q) => q.modelKey?.includes("weekly")) ||
    quotas.find(
      (q) =>
        q.name?.toLowerCase().includes("weekly") ||
        q.name?.toLowerCase().includes("tuần")
    ) ||
    null;

  const toPct = (q) => {
    if (!q) return null;
    if (typeof q.remainingPercentage === "number") {
      return Math.max(0, Math.min(100, Math.round(q.remainingPercentage)));
    }
    if (q.total && q.total > 0 && typeof q.used === "number") {
      return Math.max(0, Math.min(100, Math.round(((q.total - q.used) / q.total) * 100)));
    }
    return 100;
  };

  return {
    session: sessionQuota
      ? { percentage: toPct(sessionQuota), resetAt: sessionQuota.resetAt || null }
      : null,
    weekly: weeklyQuota
      ? { percentage: toPct(weeklyQuota), resetAt: weeklyQuota.resetAt || null }
      : null,
  };
}

async function runWithConcurrency(items, concurrency, worker, signal) {
  if (!Array.isArray(items) || items.length === 0) return;
  let index = 0;
  const workerCount = Math.min(concurrency, items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (index < items.length) {
      if (signal?.aborted) return;
      const current = items[index];
      index += 1;
      await worker(current);
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        await new Promise((resolve) => {
          window.requestIdleCallback(resolve, { timeout: 60 });
        });
      } else {
        await new Promise((resolve) => {
          setTimeout(resolve, 20);
        });
      }
    }
  });
  await Promise.all(runners);
}

function PrismaticSheen() {
  return (
    <>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
    </>
  );
}

const LED_TONES = {
  emerald: "bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.55)]",
  amber: "bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.5)]",
  rose: "bg-rose-300 shadow-[0_0_8px_rgba(253,164,175,0.55)]",
  sky: "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.55)]",
  indigo: "bg-indigo-300 shadow-[0_0_8px_rgba(165,180,252,0.55)]",
  off: "bg-slate-500",
};

const StatusDot = memo(function StatusDot({ tone = "off", pulse = false }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        LED_TONES[tone] || LED_TONES.off,
        pulse && "animate-pulse"
      )}
    />
  );
});

const SapphireButton = memo(function SapphireButton({
  children,
  icon,
  onClick,
  busy = false,
  disabled = false,
  tone = "default",
  className,
}) {
  const isDisabled = busy || disabled;
  return (
    <button
      type="button"
      data-cursor-target
      disabled={isDisabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors duration-150 select-none",
        tone === "primary"
          ? "border-sky-300/35 bg-gradient-to-b from-sky-400/20 to-indigo-500/20 text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.22)] hover:border-sky-300/55 hover:from-sky-400/28 hover:to-indigo-500/28"
          : tone === "emerald"
            ? "border-emerald-300/35 bg-emerald-400/15 text-emerald-100 shadow-[inset_0_1px_0_rgba(167,243,208,0.18)] hover:border-emerald-300/55 hover:bg-emerald-400/22"
            : "border-white/[0.11] bg-[rgba(18,28,62,0.65)] text-slate-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] hover:border-sky-300/35 hover:text-sky-100",
        isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className
      )}
    >
      {icon ? (
        <span className={cn("material-symbols-outlined text-[15px]", busy && "animate-spin")}>
          {icon}
        </span>
      ) : null}
      <span className="whitespace-nowrap">{children}</span>
    </button>
  );
});

const TierChip = memo(function TierChip({ tier, label }) {
  const key = String(tier || label || "").toLowerCase();
  const cls = key.includes("ultra")
    ? "border-indigo-300/35 bg-indigo-400/14 text-indigo-200"
    : key.includes("enterprise")
      ? "border-emerald-300/35 bg-emerald-400/14 text-emerald-200"
      : key.includes("pro") || key.includes("plus")
        ? "border-sky-300/30 bg-sky-400/12 text-sky-200"
        : "border-white/[0.10] bg-white/[0.04] text-slate-300";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-1.5 py-[1px] font-mono text-[9.5px] font-semibold uppercase tracking-wide whitespace-nowrap",
        cls
      )}
    >
      {label}
    </span>
  );
});

/**
 * 8-cell Thermal Fuel-Cell micro-bar (v0.5.148 Luminous Sapphire standard).
 * Empty cells: bg-[rgba(16,26,56,0.80)] border border-white/[0.08] (NEVER flat black).
 */
const CompactFuelCell = memo(function CompactFuelCell({
  label,
  percentage,
  resetLabel,
  isLoading = false,
}) {
  const TOTAL_CELLS = 8;
  const hasPct = typeof percentage === "number" && Number.isFinite(percentage);
  const clamped = hasPct ? Math.max(0, Math.min(100, Math.round(percentage))) : 0;
  const activeCells = hasPct ? Math.round((clamped / 100) * TOTAL_CELLS) : 0;

  const activeCellClass =
    clamped >= 50
      ? "bg-emerald-300/85 shadow-[0_0_6px_rgba(52,211,153,0.4)]"
      : clamped >= 20
        ? "bg-amber-300/85 shadow-[0_0_6px_rgba(251,191,36,0.4)]"
        : "bg-rose-300/85 shadow-[0_0_6px_rgba(251,113,133,0.4)]";

  const textTone = !hasPct
    ? "text-slate-400"
    : clamped >= 50
      ? "text-emerald-200"
      : clamped >= 20
        ? "text-amber-200"
        : "text-rose-200";

  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      title={resetLabel ? `${label}: ${clamped}% · Reset sau ${resetLabel}` : `${label}: ${hasPct ? `${clamped}%` : "Chưa đồng bộ"}`}
    >
      <span className="font-mono text-[10px] font-medium text-slate-400 whitespace-nowrap">
        {label}
      </span>
      <div
        className="inline-flex items-center gap-[2px] rounded border border-white/[0.08] bg-[rgba(12,20,44,0.72)] px-1 py-0.5"
        role="meter"
        aria-label={`${label} Quota`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hasPct ? clamped : undefined}
      >
        {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
          const isLit = idx < activeCells;
          return (
            <span
              key={idx}
              className={cn(
                "h-2 w-[3.5px] rounded-[1px] transition-colors duration-200",
                isLoading && !hasPct
                  ? "animate-pulse bg-sky-400/25"
                  : isLit
                    ? activeCellClass
                    : "bg-[rgba(16,26,56,0.80)] border border-white/[0.08]"
              )}
            />
          );
        })}
      </div>
      <span className={cn("w-8 font-mono text-[10.5px] font-semibold tabular-nums text-right", textTone)}>
        {hasPct ? `${clamped}%` : isLoading ? "…" : "--"}
      </span>
    </div>
  );
});

const STAGE_THEMES = {
  rtkEnabled: {
    edge: "border-l-2 border-l-emerald-400/75",
    iconActive: "border-emerald-300/30 bg-emerald-400/14 text-emerald-200",
    iconIdle: "border-emerald-400/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-emerald-300/25 bg-emerald-400/10 text-emerald-200",
  },
  toonEnabled: {
    edge: "border-l-2 border-l-sky-400/75",
    iconActive: "border-sky-300/30 bg-sky-400/14 text-sky-200",
    iconIdle: "border-sky-400/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-sky-300/25 bg-sky-400/10 text-sky-200",
  },
  toolDedupEnabled: {
    edge: "border-l-2 border-l-indigo-400/75",
    iconActive: "border-indigo-300/30 bg-indigo-400/14 text-indigo-200",
    iconIdle: "border-indigo-400/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-indigo-300/25 bg-indigo-400/10 text-indigo-200",
  },
  headroomEnabled: {
    edge: "border-l-2 border-l-violet-400/75",
    iconActive: "border-violet-300/30 bg-violet-400/14 text-violet-200",
    iconIdle: "border-violet-400/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-violet-300/25 bg-violet-400/10 text-violet-200",
  },
  cavemanEnabled: {
    edge: "border-l-2 border-l-amber-300/75",
    iconActive: "border-amber-300/30 bg-amber-400/14 text-amber-200",
    iconIdle: "border-sky-300/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-amber-300/25 bg-amber-400/10 text-amber-200",
  },
  ponytailEnabled: {
    edge: "border-l-2 border-l-teal-400/75",
    iconActive: "border-teal-300/30 bg-teal-400/14 text-teal-200",
    iconIdle: "border-teal-400/18 bg-[rgba(14,26,54,0.72)] text-slate-400",
    pillActive: "border-teal-300/25 bg-teal-400/10 text-teal-200",
  },
};

const CompressionStageRow = memo(function CompressionStageRow({
  settingKey,
  code,
  name,
  subtitle,
  icon,
  badgeText,
  warn = false,
  checked = false,
  busy = false,
  onToggle,
}) {
  const theme = STAGE_THEMES[settingKey] || STAGE_THEMES.rtkEnabled;

  return (
    <div
      className={cn(
        "relative flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors duration-150 min-w-0",
        NESTED_WELL_CLASS,
        theme.edge,
        warn
          ? "border-rose-300/35"
          : checked
            ? "hover:border-sky-300/30"
            : "opacity-90 hover:opacity-100 hover:border-white/[0.16]"
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors",
            checked ? theme.iconActive : theme.iconIdle
          )}
        >
          <span className="material-symbols-outlined text-[15px]">{icon}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-[10.5px] font-bold text-slate-400 tabular-nums shrink-0">
              {code}
            </span>
            <span className="text-xs font-semibold text-slate-100 truncate">{name}</span>
          </div>
          <p className="text-[10.5px] text-slate-400 truncate">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {badgeText ? (
          <span
            className={cn(
              "hidden sm:inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap",
              warn
                ? "border-rose-300/30 bg-rose-400/12 text-rose-200"
                : checked
                  ? theme.pillActive
                  : "border-white/[0.08] bg-white/[0.03] text-slate-400"
            )}
          >
            {badgeText}
          </span>
        ) : null}
        <SoftToggle
          checked={checked}
          busy={busy}
          label={`Bật hoặc tắt ${code} ${name}`}
          onClick={() => onToggle(settingKey, name)}
        />
      </div>
    </div>
  );
});

function getTierLeftEdge(tier) {
  switch (tier) {
    case "ultra":
      return "border-l-2 border-l-indigo-400/80";
    case "pro":
    case "plus":
    case "pro_jiro":
      return "border-l-2 border-l-sky-300/75";
    case "enterprise":
      return "border-l-2 border-l-emerald-400/75";
    default:
      return "border-l-2 border-l-white/20";
  }
}

const FleetRosterRow = memo(function FleetRosterRow({
  row,
  pulse = false,
  warmingUp = false,
  refreshing = false,
  onWarmup,
  onRefresh,
}) {
  const healthDot = row.health === "blocked"
    ? "rose"
    : !row.isActive
      ? "off"
      : row.health === "healthy"
        ? "emerald"
        : row.health === "low"
          ? "amber"
          : row.health === "exhausted" || row.health === "error"
            ? "rose"
            : "sky";

  return (
    <div
      className={cn(
        "relative flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl px-3 py-2 transition-colors duration-150 min-w-0",
        NESTED_WELL_CLASS,
        getTierLeftEdge(row.tierKey),
        row.health === "blocked"
          ? "border-rose-300/30 hover:border-rose-300/45"
          : "hover:border-sky-300/30"
      )}
    >
      {/* Identity + Tier + Active IDE Badges */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <StatusDot tone={healthDot} pulse={healthDot === "emerald" && pulse} />
        <span
          className={cn(
            "font-mono text-xs font-semibold truncate min-w-0",
            row.isActive ? "text-slate-100" : "text-slate-400"
          )}
          title={row.label}
        >
          {row.label}
        </span>

        {row.tierLabel ? <TierChip tier={row.tierKey} label={row.tierLabel} /> : null}

        {row.activeIdeBadges.map((badge) => (
          <span
            key={badge}
            className="shrink-0 rounded-full border border-emerald-300/35 bg-emerald-400/14 px-1.5 py-[1px] font-mono text-[9.5px] font-semibold text-emerald-200 whitespace-nowrap"
            title={`Đang hoạt động trực tiếp trên Antigravity ${badge}`}
          >
            • {badge}
          </span>
        ))}

        {row.validationUrl ? (
          <a
            href={row.validationUrl}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-full border border-rose-300/35 bg-rose-400/14 px-1.5 py-[1px] text-[9.5px] font-semibold text-rose-200 hover:underline whitespace-nowrap"
          >
            403 Xác minh →
          </a>
        ) : row.health === "blocked" ? (
          <span className="shrink-0 rounded-full border border-rose-300/35 bg-rose-400/14 px-1.5 py-[1px] text-[9.5px] font-semibold text-rose-200 whitespace-nowrap">
            403 Khóa
          </span>
        ) : null}

        {!row.isActive && (
          <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-1.5 py-[1px] font-mono text-[9.5px] text-slate-300/80 whitespace-nowrap">
            Tắt
          </span>
        )}
      </div>

      {/* 8-cell 5h & Tuần Thermal Fuel-Cells + Quick Warmup / Refresh Icons */}
      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <CompactFuelCell
            label="5h"
            percentage={row.sessionPct}
            resetLabel={row.sessionReset}
            isLoading={row.loading}
          />
          <CompactFuelCell
            label="Tuần"
            percentage={row.weeklyPct}
            resetLabel={row.weeklyReset}
            isLoading={row.loading}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-cursor-target
            disabled={warmingUp}
            onClick={() => onWarmup(row.id, row.label)}
            title="Làm nóng nhanh tài khoản này"
            aria-label={`Warmup ${row.label}`}
            className={cn(
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-[rgba(18,28,62,0.72)] text-slate-300 hover:border-amber-300/40 hover:text-amber-200 transition-colors cursor-pointer",
              warmingUp && "opacity-50 cursor-not-allowed"
            )}
          >
            <span
              className={cn(
                "material-symbols-outlined text-[14px]",
                warmingUp && "animate-spin text-amber-200"
              )}
            >
              local_fire_department
            </span>
          </button>

          <button
            type="button"
            data-cursor-target
            disabled={refreshing || row.loading}
            onClick={() => onRefresh(row.id, row.label)}
            title="Đồng bộ lại Quota của tài khoản này"
            aria-label={`Làm mới quota ${row.label}`}
            className={cn(
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-[rgba(18,28,62,0.72)] text-slate-300 hover:border-sky-300/40 hover:text-sky-200 transition-colors cursor-pointer",
              (refreshing || row.loading) && "opacity-50 cursor-not-allowed"
            )}
          >
            <span
              className={cn(
                "material-symbols-outlined text-[14px]",
                (refreshing || row.loading) && "animate-spin text-sky-200"
              )}
            >
              sync
            </span>
          </button>
        </div>
      </div>
    </div>
  );
});

function toStreamRow(d) {
  const t = d?.tokens || {};
  const saved =
    Number(t.cached_tokens || t.cache_read_input_tokens || 0) ||
    Number(d?.pxpipe?.tokensSavedEst || 0);
  const total = Number(d?.latency?.total);
  return {
    id: d.id || `${d.timestamp}-${d.model}`,
    model: d.model || "unknown",
    ok: !d.status || /^(ok|success|2\d\d)/i.test(String(d.status)),
    latencyMs: Number.isFinite(total) && total > 0 ? Math.round(total) : null,
    saved,
  };
}

export default function AntigravityCommandCenter({ machineId = "" }) {
  const { motionPaused } = useHudPrefs();
  const { copied, copy } = useCopyToClipboard(1800);
  const notify = useNotificationStore();

  const [connections, setConnections] = useState(
    () => getCachedData(PROVIDERS_CACHE_KEY)?.connections || []
  );
  const [providersLoading, setProvidersLoading] = useState(
    () => !getCachedData(PROVIDERS_CACHE_KEY)
  );
  const [combos, setCombos] = useState(
    () => getCachedData(COMBOS_CACHE_KEY)?.combos || []
  );
  const [quotaData, setQuotaData] = useState({});
  const [quotaLoadingIds, setQuotaLoadingIds] = useState({});
  const [quotaErrors, setQuotaErrors] = useState({});
  const [activeClients, setActiveClients] = useState(null);
  const [nowMs, setNowMs] = useState(0);

  const [mitmStatus, setMitmStatus] = useState(
    () => getCachedData(MITM_CACHE_KEY) || DEFAULT_MITM_STATUS
  );
  const [mitmLoading, setMitmLoading] = useState(
    () => !getCachedData(MITM_CACHE_KEY)
  );
  const [dnsBusy, setDnsBusy] = useState(false);
  const [mitmBusy, setMitmBusy] = useState(false);
  const [bypassBusy, setBypassBusy] = useState(false);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [dnsError, setDnsError] = useState(null);

  const [savers, setSavers] = useState(() => {
    const cached = getCachedData(SETTINGS_CACHE_KEY);
    if (!cached) return DEFAULT_SAVERS;
    return {
      rtkEnabled: cached.rtkEnabled !== false,
      toonEnabled: cached.toonEnabled !== false,
      toolDedupEnabled: cached.toolDedupEnabled !== false,
      headroomEnabled: Boolean(cached.headroomEnabled),
      cavemanEnabled: Boolean(cached.cavemanEnabled),
      ponytailEnabled: Boolean(cached.ponytailEnabled),
      cavemanLevel: cached.cavemanLevel || "full",
      ponytailLevel: cached.ponytailLevel || "full",
      toolDedupMode: cached.toolDedupMode || "cache-safe",
    };
  });
  const [savingSettingKey, setSavingSettingKey] = useState(null);
  const [headroomStatus, setHeadroomStatus] = useState(
    () => getCachedData(HEADROOM_CACHE_KEY) || { running: false, installed: false }
  );
  const [headroomBusy, setHeadroomBusy] = useState(false);
  const [tokenSaverStats, setTokenSaverStats] = useState(
    () => getCachedData(TOKEN_SAVER_STATS_KEY) || null
  );

  const [pluginSummary, setPluginSummary] = useState({
    loading: true,
    plugins: [],
    smartPackIds: [],
    smartPackNote: "",
    installing: false,
  });
  const [installingSmartPack, setInstallingSmartPack] = useState(false);

  const [streamRows, setStreamRows] = useState([]);
  const [warmingUpAll, setWarmingUpAll] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [rowWarmupIds, setRowWarmupIds] = useState({});
  const [rowRefreshIds, setRowRefreshIds] = useState({});
  const [rosterFilter, setRosterFilter] = useState("all");
  const [showOAuthModal, setShowOAuthModal] = useState(false);
  const [actionBanner, setActionBanner] = useState(null);

  const agConnections = useMemo(
    () => connections.filter((c) => c.provider === "antigravity" && !c.isHidden),
    [connections]
  );

  const fetchQuotasForConnections = useCallback(async (agList, { force = false, signal } = {}) => {
    const activeTargets = agList.filter((c) => c.isActive !== false);
    if (activeTargets.length === 0 || signal?.aborted) return;

    const cachedQuotaMap = getQuotaCache();
    const initialMap = {};
    const needLoading = {};
    const staleTargets = [];
    for (const conn of agList) {
      const cachedEntry = cachedQuotaMap[conn.id];
      if (cachedEntry) {
        initialMap[conn.id] = cachedEntry;
      } else if (conn.isActive !== false) {
        needLoading[conn.id] = true;
      }
      if (conn.isActive !== false && (force || !isQuotaCacheFresh(cachedEntry, QUOTA_FRESH_TTL_MS))) {
        staleTargets.push(conn);
      }
    }
    if (Object.keys(initialMap).length > 0) {
      setQuotaData((prev) => ({ ...initialMap, ...prev }));
    }
    if (staleTargets.length === 0) return;

    if (Object.keys(needLoading).length > 0 || force) {
      setQuotaLoadingIds((prev) => {
        const next = { ...prev };
        for (const t of staleTargets) {
          if (force || !cachedQuotaMap[t.id]) next[t.id] = true;
        }
        return next;
      });
    }

    await runWithConcurrency(
      staleTargets,
      3,
      async (conn) => {
        try {
          const url = `/api/usage/${conn.id}${force ? "?force=1" : ""}`;
          const res = await fetch(url, { signal });
          if (!res.ok) {
            const errBody = await res.json().catch(() => ({}));
            const msg = errBody.error || res.statusText;
            if (res.status === 401) {
              const entry = { quotas: [], message: msg };
              setQuotaData((prev) => ({ ...prev, [conn.id]: entry }));
              setQuotaCache(conn.id, entry);
              return;
            }
            if (res.status !== 404) {
              setQuotaErrors((prev) => ({ ...prev, [conn.id]: msg }));
            }
            return;
          }
          const data = await res.json();
          const entry = {
            quotas: parseQuotaData("antigravity", data),
            plan: data.plan || null,
            message: data.message || null,
            raw: data,
          };
          setQuotaData((prev) => ({ ...prev, [conn.id]: entry }));
          setQuotaCache(conn.id, entry);
          setQuotaErrors((prev) => {
            if (!prev[conn.id]) return prev;
            const next = { ...prev };
            delete next[conn.id];
            return next;
          });
        } catch (err) {
          if (err?.name === "AbortError") return;
          setQuotaErrors((prev) => ({ ...prev, [conn.id]: err?.message || "Không thể tải quota" }));
        } finally {
          setQuotaLoadingIds((prev) => {
            if (!prev[conn.id]) return prev;
            const next = { ...prev };
            delete next[conn.id];
            return next;
          });
        }
      },
      signal
    );
  }, []);

  const loadAllTelemetry = useCallback(
    async ({ force = false, signal } = {}) => {
      try {
        const [
          providersRes,
          combosRes,
          mitmRes,
          settingsRes,
          headroomRes,
          saverStatsRes,
          pluginsRes,
          activeClientsRes,
        ] = await Promise.allSettled([
          fetchWithCache(PROVIDERS_CACHE_KEY, () => fetchJson(PROVIDERS_CACHE_KEY), {
            ttlMs: 30000,
            force,
          }),
          fetchWithCache(COMBOS_CACHE_KEY, () => fetchJson(COMBOS_CACHE_KEY), {
            ttlMs: 30000,
            force,
          }),
          fetchWithCache(MITM_CACHE_KEY, () => fetchJson(MITM_CACHE_KEY), {
            ttlMs: 15000,
            force,
          }),
          fetchWithCache(SETTINGS_CACHE_KEY, () => fetchJson(SETTINGS_CACHE_KEY), {
            ttlMs: 30000,
            force,
          }),
          fetchWithCache(HEADROOM_CACHE_KEY, () => fetchJson(HEADROOM_CACHE_KEY), {
            ttlMs: 20000,
            force,
          }),
          fetchWithCache(TOKEN_SAVER_STATS_KEY, () => fetchJson(TOKEN_SAVER_STATS_KEY), {
            ttlMs: 20000,
            force,
          }),
          fetch("/api/antigravity/plugins", {
            headers: { "Cache-Control": "no-store" },
            signal,
          }).then((r) => (r.ok ? r.json() : null)),
          fetch("/api/oauth/antigravity/active-clients", {
            headers: { "Cache-Control": "no-store" },
            signal,
          }).then((r) => (r.ok ? r.json() : null)),
        ]);
        if (signal?.aborted) return;

        if (providersRes.status === "fulfilled" && providersRes.value) {
          const allConns = providersRes.value.connections || [];
          setConnections(allConns);
          setProvidersLoading(false);
          const agOnly = allConns.filter((c) => c.provider === "antigravity" && !c.isHidden);
          fetchQuotasForConnections(agOnly, { force, signal });
        } else {
          setProvidersLoading(false);
        }

        if (combosRes.status === "fulfilled" && combosRes.value) {
          setCombos(Array.isArray(combosRes.value.combos) ? combosRes.value.combos : []);
        }

        if (mitmRes.status === "fulfilled" && mitmRes.value) {
          setMitmStatus(mitmRes.value);
        }
        setMitmLoading(false);

        if (settingsRes.status === "fulfilled" && settingsRes.value) {
          const s = settingsRes.value;
          setSavers({
            rtkEnabled: s.rtkEnabled !== false,
            toonEnabled: s.toonEnabled !== false,
            toolDedupEnabled: s.toolDedupEnabled !== false,
            headroomEnabled: Boolean(s.headroomEnabled),
            cavemanEnabled: Boolean(s.cavemanEnabled),
            ponytailEnabled: Boolean(s.ponytailEnabled),
            cavemanLevel: s.cavemanLevel || "full",
            ponytailLevel: s.ponytailLevel || "full",
            toolDedupMode: s.toolDedupMode || "cache-safe",
          });
        }

        if (headroomRes.status === "fulfilled" && headroomRes.value) {
          setHeadroomStatus(headroomRes.value);
        }

        if (saverStatsRes.status === "fulfilled" && saverStatsRes.value) {
          setTokenSaverStats(saverStatsRes.value);
        }

        if (pluginsRes.status === "fulfilled" && pluginsRes.value) {
          const p = pluginsRes.value;
          setPluginSummary({
            loading: false,
            plugins: Array.isArray(p.plugins) ? p.plugins : [],
            smartPackIds: Array.isArray(p.smartPackIds) ? p.smartPackIds : [],
            smartPackNote: p.smartPackNote || "",
            installing: Boolean(p.installing),
          });
        } else {
          setPluginSummary((prev) => ({ ...prev, loading: false }));
        }

        if (activeClientsRes.status === "fulfilled" && activeClientsRes.value) {
          setActiveClients(activeClientsRes.value);
        }
      } catch {
        setProvidersLoading(false);
        setMitmLoading(false);
      }
    },
    [fetchQuotasForConnections]
  );

  useEffect(() => {
    const controller = new AbortController();
    const cachedQuotaMap = getQuotaCache();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setNowMs(Date.now());
      if (Object.keys(cachedQuotaMap).length > 0) {
        setQuotaData((prev) => ({ ...cachedQuotaMap, ...prev }));
      }
      loadAllTelemetry({ signal: controller.signal });
    });
    const clockTimer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      controller.abort();
      clearInterval(clockTimer);
    };
  }, [loadAllTelemetry]);

  useEffect(() => {
    const controller = new AbortController();
    const poll = async () => {
      try {
        const res = await fetch("/api/usage/request-details?page=1&pageSize=5", {
          headers: { "Cache-Control": "no-store" },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted && Array.isArray(data.details)) {
          setStreamRows(data.details.slice(0, 5).map(toStreamRow));
        }
      } catch (err) {
        if (err?.name !== "AbortError") setStreamRows((prev) => prev);
      }
    };
    poll();
    const timer = setInterval(poll, 8000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  const telemetrySummary = useMemo(() => {
    let activeCount = 0;
    let healthyCount = 0;
    let lowCount = 0;
    let exhaustedCount = 0;
    let disabledCount = 0;
    let quotaSum = 0;
    let quotaSamples = 0;
    const tierBreakdown = { ultra: 0, pro: 0, enterprise: 0, free: 0 };

    for (const conn of agConnections) {
      const isActive = conn.isActive !== false;
      if (isActive) activeCount += 1;
      else disabledCount += 1;

      const entry = quotaData[conn.id] || null;
      const err = quotaErrors[conn.id] || null;
      const blocked = isConnectionValidationBlocked(conn);
      const health = blocked ? "blocked" : getConnectionHealthStatus(conn, entry, err);

      if (isActive) {
        if (health === "healthy") healthyCount += 1;
        else if (health === "low") lowCount += 1;
        else if (health === "exhausted" || health === "blocked" || health === "error") {
          exhaustedCount += 1;
        }
      }

      const tier = getAntigravityEffectiveTier(conn, entry);
      if (tier === "ultra") tierBreakdown.ultra += 1;
      else if (tier === "enterprise") tierBreakdown.enterprise += 1;
      else if (tier === "pro" || tier === "plus" || tier === "pro_jiro") tierBreakdown.pro += 1;
      else tierBreakdown.free += 1;

      if (isActive) {
        const avg = getConnectionAverageRemaining(entry);
        if (avg !== null) {
          quotaSum += avg;
          quotaSamples += 1;
        }
      }
    }

    const avgQuotaPct = quotaSamples > 0 ? Math.round(quotaSum / quotaSamples) : null;
    const armedSaversCount = [
      savers.rtkEnabled,
      savers.toonEnabled,
      savers.toolDedupEnabled,
      savers.headroomEnabled,
      savers.cavemanEnabled,
      savers.ponytailEnabled,
    ].filter(Boolean).length;

    const activeProviderConnections = connections.filter((c) => c.isActive !== false);
    const connectedProviderTypes = new Set(activeProviderConnections.map((c) => c.provider)).size;
    const activeCombosCount = combos.filter((c) => c.isActive !== false).length;

    const tierParts = [];
    if (tierBreakdown.ultra > 0) tierParts.push(`${tierBreakdown.ultra} Ultra`);
    if (tierBreakdown.pro > 0) tierParts.push(`${tierBreakdown.pro} Pro`);
    if (tierBreakdown.enterprise > 0) tierParts.push(`${tierBreakdown.enterprise} Ent`);
    if (tierParts.length === 0 && agConnections.length > 0) {
      tierParts.push(`${tierBreakdown.free} Free`);
    }

    return {
      totalCount: agConnections.length,
      activeCount,
      healthyCount,
      lowCount,
      exhaustedCount,
      disabledCount,
      avgQuotaPct,
      armedSaversCount,
      activeProviderConnectionsCount: activeProviderConnections.length,
      connectedProviderTypesCount: connectedProviderTypes,
      activeCombosCount,
      tierSummaryText:
        tierParts.length > 0 ? tierParts.join(" · ") : "Chưa có tài khoản OAuth",
    };
  }, [agConnections, connections, combos, quotaData, quotaErrors, savers]);

  const streamTelemetry = useMemo(() => {
    const latencies = streamRows.map((r) => r.latencyMs).filter((v) => v !== null);
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : null;
    const totalSaved = streamRows.reduce((acc, r) => acc + (r.saved || 0), 0);
    return {
      count: streamRows.length,
      avgLatencyMs,
      totalSaved,
    };
  }, [streamRows]);

  const savedTokensTotal = useMemo(() => {
    const combined = Number(tokenSaverStats?.combinedTokensSaved || 0);
    const direct = Number(tokenSaverStats?.totals?.tokensSaved || 0);
    return Math.max(combined, direct, streamTelemetry.totalSaved || 0);
  }, [tokenSaverStats, streamTelemetry.totalSaved]);

  const handleToggleDns = useCallback(async () => {
    if (dnsBusy || !mitmStatus?.running) return;
    const nextAction = mitmStatus?.dnsStatus?.antigravity ? "disable" : "enable";
    setDnsBusy(true);
    setDnsError(null);

    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "antigravity",
          action: nextAction,
          sudoPassword: "",
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg = data.error || `HTTP ${res.status}`;
        if (res.status === 400 || /sudo/i.test(msg)) {
          setDnsError("Yêu cầu mật khẩu sudo trên macOS/Linux");
        } else {
          setDnsError(msg);
        }
        safePlaySound("alert");
        setActionBanner({
          tone: "error",
          text: msg,
          href: "/dashboard/mitm",
          hrefLabel: "Mở bảng MITM",
        });
        return;
      }

      invalidateCache(MITM_CACHE_KEY);
      setMitmStatus((prev) => ({
        ...prev,
        dnsStatus: data.dnsStatus ?? {
          ...(prev.dnsStatus || {}),
          antigravity: nextAction === "enable",
        },
      }));
      safePlaySound("confirm");
      const msg =
        nextAction === "enable"
          ? "Đã bật chặn DNS Antigravity (Không cần khởi động lại IDE)"
          : "Đã chuyển Antigravity sang chế độ Passthrough thông minh";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể bật/tắt DNS Antigravity";
      setDnsError(msg);
      safePlaySound("alert");
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setDnsBusy(false);
    }
  }, [dnsBusy, mitmStatus, notify]);

  const handleToggleMitm = useCallback(async () => {
    if (mitmBusy) return;
    const starting = !mitmStatus?.running;
    setMitmBusy(true);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: starting ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      invalidateCache(MITM_CACHE_KEY);
      const fresh = await fetchJson(MITM_CACHE_KEY).catch(() => null);
      setMitmStatus(fresh || ((prev) => ({ ...prev, running: starting })));
      const msg = starting ? "Cổng HTTP/2 :443 đã khởi động" : "Cổng HTTP/2 :443 đã dừng";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể bật/tắt MITM";
      safePlaySound("alert");
      notify.error(msg);
      setActionBanner({
        tone: "error",
        text: msg,
        href: "/dashboard/mitm",
        hrefLabel: "Mở bảng MITM",
      });
    } finally {
      setMitmBusy(false);
    }
  }, [mitmBusy, mitmStatus, notify]);

  const handleToggleBypass = useCallback(async () => {
    if (bypassBusy || !mitmStatus?.running) return;
    const currentlyBypass =
      mitmStatus?.mode === "bypass" || Boolean(mitmStatus?.bypass);
    const nextMode = currentlyBypass ? "intercept" : "bypass";
    setBypassBusy(true);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-mode", mode: nextMode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      invalidateCache(MITM_CACHE_KEY);
      setMitmStatus((prev) => ({
        ...prev,
        mode: nextMode,
        bypass: nextMode === "bypass",
      }));
      const msg =
        nextMode === "bypass"
          ? "Đã chuyển sang Hot-Bypass 0ms (Đi thẳng Google CloudCode)"
          : "Đã khôi phục định tuyến thông minh qua 9Router";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể chuyển chế độ cầu nối";
      safePlaySound("alert");
      notify.error(msg);
    } finally {
      setBypassBusy(false);
    }
  }, [bypassBusy, mitmStatus, notify]);

  const handleToggleHeadroomSidecar = useCallback(async () => {
    if (headroomBusy) return;
    const nextRun = !headroomStatus?.running;
    setHeadroomBusy(true);
    try {
      const endpoint = nextRun ? "/api/headroom/start" : "/api/headroom/stop";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headroomEnabled: nextRun }),
      }).catch(() => {});

      invalidateCache(HEADROOM_CACHE_KEY);
      invalidateCache(SETTINGS_CACHE_KEY);
      const freshStatus = await fetchJson(HEADROOM_CACHE_KEY).catch(() => null);
      setHeadroomStatus(freshStatus || ((prev) => ({ ...prev, running: nextRun })));
      setSavers((prev) => ({ ...prev, headroomEnabled: nextRun }));
      const msg = nextRun
        ? "Sidecar Headroom :8787 đã khởi động"
        : "Sidecar Headroom :8787 đã dừng";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể điều khiển Headroom :8787";
      safePlaySound("alert");
      notify.error(msg);
      setActionBanner({
        tone: "error",
        text: msg,
        href: "/dashboard/token-saver",
        hrefLabel: "Cấu hình Headroom",
      });
    } finally {
      setHeadroomBusy(false);
    }
  }, [headroomBusy, headroomStatus, notify]);

  const handleToggleSaver = useCallback(
    async (key, label) => {
      if (savingSettingKey) return;
      const prevVal = savers[key];
      const nextVal = !prevVal;
      setSavers((prev) => ({ ...prev, [key]: nextVal }));
      setSavingSettingKey(key);

      try {
        const res = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [key]: nextVal }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        invalidateCache(SETTINGS_CACHE_KEY);
        if (key === "headroomEnabled" && nextVal && headroomStatus?.installed && !headroomStatus?.running) {
          fetch("/api/headroom/start", { method: "POST" })
            .then(() => fetchJson(HEADROOM_CACHE_KEY))
            .then((fresh) => {
              if (fresh) setHeadroomStatus(fresh);
            })
            .catch(() => {});
        }
        setActionBanner({
          tone: "success",
          text: `${label}: ${nextVal ? "Đã bật" : "Đã tắt"}`,
        });
      } catch (err) {
        setSavers((prev) => ({ ...prev, [key]: prevVal }));
        safePlaySound("alert");
        notify.error(`Lỗi cập nhật ${label}: ${err?.message || "Lỗi mạng"}`);
      } finally {
        setSavingSettingKey(null);
      }
    },
    [headroomStatus, notify, savers, savingSettingKey]
  );

  const handleWarmupAll = useCallback(async () => {
    if (warmingUpAll) return;
    safePlaySound("click");
    setWarmingUpAll(true);
    setActionBanner({ tone: "info", text: "Đang làm nóng toàn bộ hạm đội Antigravity..." });

    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Làm nóng thất bại (${res.status})`);
      }
      const results = Array.isArray(data.results) ? data.results : [];
      const okCount = results.filter((r) => r.ok).length;
      const lockedCount = results.filter((r) => r.locked403).length;
      const msg =
        data.message ||
        (results.length > 0
          ? `Warmup hoàn tất: ${okCount}/${results.length} tài khoản phản hồi tốt${lockedCount > 0 ? ` · ${lockedCount} bị khóa 403` : ""}`
          : "Đã hoàn tất làm nóng hạm đội");
      safePlaySound("confirm");
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
      invalidateCache(PROVIDERS_CACHE_KEY);
      await loadAllTelemetry({ force: true });
    } catch (err) {
      const msg = err?.message || "Làm nóng thất bại";
      safePlaySound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setWarmingUpAll(false);
    }
  }, [loadAllTelemetry, notify, warmingUpAll]);

  const handleRefreshAll = useCallback(async () => {
    if (refreshingAll) return;
    safePlaySound("click");
    setRefreshingAll(true);
    setActionBanner({ tone: "info", text: "Đang làm mới OAuth Token & Quota toàn hạm đội..." });

    try {
      const res = await fetch("/api/oauth/antigravity/refresh-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Làm mới thất bại (${res.status})`);
      }
      const msg =
        data.message || `Đã làm mới ${data.refreshedCount ?? 0}/${data.total ?? 0} token`;
      safePlaySound("confirm");
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
      invalidateCache(PROVIDERS_CACHE_KEY);
      await loadAllTelemetry({ force: true });
    } catch (err) {
      const msg = err?.message || "Làm mới token thất bại";
      safePlaySound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setRefreshingAll(false);
    }
  }, [loadAllTelemetry, notify, refreshingAll]);

  const handleCheckBridge = useCallback(async () => {
    if (checkingBridge) return;
    safePlaySound("click");
    setCheckingBridge(true);
    try {
      invalidateCache(MITM_CACHE_KEY);
      invalidateCache(HEADROOM_CACHE_KEY);
      const [freshMitm, freshHeadroom] = await Promise.all([
        fetchJson(MITM_CACHE_KEY).catch(() => null),
        fetchJson(HEADROOM_CACHE_KEY).catch(() => null),
      ]);
      if (freshMitm) setMitmStatus(freshMitm);
      if (freshHeadroom) setHeadroomStatus(freshHeadroom);

      const running = Boolean(freshMitm?.running);
      const h2 = freshMitm?.h2 !== false;
      const ca = Boolean(freshMitm?.certTrusted);
      const guardian = Boolean(freshMitm?.guardianAlive);
      const summary = running
        ? `Cầu nối :443 ổn định (${h2 ? "HTTP/2" : "TLS"} · ${ca ? "CA Tin cậy" : "Chưa tin cậy CA"} · ${guardian ? "Guardian 3s OK" : "Fail-Safe sẵn sàng"})`
        : "Cầu nối MITM :443 đang dừng — Gateway :20128 hoạt động trực tiếp";
      safePlaySound("confirm");
      notify.success(summary);
      setActionBanner({
        tone: running ? "success" : "info",
        text: summary,
        href: "/dashboard/mitm",
        hrefLabel: "Chi tiết →",
      });
    } catch (err) {
      const msg = err?.message || "Không thể kiểm tra cầu nối";
      safePlaySound("alert");
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setCheckingBridge(false);
    }
  }, [checkingBridge, notify]);

  const handleWarmupSingle = useCallback(
    async (connId, label) => {
      if (rowWarmupIds[connId]) return;
      safePlaySound("click");
      setRowWarmupIds((prev) => ({ ...prev, [connId]: true }));
      try {
        const res = await fetch("/api/oauth/antigravity/warmup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ connectionId: connId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          throw new Error(data?.result?.error || data.error || `HTTP ${res.status}`);
        }
        safePlaySound("confirm");
        notify.success(`Warmup thành công: ${label}`);
        invalidateCache(PROVIDERS_CACHE_KEY);
        await loadAllTelemetry({ force: true });
      } catch (err) {
        safePlaySound("alert");
        notify.error(`Warmup lỗi (${label}): ${err?.message || "Thất bại"}`);
      } finally {
        setRowWarmupIds((prev) => {
          const next = { ...prev };
          delete next[connId];
          return next;
        });
      }
    },
    [loadAllTelemetry, notify, rowWarmupIds]
  );

  const handleRefreshSingle = useCallback(
    async (connId, label) => {
      if (rowRefreshIds[connId]) return;
      safePlaySound("click");
      setRowRefreshIds((prev) => ({ ...prev, [connId]: true }));
      try {
        const res = await fetch(`/api/usage/${connId}?force=1`);
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        const entry = {
          quotas: parseQuotaData("antigravity", data),
          plan: data.plan || null,
          message: data.message || null,
          raw: data,
        };
        setQuotaData((prev) => ({ ...prev, [connId]: entry }));
        setQuotaCache(connId, entry);
        safePlaySound("confirm");
        notify.success(`Đã cập nhật quota: ${label}`);
      } catch (err) {
        safePlaySound("alert");
        notify.error(`Không thể đồng bộ (${label}): ${err?.message || "Lỗi"}`);
      } finally {
        setRowRefreshIds((prev) => {
          const next = { ...prev };
          delete next[connId];
          return next;
        });
      }
    },
    [notify, rowRefreshIds]
  );

  const handleInstallSmartPack = useCallback(async () => {
    if (installingSmartPack) return;
    safePlaySound("click");
    setInstallingSmartPack(true);
    setActionBanner({
      tone: "info",
      text: "Đang cài trọn gói Plugin Antigravity thông minh...",
    });
    try {
      const res = await fetch("/api/antigravity/plugins/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "install-smart-pack",
          autoResolveConflicts: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `Cài đặt thất bại (${res.status})`);
      }
      if (data.status && typeof data.status === "object") {
        setPluginSummary({
          loading: false,
          plugins: Array.isArray(data.status.plugins) ? data.status.plugins : [],
          smartPackIds: Array.isArray(data.status.smartPackIds) ? data.status.smartPackIds : [],
          smartPackNote: data.status.smartPackNote || "",
          installing: Boolean(data.status.installing),
        });
      }
      safePlaySound("confirm");
      const msg = "Đã cài đặt xong gói Plugin Antigravity thông minh";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể cài gói Plugin Antigravity";
      safePlaySound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setInstallingSmartPack(false);
    }
  }, [installingSmartPack, notify]);

  const stageRows = useMemo(() => {
    const layers = tokenSaverStats?.layers || {};
    const fmtLayerSaved = (layerKey, fallbackActive) => {
      const saved = Number(layers?.[layerKey]?.tokensSaved || 0);
      if (saved > 0) return `${fmtCompact(saved)} tok`;
      return fallbackActive;
    };

    return [
      {
        key: "rtkEnabled",
        code: "01 RTK",
        name: "Bộ lọc CLI & Log",
        subtitle: "Thu gọn git diff, test trace và log terminal nhiễu",
        icon: "filter_alt",
        badgeText: savers.rtkEnabled ? fmtLayerSaved("rtk", "Đang bật") : "Tắt",
      },
      {
        key: "toonEnabled",
        code: "02 TOON",
        name: "Bảng hóa JSON đồng nhất",
        subtitle: "Chuyển mảng JSON lặp khóa sang khung bảng cô đọng",
        icon: "table_chart",
        badgeText: savers.toonEnabled ? fmtLayerSaved("toon", "Đang bật") : "Tắt",
      },
      {
        key: "toolDedupEnabled",
        code: "03 Tool Dedup",
        name: "Khử lặp SHA-256",
        subtitle: `Chế độ ${savers.toolDedupMode === "recency" ? "Recency" : "Cache-Safe"} bảo toàn bộ đệm`,
        icon: "content_copy",
        badgeText: savers.toolDedupEnabled ? fmtLayerSaved("dedup", "Cache-Safe") : "Tắt",
      },
      {
        key: "headroomEnabled",
        code: "04 Headroom :8787",
        name: "Sidecar nén ngữ nghĩa",
        subtitle: headroomStatus?.running
          ? "Proxy cổng :8787 đang hoạt động trực tuyến"
          : headroomStatus?.installed
            ? "Đã cài đặt · Bật để kích hoạt cổng :8787"
            : "Sidecar tùy chọn cho phiên ngữ cảnh dài",
        icon: "neurology",
        badgeText: headroomStatus?.running
          ? ":8787 Online"
          : savers.headroomEnabled
            ? "Chờ :8787"
            : ":8787 Offline",
        warn: savers.headroomEnabled && !headroomStatus?.running,
      },
      {
        key: "cavemanEnabled",
        code: "05 Output Caveman",
        name: "Cô đọng phản hồi đầu ra",
        subtitle: `Giảm văn phong rườm rà · Mức ${String(savers.cavemanLevel || "full").toUpperCase()}`,
        icon: "short_text",
        badgeText: savers.cavemanEnabled
          ? String(savers.cavemanLevel || "full").toUpperCase()
          : "Tắt",
      },
      {
        key: "ponytailEnabled",
        code: "06 Senior Code",
        name: "Tối giản vòng lặp code",
        subtitle: `Ngăn giải thích thừa khi sửa đa file · Mức ${String(savers.ponytailLevel || "full").toUpperCase()}`,
        icon: "code_blocks",
        badgeText: savers.ponytailEnabled
          ? String(savers.ponytailLevel || "full").toUpperCase()
          : "Tắt",
      },
    ];
  }, [headroomStatus, savers, tokenSaverStats]);

  const fleetRows = useMemo(() => {
    const matchClient = (conn, targetId, targetEmail) => {
      if (targetId) return targetId === conn.id;
      if (!targetEmail) return false;
      const email = String(conn.email || conn.name || "").toLowerCase().trim();
      return Boolean(email && email === String(targetEmail).toLowerCase().trim());
    };

    return agConnections.map((conn) => {
      const entry = quotaData[conn.id] || null;
      const err = quotaErrors[conn.id] || null;
      const blocked = isConnectionValidationBlocked(conn);
      const health = blocked ? "blocked" : getConnectionHealthStatus(conn, entry, err);
      const tierKey = getAntigravityEffectiveTier(conn, entry);
      const tierLabel = getTierBadgeLabel(tierKey);
      const windows = extractFuelCellWindows(entry);
      const avgPct = getConnectionAverageRemaining(entry);

      const activeIdeBadges = [];
      if (matchClient(conn, activeClients?.classicConnectionId, activeClients?.classicEmail)) {
        activeIdeBadges.push("2.0");
      }
      if (matchClient(conn, activeClients?.ideConnectionId, activeClients?.ideEmail)) {
        activeIdeBadges.push("IDE");
      }
      if (matchClient(conn, activeClients?.agyConnectionId, activeClients?.agyEmail)) {
        activeIdeBadges.push("CLI");
      }

      return {
        id: conn.id,
        label: conn.email || conn.displayName || conn.name || conn.id.slice(0, 10),
        isActive: conn.isActive !== false,
        pct: avgPct,
        sessionPct: windows.session ? windows.session.percentage : avgPct,
        sessionReset: formatResetCountdown(windows.session?.resetAt, nowMs),
        weeklyPct: windows.weekly ? windows.weekly.percentage : avgPct,
        weeklyReset: formatResetCountdown(windows.weekly?.resetAt, nowMs),
        health,
        tierKey,
        tierLabel,
        activeIdeBadges,
        loading: Boolean(quotaLoadingIds[conn.id]),
        validationUrl: blocked ? getConnectionValidationUrl(conn) : null,
      };
    });
  }, [activeClients, agConnections, nowMs, quotaData, quotaErrors, quotaLoadingIds]);

  const filteredFleetRows = useMemo(() => {
    if (rosterFilter === "healthy") {
      return fleetRows.filter((r) => r.isActive && r.health === "healthy");
    }
    if (rosterFilter === "attention") {
      return fleetRows.filter(
        (r) =>
          r.isActive &&
          (r.health === "low" ||
            r.health === "exhausted" ||
            r.health === "blocked" ||
            r.health === "error")
      );
    }
    return fleetRows;
  }, [fleetRows, rosterFilter]);

  const installedPluginsCount = pluginSummary.plugins.filter((p) => p.installed).length;
  const totalPluginsCount = pluginSummary.plugins.length;
  const smartPackDisplayIds =
    pluginSummary.smartPackIds.length > 0 ? pluginSummary.smartPackIds : ["agy-dart", "codegraph"];
  const missingSmartCount = pluginSummary.smartPackIds.filter(
    (id) => !pluginSummary.plugins.some((p) => p.id === id && p.installed)
  ).length;

  const mitmRunning = Boolean(mitmStatus?.running);
  const isBypass = mitmRunning && (mitmStatus?.mode === "bypass" || Boolean(mitmStatus?.bypass));
  const dnsArmed = Boolean(mitmStatus?.dnsStatus?.antigravity);
  const h2Enabled = mitmStatus?.h2 !== false;
  const guardianAlive = Boolean(mitmStatus?.guardianAlive);
  const certTrusted = Boolean(mitmStatus?.certTrusted);
  const armedCount = telemetrySummary.armedSaversCount;
  const poolTotal = telemetrySummary.totalCount;
  const gatewayUrl = formatGatewayUrl(mitmStatus?.mitmRouterBaseUrl);
  const pulse = !motionPaused;

  const liveStatusPill = !mitmRunning
    ? {
        text: "• Chờ kích hoạt",
        cls: "border-white/[0.12] bg-white/[0.05] text-slate-300",
      }
    : isBypass
      ? {
          text: "• Hot-Bypass 0ms",
          cls: "border-sky-300/35 bg-sky-400/14 text-sky-200",
        }
      : {
          text: "• Đang định tuyến",
          cls: dnsArmed
            ? "border-emerald-300/35 bg-emerald-400/14 text-emerald-200"
            : "border-sky-300/30 bg-sky-400/12 text-sky-200",
        };

  const healthBarTotal = Math.max(1, poolTotal);
  const healthyWidthPct = Math.round((telemetrySummary.healthyCount / healthBarTotal) * 100);
  const lowWidthPct = Math.round((telemetrySummary.lowCount / healthBarTotal) * 100);
  const exhaustedWidthPct = Math.round((telemetrySummary.exhaustedCount / healthBarTotal) * 100);
  const disabledWidthPct = Math.max(
    0,
    100 - healthyWidthPct - lowWidthPct - exhaustedWidthPct
  );

  return (
    <div className="flex flex-col gap-3.5 pb-4 text-slate-100 min-w-0">
      {/* BAND 1: COMMAND HEADER + 4 LUMINOUS SAPPHIRE KPI WELLS */}
      <section className={cn(PRIMARY_CARD_CLASS, "p-3.5 sm:p-4")}>
        <PrismaticSheen />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-8 h-40 w-72 rounded-full bg-sky-400/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-8 h-36 w-64 rounded-full bg-indigo-500/12 blur-3xl"
        />

        {/* Compact Executive Header Row */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/14 text-sky-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.24)]">
              <span className="material-symbols-outlined text-[18px]">radar</span>
            </span>
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-50 whitespace-nowrap">
              Trung tâm Điều phối 9Router
            </h1>

            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
                liveStatusPill.cls
              )}
            >
              {liveStatusPill.text}
            </span>

            {/* 1-Click Gateway Endpoint Copy Chip */}
            <button
              type="button"
              data-cursor-target
              onClick={() => {
                safePlaySound("click");
                copy(gatewayUrl, "cockpit-gateway");
              }}
              title="Nhấp để sao chép Endpoint OpenAI-compatible"
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-[rgba(14,24,54,0.78)] px-2.5 py-0.5 font-mono text-[11px] text-sky-100 hover:border-sky-300/50 transition-colors cursor-pointer max-w-full"
            >
              <span className="truncate">{gatewayUrl}</span>
              <span className="material-symbols-outlined text-[13px] text-sky-300 shrink-0">
                {copied === "cockpit-gateway" ? "check" : "content_copy"}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-[11px]">
              <Link
                href="/dashboard/mitm"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="rounded-lg border border-white/[0.09] bg-[rgba(16,26,56,0.65)] px-2.5 py-1 text-slate-200 hover:border-sky-300/35 hover:text-sky-100 transition-colors whitespace-nowrap"
              >
                MITM :443
              </Link>
              <Link
                href="/dashboard/combos"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="rounded-lg border border-white/[0.09] bg-[rgba(16,26,56,0.65)] px-2.5 py-1 text-slate-200 hover:border-sky-300/35 hover:text-sky-100 transition-colors whitespace-nowrap"
              >
                Combos
              </Link>
              <Link
                href="/dashboard/console-log"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="rounded-lg border border-white/[0.09] bg-[rgba(16,26,56,0.65)] px-2.5 py-1 text-slate-200 hover:border-sky-300/35 hover:text-sky-100 transition-colors whitespace-nowrap"
              >
                Nhật ký SSE
              </Link>
            </div>

            {machineId ? (
              <span className="hidden sm:inline-flex rounded-full border border-white/[0.09] bg-[rgba(16,26,56,0.65)] px-2.5 py-1 font-mono text-[10.5px] text-slate-300 hud-telemetry-num whitespace-nowrap">
                MÁY {machineId.slice(0, 8).toUpperCase()}
              </span>
            ) : null}

            <button
              type="button"
              data-cursor-target
              onClick={() => {
                safePlaySound("click");
                loadAllTelemetry({ force: true });
              }}
              disabled={providersLoading}
              className="inline-flex items-center gap-1 rounded-full border border-sky-300/25 bg-sky-400/10 px-2.5 py-1 text-xs font-medium text-sky-100 hover:border-sky-300/45 hover:bg-sky-400/18 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <span
                className={cn(
                  "material-symbols-outlined text-[14px]",
                  providersLoading && "animate-spin"
                )}
              >
                refresh
              </span>
              <span>Đồng bộ</span>
            </button>
          </div>
        </div>

        {/* 4 Compact Luminous Sapphire KPI Tiles */}
        <div className="relative z-10 mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* KPI 1: Hạm đội Antigravity */}
          <div className={cn(NESTED_WELL_CLASS, "rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0")}>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-300/90 truncate">
                Hạm đội Antigravity
              </span>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-emerald-300/25 bg-emerald-400/12 text-emerald-200">
                <span className="material-symbols-outlined text-[14px]">verified_user</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1 font-mono text-base sm:text-xl font-bold text-slate-50 tabular-nums hud-telemetry-num whitespace-nowrap">
              <NumberTicker value={telemetrySummary.healthyCount} className="text-emerald-200" />
              <span className="text-xs font-medium text-slate-400">/ {poolTotal}</span>
              {telemetrySummary.avgQuotaPct !== null ? (
                <span className="ml-auto rounded-full border border-emerald-300/25 bg-emerald-400/10 px-1.5 py-[1px] text-[10px] font-semibold text-emerald-200">
                  TB {telemetrySummary.avgQuotaPct}%
                </span>
              ) : null}
            </div>
            <p className="text-[10.5px] text-slate-400 truncate">
              {telemetrySummary.tierSummaryText}
            </p>
          </div>

          {/* KPI 2: Cầu nối MITM :443 */}
          <div className={cn(NESTED_WELL_CLASS, "rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0")}>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-300/90 truncate">
                Cầu nối MITM :443
              </span>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-sky-300/25 bg-sky-400/12 text-sky-200">
                <span className="material-symbols-outlined text-[14px]">hub</span>
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1.5 font-mono text-base sm:text-lg font-bold text-sky-100 tabular-nums whitespace-nowrap min-w-0">
              <span className="truncate">
                {!mitmRunning
                  ? "Chờ :443"
                  : isBypass
                    ? "Bypass 0ms"
                    : h2Enabled
                      ? "HTTP/2 Live"
                      : "TLS Live"}
              </span>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-[1px] text-[10px] font-semibold shrink-0",
                  certTrusted
                    ? "border-sky-300/25 bg-sky-400/10 text-sky-200"
                    : "border-amber-300/25 bg-amber-400/10 text-amber-200"
                )}
              >
                {certTrusted ? "CA OK" : "CA ?"}
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 truncate">
              {guardianAlive ? "Guardian 3s bảo vệ · " : "Fail-Safe tự động · "}
              {dnsArmed ? "Đã chặn DNS IDE" : "Passthrough DNS"}
            </p>
          </div>

          {/* KPI 3: Tiết kiệm Token */}
          <div className={cn(NESTED_WELL_CLASS, "rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0")}>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-300/90 truncate">
                Tiết kiệm Token
              </span>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-indigo-300/25 bg-indigo-400/12 text-indigo-200">
                <span className="material-symbols-outlined text-[14px]">compress</span>
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1.5 font-mono text-base sm:text-xl font-bold text-indigo-200 tabular-nums hud-telemetry-num whitespace-nowrap min-w-0">
              <span className="truncate">
                {savedTokensTotal > 0 ? fmtCompact(savedTokensTotal) : `${armedCount}/6`}
              </span>
              <span className="rounded-full border border-indigo-300/25 bg-indigo-400/10 px-1.5 py-[1px] text-[10px] font-semibold text-indigo-200 shrink-0">
                {armedCount}/6 tầng
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 truncate">
              Headroom :8787{" "}
              {headroomStatus?.running
                ? "đang chạy"
                : headroomStatus?.installed
                  ? "sẵn sàng"
                  : "nén trực tiếp"}
            </p>
          </div>

          {/* KPI 4: Kết hợp Model & Provider */}
          <div className={cn(NESTED_WELL_CLASS, "rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0")}>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-300/90 truncate">
                Kết hợp Model &amp; Provider
              </span>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-violet-300/25 bg-violet-400/12 text-violet-200">
                <span className="material-symbols-outlined text-[14px]">account_tree</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono text-base sm:text-xl font-bold text-slate-50 tabular-nums hud-telemetry-num whitespace-nowrap min-w-0">
              <NumberTicker
                value={telemetrySummary.activeCombosCount}
                className="text-sky-200"
              />
              <span className="text-[11px] sm:text-xs font-medium text-slate-400">Combo</span>
              <span className="text-slate-600">·</span>
              <NumberTicker
                value={telemetrySummary.connectedProviderTypesCount}
                className="text-indigo-200"
              />
              <span className="text-[11px] sm:text-xs font-medium text-slate-400">Provider</span>
            </div>
            <p className="text-[10.5px] text-slate-400 truncate">
              {telemetrySummary.activeProviderConnectionsCount} kết nối đang hoạt động
            </p>
          </div>
        </div>
      </section>

      {/* BAND 2: LUMINOUS 4-STATION OPTICAL COMMAND CIRCUIT */}
      <AntigravityFlowBeam
        mitmStatus={mitmStatus}
        mitmLoading={mitmLoading}
        dnsBusy={dnsBusy}
        dnsError={dnsError}
        onToggleDns={handleToggleDns}
        mitmBusy={mitmBusy}
        onToggleMitm={handleToggleMitm}
        bypassBusy={bypassBusy}
        onToggleBypass={handleToggleBypass}
        headroomStatus={headroomStatus}
        headroomBusy={headroomBusy}
        onToggleHeadroom={handleToggleHeadroomSidecar}
        armedSaversCount={armedCount}
        savedTokensTotal={savedTokensTotal}
        agAccountsCount={poolTotal}
        activeAgCount={telemetrySummary.activeCount}
        avgQuotaPct={telemetrySummary.avgQuotaPct}
        healthyCount={telemetrySummary.healthyCount}
        exhaustedCount={telemetrySummary.exhaustedCount}
        tokenSaversCount={armedCount}
        combosCount={telemetrySummary.activeCombosCount}
        connectedProvidersCount={telemetrySummary.connectedProviderTypesCount}
      />

      {/* BAND 3: BALANCED 2-COLUMN EXECUTIVE DECK */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start min-w-0">
        {/* LEFT COLUMN (5 cols): Slim 6-Stage Compression Switchboard + Hot Operations Dock */}
        <section className={cn(PRIMARY_CARD_CLASS, "xl:col-span-5 p-3.5 sm:p-4 flex flex-col gap-3 min-w-0")}>
          <PrismaticSheen />

          {/* Switchboard Header */}
          <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-indigo-300/30 bg-indigo-400/14 text-indigo-200">
                <span className="material-symbols-outlined text-[16px]">tune</span>
              </span>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                  Bàn chuyển mạch Nén 6 Tầng
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="rounded-full border border-sky-300/25 bg-sky-400/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-sky-200 tabular-nums whitespace-nowrap">
                {armedCount}/6 bật
              </span>
              <Link
                href="/dashboard/token-saver"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="text-xs font-medium text-sky-200/90 hover:text-sky-100 hover:underline whitespace-nowrap"
              >
                Tinh chỉnh →
              </Link>
            </div>
          </div>

          {/* 6-Row Thematic Compression Switchboard */}
          <div className="relative z-10 flex flex-col gap-1.5">
            {stageRows.map((stage) => (
              <CompressionStageRow
                key={stage.key}
                settingKey={stage.key}
                code={stage.code}
                name={stage.name}
                subtitle={stage.subtitle}
                icon={stage.icon}
                badgeText={stage.badgeText}
                warn={stage.warn}
                checked={Boolean(savers[stage.key])}
                busy={savingSettingKey === stage.key}
                onToggle={handleToggleSaver}
              />
            ))}
          </div>

          {/* Hot Operations & Antigravity Smart Plugin Pack Dock */}
          <div className="relative z-10 flex flex-col gap-2.5 pt-2.5 border-t border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                Thao tác Nóng &amp; Gói Plugin Antigravity
              </span>
              {streamTelemetry.avgLatencyMs !== null ? (
                <span className="font-mono text-[10.5px] text-slate-400 tabular-nums">
                  TB {streamTelemetry.avgLatencyMs}ms · {streamTelemetry.count} req
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <SapphireButton
                tone="primary"
                icon="local_fire_department"
                onClick={handleWarmupAll}
                busy={warmingUpAll}
                disabled={refreshingAll || agConnections.length === 0}
              >
                Warmup tất cả
              </SapphireButton>
              <SapphireButton
                icon="key"
                onClick={handleRefreshAll}
                busy={refreshingAll}
                disabled={warmingUpAll || agConnections.length === 0}
              >
                Làm mới Token
              </SapphireButton>
              <SapphireButton
                icon="network_check"
                onClick={handleCheckBridge}
                busy={checkingBridge}
              >
                Kiểm tra cầu nối
              </SapphireButton>
            </div>

            {actionBanner ? (
              <div
                className={cn(
                  NESTED_WELL_CLASS,
                  "flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs",
                  actionBanner.tone === "success" && "border-emerald-300/35 text-emerald-200",
                  actionBanner.tone === "error" && "border-rose-300/35 text-rose-200",
                  actionBanner.tone === "info" && "border-sky-300/30 text-sky-200"
                )}
              >
                <span className="truncate" title={actionBanner.text}>
                  {actionBanner.text}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {actionBanner.href ? (
                    <Link
                      href={actionBanner.href}
                      data-cursor-target
                      className="font-semibold underline whitespace-nowrap"
                    >
                      {actionBanner.hrefLabel || "Mở"}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setActionBanner(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label="Đóng thông báo"
                  >
                    ✕
                  </button>
                </span>
              </div>
            ) : null}

            {/* Compact 1-Row Antigravity Smart Plugin Pack */}
            <div
              className={cn(
                NESTED_WELL_CLASS,
                "rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="material-symbols-outlined text-[15px] text-sky-300 shrink-0">
                  extension
                </span>
                <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
                  Gói Plugin Antigravity
                </span>
                <span className="rounded-full border border-white/[0.10] bg-white/[0.04] px-2 py-[1px] font-mono text-[10px] text-slate-300 tabular-nums whitespace-nowrap">
                  {pluginSummary.loading
                    ? "Đang quét…"
                    : `${installedPluginsCount}/${totalPluginsCount || 6}`}
                </span>
                {smartPackDisplayIds.slice(0, 2).map((id) => {
                  const isInst = pluginSummary.plugins.some((p) => p.id === id && p.installed);
                  return (
                    <span
                      key={id}
                      className={cn(
                        "hidden sm:inline-flex items-center gap-1 rounded-full border px-1.5 py-[1px] font-mono text-[9.5px] whitespace-nowrap",
                        isInst
                          ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200"
                          : "border-amber-300/30 bg-amber-400/10 text-amber-200"
                      )}
                    >
                      {id}
                    </span>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <SapphireButton
                  tone={missingSmartCount > 0 ? "emerald" : "default"}
                  icon={missingSmartCount > 0 ? "download" : "check_circle"}
                  onClick={handleInstallSmartPack}
                  busy={installingSmartPack || pluginSummary.installing}
                  className="px-2.5 py-1.5 text-[11px]"
                >
                  Cài gói thông minh
                </SapphireButton>
                <Link
                  href="/dashboard/token-saver#antigravity-plugins"
                  data-cursor-target
                  onClick={() => safePlaySound("click")}
                  title="Quản lý chi tiết Plugin Antigravity"
                  className="inline-flex size-7 items-center justify-center rounded-lg border border-white/[0.10] bg-[rgba(18,28,62,0.72)] text-slate-300 hover:border-sky-300/35 hover:text-sky-100 transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (7 cols): Fleet Health Radar & Priority Account Roster */}
        <section className={cn(PRIMARY_CARD_CLASS, "xl:col-span-7 p-3.5 sm:p-4 flex flex-col gap-3 min-w-0")}>
          <PrismaticSheen />

          {/* Roster Header */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-emerald-300/30 bg-emerald-400/14 text-emerald-200">
                <span className="material-symbols-outlined text-[16px]">group</span>
              </span>
              <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-slate-100 whitespace-nowrap">
                  Radar Sức khỏe &amp; Danh bạ Hạm đội
                </h2>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                  {telemetrySummary.activeCount}/{poolTotal} bật
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-cursor-target
                onClick={() => {
                  safePlaySound("click");
                  setShowOAuthModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-sky-300/35 bg-sky-400/16 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:border-sky-300/55 hover:bg-sky-400/24 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[14px]">add</span>
                <span>Kết nối OAuth</span>
              </button>

              <Link
                href="/dashboard/providers/antigravity"
                data-cursor-target
                onClick={() => safePlaySound("click")}
                className="text-xs font-medium text-sky-200/90 hover:text-sky-100 hover:underline whitespace-nowrap"
              >
                Quản lý Hạm đội →
              </Link>
            </div>
          </div>

          {/* Proportional Fleet Health Bar + OrbitalQuotaRing */}
          <div
            className={cn(
              NESTED_WELL_CLASS,
              "relative z-10 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 min-w-0"
            )}
          >
            <OrbitalQuotaRing
              percentage={telemetrySummary.avgQuotaPct}
              size={52}
              strokeWidth={4.5}
              isLoading={providersLoading}
            />

            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-emerald-200">
                    <StatusDot tone="emerald" pulse={pulse} />
                    <span>{telemetrySummary.healthyCount} sẵn sàng</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-200">
                    <StatusDot tone="amber" />
                    <span>{telemetrySummary.lowCount} thấp</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-200">
                    <StatusDot tone="rose" />
                    <span>{telemetrySummary.exhaustedCount} cạn / 403</span>
                  </span>
                </div>

                {/* 0ms Non-blocking Roster Filter Pills */}
                <div className="inline-flex items-center rounded-lg border border-white/[0.09] bg-[rgba(12,20,44,0.75)] p-0.5 text-[10.5px]">
                  {[
                    { id: "all", label: `Tất cả (${fleetRows.length})` },
                    { id: "healthy", label: "Sẵn sàng" },
                    { id: "attention", label: "Cần chú ý" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        safePlaySound("click");
                        startTransition(() => {
                          setRosterFilter(tab.id);
                        });
                      }}
                      className={cn(
                        "rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap",
                        rosterFilter === tab.id
                          ? "bg-sky-400/20 text-sky-100 border border-sky-300/30"
                          : "text-slate-400 hover:text-slate-200"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Translucent Sapphire Hardware Segmented Health Track */}
              <div
                className="flex h-2 w-full overflow-hidden rounded-full border border-white/[0.08] bg-[rgba(16,26,56,0.82)] p-[1px]"
                role="progressbar"
                aria-label="Phân bổ sức khỏe hạm đội Antigravity"
              >
                {poolTotal > 0 ? (
                  <>
                    {healthyWidthPct > 0 ? (
                      <div
                        style={{ width: `${healthyWidthPct}%` }}
                        className="h-full rounded-l-full bg-emerald-300/85 transition-all duration-300"
                      />
                    ) : null}
                    {lowWidthPct > 0 ? (
                      <div
                        style={{ width: `${lowWidthPct}%` }}
                        className="h-full bg-amber-300/85 transition-all duration-300"
                      />
                    ) : null}
                    {exhaustedWidthPct > 0 ? (
                      <div
                        style={{ width: `${exhaustedWidthPct}%` }}
                        className="h-full bg-rose-300/85 transition-all duration-300"
                      />
                    ) : null}
                    {disabledWidthPct > 0 ? (
                      <div
                        style={{ width: `${disabledWidthPct}%` }}
                        className="h-full rounded-r-full bg-sky-300/15 transition-all duration-300"
                      />
                    ) : null}
                  </>
                ) : (
                  <div className="h-full w-full rounded-full bg-sky-300/15" />
                )}
              </div>
            </div>
          </div>

          {/* 120fps Touchpad-Optimized Sapphire Account Roster */}
          <div className="relative z-10 max-h-[390px] overflow-y-auto overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch] pr-1 space-y-2 custom-scrollbar transform-gpu">
            {providersLoading && fleetRows.length === 0 ? (
              <div className={cn(NESTED_WELL_CLASS, "rounded-xl p-6 text-center text-xs text-slate-300")}>
                Đang đồng bộ danh bạ tài khoản Antigravity...
              </div>
            ) : filteredFleetRows.length === 0 ? (
              <div
                className={cn(
                  NESTED_WELL_CLASS,
                  "rounded-xl p-6 text-center flex flex-col items-center justify-center gap-2.5"
                )}
              >
                <span className="flex size-10 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/12 text-sky-200">
                  <span className="material-symbols-outlined text-[20px]">
                    {fleetRows.length === 0 ? "cloud_off" : "filter_list_off"}
                  </span>
                </span>
                <div>
                  <h3 className="text-xs font-bold text-slate-100">
                    {fleetRows.length === 0
                      ? "Chưa kết nối tài khoản Antigravity"
                      : "Không có tài khoản khớp bộ lọc"}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400 max-w-[280px]">
                    {fleetRows.length === 0
                      ? "Kết nối OAuth để kích hoạt xoay tải tự động và theo dõi Fuel-Cell 5h & Tuần."
                      : "Thử chuyển bộ lọc về Tất cả để xem toàn bộ danh bạ hạm đội."}
                  </p>
                </div>
                {fleetRows.length === 0 ? (
                  <SapphireButton
                    tone="primary"
                    icon="add_circle"
                    onClick={() => setShowOAuthModal(true)}
                  >
                    + Kết nối OAuth ngay
                  </SapphireButton>
                ) : null}
              </div>
            ) : (
              filteredFleetRows.map((row) => (
                <FleetRosterRow
                  key={row.id}
                  row={row}
                  pulse={pulse}
                  warmingUp={Boolean(rowWarmupIds[row.id])}
                  refreshing={Boolean(rowRefreshIds[row.id])}
                  onWarmup={handleWarmupSingle}
                  onRefresh={handleRefreshSingle}
                />
              ))
            )}
          </div>
        </section>
      </div>

      {/* Inline OAuth Connection Modal */}
      <OAuthModal
        isOpen={showOAuthModal}
        provider="antigravity"
        providerInfo={{ name: "Antigravity", color: "#38BDF8" }}
        onSuccess={() => {
          setShowOAuthModal(false);
          invalidateCache(PROVIDERS_CACHE_KEY);
          loadAllTelemetry({ force: true });
        }}
        onClose={() => setShowOAuthModal(false)}
      />
    </div>
  );
}
