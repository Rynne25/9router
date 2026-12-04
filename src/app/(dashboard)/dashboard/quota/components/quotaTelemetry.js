"use client";

import {
  getAntigravityEffectiveTier,
  getConnectionHealthStatus,
  getConnectionValidationUrl,
  getRemainingPercentage,
  getTierBadgeLabel,
  isAccountLocked403,
} from "../../usage/components/ProviderLimits/utils";

export { isAccountLocked403 };

export function getLocked403Details(conn) {
  if (!isAccountLocked403(conn)) return null;
  const errText = String(
    conn?.providerSpecificData?.validationReason ||
      conn?.lastError ||
      "",
  );
  const url = getConnectionValidationUrl(conn);
  const isTos = /tos_violation|terms\s+of\s+service|appeal/i.test(errText);
  return {
    isTos,
    shortLabel: isTos ? "403 Khóa" : "403 Xác minh",
    summary: isTos
      ? "Google khóa dịch vụ (403 TOS_VIOLATION) — cần kháng nghị để mở khóa."
      : "Google yêu cầu xác minh danh tính (403 VALIDATION_REQUIRED).",
    url,
    actionLabel: isTos ? "Gửi kháng nghị" : "Xác minh ngay",
  };
}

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

export const TIER_ORDER = ["ultra", "enterprise", "pro", "pro_jiro", "plus", "free"];

export const TIER_CLASS = {
  free: "bg-slate-500/15 border-slate-400/35 text-slate-300",
  pro: "bg-violet-500/15 border-violet-400/45 text-violet-200",
  plus: "bg-sky-500/15 border-sky-400/45 text-sky-200",
  pro_jiro: "bg-cyan-500/15 border-cyan-400/45 text-cyan-200",
  ultra: "bg-amber-500/15 border-amber-400/50 text-amber-200",
  enterprise: "bg-emerald-500/15 border-emerald-400/45 text-emerald-200",
};

export const TIER_DOT_CLASS = {
  free: "bg-slate-400",
  pro: "bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.65)]",
  plus: "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.65)]",
  pro_jiro: "bg-cyan-300 shadow-[0_0_6px_rgba(103,232,249,0.65)]",
  ultra: "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.65)]",
  enterprise: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.65)]",
};

export const SUMMARY_KEY = /_?(session|weekly)$/i;

export const MODEL_FAMILY_CATALOG = [
  {
    id: "gemini4_argon",
    label: "Gemini 4 Argon",
    dot: "bg-violet-400",
    match: /(?:gemini-4-argon|argon|orchestrator)/i,
    expectedKeys: [
      "gemini-4-argon-low",
      "gemini-4-argon-medium",
      "gemini-4-argon-high",
    ],
  },
  {
    id: "gemini4_neon",
    label: "Gemini 4 Neon",
    dot: "bg-cyan-300",
    match: /gemini-4-neon/i,
    expectedKeys: [
      "gemini-4-neon-low",
      "gemini-4-neon-medium",
      "gemini-4-neon-high",
    ],
  },
  {
    id: "gemini4_carbon",
    label: "Gemini 4 Carbon",
    dot: "bg-indigo-400",
    match: /gemini-4-carbon/i,
    expectedKeys: [
      "gemini-4-carbon-low",
      "gemini-4-carbon-medium",
      "gemini-4-carbon-high",
    ],
  },
  {
    id: "gemini4_hydrogen",
    label: "Gemini 4 Hydrogen",
    dot: "bg-sky-400",
    match: /gemini-4-hydrogen/i,
    expectedKeys: [
      "gemini-4-hydrogen-low",
      "gemini-4-hydrogen-medium",
      "gemini-4-hydrogen-high",
      "gemini-4-hydrogen-xhigh",
    ],
  },
  {
    id: "gemini3_flash",
    label: "Gemini 3.x Flash",
    dot: "bg-teal-400",
    match: /gemini-3\./i,
    expectedKeys: [
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-image",
    ],
  },
  {
    id: "claude_55",
    label: "Claude 5.5",
    dot: "bg-amber-400",
    match: /claude-.*5-5/i,
    expectedKeys: [
      "claude-opus-5-5-low",
      "claude-opus-5-5-medium",
      "claude-opus-5-5-high",
      "claude-sonnet-5-5-low",
      "claude-sonnet-5-5-medium",
      "claude-sonnet-5-5-high",
    ],
  },
  {
    id: "claude_46",
    label: "Claude 4.6",
    dot: "bg-orange-400",
    match: /claude-.*4-6/i,
    expectedKeys: [
      "claude-opus-4-6-thinking",
      "claude-sonnet-4-6",
    ],
  },
  {
    id: "other",
    label: "Khác (Other)",
    dot: "bg-slate-400",
    match: null,
    expectedKeys: ["gpt-oss-120b-medium"],
  },
];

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

function findEarliestReset(dates) {
  const future = dates
    .filter(Boolean)
    .map((d) => ({ raw: d, time: new Date(d).getTime() }))
    .filter((d) => Number.isFinite(d.time) && d.time > Date.now())
    .sort((a, b) => a.time - b.time);
  return future[0]?.raw || null;
}

function averageOrNull(nums) {
  if (!nums.length) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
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

  const geminiVals = [g5h?.pct, gw?.pct].filter(
    (v) => v !== undefined && v !== null && !Number.isNaN(Number(v)),
  );
  const claudeVals = [c5h?.pct, cw?.pct].filter(
    (v) => v !== undefined && v !== null && !Number.isNaN(Number(v)),
  );

  const geminiPct = geminiVals.length > 0 ? Math.min(...geminiVals) : null;
  const claudePct = claudeVals.length > 0 ? Math.min(...claudeVals) : null;
  const minPct = collectedPcts.length > 0 ? Math.min(...collectedPcts) : null;
  const avgPct = averageOrNull(collectedPcts);

  const geminiResetAt = findEarliestReset([g5h?.resetAt, gw?.resetAt]);
  const claudeResetAt = findEarliestReset([c5h?.resetAt, cw?.resetAt]);
  const earliestResetAt = findEarliestReset([
    g5h?.resetAt,
    gw?.resetAt,
    c5h?.resetAt,
    cw?.resetAt,
    img?.resetAt,
  ]);

  return {
    isAntigravity,
    hasData: collectedPcts.length > 0,
    g5h,
    gw,
    c5h,
    cw,
    img,
    geminiPct,
    claudePct,
    geminiResetAt,
    geminiResetLabel: formatCompactReset(geminiResetAt),
    claudeResetAt,
    claudeResetLabel: formatCompactReset(claudeResetAt),
    outerLabel: isAntigravity ? "G" : g5h?.label?.slice(0, 2) || "W1",
    innerLabel: isAntigravity ? "C" : c5h?.label?.slice(0, 2) || "W2",
    minPct,
    avgPct,
    earliestResetAt,
    earliestResetLabel: formatCompactReset(earliestResetAt),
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
    blocked: 0,
    disabled: 0,
  };

  const tierCounts = {
    pro: 0,
    pro_jiro: 0,
    plus: 0,
    free: 0,
    ultra: 0,
    enterprise: 0,
  };

  const geminiPcts = [];
  const claudePcts = [];
  const gemini5hPcts = [];
  const geminiWeeklyPcts = [];
  const claude5hPcts = [];
  const claudeWeeklyPcts = [];
  const allPcts = [];
  const futureResets = [];

  for (const conn of connections) {
    const q = quotaData[conn.id];
    const err = errors[conn.id];
    const status = getConnectionHealthStatus(conn, q, err);
    const locked403 = isAccountLocked403(conn);

    if (locked403) counts.blocked += 1;

    if (status === "healthy" || status === "loading") counts.healthy += 1;
    else if (status === "low") counts.low += 1;
    else if (status === "disabled") counts.disabled += 1;
    else if (status === "blocked") counts.down += 0;
    else counts.down += 1;

    const tierInfo = getTierInfo(conn, q);
    if (tierInfo?.key && Object.prototype.hasOwnProperty.call(tierCounts, tierInfo.key)) {
      tierCounts[tierInfo.key] += 1;
    }

    if (conn.isActive !== false && q) {
      const ch = extractAccountChannels(conn, q);
      if (ch.geminiPct !== null && Number.isFinite(ch.geminiPct)) {
        geminiPcts.push(ch.geminiPct);
      }
      if (ch.claudePct !== null && Number.isFinite(ch.claudePct)) {
        claudePcts.push(ch.claudePct);
      }
      if (ch.g5h?.pct !== undefined && ch.g5h?.pct !== null && Number.isFinite(ch.g5h.pct)) {
        gemini5hPcts.push(ch.g5h.pct);
      }
      if (ch.gw?.pct !== undefined && ch.gw?.pct !== null && Number.isFinite(ch.gw.pct)) {
        geminiWeeklyPcts.push(ch.gw.pct);
      }
      if (ch.c5h?.pct !== undefined && ch.c5h?.pct !== null && Number.isFinite(ch.c5h.pct)) {
        claude5hPcts.push(ch.c5h.pct);
      }
      if (ch.cw?.pct !== undefined && ch.cw?.pct !== null && Number.isFinite(ch.cw.pct)) {
        claudeWeeklyPcts.push(ch.cw.pct);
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

  const geminiAvgPct = averageOrNull(geminiPcts);
  const claudeAvgPct = averageOrNull(claudePcts);
  const overallAvgPct = averageOrNull(allPcts);

  futureResets.sort((a, b) => a - b);
  const earliestResetAt = futureResets[0] ? new Date(futureResets[0]).toISOString() : null;
  const earliestResetLabel = formatCompactReset(earliestResetAt);

  return {
    counts,
    tierCounts,
    familyCapacity: {
      gemini5hAvgPct: averageOrNull(gemini5hPcts),
      geminiWeeklyAvgPct: averageOrNull(geminiWeeklyPcts),
      claude5hAvgPct: averageOrNull(claude5hPcts),
      claudeWeeklyAvgPct: averageOrNull(claudeWeeklyPcts),
    },
    geminiAvgPct,
    claudeAvgPct,
    overallAvgPct,
    earliestResetAt,
    earliestResetLabel,
    readyCount: counts.healthy,
  };
}

function classifyModelFamily(modelKey) {
  for (const fam of MODEL_FAMILY_CATALOG) {
    if (fam.match && fam.match.test(modelKey)) return fam.id;
  }
  return "other";
}

function formatModelDisplayName(key) {
  return String(key || "")
    .replace(/-disabled$/i, "")
    .replace(/\b(gpt|oss)\b/gi, (m) => m.toUpperCase())
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Group per-model quotas into canonical families and annotate unavailable/disabled models.
 */
export function groupAntigravityModels(conn, quota) {
  if (conn?.provider !== "antigravity") return [];

  const rawSource =
    (quota?.raw?.quotas && typeof quota.raw.quotas === "object" && !Array.isArray(quota.raw.quotas)
      ? quota.raw.quotas
      : null) ||
    (conn?.providerSpecificData?.quotas &&
    typeof conn.providerSpecificData.quotas === "object" &&
    !Array.isArray(conn.providerSpecificData.quotas)
      ? conn.providerSpecificData.quotas
      : null);

  if (!rawSource) return [];

  const rawEntries = Object.entries(rawSource).filter(
    ([key, q]) => q && typeof q === "object" && !SUMMARY_KEY.test(key),
  );
  if (rawEntries.length === 0) return [];

  const byFamily = new Map();
  for (const fam of MODEL_FAMILY_CATALOG) {
    byFamily.set(fam.id, {
      id: fam.id,
      label: fam.label,
      dot: fam.dot,
      items: [],
      seenBaseKeys: new Set(),
    });
  }

  for (const [key, q] of rawEntries) {
    const isDisabledKey = /-disabled$/i.test(key) || q.disabled === true || q.unavailable === true;
    const baseKey = key.replace(/-disabled$/i, "").toLowerCase();
    const famId = classifyModelFamily(baseKey);
    const bucket = byFamily.get(famId) || byFamily.get("other");
    bucket.seenBaseKeys.add(baseKey);
    bucket.items.push({
      key,
      name: q.displayName || formatModelDisplayName(key),
      pct: isDisabledKey ? null : getRemainingPercentage(q),
      resetAt: q.resetAt || null,
      unavailable: isDisabledKey,
      reason: isDisabledKey ? "disabled" : null,
    });
  }

  // Append missing canonical models as dimmed unavailable items
  for (const fam of MODEL_FAMILY_CATALOG) {
    const bucket = byFamily.get(fam.id);
    for (const expectedKey of fam.expectedKeys) {
      const lk = expectedKey.toLowerCase();
      if (!bucket.seenBaseKeys.has(lk)) {
        bucket.items.push({
          key: expectedKey,
          name: formatModelDisplayName(expectedKey),
          pct: null,
          resetAt: null,
          unavailable: true,
          reason: "missing",
        });
      }
    }
  }

  const groups = [];
  for (const fam of MODEL_FAMILY_CATALOG) {
    const bucket = byFamily.get(fam.id);
    if (bucket.items.length === 0) continue;

    // Sort available first, then alphabetically
    bucket.items.sort((a, b) => {
      if (a.unavailable !== b.unavailable) return a.unavailable ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

    const availableCount = bucket.items.filter((item) => !item.unavailable).length;
    groups.push({
      id: bucket.id,
      label: bucket.label,
      dot: bucket.dot,
      availableCount,
      totalCount: bucket.items.length,
      items: bucket.items,
    });
  }

  return groups;
}
