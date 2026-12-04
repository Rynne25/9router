/**
 * Antigravity Quota Telemetry, Model Availability & Tier Styling Helpers
 * Pure client-side helpers shared across AntigravityFleetHangar, AntigravityAccountCard, and ConnectionRow.
 */

const MODEL_FAMILY_CHIPS = [
  {
    id: "argon",
    label: "Argon",
    regex: /(?:^|[-_])argon(?:$|[-_])|g1pro_argon/i,
    tone: "border-indigo-300/30 bg-indigo-400/12 text-indigo-200",
  },
  {
    id: "neon",
    label: "Neon",
    regex: /(?:^|[-_])neon(?:$|[-_])/i,
    tone: "border-sky-300/30 bg-sky-400/12 text-sky-200",
  },
  {
    id: "carbon",
    label: "Carbon",
    regex: /(?:^|[-_])carbon(?:$|[-_])/i,
    tone: "border-cyan-300/30 bg-cyan-400/12 text-cyan-200",
  },
  {
    id: "hydrogen",
    label: "Hydrogen",
    regex: /(?:^|[-_])hydrogen(?:$|[-_])/i,
    tone: "border-teal-300/30 bg-teal-400/12 text-teal-200",
  },
  {
    id: "claude-5.5",
    label: "Claude 5.5",
    regex: /claude[-_a-z]*5[-.]5/i,
    tone: "border-amber-300/30 bg-amber-400/12 text-amber-200",
  },
  {
    id: "claude-4.6",
    label: "Claude 4.6",
    regex: /claude[-_a-z]*4[-.]6/i,
    tone: "border-violet-300/30 bg-violet-400/12 text-violet-200",
  },
];

const SUMMARY_KEY_SET = new Set([
  "gemini_session",
  "gemini_weekly",
  "gemini_argon_session",
  "gemini_argon_weekly",
  "gemini_carbon_session",
  "gemini_carbon_weekly",
  "gemini_neon_session",
  "gemini_neon_weekly",
  "g1pro_argon_session",
  "g1pro_argon_weekly",
  "claude_gpt_session",
  "claude_gpt_weekly",
]);

/**
 * Distinct Luminous Sapphire-Indigo tier badge & rail styles.
 * @param {string} tier
 */
export function getTierFoilStyle(tier) {
  switch (tier) {
    case "ultra":
      return {
        strip: "bg-amber-300/70",
        dot: "bg-amber-300",
        chip: "border border-amber-300/35 bg-amber-400/14 text-amber-200",
        rail: "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.55)]",
        cardGlow: "border-l-2 border-l-amber-300/80 shadow-[inset_1px_0_12px_rgba(251,191,36,0.14)]",
      };
    case "pro":
      return {
        strip: "bg-sky-300/70",
        dot: "bg-sky-300",
        chip: "border border-sky-300/35 bg-sky-400/14 text-sky-200",
        rail: "bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.55)]",
        cardGlow: "border-l-2 border-l-sky-300/80 shadow-[inset_1px_0_12px_rgba(56,189,248,0.14)]",
      };
    case "pro_jiro":
      return {
        strip: "bg-violet-300/70",
        dot: "bg-violet-300",
        chip: "border border-violet-300/35 bg-violet-400/15 text-violet-200",
        rail: "bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.55)]",
        cardGlow: "border-l-2 border-l-violet-300/80 shadow-[inset_1px_0_12px_rgba(167,139,250,0.15)]",
      };
    case "plus":
      return {
        strip: "bg-teal-300/70",
        dot: "bg-teal-300",
        chip: "border border-teal-300/35 bg-teal-400/14 text-teal-200",
        rail: "bg-teal-400 shadow-[0_0_10px_rgba(45,212,191,0.55)]",
        cardGlow: "border-l-2 border-l-teal-300/80 shadow-[inset_1px_0_12px_rgba(45,212,191,0.14)]",
      };
    case "enterprise":
      return {
        strip: "bg-emerald-300/70",
        dot: "bg-emerald-300",
        chip: "border border-emerald-300/35 bg-emerald-400/14 text-emerald-200",
        rail: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.55)]",
        cardGlow: "border-l-2 border-l-emerald-300/80 shadow-[inset_1px_0_12px_rgba(52,211,153,0.14)]",
      };
    case "free":
    default:
      return {
        strip: "bg-slate-400/40",
        dot: "bg-slate-400",
        chip: "border border-slate-400/25 bg-slate-400/10 text-slate-300",
        rail: "bg-slate-400/60 shadow-[0_0_8px_rgba(148,163,184,0.35)]",
        cardGlow: "border-l-2 border-l-slate-400/35 shadow-[inset_1px_0_12px_rgba(148,163,184,0.06)]",
      };
  }
}

/**
 * Format timestamp into concise countdown: e.g. "4h 20m", "45m", "3d 2h"
 * @param {string|Date|null} resetAt
 * @param {number} nowMs
 * @returns {string|null}
 */
export function formatResetCountdown(resetAt, nowMs) {
  if (!resetAt || !nowMs) return null;
  const diffMs = new Date(resetAt).getTime() - nowMs;
  if (diffMs <= 0 || !Number.isFinite(diffMs)) return null;
  const totalMins = Math.ceil(diffMs / 60000);
  if (totalMins < 60) return `${totalMins}m`;
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return remMins > 0 ? `${totalHours}h ${remMins}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function computeQuotaPercentage(q) {
  if (!q || typeof q !== "object") return null;
  if (typeof q.remainingPercentage === "number" && Number.isFinite(q.remainingPercentage)) {
    return Math.max(0, Math.min(100, Math.round(q.remainingPercentage)));
  }
  if (typeof q.percentage === "number" && Number.isFinite(q.percentage)) {
    return Math.max(0, Math.min(100, Math.round(q.percentage)));
  }
  if (typeof q.total === "number" && q.total > 0 && typeof q.used === "number") {
    return Math.max(0, Math.min(100, Math.round(((q.total - q.used) / q.total) * 100)));
  }
  return null;
}

function isDisabledQuotaEntry(key, val) {
  const lowerKey = String(key || "").toLowerCase();
  if (!lowerKey || lowerKey.includes("-disabled") || lowerKey.endsWith("_disabled")) {
    return true;
  }
  if (val && typeof val === "object" && val.disabled === true) {
    return true;
  }
  return false;
}

function mergeQuotaMap(connection, quotaEntry) {
  const merged = new Map();

  const ingestObject = (obj) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
    for (const [k, v] of Object.entries(obj)) {
      if (!v || typeof v !== "object") continue;
      if (isDisabledQuotaEntry(k, v)) continue;
      merged.set(k, { modelKey: k, ...v });
    }
  };

  const ingestArray = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const key = item.modelKey || item.id || item.name;
      if (!key || isDisabledQuotaEntry(key, item)) continue;
      merged.set(key, { modelKey: key, ...item });
    }
  };

  // Lower priority first: stored connection quotas
  const storedRaw = connection?.providerSpecificData?.rawQuotas;
  const storedQuotas = connection?.providerSpecificData?.quotas || connection?.quotas;
  if (Array.isArray(storedRaw)) ingestArray(storedRaw);
  else ingestObject(storedRaw);
  if (Array.isArray(storedQuotas)) ingestArray(storedQuotas);
  else ingestObject(storedQuotas);

  // Higher priority: live fetched quotaEntry (both raw map and parsed array)
  const liveRaw = quotaEntry?.raw?.quotas;
  if (Array.isArray(liveRaw)) ingestArray(liveRaw);
  else ingestObject(liveRaw);

  const liveParsed = quotaEntry?.quotas;
  if (Array.isArray(liveParsed)) ingestArray(liveParsed);
  else ingestObject(liveParsed);

  return merged;
}

function pickWindowFromEntries(entries) {
  if (!entries || entries.length === 0) return null;
  let best = null;
  for (const item of entries) {
    const pct = computeQuotaPercentage(item);
    if (pct === null) continue;
    if (!best || pct < best.percentage) {
      best = {
        percentage: pct,
        resetAt: item.resetAt || null,
      };
    }
  }
  return best;
}

function findFirstMatch(map, keys) {
  for (const k of keys) {
    const entry = map.get(k);
    if (entry) {
      const pct = computeQuotaPercentage(entry);
      if (pct !== null) {
        return {
          percentage: pct,
          resetAt: entry.resetAt || null,
        };
      }
    }
  }
  return null;
}

/**
 * Extract structured Antigravity telemetry:
 * - Separate Gemini (5h session + weekly) and Claude (5h session + weekly) windows
 * - Compact list of available model chips (Argon / Neon / Carbon / Hydrogen / Claude 5.5 / Claude 4.6)
 * - Sorting metrics: minRemainingPct & soonestResetMs
 *
 * @param {object} connection
 * @param {object|null} quotaEntry
 * @param {number} [nowMs]
 */
export function extractAntigravityQuotaTelemetry(connection, quotaEntry = null, nowMs = 0) {
  const mergedMap = mergeQuotaMap(connection, quotaEntry);
  const allEntries = Array.from(mergedMap.values());

  // 1. Gemini 5h & Weekly
  let geminiSession = findFirstMatch(mergedMap, [
    "gemini_session",
    "gemini_argon_session",
    "gemini_carbon_session",
    "gemini_neon_session",
    "g1pro_argon_session",
  ]);
  const geminiWeekly = findFirstMatch(mergedMap, [
    "gemini_weekly",
    "gemini_argon_weekly",
    "gemini_carbon_weekly",
    "gemini_neon_weekly",
    "g1pro_argon_weekly",
  ]);

  if (!geminiSession) {
    const geminiPerModel = allEntries.filter((q) => {
      const k = String(q.modelKey || "").toLowerCase();
      return (
        !SUMMARY_KEY_SET.has(k) &&
        !k.includes("image") &&
        (k.startsWith("gemini") ||
          k.includes("argon") ||
          k.includes("neon") ||
          k.includes("carbon") ||
          k.includes("hydrogen"))
      );
    });
    geminiSession = pickWindowFromEntries(geminiPerModel);
  }

  // 2. Claude 5h & Weekly
  let claudeSession = findFirstMatch(mergedMap, ["claude_gpt_session", "claude_session"]);
  const claudeWeekly = findFirstMatch(mergedMap, ["claude_gpt_weekly", "claude_weekly"]);

  if (!claudeSession) {
    const claudePerModel = allEntries.filter((q) => {
      const k = String(q.modelKey || "").toLowerCase();
      return !SUMMARY_KEY_SET.has(k) && k.startsWith("claude");
    });
    claudeSession = pickWindowFromEntries(claudePerModel);
  }

  // 3. Available model family chips (derived from non-disabled quota keys + models list)
  const keyPool = new Set(mergedMap.keys());
  const rawModelsObj = quotaEntry?.raw?.models;
  if (rawModelsObj && typeof rawModelsObj === "object") {
    for (const [k, v] of Object.entries(rawModelsObj)) {
      if (!isDisabledQuotaEntry(k, v)) keyPool.add(k);
    }
  }
  const connModels = connection?.providerSpecificData?.models || connection?.models;
  if (Array.isArray(connModels)) {
    for (const m of connModels) {
      const id = typeof m === "string" ? m : m?.id || m?.name || "";
      if (id && !isDisabledQuotaEntry(id, m)) keyPool.add(id);
    }
  }

  const availableModels = [];
  const allKeysArr = Array.from(keyPool);
  for (const def of MODEL_FAMILY_CHIPS) {
    if (allKeysArr.some((k) => def.regex.test(k))) {
      availableModels.push({
        id: def.id,
        label: def.label,
        tone: def.tone,
      });
    }
  }

  // 4. Aggregate sorting metrics
  const windows = [geminiSession, geminiWeekly, claudeSession, claudeWeekly].filter(Boolean);
  const pcts = windows
    .map((w) => w.percentage)
    .filter((p) => typeof p === "number" && Number.isFinite(p));
  const minRemainingPct = pcts.length > 0 ? Math.min(...pcts) : null;

  const refNow = nowMs > 0 ? nowMs : 0;
  let soonestResetMs = Infinity;
  for (const w of windows) {
    if (!w.resetAt) continue;
    const ts = new Date(w.resetAt).getTime();
    if (Number.isFinite(ts) && ts > refNow && ts < soonestResetMs) {
      soonestResetMs = ts;
    }
  }

  const hasPerModelData = allEntries.some((q) => {
    const k = String(q.modelKey || "").toLowerCase();
    return !SUMMARY_KEY_SET.has(k);
  });

  const hasAnyData = windows.length > 0 || hasPerModelData;

  return {
    gemini: {
      session: geminiSession,
      weekly: geminiWeekly,
    },
    claude: {
      session: claudeSession,
      weekly: claudeWeekly,
    },
    // Backwards-compatible summary fields
    session: geminiSession || claudeSession || null,
    weekly: geminiWeekly || claudeWeekly || null,
    availableModels,
    hasAnyData,
    hasPerModelData,
    minRemainingPct,
    soonestResetMs,
  };
}
