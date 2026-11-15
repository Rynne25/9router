/**
 * Antigravity Account Tier Detection Utility
 * Shared between client (React) and server (Next.js API routes).
 */

const ARGON_OR_G1_PRO_REGEX = /(?:argon|orchestrator|g1[- ]?pro)/i;

/**
 * Tests whether a model identifier or quota name represents an Argon or G1 Pro model.
 * @param {unknown} val
 * @returns {boolean}
 */
export function isArgonOrG1ProKey(val) {
  if (!val) return false;
  return ARGON_OR_G1_PRO_REGEX.test(String(val));
}

/**
 * Detects whether an Antigravity connection has access to Argon or G1 Pro models.
 * @param {object} connection - Provider connection object
 * @param {object} [quotaEntry] - Optional live/cached quota object from ProviderLimits
 * @returns {boolean}
 */
export function hasArgonOrG1Pro(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return false;

  // 1. Check connection.providerSpecificData.quotas or connection.quotas
  const psdQuotas =
    connection?.providerSpecificData?.quotas ||
    connection?.providerSpecificData?.rawQuotas ||
    connection?.quotas;
  if (psdQuotas && typeof psdQuotas === "object") {
    if (Array.isArray(psdQuotas)) {
      if (
        psdQuotas.some((q) =>
          isArgonOrG1ProKey(q?.modelKey) ||
          isArgonOrG1ProKey(q?.id) ||
          isArgonOrG1ProKey(q?.name)
        )
      ) {
        return true;
      }
    } else {
      const keys = Object.keys(psdQuotas);
      if (keys.some((k) => isArgonOrG1ProKey(k))) {
        return true;
      }
    }
  }

  // 2. Check live / cached quotaData in ProviderLimits
  const qList = quotaEntry?.quotas;
  if (Array.isArray(qList)) {
    if (
      qList.some((q) =>
        isArgonOrG1ProKey(q?.modelKey) ||
        isArgonOrG1ProKey(q?.id) ||
        isArgonOrG1ProKey(q?.name)
      )
    ) {
      return true;
    }
  }

  const rawObj = quotaEntry?.raw?.quotas || quotaEntry?.raw?.models;
  if (rawObj && typeof rawObj === "object") {
    const keys = Object.keys(rawObj);
    if (keys.some((k) => isArgonOrG1ProKey(k))) {
      return true;
    }
  }

  // 3. Check models list if available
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

/**
 * Returns the resolved effective tier for an Antigravity account:
 * - "pro": Has Argon / G1 Pro latest models
 * - "pro_jiro": Pro tier without Argon / G1 Pro latest models
 * - "ultra": Ultra tier
 * - "enterprise": Enterprise tier
 * - "free": Free tier
 *
 * @param {object} connection
 * @param {object} [quotaEntry]
 * @returns {"pro" | "pro_jiro" | "ultra" | "enterprise" | "free"}
 */
export function getAntigravityEffectiveTier(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return "free";
  const rawTier = (
    connection?.providerSpecificData?.subscriptionTier ||
    connection?.providerSpecificData?.tier ||
    connection?.subscriptionTier ||
    connection?.tier ||
    "free"
  ).toLowerCase().trim();

  if (rawTier === "pro_jiro" || rawTier === "pro jiro" || rawTier === "pro-jiro") {
    return "pro_jiro";
  }
  if (rawTier === "enterprise" || rawTier.includes("enterprise")) return "enterprise";
  if (rawTier === "ultra" || rawTier.includes("ultra")) return "ultra";

  if (rawTier === "pro" || rawTier.includes("pro")) {
    return hasArgonOrG1Pro(connection, quotaEntry) ? "pro" : "pro_jiro";
  }

  return "free";
}

/**
 * Returns human-readable label for the tier
 * @param {"pro" | "pro_jiro" | "ultra" | "enterprise" | "free"} tier
 * @returns {string}
 */
export function getTierBadgeLabel(tier) {
  switch (tier) {
    case "pro":
      return "PRO";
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
