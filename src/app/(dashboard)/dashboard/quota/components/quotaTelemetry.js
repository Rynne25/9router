"use client";

import {
  formatResetTime,
  getAntigravityEffectiveTier,
  getConnectionHealthStatus,
  getRemainingPercentage,
  getTierBadgeLabel,
  providerLabel,
} from "../../usage/components/ProviderLimits/utils";

export const LED_CLASS = {
  healthy: "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.65)]",
  low: "bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.6)]",
  exhausted: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  blocked: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  error: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.65)]",
  disabled: "bg-zinc-600",
  loading: "bg-sky-400 animate-pulse shadow-[0_0_8px_2px_rgba(56,189,248,0.55)]",
};

export const STATUS_LABEL = {
  healthy: "Sẵn sàng",
  low: "Sắp hết",
  exhausted: "Hết hạn mức",
  blocked: "Bị chặn",
  error: "Lỗi",
  disabled: "Đã tắt",
  loading: "Đang tải",
};

export const TIER_CLASS = {
  free: "border-zinc-500/30 text-zinc-400",
  pro: "border-purple-400/40 text-purple-300",
  plus: "border-sky-400/40 text-sky-300",
  pro_jiro: "border-indigo-400/40 text-indigo-300",
  ultra: "border-amber-400/45 text-amber-300",
  enterprise: "border-emerald-400/40 text-emerald-300",
};

export const SUMMARY_KEY = /_?(session|weekly)$/i;

export function pctTone(pct) {
  if (pct === null || pct === undefined || Number.isNaN(Number(pct))) {
    return {
      bar: "bg-zinc-600",
      stroke: "#52525b",
      glow: "rgba(113,113,122,0.4)",
      text: "text-zinc-400",
      softBg: "bg-zinc-500/10",
      border: "border-zinc-500/30",
    };
  }
  const n = Number(pct);
  if (n > 30) {
    return {
      bar: "bg-emerald-400",
      stroke: "#34d399",
      glow: "rgba(52,211,153,0.55)",
      text: "text-emerald-300",
      softBg: "bg-emerald-500/10",
      border: "border-emerald-500/30",
    };
  }
  if (n > 5) {
    return {
      bar: "bg-amber-400",
      stroke: "#fbbf24",
      glow: "rgba(251,191,36,0.5)",
      text: "text-amber-300",
      softBg: "bg-amber-500/10",
      border: "border-amber-500/30",
    };
  }
  return {
    bar: "bg-rose-500",
    stroke: "#fb7185",
    glow: "rgba(244,63,94,0.55)",
    text: "text-rose-300",
    softBg: "bg-rose-500/10",
    border: "border-rose-500/30",
  };
}

export function getTierInfo(conn, quota) {
  if (!conn) return null;
  if (conn.provider === "antigravity") {
    const tier = getAntigravityEffectiveTier(conn, quota);
    return { key: tier, label: getTierBadgeLabel(tier) };
  }
  const raw = quota?.plan || conn.subscriptionTier || conn.providerSpecificData?.tier;
  return raw ? { key: String(raw).toLowerCase(), label: String(raw).toUpperCase() } : null;
}

/**
 * Ultra-compact reset countdown (e.g. "4h1m", "3d22h", "45m", "-")
 */
export function formatCompactReset(resetAt) {
  if (!resetAt) return "-";
  try {
    const d = typeof resetAt === "string" ? new Date(resetAt) : resetAt;
    const diffMs = d.getTime() - Date.now();
    if (!Number.isFinite(diffMs) || diffMs <= 0) return "-";

    const totalMinutes = Math.ceil(diffMs / 60000);
    if (totalMinutes < 60) return `${totalMinutes}m`;

    const totalHours = Math.floor(totalMinutes / 60);
    const remMinutes = totalMinutes % 60;
    if (totalHours < 24) return `${totalHours}h${remMinutes}m`;

    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return `${days}d${remHours}h`;
  } catch {
    return "-";
  }
}

export function splitEmailParts(label) {
  const s = String(label || "").trim();
  const atIdx = s.indexOf("@");
  if (atIdx > 0) {
    return {
      user: s.slice(0, atIdx),
      domain: s.slice(atIdx),
    };
  }
  return { user: s, domain: "" };
}

/**
 * Extract structured telemetry channels (g5h, gw, c5h, cw, img) for an account.
 */
export function extractAccountChannels(conn, quota) {
  const isAntigravity = conn?.provider === "antigravity";
  const rawList = Array.isArray(quota?.quotas) ? quota.quotas : [];
  const finiteWindows = rawList.filter(
    (q) =>
      q &&
      q.unlimited !== true &&
      q.isCreditBalance !== true &&
      (q.total > 0 ||
        q.remainingPercentage !== undefined ||
        q.percentage !== undefined ||
        q.remaining !== undefined),
  );

  let g5h = null;
  let gw = null;
  let c5h = null;
  let cw = null;
  let img = null;

  if (isAntigravity) {
    for (const q of finiteWindows) {
      const key = String(q.modelKey || q.name || "").toLowerCase();
      const pct = getRemainingPercentage(q);
      const row = { pct, resetAt: q.resetAt || null, label: q.name || key };

      if (key === "gemini_session" || (key.includes("gemini") && key.includes("session"))) {
        g5h = row;
      } else if (key === "gemini_weekly" || (key.includes("gemini") && key.includes("weekly"))) {
        gw = row;
      } else if (
        key === "claude_gpt_session" ||
        (key.includes("claude") && key.includes("session"))
      ) {
        c5h = row;
      } else if (
        key === "claude_gpt_weekly" ||
        (key.includes("claude") && key.includes("weekly"))
      ) {
        cw = row;
      } else if (key.includes("image")) {
        img = row;
      } else if (!g5h && key.startsWith("gemini")) {
        g5h = row;
      } else if (!c5h && key.startsWith("claude")) {
        c5h = row;
      }
    }
  } else {
    // Non-Antigravity providers: map available finite windows to slots 0..4
    if (finiteWindows[0]) {
      g5h = {
        pct: getRemainingPercentage(finiteWindows[0]),
        resetAt: finiteWindows[0].resetAt || null,
        label: finiteWindows[0].name || "Chính",
      };
    }
    if (finiteWindows[1]) {
      gw = {
        pct: getRemainingPercentage(finiteWindows[1]),
        resetAt: finiteWindows[1].resetAt || null,
        label: finiteWindows[1].name || "Phụ",
      };
    }
    if (finiteWindows[2]) {
      c5h = {
        pct: getRemainingPercentage(finiteWindows[2]),
        resetAt: finiteWindows[2].resetAt || null,
        label: finiteWindows[2].name || "Thứ 3",
      };
    }
    if (finiteWindows[3]) {
      cw = {
        pct: getRemainingPercentage(finiteWindows[3]),
        resetAt: finiteWindows[3].resetAt || null,
        label: finiteWindows[3].name || "Thứ 4",
      };
    }
  }

  const collectedPcts = [g5h?.pct, gw?.pct, c5h?.pct, cw?.pct, img?.pct].filter(
    (v) => v !== undefined && v !== null && !Number.isNaN(Number(v)),
  );

  const minPct = collectedPcts.length > 0 ? Math.min(...collectedPcts) : null;
  const avgPct =
    collectedPcts.length > 0
      ? Math.round(collectedPcts.reduce((a, b) => a + b, 0) / collectedPcts.length)
      : null;

  // Find earliest future reset time across all windows
  const futureResets = [g5h?.resetAt, gw?.resetAt, c5h?.resetAt, cw?.resetAt, img?.resetAt]
    .filter(Boolean)
    .map((d) => ({ raw: d, time: new Date(d).getTime() }))
    .filter((d) => Number.isFinite(d.time) && d.time > Date.now())
    .sort((a, b) => a.time - b.time);

  const earliestResetAt = futureResets[0]?.raw || null;
  const earliestResetLabel = formatCompactReset(earliestResetAt);

  return {
    isAntigravity,
    g5h,
    gw,
    c5h,
    cw,
    img,
    outerLabel: isAntigravity ? "G" : g5h?.label?.slice(0, 2) || "W1",
    innerLabel: isAntigravity ? "C" : c5h?.label?.slice(0, 2) || "W2",
    minPct,
    avgPct,
    earliestResetAt,
    earliestResetLabel,
    windowCount: finiteWindows.length,
  };
}

/**
 * Compute aggregate telemetry over fleet connections.
 */
export function computeFleetTelemetry(connections = [], quotaData = {}, errors = {}) {
  const counts = {
    total: connections.length,
    healthy: 0,
    low: 0,
    down: 0,
    disabled: 0,
  };

  const geminiPcts = [];
  const claudePcts = [];
  const allPcts = [];
  const futureResets = [];

  for (const conn of connections) {
    const q = quotaData[conn.id];
    const err = errors[conn.id];
    const status = getConnectionHealthStatus(conn, q, err);

    if (status === "healthy" || status === "loading") counts.healthy += 1;
    else if (status === "low") counts.low += 1;
    else if (status === "disabled") counts.disabled += 1;
    else counts.down += 1;

    if (conn.isActive !== false && q) {
      const ch = extractAccountChannels(conn, q);
      if (ch.g5h?.pct !== undefined || ch.gw?.pct !== undefined) {
        const gMin = Math.min(
          ...[ch.g5h?.pct, ch.gw?.pct].filter((v) => v !== undefined && v !== null),
        );
        if (Number.isFinite(gMin)) geminiPcts.push(gMin);
      }
      if (ch.c5h?.pct !== undefined || ch.cw?.pct !== undefined) {
        const cMin = Math.min(
          ...[ch.c5h?.pct, ch.cw?.pct].filter((v) => v !== undefined && v !== null),
        );
        if (Number.isFinite(cMin)) claudePcts.push(cMin);
      }
      if (ch.minPct !== null && Number.isFinite(ch.minPct)) {
        allPcts.push(ch.minPct);
      }
      if (ch.earliestResetAt) {
        const t = new Date(ch.earliestResetAt).getTime();
        if (Number.isFinite(t) && t > Date.now()) {
          futureResets.push(t);
        }
      }
    }
  }

  const geminiAvgPct =
    geminiPcts.length > 0
      ? Math.round(geminiPcts.reduce((a, b) => a + b, 0) / geminiPcts.length)
      : null;
  const claudeAvgPct =
    claudePcts.length > 0
      ? Math.round(claudePcts.reduce((a, b) => a + b, 0) / claudePcts.length)
      : null;
  const overallAvgPct =
    allPcts.length > 0 ? Math.round(allPcts.reduce((a, b) => a + b, 0) / allPcts.length) : null;

  futureResets.sort((a, b) => a - b);
  const earliestResetAt = futureResets[0] ? new Date(futureResets[0]).toISOString() : null;
  const earliestResetLabel = formatCompactReset(earliestResetAt);

  return {
    counts,
    geminiAvgPct,
    claudeAvgPct,
    overallAvgPct,
    earliestResetAt,
    earliestResetLabel,
    readyCount: counts.healthy,
  };
}
