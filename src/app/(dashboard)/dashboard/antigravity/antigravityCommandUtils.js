import { playHudSound } from "@/shared/utils/hudAudio";

export const PROVIDERS_CACHE_KEY = "/api/providers";
export const COMBOS_CACHE_KEY = "/api/combos";
export const MITM_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
export const SETTINGS_CACHE_KEY = "/api/settings";
export const HEADROOM_CACHE_KEY = "/api/headroom/status";
export const TOKEN_SAVER_STATS_KEY = "/api/token-saver/stats?period=7d&limit=10";

export const PRIMARY_CARD_CLASS =
  "glass-surface relative overflow-hidden rounded-2xl";

export const NESTED_WELL_CLASS =
  "glass-well";

export const DEFAULT_MITM_STATUS = {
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

export const DEFAULT_SAVERS = {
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

export function safePlaySound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking audio feedback
    }
  });
}

export function fmtCompact(num) {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function formatGatewayUrl(mitmRouterBaseUrl) {
  const raw = String(mitmRouterBaseUrl || "http://localhost:20128")
    .trim()
    .replace(/\/+$/, "");
  return `${raw}/v1`;
}

export function formatResetCountdown(resetAt, nowMs) {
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

export function extractFuelCellWindows(quotaEntry) {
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

export async function runWithConcurrency(items, concurrency, worker, signal) {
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
