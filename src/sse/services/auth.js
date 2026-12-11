import { orderBySoonestReset, getQuotaSnapshot } from "./quotaResetOrder.js";
import { getProviderConnections, getProviderConnectionById, validateApiKey, updateProviderConnection, getSettings, getProxyPools } from "@/lib/localDb";
import { resolveConnectionProxyConfig, pickProxyPoolId } from "@/lib/network/connectionProxy";
import {
  formatRetryAfter,
  checkFallbackError,
  isModelUnsupportedError,
  isModelLockActive,
  buildModelLockUpdate,
  getEarliestModelLockUntil,
} from "open-sse/services/accountFallback.js";
import { MAX_RATE_LIMIT_COOLDOWN_MS } from "open-sse/config/errorConfig.js";
import { getModelUpstreamId } from "open-sse/config/providerModels.js";
import { stripThinkingSuffix } from "open-sse/translator/concerns/thinkingUnified.js";

function normalizeAIStudioBaseModel(model) {
  if (!model) return model;
  const upstream = getModelUpstreamId("aistudio2api", model) || model;
  return stripThinkingSuffix(upstream) || upstream;
}
import { resolveProviderId, FREE_PROVIDERS } from "@/shared/constants/providers.js";
import {
  getAntigravityQuotaCache,
  getAntigravityModelQuota,
  isAntigravityModelSupported,
  isAntigravityQuotaExhausted,
} from "./antigravityQuota.js";
import {
  isSyntheticLockKey,
  normalizeEligibilityModelId,
  isConnectionEligibleForModel,
  markModelUnsupportedForConnection,
  clearModelUnsupportedForConnection,
} from "./modelEligibility.js";
import {
  getPinnedConnection,
  pinConnection,
  unpinConnection,
  unpinConnectionById,
  getAccountEwmaLatency,
} from "./cacheAffinity.js";
import * as log from "../utils/logger.js";

// Mutex to prevent race conditions during account selection
let selectionMutex = Promise.resolve();

// In-memory tracking for round-robin recency/counts (avoids blocking SQLite writes on hot path)
const ramSelectionState = new Map();

export function resetRamSelectionStateForTests() {
  ramSelectionState.clear();
}

function getEffectiveSelectionMeta(conn) {
  const ram = ramSelectionState.get(conn.id);
  if (!ram) {
    return {
      lastUsedAt: conn.lastUsedAt || null,
      consecutiveUseCount: conn.consecutiveUseCount || 0,
    };
  }
  const dbTs = conn.lastUsedAt ? new Date(conn.lastUsedAt).getTime() : 0;
  const ramTs = ram.lastUsedAt ? new Date(ram.lastUsedAt).getTime() : 0;
  return ramTs >= dbTs
    ? { lastUsedAt: ram.lastUsedAt, consecutiveUseCount: ram.consecutiveUseCount }
    : { lastUsedAt: conn.lastUsedAt || null, consecutiveUseCount: conn.consecutiveUseCount || 0 };
}

function getPendingAccountLoad(connectionId) {
  const entry = global._pendingRequests?.byAccount?.[connectionId];
  if (typeof entry === "number") return entry;
  if (entry && typeof entry === "object") {
    let total = 0;
    for (const count of Object.values(entry)) {
      if (typeof count === "number" && count > 0) total += count;
    }
    return total;
  }
  return 0;
}

function sortByLeastBusyAndEwma(connections) {
  return [...connections].sort((a, b) => {
    const busyDiff = getPendingAccountLoad(a.id) - getPendingAccountLoad(b.id);
    if (busyDiff !== 0) return busyDiff;
    const ewmaA = getAccountEwmaLatency(a.id) ?? 0;
    const ewmaB = getAccountEwmaLatency(b.id) ?? 0;
    if (ewmaA !== ewmaB) return ewmaA - ewmaB;
    return (a.priority || 999) - (b.priority || 999);
  });
}

export function extractValidationUrl(errorText, meta = {}) {
  if (meta?.validationUrl && typeof meta.validationUrl === "string") {
    return meta.validationUrl;
  }
  if (!errorText) return null;
  const raw = typeof errorText === "string" ? errorText : JSON.stringify(errorText);
  try {
    const parsed = JSON.parse(raw);
    const direct =
      parsed?.validation_url ||
      parsed?.validationUrl ||
      parsed?.error?.validation_url ||
      parsed?.error?.validationUrl ||
      parsed?.context?.verificationUrl;
    if (typeof direct === "string" && direct) return direct;
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        const u =
          d?.validation_url ||
          d?.validationUrl ||
          d?.metadata?.validation_url ||
          d?.metadata?.validationUrl ||
          d?.metadata?.verification_url ||
          d?.metadata?.appeal_url ||
          d?.metadata?.appealUrl;
        if (typeof u === "string" && u) return u;
      }
    }
  } catch {
    // Fall back to regex extraction below
  }
  const match =
    raw.match(/https:\/\/(?:accounts\.google\.com|support\.google\.com)[^\s"'<>)]*(?:verify|validation|challenge|signin)[^\s"'<>)]*/i) ||
    raw.match(/https:\/\/forms\.gle\/[^\s"'<>)]+/i) ||
    raw.match(/https:\/\/[^\s"'<>)]*(?:verify|validation|challenge)[^\s"'<>)]*/i);
  return match ? match[0] : null;
}

const GITHUB_MONTHLY_USAGE_LIMIT = "you've reached your additional usage limit for your plan";

/**
 * Check whether a connection supports the requested model based on its
 * per-connection capability lists, fetched availableModels, modelLimits,
 * and runtime unsupported-model cache.
 * Does not mutate or disable the connection itself.
 */
export function isConnectionModelSupported(connection, model) {
  return isConnectionEligibleForModel(connection, model).eligible;
}

function githubMonthlyResetMs(status, errorText, provider) {
  if (resolveProviderId(provider) !== "github" || Number(status) !== 402) return null;
  if (!String(errorText || "").toLowerCase().includes(GITHUB_MONTHLY_USAGE_LIMIT)) return null;
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
}

/**
 * Get provider credentials from localDb
 * Filters out unavailable accounts and returns the selected account based on strategy
 * @param {string} provider - Provider name
 * @param {Set<string>|string|null} excludeConnectionIds - Connection ID(s) to exclude (for retry with next account)
 * @param {string|null} model - Model name for per-model rate limit filtering
 */
export async function getProviderCredentials(provider, excludeConnectionIds = null, model = null, options = {}) {
  // Normalize to Set for consistent handling
  const excludeSet = excludeConnectionIds instanceof Set
    ? excludeConnectionIds
    : (excludeConnectionIds ? new Set([excludeConnectionIds]) : new Set());
  const preferredConnectionId = options?.preferredConnectionId || null;
  const requestedModel = options?.requestedModel || model;
  // Acquire mutex to prevent race conditions
  const currentMutex = selectionMutex;
  let resolveMutex;
  selectionMutex = new Promise(resolve => { resolveMutex = resolve; });

  try {
    await currentMutex;

    // Resolve alias to provider ID (e.g., "kc" -> "kilocode")
    const providerId = resolveProviderId(provider);

    // Inject a virtual connection for no-auth free providers (with optional proxy pool from settings)
    if (FREE_PROVIDERS[providerId]?.noAuth) {
      const settings = await getSettings();
      const override = (settings.providerStrategies || {})[providerId] || {};
      const strategy = override.rotateStrategy || "none";
      let pickedId = override.proxyPoolId || null;
      if (strategy !== "none") {
        const allPools = await getProxyPools({ isActive: true });
        const poolIds = allPools.filter(p => p.proxyUrl).map(p => p.id);
        pickedId = pickProxyPoolId(poolIds, strategy, providerId);
      }
      const resolvedProxy = await resolveConnectionProxyConfig({ proxyPoolId: pickedId || "" });
      return {
        id: "noauth",
        connectionName: "Public",
        isActive: true,
        accessToken: "public",
        providerSpecificData: {
          connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,
          connectionProxyUrl: resolvedProxy.connectionProxyUrl,
          connectionNoProxy: resolvedProxy.connectionNoProxy,
          connectionProxyPoolId: resolvedProxy.proxyPoolId || null,
          vercelRelayUrl: resolvedProxy.vercelRelayUrl || "",
          strictProxy: resolvedProxy.strictProxy === true,
        },
      };
    }

    const connections = await getProviderConnections({ provider: providerId, isActive: true });
    log.debug("AUTH", `${provider} | total connections: ${connections.length}, excludeIds: ${excludeSet.size > 0 ? [...excludeSet].join(",") : "none"}, model: ${model || "any"}`);

    if (connections.length === 0) {
      log.warn("AUTH", `No credentials for ${provider}`);
      return null;
    }

    // Antigravity quota cache is lazy: only populated after that account returns 409/429
    // or when quota is refreshed.
    const isAntigravity = providerId === "antigravity";
    const antigravityQuotaCache = isAntigravity && model ? getAntigravityQuotaCache() : null;
    const targetModel = requestedModel || model;
    const checkEligibility = Boolean(targetModel && !isSyntheticLockKey(targetModel));
    let ineligibleCount = 0;

    let skippedUnsupported = 0;
    let skippedExhausted = 0;

    const resolveLockModel = (m) => (providerId === "aistudio2api" && m ? normalizeAIStudioBaseModel(m) : m);
    const isConnLocked = (c, m) => {
      if (isModelLockActive(c, m)) return true;
      const baseM = resolveLockModel(m);
      return Boolean(baseM && baseM !== m && isModelLockActive(c, baseM));
    };

    // Filter out model-locked, excluded, unsupported, and quota-exhausted connections
    // WITHOUT disabling the account toggle (other models on the same account still work).
    let availableConnections = connections.filter(c => {
      if (excludeSet.has(c.id)) return false;
      if (isConnLocked(c, model)) return false;
      // AIStudio2API: skip accounts that require verification, are restricted, or are disabled
      // Note: state === "busy" means the account is healthy and serving a concurrent request.
      if (providerId === "aistudio2api") {
        const psd = c.providerSpecificData || {};
        const isIndividual = Boolean(psd.aistudioAccount) && !psd.isPoolConnection;
        if (
          psd.verificationRequired === true ||
          psd.enabled === false ||
          c.testStatus === "verification_required" ||
          c.testStatus === "disabled" ||
          c.testStatus === "restricted" ||
          (isIndividual && psd.state && psd.state !== "ready" && psd.state !== "busy")
        ) {
          log.debug("AUTH", `aistudio2api | skip account ${psd.aistudioAccount || c.name || c.id?.slice(0, 8)} (state=${psd.state || c.testStatus}, verificationRequired=${Boolean(psd.verificationRequired)})`);
          return false;
        }
      }
      if (checkEligibility) {
        const eligibility = isConnectionEligibleForModel(c, targetModel, {
          providerId,
          isAntigravityModelSupported,
        });
        if (!eligibility.eligible) {
          ineligibleCount++;
          skippedUnsupported++;
          const account = c.id?.slice(0, 8) || "unknown";
          log.debug("AG_QUOTA", `${account} | UNSUPPORTED ${targetModel} (${eligibility.reason}) — skip account for this model`);
          return false;
        }
      }
      // Antigravity: skip if live or persisted quota is exhausted (0%)
      if (isAntigravity && model && !isSyntheticLockKey(model)) {
        const { exhausted, resetAt } = isAntigravityQuotaExhausted(c.id, model, c);
        if (exhausted) {
          skippedExhausted++;
          const account = c.id?.slice(0, 8) || "unknown";
          log.debug("AG_QUOTA", `${account} | CACHE_BLOCK ${model} — skip upstream${resetAt ? ` until ${resetAt}` : " (0% quota)"}`);
          return false;
        }
      }
      return true;
    });

    if (isAntigravity && (skippedUnsupported > 0 || skippedExhausted > 0)) {
      log.debug("AG_QUOTA", `${targetModel || model} | filtered ${skippedUnsupported} unsupported, ${skippedExhausted} cache-blocked (${availableConnections.length}/${connections.length} ready)`);
    }

    // AIStudio2API: prefer individual accounts over Pool connections so 9Router tracks per-account
    // cooldowns/telemetry accurately, and prefer idle ("ready") accounts over currently "busy" ones.
    // Pool connections remain available as automatic fallback when all individual accounts are locked/excluded.
    if (providerId === "aistudio2api" && availableConnections.length > 1) {
      const individualConns = availableConnections.filter(
        c => Boolean(c.providerSpecificData?.aistudioAccount) && !c.providerSpecificData?.isPoolConnection
      );
      if (individualConns.length > 0) {
        const readyIndividual = individualConns.filter(c => c.providerSpecificData?.state !== "busy");
        availableConnections = readyIndividual.length > 0 ? readyIndividual : individualConns;
      }
    }

    log.debug("AUTH", `${provider} | available: ${availableConnections.length}/${connections.length}`);
    connections.forEach(c => {
      const excluded = excludeSet.has(c.id);
      const locked = isConnLocked(c, model);
      if (excluded || locked) {
        const lockUntil = getEarliestModelLockUntil(c);
        log.debug("AUTH", `  → ${c.id?.slice(0, 8)} | ${excluded ? "excluded" : ""} ${locked ? `modelLocked(${model}) until ${lockUntil}` : ""}`);
      }
    });

    if (availableConnections.length === 0) {
      // Find earliest persistent lock or lazy Antigravity quota-cache reset for retry timing.
      const lockedConns = connections.filter(c => isConnLocked(c, model));
      const expiries = lockedConns.map(c => getEarliestModelLockUntil(c)).filter(Boolean);
      if (isAntigravity && model && antigravityQuotaCache) {
        connections.forEach((c) => {
          const connQuotas = antigravityQuotaCache.get(c.id);
          const quota = getAntigravityModelQuota(connQuotas, model) || connQuotas?.[model];
          const resetAt = quota?.resetAt;
          if (resetAt && new Date(resetAt).getTime() > Date.now()) expiries.push(resetAt);
        });
      }
      const earliest = expiries.sort()[0] || null;
      if (earliest) {
        const earliestConn = lockedConns[0];
        log.warn("AUTH", `${provider} | all ${connections.length} accounts locked for ${model || "all"} (${formatRetryAfter(earliest)}) | lastError=${earliestConn?.lastError?.slice(0, 50)}`);
        return {
          allRateLimited: true,
          retryAfter: earliest,
          retryAfterHuman: formatRetryAfter(earliest),
          lastError: earliestConn?.lastError || null,
          lastErrorCode: earliestConn?.errorCode || null
        };
      }
      if (ineligibleCount > 0 && ineligibleCount === connections.length) {
        log.warn("AUTH", `${provider} | all ${connections.length} accounts ineligible/unsupported for ${targetModel || model}`);
      } else {
        log.warn("AUTH", `${provider} | all ${connections.length} accounts unavailable`);
      }
      return null;
    }

    const settings = await getSettings();
    // Per-provider strategy overrides global setting
    const providerOverride = (settings.providerStrategies || {})[providerId] || {};
    const strategy = providerOverride.fallbackStrategy || settings.fallbackStrategy || "fill-first";
    const sessionId = options?.sessionId || null;
    const cacheAffinityEnabled =
      providerOverride.sessionCacheAffinity !== false &&
      settings.sessionCacheAffinity !== false &&
      strategy !== "soonest-reset";

    let connection;
    // Pin to preferred connection if specified and available
    if (preferredConnectionId) {
      connection = availableConnections.find((c) => c.id === preferredConnectionId);
      if (connection) {
        log.info("AUTH", `${provider} | pinned to ${connection.id?.slice(0, 8)} (${connection.name || connection.email || "unnamed"})`);
      }
    }
    // Session Cache-Affinity: keep conversation on pinned connection until 429/disabled/exhausted
    if (!connection && sessionId && cacheAffinityEnabled) {
      const pinnedId = getPinnedConnection(sessionId);
      if (pinnedId) {
        const pinnedConn = availableConnections.find((c) => c.id === pinnedId);
        if (pinnedConn) {
          connection = pinnedConn;
          log.debug("AUTH", `${provider} | session affinity hit ${connection.id?.slice(0, 8)}`);
        } else if (connections.some((c) => c.id === pinnedId)) {
          // Pinned account for this provider is excluded/locked/exhausted/disabled -> release pin
          unpinConnection(sessionId);
        }
      }
    }

    if (connection) {
      // Already selected via preferredConnectionId or session cache-affinity; update RAM recency
      const meta = getEffectiveSelectionMeta(connection);
      ramSelectionState.set(connection.id, {
        lastUsedAt: new Date().toISOString(),
        consecutiveUseCount: (meta.consecutiveUseCount || 0) + 1,
      });
    } else if (strategy === "round-robin" || strategy === "cache-affinity") {
      const stickyLimit = providerOverride.stickyRoundRobinLimit || settings.stickyRoundRobinLimit || 3;

      // Sort by RAM+DB lastUsed (most recent first) to find current candidate
      const byRecency = [...availableConnections].sort((a, b) => {
        const metaA = getEffectiveSelectionMeta(a);
        const metaB = getEffectiveSelectionMeta(b);
        if (!metaA.lastUsedAt && !metaB.lastUsedAt) return (a.priority || 999) - (b.priority || 999);
        if (!metaA.lastUsedAt) return 1;
        if (!metaB.lastUsedAt) return -1;
        return new Date(metaB.lastUsedAt) - new Date(metaA.lastUsedAt);
      });

      const current = byRecency[0];
      const currentMeta = current ? getEffectiveSelectionMeta(current) : null;
      const currentCount = currentMeta?.consecutiveUseCount || 0;

      if (!sessionId && current && currentMeta?.lastUsedAt && currentCount < stickyLimit) {
        // Stay with current account (tracked in RAM without blocking DB write)
        connection = current;
        ramSelectionState.set(connection.id, {
          lastUsedAt: new Date().toISOString(),
          consecutiveUseCount: currentCount + 1,
        });
      } else {
        // New session or sticky limit reached: prefer Least-Busy + lowest EWMA TTFT, then oldest used
        const leastBusySorted = sortByLeastBusyAndEwma(availableConnections);
        const topLoad = getPendingAccountLoad(leastBusySorted[0].id);
        const topEwma = getAccountEwmaLatency(leastBusySorted[0].id) ?? 0;
        const tied = leastBusySorted.filter(
          (c) => getPendingAccountLoad(c.id) === topLoad && (getAccountEwmaLatency(c.id) ?? 0) === topEwma
        );
        tied.sort((a, b) => {
          const metaA = getEffectiveSelectionMeta(a);
          const metaB = getEffectiveSelectionMeta(b);
          if (!metaA.lastUsedAt && !metaB.lastUsedAt) return (a.priority || 999) - (b.priority || 999);
          if (!metaA.lastUsedAt) return -1;
          if (!metaB.lastUsedAt) return 1;
          return new Date(metaA.lastUsedAt) - new Date(metaB.lastUsedAt);
        });

        connection = tied[0];
        ramSelectionState.set(connection.id, {
          lastUsedAt: new Date().toISOString(),
          consecutiveUseCount: 1,
        });
      }
    } else if (strategy === "soonest-reset") {
      connection = orderBySoonestReset(availableConnections, getQuotaSnapshot(availableConnections))[0];
    } else {
      // Default (fill-first): Least-Busy + EWMA TTFT first, falling back to priority order on ties
      connection = sortByLeastBusyAndEwma(availableConnections)[0];
    }

    if (connection && sessionId && cacheAffinityEnabled) {
      pinConnection(sessionId, connection.id);
    }

    const resolvedProxy = await resolveConnectionProxyConfig(connection.providerSpecificData || {});

    return {
      authType: connection.authType,
      apiKey: connection.apiKey,
      accessToken: connection.accessToken,
      refreshToken: connection.refreshToken,
      idToken: connection.idToken,
      expiresAt: connection.expiresAt,
      expiresIn: connection.expiresIn,
      lastRefreshAt: connection.lastRefreshAt,
      projectId: connection.projectId,
      connectionName: connection.displayName || connection.name || connection.email || connection.id,
      copilotToken: connection.providerSpecificData?.copilotToken,
      providerSpecificData: {
        ...(connection.providerSpecificData || {}),
        connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,
        connectionProxyUrl: resolvedProxy.connectionProxyUrl,
        connectionNoProxy: resolvedProxy.connectionNoProxy,
        connectionProxyPoolId: resolvedProxy.proxyPoolId || null,
        vercelRelayUrl: resolvedProxy.vercelRelayUrl || "",
        strictProxy: resolvedProxy.strictProxy === true,
      },
      connectionId: connection.id,
      // Include current status for optimization check
      testStatus: connection.testStatus,
      lastError: connection.lastError,
      // Pass full connection for clearAccountError to read modelLock_* keys
      _connection: connection
    };
  } finally {
    if (resolveMutex) resolveMutex();
  }
}

/**
 * Mark account+model as unavailable — locks modelLock_${model} in DB.
 * All errors (429, 401, 5xx, etc.) lock per model, not per account.
 * @param {string} connectionId
 * @param {number} status - HTTP status code from upstream
 * @param {string} errorText
 * @param {string|null} provider
 * @param {string|null} model - The specific model that triggered the error
 * @returns {{ shouldFallback: boolean, cooldownMs: number }}
 */
export async function markAccountUnavailable(connectionId, status, errorText, provider = null, model = null, resetsAtMs = null, meta = {}) {
  if (!connectionId || connectionId === "noauth") return { shouldFallback: false, cooldownMs: 0 };
  const connections = await getProviderConnections({ provider });
  const conn = connections.find(c => c.id === connectionId);
  const backoffLevel = conn?.backoffLevel || 0;

  // GitHub premium-request exhaustion is account-wide until the next UTC month.
  const githubResetAtMs = githubMonthlyResetMs(status, errorText, provider);

  const providerId = resolveProviderId(provider);

  // Provider-specific precise cooldown (e.g. codex usage_limit_reached resets_at) overrides backoff
  let shouldFallback, cooldownMs, newBackoffLevel, modelUnsupported = false, accountMissing = false, modelScoped = false;
  if (githubResetAtMs) {
    shouldFallback = true;
    cooldownMs = githubResetAtMs - Date.now();
    newBackoffLevel = 0;
  } else if (resetsAtMs && resetsAtMs > Date.now()) {
    shouldFallback = true;
    // Antigravity quota API provides exact per-model resetAt.
    // For AIStudio2API, cap at 3 minutes max because Google AI Studio reports midnight UTC
    // daily reset even for transient RPM limits or temporary demand spikes.
    const maxAistudio2ApiCooldownMs = 3 * 60 * 1000;
    cooldownMs = providerId === "antigravity"
      ? resetsAtMs - Date.now()
      : providerId === "aistudio2api"
      ? Math.min(resetsAtMs - Date.now(), maxAistudio2ApiCooldownMs)
      : Math.min(resetsAtMs - Date.now(), MAX_RATE_LIMIT_COOLDOWN_MS);
    newBackoffLevel = 0;
  } else {
    ({
      shouldFallback,
      cooldownMs,
      newBackoffLevel,
      modelUnsupported,
      accountMissing,
      modelScoped,
    } = checkFallbackError(status, errorText, backoffLevel, providerId));
  }
  if (!shouldFallback) return { shouldFallback: false, cooldownMs: 0, classifiedAs: meta.noQuotaMetadata ? "detailFreeQuota" : undefined };

  const reason = typeof errorText === "string" ? errorText.slice(0, 200) : "Provider error";
  const isUnsupported = Boolean(model && !isSyntheticLockKey(model) && (modelUnsupported || isModelUnsupportedError(status, errorText)));
  const isModelScoped404 = Number(status) === 404 && Boolean(model && !isSyntheticLockKey(model));

  let updatedProviderSpecificData = null;
  const loadLatestPsd = async () => {
    if (updatedProviderSpecificData) return updatedProviderSpecificData;
    let baseConn = conn;
    if (typeof getProviderConnectionById === "function") {
      try {
        const fetched = await getProviderConnectionById(connectionId);
        if (fetched) baseConn = fetched;
      } catch {
        // fallback to conn from getProviderConnections
      }
    }
    updatedProviderSpecificData = { ...(baseConn?.providerSpecificData || {}) };
    return updatedProviderSpecificData;
  };

  if (isUnsupported) {
    markModelUnsupportedForConnection(connectionId, model, {
      status,
      reason,
      ttlMs: cooldownMs,
    });
    // Auto-persist into connection.providerSpecificData.disabledModels cleanly (awaited)
    const cleanModel = normalizeEligibilityModelId(model);
    if (cleanModel) {
      const psd = await loadLatestPsd();
      const currentDisabled = Array.isArray(psd.disabledModels) ? psd.disabledModels : [];
      if (!currentDisabled.includes(cleanModel)) {
        updatedProviderSpecificData = {
          ...psd,
          disabledModels: [...currentDisabled, cleanModel],
        };
      }
    }
  }

  // #3635: Extract validationUrl / appeal_url on 403 VALIDATION_REQUIRED or TOS_VIOLATION
  const lowerReason = String(errorText || "").toLowerCase();
  const isTosViolation403 =
    Number(status) === 403 &&
    (lowerReason.includes("tos_violation") ||
      lowerReason.includes("violation of terms of service") ||
      lowerReason.includes("service has been disabled in this account"));
  const isValidation403 =
    Number(status) === 403 &&
    (lowerReason.includes("validation_required") ||
      lowerReason.includes("verify your account") ||
      lowerReason.includes("validation_url"));

  if (isTosViolation403 || isValidation403) {
    const validationUrl = extractValidationUrl(errorText, meta);
    const psd = await loadLatestPsd();
    updatedProviderSpecificData = {
      ...psd,
      ...(validationUrl ? { validationUrl } : {}),
      validationBlocked: true,
      ...(isTosViolation403
        ? { validationReason: "Google khóa dịch vụ (403 TOS_VIOLATION) — cần gửi kháng nghị (Appeal)." }
        : {}),
    };
  }

  if (accountMissing && providerId === "aistudio2api") {
    const psd = await loadLatestPsd();
    updatedProviderSpecificData = {
      ...psd,
      state: "missing",
      enabled: false,
    };
  }

  // Release cache affinity pin when account is rate-limited, unauthorized, forbidden, missing, or unavailable
  if ([400, 401, 402, 403, 409, 429, 503].includes(Number(status)) || githubResetAtMs || accountMissing) {
    unpinConnectionById(connectionId);
  }

  const effectiveLockModel =
    githubResetAtMs || accountMissing
      ? null
      : providerId === "aistudio2api" && model
        ? normalizeAIStudioBaseModel(model)
        : model;
  const lockUpdate = buildModelLockUpdate(effectiveLockModel, cooldownMs);

  const connectionPatch = {
    ...lockUpdate,
    ...(updatedProviderSpecificData ? { providerSpecificData: updatedProviderSpecificData } : {}),
  };
  if (isTosViolation403 || (accountMissing && providerId === "aistudio2api")) {
    connectionPatch.isActive = false;
    connectionPatch.testStatus = "error";
    connectionPatch.lastError = reason;
    connectionPatch.errorCode = status;
    connectionPatch.lastErrorAt = new Date().toISOString();
  } else if (!isModelScoped404 && !isUnsupported && !modelScoped) {
    // For model-specific 404/entitlement (or unsupported model), NEVER pollute the healthy account's
    // global testStatus / lastError / errorCode / backoffLevel — keep it scoped to modelLock_*.
    connectionPatch.testStatus = "unavailable";
    connectionPatch.lastError = reason;
    connectionPatch.errorCode = status;
    connectionPatch.lastErrorAt = new Date().toISOString();
    connectionPatch.backoffLevel = newBackoffLevel ?? backoffLevel;
  }

  await updateProviderConnection(connectionId, connectionPatch);

  const lockKey = Object.keys(lockUpdate)[0];
  const connName = conn?.displayName || conn?.name || conn?.email || connectionId.slice(0, 8);
  if (isUnsupported) {
    log.warn("AUTH", `${connName} marked ${model} unsupported (${status}) for ${Math.round(cooldownMs / 1000)}s`);
  } else {
    log.warn("AUTH", `${connName} locked ${lockKey} for ${Math.round(cooldownMs / 1000)}s [${status}]`);
  }

  if (provider && status && reason) {
    console.error(`❌ ${provider} [${status}]: ${reason}`);
  }

  return { shouldFallback: true, cooldownMs, modelUnsupported: isUnsupported };
}

/**
 * Clear account error status on successful request.
 * - Clears modelLock_${model} (the model that just succeeded)
 * - Lazy-cleans any other expired modelLock_* keys
 * - Resets error state only if no active locks remain
 * @param {string} connectionId
 * @param {object} currentConnection - credentials object (has _connection) or raw connection
 * @param {string|null} model - model that succeeded
 */
export async function clearAccountError(connectionId, currentConnection, model = null) {
  if (!connectionId || connectionId === "noauth") return;
  if (model && !isSyntheticLockKey(model)) {
    clearModelUnsupportedForConnection(connectionId, model);
  }
  const conn = currentConnection._connection || currentConnection;
  const now = Date.now();
  const allLockKeys = Object.keys(conn).filter(k => k.startsWith("modelLock_"));

  if (!conn.testStatus && !conn.lastError && allLockKeys.length === 0) return;

  // Keys to clear: current model's lock (including stripped/upstream base model) + all expired locks
  const baseModel = model ? normalizeAIStudioBaseModel(model) : null;
  const keysToClear = allLockKeys.filter(k => {
    if (model && k === `modelLock_${model}`) return true; // succeeded model
    if (baseModel && k === `modelLock_${baseModel}`) return true; // thinking-suffix normalized lock
    if (model && k === "modelLock___all") return true;    // account-level lock
    const expiry = conn[k];
    return expiry && new Date(expiry).getTime() <= now;   // expired
  });

  if (keysToClear.length === 0 && conn.testStatus !== "unavailable" && !conn.lastError) return;

  // Check if any active locks remain after clearing
  const remainingActiveLocks = allLockKeys.filter(k => {
    if (keysToClear.includes(k)) return false;
    const expiry = conn[k];
    return expiry && new Date(expiry).getTime() > now;
  });

  const clearObj = Object.fromEntries(keysToClear.map(k => [k, null]));

  // Only reset error state if no active locks remain
  if (remainingActiveLocks.length === 0) {
    Object.assign(clearObj, {
      testStatus: "active",
      lastError: null,
      errorCode: null,
      lastErrorAt: null,
      backoffLevel: 0
    });
  }

  await updateProviderConnection(connectionId, clearObj);
}

/**
 * Extract API key from request headers
 */
export function extractApiKey(request) {
  // Check Authorization header first
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }

  // Check Anthropic x-api-key header
  const xApiKey = request.headers.get("x-api-key");
  if (xApiKey) {
    return xApiKey;
  }

  return null;
}

/**
 * Validate API key (optional - for local use can skip)
 */
export async function isValidApiKey(apiKey) {
  if (!apiKey) return false;
  return await validateApiKey(apiKey);
}
