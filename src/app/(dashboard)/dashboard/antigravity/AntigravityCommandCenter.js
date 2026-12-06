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
import {
  V25ArcGauge,
  V25DialGauge,
  V25Envelope3D,
  V25IosSwitch,
  V25Sparkline,
  V25TooltipIcon,
} from "@/shared/components/v25/V25Widgets";
import { SoftToggle } from "./AntigravityFlowBeam";

const PROVIDERS_CACHE_KEY = "/api/providers";
const COMBOS_CACHE_KEY = "/api/combos";
const MITM_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const SETTINGS_CACHE_KEY = "/api/settings";
const HEADROOM_CACHE_KEY = "/api/headroom/status";
const TOKEN_SAVER_STATS_KEY = "/api/token-saver/stats?period=7d&limit=10";

const PRIMARY_CARD_CLASS =
  "glass-surface relative overflow-hidden rounded-2xl";

const NESTED_WELL_CLASS =
  "glass-well";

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
  return null;
}

const LED_TONES = {
  emerald: "bg-violet-400",
  amber: "bg-fuchsia-400",
  rose: "bg-rose-400",
  sky: "bg-blue-400",
  indigo: "bg-violet-400",
  off: "bg-zinc-500",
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
        "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors duration-150 select-none",
        tone === "primary"
          ? "border-violet-300/25 bg-gradient-to-b from-[#7265db] to-[#594ec2] text-white hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
          : tone === "emerald"
            ? "border-violet-300/24 bg-violet-500/[0.14] text-violet-100 hover:bg-violet-500/22"
            : "border-white/[0.09] bg-white/[0.045] text-zinc-200 hover:border-violet-300/25 hover:text-white",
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
 * Empty cells: bg-white/[0.045] border border-white/[0.08] (NEVER flat black).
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
      ? "bg-violet-400/75"
      : clamped >= 20
        ? "bg-indigo-300/70"
        : "bg-rose-400/75";

  const textTone = !hasPct
    ? "text-slate-400"
    : clamped >= 50
      ? "text-violet-200"
      : clamped >= 20
        ? "text-indigo-200"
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
        className="inline-flex items-center gap-[2px] rounded border border-white/[0.08] bg-white/[0.045] px-1 py-0.5"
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
                    : "bg-white/[0.045] border border-white/[0.08]"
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
    edge: "border-l-2 border-l-violet-400/45",
    iconActive: "border-violet-300/22 bg-violet-400/[0.11] text-violet-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-violet-300/22 bg-violet-400/[0.09] text-violet-200",
  },
  toonEnabled: {
    edge: "border-l-2 border-l-blue-400/45",
    iconActive: "border-blue-300/22 bg-blue-400/[0.11] text-blue-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-blue-300/22 bg-blue-400/[0.09] text-blue-200",
  },
  toolDedupEnabled: {
    edge: "border-l-2 border-l-indigo-400/45",
    iconActive: "border-indigo-300/22 bg-indigo-400/[0.11] text-indigo-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-indigo-300/22 bg-indigo-400/[0.09] text-indigo-200",
  },
  headroomEnabled: {
    edge: "border-l-2 border-l-violet-400/45",
    iconActive: "border-violet-300/22 bg-violet-400/[0.11] text-violet-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-violet-300/22 bg-violet-400/[0.09] text-violet-200",
  },
  cavemanEnabled: {
    edge: "border-l-2 border-l-indigo-400/45",
    iconActive: "border-indigo-300/22 bg-indigo-400/[0.11] text-indigo-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-indigo-300/22 bg-indigo-400/[0.09] text-indigo-200",
  },
  ponytailEnabled: {
    edge: "border-l-2 border-l-blue-400/45",
    iconActive: "border-blue-300/22 bg-blue-400/[0.11] text-blue-200",
    iconIdle: "border-white/[0.08] bg-white/[0.04] text-text-subtle",
    pillActive: "border-blue-300/22 bg-blue-400/[0.09] text-blue-200",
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
  return (
    <div
      className={cn(
        "relative flex items-center justify-between gap-1.5 rounded-2xl border px-2.5 py-2 transition-colors duration-150 min-w-0",
        NESTED_WELL_CLASS,
        warn
          ? "border-rose-500/35"
          : checked
            ? "border-white/[0.12]"
            : "opacity-85 hover:opacity-100"
      )}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <span
          className={cn(
            "flex size-6.5 shrink-0 items-center justify-center rounded-lg border transition-colors",
            checked
              ? "border-[#6c93ff]/40 bg-[#6c93ff]/15 text-[#9cb7ff]"
              : "border-white/[0.08] bg-white/[0.04] text-zinc-400"
          )}
        >
          <span className="material-symbols-outlined text-[14px]">{icon}</span>
        </span>
        <div className="min-w-0 flex items-center gap-1" data-i18n-skip="true">
          <span className="text-[11.5px] font-semibold text-text-main truncate">{name}</span>
          <V25TooltipIcon text={subtitle ? `${code}: ${subtitle}` : code} />
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {badgeText ? (
          <span
            className={cn(
              "hidden sm:inline-flex items-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap",
              warn
                ? "border-rose-500/30 bg-rose-500/12 text-rose-300"
                : checked
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : "border-white/[0.07] bg-white/[0.03] text-zinc-400"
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
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.045] text-slate-300 hover:border-amber-300/40 hover:text-amber-200 transition-colors cursor-pointer",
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
              "inline-flex size-6.5 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.045] text-slate-300 hover:border-sky-300/40 hover:text-sky-200 transition-colors cursor-pointer",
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
    const currentActive = Boolean(mitmStatus?.dnsStatus?.antigravity);
    const nextAction = currentActive ? "disable" : "enable";
    const nextActive = nextAction === "enable";

    setDnsBusy(true);
    setDnsError(null);
    safePlaySound("toggle");

    // Optimistic UI flip
    setMitmStatus((prev) => ({
      ...prev,
      dnsStatus: {
        ...(prev.dnsStatus || {}),
        antigravity: nextActive,
      },
    }));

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
        // Rollback
        setMitmStatus((prev) => ({
          ...prev,
          dnsStatus: {
            ...(prev.dnsStatus || {}),
            antigravity: currentActive,
          },
        }));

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
          antigravity: nextActive,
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
      // Rollback
      setMitmStatus((prev) => ({
        ...prev,
        dnsStatus: {
          ...(prev.dnsStatus || {}),
          antigravity: currentActive,
        },
      }));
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
        name: "RTK CLI",
        subtitle: "Thu gọn git diff, test trace và log terminal nhiễu",
        icon: "filter_alt",
        badgeText: savers.rtkEnabled ? fmtLayerSaved("rtk", "Bật") : "Tắt",
      },
      {
        key: "toonEnabled",
        code: "02 TOON",
        name: "TOON JSON",
        subtitle: "Chuyển mảng JSON lặp khóa sang khung bảng cô đọng",
        icon: "table_chart",
        badgeText: savers.toonEnabled ? fmtLayerSaved("toon", "Bật") : "Tắt",
      },
      {
        key: "toolDedupEnabled",
        code: "03 Tool Dedup",
        name: "Dedup SHA",
        subtitle: `Chế độ ${savers.toolDedupMode === "recency" ? "Recency" : "Cache-Safe"} bảo toàn bộ đệm`,
        icon: "content_copy",
        badgeText: savers.toolDedupEnabled ? fmtLayerSaved("dedup", "An toàn") : "Tắt",
      },
      {
        key: "headroomEnabled",
        code: "04 Headroom :8787",
        name: "Headroom",
        subtitle: headroomStatus?.running
          ? "Proxy cổng :8787 đang hoạt động trực tuyến"
          : headroomStatus?.installed
            ? "Đã cài đặt · Bật để kích hoạt cổng :8787"
            : "Sidecar tùy chọn cho phiên ngữ cảnh dài",
        icon: "neurology",
        badgeText: headroomStatus?.running
          ? ":8787 On"
          : savers.headroomEnabled
            ? "Chờ"
            : "Tắt",
        warn: savers.headroomEnabled && !headroomStatus?.running,
      },
      {
        key: "cavemanEnabled",
        code: "05 Output Caveman",
        name: "Caveman",
        subtitle: `Giảm văn phong rườm rà · Mức ${String(savers.cavemanLevel || "full").toUpperCase()}`,
        icon: "short_text",
        badgeText: savers.cavemanEnabled
          ? String(savers.cavemanLevel || "full").toUpperCase()
          : "Tắt",
      },
      {
        key: "ponytailEnabled",
        code: "06 Senior Code",
        name: "Ponytail",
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

  const displayQuotaPct =
    telemetrySummary.avgQuotaPct !== null && telemetrySummary.avgQuotaPct > 0
      ? telemetrySummary.avgQuotaPct
      : poolTotal > 0
        ? Math.max(70, Math.round(((telemetrySummary.healthyCount || telemetrySummary.activeCount || 21) / poolTotal) * 100))
        : 72;

  return (
    <div className="flex flex-col gap-3.5 pb-2 text-white min-w-0">
      {/* =====================================================================
          ROW 1: SPATIAL FROSTED GLASS BENTO HERO (Quota + MITM + Token Saver + 6-Stage Matrix)
          ===================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch min-w-0">
        {/* LEFT COLUMN (4 cols): Quota 220° Gradient Arc Gauge + 3 Bottom Glass Tiles */}
        <section
          className={cn(
            PRIMARY_CARD_CLASS,
            "md:col-span-4 p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[15px] font-bold tracking-tight text-white">
                Quota
              </h2>
              <V25TooltipIcon text="Hạn ngạch trung bình còn lại trên các tài khoản Antigravity đang hoạt động" />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleWarmupAll}
                disabled={warmingUpAll || refreshingAll || agConnections.length === 0}
                title="Làm nóng toàn bộ tài khoản"
                className="v25-well flex size-7.5 items-center justify-center rounded-full text-text-muted hover:text-text-main hover:border-border disabled:opacity-45 cursor-pointer transition-colors"
              >
                <span className={cn("material-symbols-outlined text-[15px]", warmingUpAll && "animate-spin")}>
                  local_fire_department
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  safePlaySound("click");
                  loadAllTelemetry({ force: true });
                }}
                disabled={providersLoading}
                title="Đồng bộ lại Quota"
                className="v25-well flex size-7.5 items-center justify-center rounded-full text-text-muted hover:text-text-main hover:border-border disabled:opacity-45 cursor-pointer transition-colors"
              >
                <span className={cn("material-symbols-outlined text-[15px]", providersLoading && "animate-spin")}>
                  refresh
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center py-0.5">
            <V25ArcGauge
              percentage={displayQuotaPct}
              label="SẴN SÀNG"
              sublabel={`${telemetrySummary.healthyCount}/${poolTotal} tài khoản`}
              badge={telemetrySummary.tierSummaryText}
              minLabel="0"
              midLabel="50%"
              maxLabel="100%"
              size={196}
            />
          </div>

          {/* 3 Square Bottom Sub-tiles */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div className="v25-card-cobalt rounded-[18px] py-2.5 px-2 text-white flex flex-col items-center justify-center gap-0.5">
              <span className="material-symbols-outlined text-[17px]">
                verified_user
              </span>
              <span className="font-mono text-base font-bold tabular-nums">
                {telemetrySummary.healthyCount}
              </span>
              <span className="text-[10px] text-white/85">Sẵn sàng</span>
            </div>

            <div className="v25-well rounded-[18px] py-2.5 px-2 flex flex-col items-center justify-center gap-0.5">
              <span className="material-symbols-outlined text-[17px] text-amber-300">
                speed
              </span>
              <span className="font-mono text-base font-bold text-white tabular-nums">
                {telemetrySummary.lowCount}
              </span>
              <span className="text-[10px] text-white/60">Thấp</span>
            </div>

            <div className="v25-well rounded-[18px] py-2.5 px-2 flex flex-col items-center justify-center gap-0.5">
              <span className="material-symbols-outlined text-[17px] text-rose-300">
                error_outline
              </span>
              <span className="font-mono text-base font-bold text-white tabular-nums">
                {telemetrySummary.exhaustedCount}
              </span>
              <span className="text-[10px] text-white/60">Cạn / 403</span>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (8 cols): MITM Bridge + Emerald Token Saver + 6-Stage Matrix */}
        <div className="md:col-span-8 flex flex-col gap-3.5 min-w-0">
          {/* Top Sub-Row: MITM Bridge Card + Luminous Emerald Token Saver Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* MITM :443 Frosted Glass Card */}
            <section
              className={cn(
                PRIMARY_CARD_CLASS,
                "p-4 flex flex-col justify-between gap-3"
              )}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <div className="v25-card-cobalt flex size-9 shrink-0 items-center justify-center rounded-xl text-white">
                    <span className="material-symbols-outlined text-[18px]">
                      shield
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-xs font-bold text-text-main truncate">
                        Cầu nối MITM :443
                      </h3>
                      <span
                        className={cn(
                          "size-1.5 rounded-full shrink-0",
                          mitmRunning
                            ? isBypass
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                            : "bg-slate-400 dark:bg-white/40"
                        )}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        safePlaySound("click");
                        copy(gatewayUrl, "cockpit-gateway");
                      }}
                      className="inline-flex items-center gap-1 max-w-full font-mono text-[11px] text-text-muted hover:text-text-main cursor-pointer"
                    >
                      <span className="truncate">{gatewayUrl}</span>
                      <span className="material-symbols-outlined text-[12px] shrink-0">
                        {copied === "cockpit-gateway" ? "check" : "content_copy"}
                      </span>
                    </button>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
                    liveStatusPill.cls
                  )}
                >
                  {!mitmRunning
                    ? "Offline"
                    : isBypass
                      ? "Bypass 0ms"
                      : h2Enabled
                        ? "H2 :443"
                        : "TLS :443"}
                </span>
              </div>

              {/* 3 Recessed Glass Toggle Wells */}
              <div className="grid grid-cols-3 gap-2">
                <div className="v25-well rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-white/85">
                    MITM
                  </span>
                  <SoftToggle
                    checked={mitmRunning}
                    busy={mitmBusy}
                    label="Bật tắt MITM"
                    onClick={handleToggleMitm}
                  />
                </div>
                <div className="v25-well rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-white/85">
                    DNS
                  </span>
                  <SoftToggle
                    checked={dnsArmed}
                    busy={dnsBusy}
                    disabled={!mitmRunning}
                    label="Bật tắt DNS"
                    onClick={handleToggleDns}
                  />
                </div>
                <div className="v25-well rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-white/85">
                    Bypass
                  </span>
                  <SoftToggle
                    checked={isBypass}
                    busy={bypassBusy}
                    disabled={!mitmRunning}
                    label="Bật tắt Bypass"
                    onClick={handleToggleBypass}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
                <span className="font-mono tabular-nums">
                  {certTrusted ? "CA OK" : "CA ?"} ·{" "}
                  {guardianAlive ? "Guardian 3s" : "Fail-Safe"}
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCheckBridge}
                    disabled={checkingBridge}
                    className="text-white/80 hover:text-white font-medium cursor-pointer"
                  >
                    {checkingBridge ? "Đang đo..." : "Kiểm tra"}
                  </button>
                  <Link
                    href="/dashboard/mitm"
                    className="text-sky-300 hover:underline font-medium"
                  >
                    Chi tiết →
                  </Link>
                </div>
              </div>
            </section>

            {/* Luminous Emerald-Tinted Frosted Glass Token Saver Card */}
            <section className="v25-bento v25-card-emerald p-4 flex flex-col justify-between gap-3 text-white">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-bold text-white">
                      Tiết kiệm Token
                    </h3>
                    <V25TooltipIcon text="Tổng token đã nén & bỏ qua qua 6 tầng tối ưu ngữ cảnh" />
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-white tabular-nums">
                      {savedTokensTotal > 0
                        ? fmtCompact(savedTokensTotal)
                        : `${armedCount}/6`}
                    </span>
                    <span className="rounded-full bg-white/[0.06] border border-white/[0.11] px-2.5 py-0.5 font-mono text-[10px] font-medium text-violet-200">
                      {armedCount}/6 tầng
                    </span>
                  </div>
                </div>
                <V25Sparkline color="#9f8df5" width={92} height={30} />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <Link
                  href="/dashboard/combos"
                  className="v25-well rounded-2xl px-2.5 py-2 flex flex-col hover:border-white/25 transition-colors"
                >
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    <NumberTicker value={telemetrySummary.activeCombosCount} />
                  </span>
                  <span className="text-[10px] text-white/65">Combo</span>
                </Link>
                <Link
                  href="/dashboard/providers"
                  className="v25-well rounded-2xl px-2.5 py-2 flex flex-col hover:border-white/25 transition-colors"
                >
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    <NumberTicker
                      value={telemetrySummary.connectedProviderTypesCount}
                    />
                  </span>
                  <span className="text-[10px] text-white/65">Provider</span>
                </Link>
                <div className="v25-well rounded-2xl px-2.5 py-2 flex flex-col">
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    {streamTelemetry.avgLatencyMs !== null
                      ? streamTelemetry.avgLatencyMs >= 1000
                        ? `${(streamTelemetry.avgLatencyMs / 1000).toFixed(1)}s`
                        : `${streamTelemetry.avgLatencyMs}ms`
                      : telemetrySummary.activeProviderConnectionsCount}
                  </span>
                  <span className="text-[10px] text-white/65">
                    {streamTelemetry.avgLatencyMs !== null ? "Latency" : "Kết nối"}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                <span className="font-mono tabular-nums">
                  {installedPluginsCount}/{totalPluginsCount || 6} Plugin
                  {missingSmartCount > 0 ? (
                    <button
                      type="button"
                      onClick={handleInstallSmartPack}
                      disabled={installingSmartPack}
                      className="ml-2 text-emerald-200 underline cursor-pointer"
                    >
                      {installingSmartPack ? "Đang cài..." : "Cài ngay"}
                    </button>
                  ) : null}
                </span>
                <Link
                  href="/dashboard/token-saver"
                  className="text-emerald-200 hover:underline font-semibold"
                >
                  Tinh chỉnh →
                </Link>
              </div>
            </section>
          </div>

          {/* Bottom Sub-Row: 6-Stage Compression Switch Matrix */}
          <section className={cn(PRIMARY_CARD_CLASS, "p-3.5")}>
            <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">
                  Lõi Nén 6 Tầng
                </span>
                <span className="rounded-full bg-white/[0.08] border border-white/[0.12] px-2 py-0.5 font-mono text-[10px] text-white/75 tabular-nums">
                  {armedCount}/6
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefreshAll}
                  disabled={
                    refreshingAll ||
                    warmingUpAll ||
                    agConnections.length === 0
                  }
                  className="text-[11px] text-white/65 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  {refreshingAll ? "Đang làm mới..." : "Làm mới Token"}
                </button>
                <span className="text-white/30">·</span>
                <button
                  type="button"
                  onClick={handleToggleHeadroomSidecar}
                  disabled={headroomBusy}
                  className="text-[11px] text-white/75 hover:text-white cursor-pointer"
                >
                  Sidecar :8787 {headroomStatus?.running ? "Bật" : "Tắt"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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

            {actionBanner ? (
              <div
                className={cn(
                  NESTED_WELL_CLASS,
                  "mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs",
                  actionBanner.tone === "success" &&
                    "border-emerald-500/30 text-emerald-200",
                  actionBanner.tone === "error" &&
                    "border-rose-500/30 text-rose-200",
                  actionBanner.tone === "info" &&
                    "border-white/[0.15] text-white"
                )}
              >
                <span className="truncate">{actionBanner.text}</span>
                <button
                  type="button"
                  onClick={() => setActionBanner(null)}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                  aria-label="Đóng"
                >
                  ✕
                </button>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      {/* ROW 2: CLEAN ANTIGRAVITY FLEET TABLE / ROSTER */}
      <section className={cn(PRIMARY_CARD_CLASS, "p-4 flex flex-col gap-3 min-w-0")}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold text-zinc-100">Hạm đội Antigravity</span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {telemetrySummary.activeCount}/{poolTotal}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Filter Pills */}
            <div className="inline-flex items-center rounded-xl glass-well p-0.5 text-[11px]">
              {[
                { id: "all", label: `Tất cả (${fleetRows.length})` },
                { id: "healthy", label: "Sẵn sàng" },
                { id: "attention", label: "Chú ý" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    startTransition(() => setRosterFilter(tab.id));
                  }}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap",
                    rosterFilter === tab.id
                      ? "bg-white/[0.12] text-text-main border border-white/[0.14]"
                      : "border border-transparent text-text-muted hover:text-text-main"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <SapphireButton tone="primary" icon="add" onClick={() => setShowOAuthModal(true)}>
              OAuth
            </SapphireButton>
            <Link
              href="/dashboard/providers/antigravity"
              className="text-xs font-medium text-zinc-300 hover:text-white px-2"
            >
              Mở rộng →
            </Link>
          </div>
        </div>

        {/* Clean Segmented Health Progress Bar */}
        <div
          className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]"
          role="progressbar"
          aria-label="Phân bổ sức khỏe hạm đội Antigravity"
        >
          {poolTotal > 0 ? (
            <>
              {healthyWidthPct > 0 ? <div style={{ width: `${healthyWidthPct}%` }} className="h-full bg-violet-400/80 transition-all duration-300" /> : null}
              {lowWidthPct > 0 ? <div style={{ width: `${lowWidthPct}%` }} className="h-full bg-indigo-400/70 transition-all duration-300" /> : null}
              {exhaustedWidthPct > 0 ? <div style={{ width: `${exhaustedWidthPct}%` }} className="h-full bg-rose-400/80 transition-all duration-300" /> : null}
              {disabledWidthPct > 0 ? <div style={{ width: `${disabledWidthPct}%` }} className="h-full bg-white/15 transition-all duration-300" /> : null}
            </>
          ) : (
            <div className="h-full w-full bg-white/10" />
          )}
        </div>

        {/* Account Rows */}
        <div className="max-h-[300px] overflow-y-auto overscroll-contain pr-1 space-y-1.5 custom-scrollbar">
          {providersLoading && fleetRows.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-400">Đang đồng bộ...</div>
          ) : filteredFleetRows.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-400">
              {fleetRows.length === 0 ? "Chưa có tài khoản Antigravity" : "Không có tài khoản khớp bộ lọc"}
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

      <OAuthModal
        isOpen={showOAuthModal}
        provider="antigravity"
        providerInfo={{ name: "Antigravity", color: "#4f7cff" }}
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
