/**
 * Antigravity Account Tier Detection Utility
 * Shared between client (React) and server (Next.js API routes).
 */

const PRO_CAPABILITY_MODEL_REGEX = /(?:argon|neon|carbon|orchestrator|g1[- ]?pro|claude-(?:opus|sonnet)-5-5)/i;

/**
 * Tests whether a model identifier is a disabled placeholder (e.g. "gemini-4-argon-disabled").
 * Disabled entries must never count as capability evidence.
 * @param {unknown} val
 * @returns {boolean}
 */
export function isDisabledModelKey(val) {
  if (!val) return false;
  return String(val).trim().toLowerCase().endsWith("-disabled");
}

/**
 * Tests whether a model identifier or quota name represents a Pro-exclusive capability
 * (Argon, Neon, Carbon, Orchestrator, G1 Pro, or Claude 5.5).
 * @param {unknown} val
 * @returns {boolean}
 */
export function isArgonOrG1ProKey(val) {
  if (!val) return false;
  const str = String(val).trim();
  if (!str || isDisabledModelKey(str)) return false;
  return PRO_CAPABILITY_MODEL_REGEX.test(str);
}

function hasQuotaCollectionEntries(collection) {
  if (!collection || typeof collection !== "object") return false;
  if (Array.isArray(collection)) return collection.length > 0;
  return Object.keys(collection).length > 0;
}

function quotaCollectionHasProKey(collection) {
  if (!collection || typeof collection !== "object") return false;
  if (Array.isArray(collection)) {
    return collection.some(
      (q) =>
        isArgonOrG1ProKey(q?.modelKey) ||
        isArgonOrG1ProKey(q?.id) ||
        isArgonOrG1ProKey(q?.name)
    );
  }
  return Object.keys(collection).some((k) => isArgonOrG1ProKey(k));
}

function hasPopulatedQuotas(connection, quotaEntry = null) {
  if (hasQuotaCollectionEntries(quotaEntry?.quotas)) return true;
  if (hasQuotaCollectionEntries(quotaEntry?.raw?.quotas)) return true;
  if (hasQuotaCollectionEntries(quotaEntry?.raw?.models)) return true;
  if (hasQuotaCollectionEntries(connection?.providerSpecificData?.quotas)) return true;
  if (hasQuotaCollectionEntries(connection?.providerSpecificData?.rawQuotas)) return true;
  if (hasQuotaCollectionEntries(connection?.quotas)) return true;
  return false;
}

/**
 * Detects whether an Antigravity connection has real per-model quota access to
 * Argon, Neon, Carbon, G1 Pro, or Claude 5.5 models.
 * @param {object} connection - Provider connection object
 * @param {object} [quotaEntry] - Optional live/cached quota object from ProviderLimits
 * @returns {boolean}
 */
export function hasArgonOrG1Pro(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return false;

  // 1. Prefer live/fresh quotaEntry snapshot when populated (overrides stale persisted quotas)
  const qList = quotaEntry?.quotas;
  const rawObj = quotaEntry?.raw?.quotas || quotaEntry?.raw?.models;
  const hasLiveQuotas = hasQuotaCollectionEntries(qList) || hasQuotaCollectionEntries(rawObj);
  if (hasLiveQuotas) {
    if (quotaCollectionHasProKey(qList)) return true;
    if (quotaCollectionHasProKey(rawObj)) return true;
    return false;
  }

  // 2. Check persisted connection quotas
  const psdQuotas =
    connection?.providerSpecificData?.quotas ||
    connection?.providerSpecificData?.rawQuotas ||
    connection?.quotas;
  if (quotaCollectionHasProKey(psdQuotas)) {
    return true;
  }

  // 3. Check models list if available (disabled entries already excluded by isArgonOrG1ProKey)
  const models = connection?.providerSpecificData?.models || connection?.models;
  if (Array.isArray(models)) {
    if (
      models.some((m) => {
        const id = typeof m === "string" ? m : m?.id || m?.name || "";
        return isArgonOrG1ProKey(id);
      })
    ) {
      return true;
    }
  }

  return false;
}

function isPaidSessionQuotaKey(key, quotaObj = null, allQuotas = null) {
  const lk = String(key || "").toLowerCase();
  if (!lk) return false;

  // Explicit 5h Claude rolling session quota (never present on free-tier accounts)
  if (lk.includes("claude") && lk.includes("session")) {
    return true;
  }

  // Gemini 5h session quota: on free-tier accounts, gemini_session mirrors the multi-day weekly reset
  if ((lk === "gemini_session" || lk === "gemini_argon_session") && quotaObj && typeof quotaObj === "object") {
    const resetAt = quotaObj.resetAt ? new Date(quotaObj.resetAt).getTime() : 0;
    const weeklyResetAt = allQuotas?.gemini_weekly?.resetAt
      ? new Date(allQuotas.gemini_weekly.resetAt).getTime()
      : 0;
    const SIX_AND_HALF_HOURS_MS = 6.5 * 60 * 60 * 1000;
    if (resetAt > 0 && resetAt - Date.now() <= SIX_AND_HALF_HOURS_MS) {
      if (!weeklyResetAt || Math.abs(weeklyResetAt - resetAt) > 60 * 60 * 1000) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Detects whether an Antigravity connection has access to paid 5h Claude/session quotas.
 * Free tier Google Antigravity accounts only have weekly quotas (including claude_gpt_weekly at 0%
 * and multi-day gemini_session) and do not have claude_gpt_session.
 * @param {object} connection
 * @param {object} [quotaEntry]
 * @returns {boolean}
 */
export function hasClaudeOrSessionQuota(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return false;

  // Check quotaEntry
  const qList = quotaEntry?.quotas;
  if (qList && typeof qList === "object") {
    if (Array.isArray(qList)) {
      if (qList.some((q) => isPaidSessionQuotaKey(q?.modelKey || q?.id || q?.name, q, null))) {
        return true;
      }
    } else {
      for (const [k, v] of Object.entries(qList)) {
        if (isPaidSessionQuotaKey(k, v, qList)) {
          return true;
        }
      }
    }
  }

  // Check connection quotas
  const connQuotas =
    connection?.providerSpecificData?.quotas ||
    connection?.providerSpecificData?.rawQuotas ||
    connection?.quotas;
  if (connQuotas && typeof connQuotas === "object") {
    if (Array.isArray(connQuotas)) {
      if (connQuotas.some((q) => isPaidSessionQuotaKey(q?.modelKey || q?.id || q?.name, q, null))) {
        return true;
      }
    } else {
      for (const [k, v] of Object.entries(connQuotas)) {
        if (isPaidSessionQuotaKey(k, v, connQuotas)) {
          return true;
        }
      }
    }
  }

  return false;
}

function classifyProVsJiro(connection, quotaEntry) {
  return hasArgonOrG1Pro(connection, quotaEntry) ? "pro" : "pro_jiro";
}

function classifySubscriptionTierString(raw, connection, quotaEntry) {
  if (!raw) return null;
  if (raw === "pro_jiro" || raw === "pro jiro" || raw === "pro-jiro") return "pro_jiro";
  if (raw.includes("enterprise")) return "enterprise";
  if (raw.includes("ultra")) return "ultra";
  if (raw.includes("plus") || raw.includes("g1-plus")) return "plus";
  if (
    raw === "free" ||
    raw === "free-tier" ||
    raw.includes("free-tier") ||
    raw.includes("starter") ||
    raw.includes("legacy")
  ) {
    return "free";
  }
  if (
    raw.includes("pro") ||
    raw.includes("advanced") ||
    raw.includes("premium") ||
    raw.includes("google-one") ||
    raw.includes("g1-pro")
  ) {
    return classifyProVsJiro(connection, quotaEntry);
  }
  return null;
}

/**
 * Returns the resolved effective tier for an Antigravity account:
 * - "pro": paidTier g1-pro-tier AND real per-model quota for Argon/Neon/Carbon or Claude 5.5
 * - "pro_jiro": paidTier g1-pro-tier without those (Hydrogen + Claude 4.6)
 * - "plus": paidTier g1-plus-tier
 * - "ultra": Ultra tier
 * - "enterprise": Enterprise tier
 * - "free": paidTier free-tier (or missing paidTier)
 *
 * @param {object} connection
 * @param {object} [quotaEntry]
 * @returns {"pro" | "pro_jiro" | "plus" | "ultra" | "enterprise" | "free"}
 */
export function getAntigravityEffectiveTier(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return "free";

  // 1. Authoritative subscription info from Google loadCodeAssist (overrides stale psd.tier/subscriptionTier)
  const subInfo =
    quotaEntry?.subscriptionInfo ||
    quotaEntry?.raw?.subscriptionInfo ||
    connection?.providerSpecificData?.subscriptionInfo;

  if (subInfo && typeof subInfo === "object") {
    const paidRaw = (subInfo?.paidTier?.id || subInfo?.paidTier?.name || "").toLowerCase().trim();
    if (paidRaw) {
      const resolved = classifySubscriptionTierString(paidRaw, connection, quotaEntry);
      if (resolved) return resolved;
    }

    const currentRaw = (subInfo?.currentTier?.id || subInfo?.currentTier?.name || "").toLowerCase().trim();
    if (currentRaw) {
      const resolved = classifySubscriptionTierString(currentRaw, connection, quotaEntry);
      if (resolved) return resolved;
    }

    // subscriptionInfo present without a paid tier => authoritative free
    return "free";
  }

  // 1b. Explicit plan string on live quotaEntry when subscriptionInfo is absent
  const planRaw = (quotaEntry?.plan || "").toLowerCase().trim();
  if (planRaw && planRaw !== "unknown") {
    const resolved = classifySubscriptionTierString(planRaw, connection, quotaEntry);
    if (resolved) return resolved;
  }

  // 2. Explicit raw tier from connection or providerSpecificData (only when no subscriptionInfo/plan)
  const rawTier = (
    connection?.providerSpecificData?.subscriptionTier ||
    connection?.providerSpecificData?.tier ||
    connection?.subscriptionTier ||
    connection?.tier ||
    ""
  ).toLowerCase().trim();

  if (rawTier === "pro_jiro" || rawTier === "pro jiro" || rawTier === "pro-jiro") {
    return "pro_jiro";
  }
  if (rawTier === "enterprise" || rawTier.includes("enterprise")) return "enterprise";
  if (rawTier === "ultra" || rawTier.includes("ultra")) return "ultra";
  if (rawTier === "plus" || rawTier.includes("plus") || rawTier === "g1-plus" || rawTier === "g1-plus-tier") {
    return "plus";
  }
  if (rawTier === "pro" || rawTier.includes("pro") || rawTier === "g1-pro" || rawTier === "g1-pro-tier") {
    if (hasPopulatedQuotas(connection, quotaEntry) && !hasArgonOrG1Pro(connection, quotaEntry)) {
      return "pro_jiro";
    }
    return "pro";
  }

  // 3. Heuristic deduction when no subscriptionInfo and no explicit paid rawTier
  if (hasArgonOrG1Pro(connection, quotaEntry)) {
    return "pro";
  }

  // 4. Heuristic deduction: paid 5h Claude/session rolling windows -> PRO JIRO
  if (hasClaudeOrSessionQuota(connection, quotaEntry)) {
    return "pro_jiro";
  }

  return "free";
}

/**
 * Returns human-readable label for the tier
 * @param {"pro" | "plus" | "pro_jiro" | "ultra" | "enterprise" | "free"} tier
 * @returns {string}
 */
export function getTierBadgeLabel(tier) {
  switch (tier) {
    case "pro":
      return "PRO";
    case "plus":
      return "PLUS";
    case "pro_jiro":
      return "PRO JIRO";
    case "ultra":
      return "ULTRA";
    case "enterprise":
      return "ENTERPRISE";
    case "free":
    default:
      return "FREE";
  }
}
