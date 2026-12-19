import { ERROR_RULES, BACKOFF_CONFIG, TRANSIENT_COOLDOWN_MS, MODEL_UNSUPPORTED_COOLDOWN_MS } from "../config/errorConfig.js";

const VERIFICATION_OR_ACCOUNT_AUTH_RE = /verify\s+your\s+account|verification\s+required|account\s+suspended|validation_url|appeal_url|invalid\s+api\s*key|expired\s+token|unauthorized_client/i;
const ROUTE_OR_PROXY_404_RE = /\b(?:proxy|tunnel|webhook|route|connection\s+not\s+found)\b/i;
const MODEL_UNSUPPORTED_TEXT_RE = new RegExp([
  "(?:the\\s+)?model(?:\\s+['\"`]?[a-z0-9._:/-]+['\"`]?)?\\s+(?:is\\s+)?not\\s+supported",
  "unsupported\\s+model",
  "model_not_supported",
  "not\\s+a\\s+supported\\s+model",
  "model_not_found",
  "(?:the\\s+)?model(?:\\s+['\"`]?[a-z0-9._:/-]+['\"`]?)?\\s+(?:was\\s+|is\\s+)?not\\s+found",
  "models\\/[^\\s]+\\s+(?:is\\s+)?not\\s+found",
  "requested\\s+entity\\s+was\\s+not\\s+found",
  "unknown\\s+model",
  "invalid\\s+model(?:\\s+id|\\s+name)?",
  "(?:the\\s+)?model(?:\\s+['\"`]?[a-z0-9._:/-]+['\"`]?)?\\s+does\\s+not\\s+exist",
  "no\\s+such\\s+model",
  "(?:the\\s+)?model(?:\\s+['\"`]?[a-z0-9._:/-]+['\"`]?)?\\s+(?:is\\s+)?not\\s+available",
  "not\\s+available\\s+for\\s+(?:your|this)\\s+(?:account|plan|tier|subscription|project)",
  "not\\s+enabled\\s+for\\s+(?:your|this)\\s+(?:account|plan|tier|subscription|project)",
  "does\\s+not\\s+have\\s+access\\s+to\\s+(?:this\\s+|the\\s+)?model",
  "do\\s+not\\s+have\\s+access\\s+to\\s+(?:this\\s+|the\\s+)?model",
  "not\\s+entitled\\s+to\\s+(?:use\\s+)?(?:this\\s+|the\\s+)?model",
  "not\\s+eligible\\s+for\\s+(?:this\\s+|the\\s+)?model",
  "plan\\s+does\\s+not\\s+include",
  "requires\\s+a\\s+(?:pro|paid|plus|ultra|enterprise)\\s+(?:plan|tier|subscription|account)",
].join("|"), "i");

/**
 * Detect whether an upstream HTTP error indicates the requested model is
 * unsupported or unavailable for this specific connection/account/tier.
 * Excludes account verification/auth errors and request-scoped parameter/context errors.
 */
export function isModelUnsupportedError(status, errorText = "") {
  const numericStatus = Number(status);
  const text = typeof errorText === "string"
    ? errorText
    : (errorText ? JSON.stringify(errorText) : "");

  if (text && VERIFICATION_OR_ACCOUNT_AUTH_RE.test(text)) {
    return false;
  }

  if (numericStatus === 404) {
    if (!text.trim()) return true;
    return !ROUTE_OR_PROXY_404_RE.test(text);
  }

  if (numericStatus === 406 && (!text.trim() || MODEL_UNSUPPORTED_TEXT_RE.test(text))) {
    return true;
  }

  if ([400, 403, 422].includes(numericStatus) && text) {
    return MODEL_UNSUPPORTED_TEXT_RE.test(text);
  }

  return false;
}

/**
 * Calculate exponential backoff cooldown for rate limits (429)
 * Level 1: 1s, Level 2: 2s, Level 3: 4s... → max 4 min
 * @param {number} backoffLevel - Current backoff level
 * @returns {number} Cooldown in milliseconds
 */
export function getQuotaCooldown(backoffLevel = 0) {
  const level = Math.max(0, backoffLevel - 1);
  const cooldown = BACKOFF_CONFIG.base * Math.pow(2, level);
  return Math.min(cooldown, BACKOFF_CONFIG.max);
}

/**
 * Check if error should trigger account fallback (switch to next account)
 * Config-driven: matches ERROR_RULES top-to-bottom (text rules first, then status)
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message text
 * @param {number} backoffLevel - Current backoff level for exponential backoff
 * @returns {{ shouldFallback: boolean, cooldownMs: number, newBackoffLevel?: number, requestScoped?: boolean }}
 *
 * `shouldFallback` answers "is the CREDENTIAL at fault?" (account rotation).
 * `requestScoped` answers "is the REQUEST itself what this member rejected?"
 * (combo rotation). They are different questions: a context overflow or a
 * validation 400 means the credential is healthy but this member cannot serve
 * this request, so combo rotation must still try the next member.
 */
export function checkFallbackError(status, errorText, backoffLevel = 0, provider = null, meta = {}) {
  const lowerError = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText)).toLowerCase()
    : "";

  // Detail-free 429/409: the executor parsed the body and found no usable quota
  // metadata (no ErrorInfo.metadata.quotaResetTimeStamp, no RetryInfo.retryDelay).
  // Google emits this shape for request-shape / identity bucketing *with quota
  // still available*. Cooling the account here is the bug: it drops a healthy
  // connection from rotation and the client retry storm then burns real quota.
  // Hand the error back for this request so the payload gets fixed instead.
  if (meta.noQuotaMetadata && (status === 429 || status === 409)) {
    return { shouldFallback: false, cooldownMs: 0, requestScoped: true, classifiedAs: "detailFreeQuota" };
  }

  // 4-state 429 burst handling: reset in 0s means transient concurrency burst, not quota exhaustion
  if (Number(status) === 429 && /\breset(?:s)?\s+(?:in|after)\s+0s\b/i.test(lowerError)) {
    return {
      shouldFallback: false,
      cooldownMs: 0,
      requestScoped: true,
      burstRetry: true,
      classifiedAs: "burstZeroReset",
    };
  }

  // AIStudio2API provider-specific account/entitlement/rate-limit rules
  if (provider === "aistudio2api") {
    // 1. Account requires Google verification or is restricted -> immediate fallback & 1h cooldown
    if (
      lowerError &&
      (lowerError.includes("verify-account") ||
        lowerError.includes("verification_required") ||
        lowerError.includes("account_restricted") ||
        lowerError.includes("要求先验证") ||
        lowerError.includes("已限制该账户"))
    ) {
      return {
        shouldFallback: true,
        cooldownMs: 3600000,
        newBackoffLevel: Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel),
      };
    }

    // 2. Stale/missing/disabled account vs sidecar pool-wide unavailable
    if (
      (status === 400 || status === 503) &&
      lowerError &&
      (lowerError.includes("no eligible ai studio accounts") ||
        lowerError.includes("does not exist") ||
        lowerError.includes("is disabled") ||
        lowerError.includes("no account can serve this request") ||
        lowerError.includes("账户不存在") ||
        lowerError.includes("账户已禁用") ||
        lowerError.includes("没有可用账户"))
    ) {
      const accountMissing =
        lowerError.includes("does not exist") ||
        lowerError.includes("is disabled") ||
        lowerError.includes("账户不存在") ||
        lowerError.includes("账户已禁用");
      if (accountMissing) {
        return {
          shouldFallback: true,
          cooldownMs: 3600000,
          newBackoffLevel: Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel),
          accountMissing: true,
        };
      }
      // Sidecar pool-wide exhaustion/cooldown: fail over quickly without locking healthy accounts for 1h
      return {
        shouldFallback: true,
        cooldownMs: 15000,
        newBackoffLevel: backoffLevel,
        accountMissing: false,
        classifiedAs: "sidecarNoEligibleAccounts",
      };
    }

    // 3. Free-tier account lacking Pro/Ultra entitlement for a paid model -> 6h model-scoped lock, keep cascading
    if (
      status === 403 &&
      lowerError &&
      (lowerError.includes("requires one of these entitlements") ||
        lowerError.includes("需要以下任一权益") ||
        lowerError.includes("google ai pro or ultra"))
    ) {
      return {
        shouldFallback: true,
        cooldownMs: 6 * 3600000,
        newBackoffLevel: backoffLevel,
        modelScoped: true,
      };
    }

    // 4. Rate limit / quota 429 without explicit reset timestamp -> minimum 60s cooldown instead of 2s
    if (status === 429) {
      const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
      return {
        shouldFallback: true,
        cooldownMs: Math.max(getQuotaCooldown(newLevel), 60000),
        newBackoffLevel: newLevel,
      };
    }

    // 5. Model-wide 503/529 high-demand overload -> brief 2.5s model-scoped micro-cooldown
    // so rotation picks another ready account immediately without locking the pool for 15s+.
    if (
      (status === 503 || status === 529) &&
      lowerError &&
      (lowerError.includes("high demand") ||
        lowerError.includes("unavailable") ||
        lowerError.includes("overloaded"))
    ) {
      return {
        shouldFallback: true,
        cooldownMs: 2500,
        newBackoffLevel: backoffLevel,
        modelScoped: true,
        classifiedAs: "overloaded",
      };
    }
  }

  // 1. Text-based rules first (rate limit, quota, credit, provider-specific text)
  for (const rule of ERROR_RULES) {
    if (rule.provider && rule.provider !== provider) continue;
    if (rule.text && lowerError && lowerError.includes(rule.text)) {
      if (rule.requestScoped) {
        return { shouldFallback: false, cooldownMs: 0, requestScoped: true };
      }
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return { shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel };
      }
      return {
        shouldFallback: true,
        cooldownMs: rule.cooldownMs,
        ...(rule.modelScoped ? { modelScoped: true } : {}),
      };
    }
  }

  // Request-scoped prompt rejection (or generic 400) is a fault of the request itself, not the credential
  if (status === 400 && lowerError.includes("not your quota")) {
    return { shouldFallback: false, cooldownMs: 0, requestScoped: true };
  }

  // Catch rate-limit / too-fast / throttling / quota wording not covered by exact text rules above
  // so 4xx/5xx rate-limit variants still trigger per-(account, model) cooldown and fallback.
  if (lowerError && /too[-_\s]?fast|rate[-_\s]?limit|throttl|resource[-_\s]?exhausted/.test(lowerError)) {
    const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
    return { shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel };
  }

  // 2. Model-unsupported / model-not-found / tier-ineligible errors:
  // Fall back to next account and cache the model as unsupported for this connection.
  if (isModelUnsupportedError(status, errorText)) {
    return {
      shouldFallback: true,
      cooldownMs: MODEL_UNSUPPORTED_COOLDOWN_MS,
      modelScoped: true,
      modelUnsupported: true,
    };
  }

  // 3. Status-based rules (401, 402, 403, 404, 429)
  for (const rule of ERROR_RULES) {
    if (rule.provider && rule.provider !== provider) continue;
    if (rule.status && rule.status === status) {
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return { shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel };
      }
      return { shouldFallback: true, cooldownMs: rule.cooldownMs };
    }
  }

  // Request-scoped client errors that matched no rule above: a 400 caused by the
  // request itself (context overflow, malformed body, unsupported parameter) says
  // nothing about the credential, so cooling the account down only removes a
  // healthy connection from rotation. With a single connection it is worse: every
  // later request in the window fails with a copy of this very error
  // ("all 1 accounts locked for <model> | lastError=[400]: ..."), which hides the
  // real cause from the caller and makes unrelated sessions look like they hit the
  // same limit. Hand the upstream error back for this request instead.
  // Account-scoped statuses keep their rules above (401/402/403/404/429), and the
  // text rules still win for rate-limit / quota / capacity wording.
  if (status >= 400 && status < 500 && status !== 401 && status !== 402 && status !== 403 && status !== 404 && status !== 429) {
    return { shouldFallback: false, cooldownMs: 0, requestScoped: true };
  }

  // 503 / 529 overloaded: brief transient cooldown on rotation after in-place retries
  if (Number(status) === 503 || Number(status) === 529) {
    const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
    return {
      shouldFallback: true,
      cooldownMs: Math.min(getQuotaCooldown(newLevel), TRANSIENT_COOLDOWN_MS),
      newBackoffLevel: newLevel,
      classifiedAs: "overloaded",
    };
  }

  // Default: transient cooldown for any unmatched error
  return { shouldFallback: true, cooldownMs: TRANSIENT_COOLDOWN_MS };
}

/**
 * Check if account is currently unavailable (cooldown not expired)
 */
export function isAccountUnavailable(unavailableUntil) {
  if (!unavailableUntil) return false;
  return new Date(unavailableUntil).getTime() > Date.now();
}

/**
 * Calculate unavailable until timestamp
 */
export function getUnavailableUntil(cooldownMs) {
  return new Date(Date.now() + cooldownMs).toISOString();
}

/**
 * Get the earliest rateLimitedUntil from a list of accounts
 * @param {Array} accounts - Array of account objects with rateLimitedUntil
 * @returns {string|null} Earliest rateLimitedUntil ISO string, or null
 */
export function getEarliestRateLimitedUntil(accounts) {
  let earliest = null;
  const now = Date.now();
  for (const acc of accounts) {
    if (!acc.rateLimitedUntil) continue;
    const until = new Date(acc.rateLimitedUntil).getTime();
    if (until <= now) continue;
    if (!earliest || until < earliest) earliest = until;
  }
  if (!earliest) return null;
  return new Date(earliest).toISOString();
}

/**
 * Format rateLimitedUntil to human-readable "reset after Xm Ys"
 * @param {string} rateLimitedUntil - ISO timestamp
 * @returns {string} e.g. "reset after 2m 30s"
 */
export function formatRetryAfter(rateLimitedUntil) {
  if (!rateLimitedUntil) return "";
  const diffMs = new Date(rateLimitedUntil).getTime() - Date.now();
  if (diffMs <= 0) return "reset after 0s";
  const totalSec = Math.ceil(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return `reset after ${parts.join(" ")}`;
}

/** Prefix for model lock flat fields on connection record */
export const MODEL_LOCK_PREFIX = "modelLock_";

/** Special key used when no model is known (account-level lock) */
export const MODEL_LOCK_ALL = `${MODEL_LOCK_PREFIX}__all`;

/** Build the flat field key for a model lock */
export function getModelLockKey(model) {
  return model ? `${MODEL_LOCK_PREFIX}${model}` : MODEL_LOCK_ALL;
}

/**
 * Check if a model lock on a connection is still active.
 * Reads flat field `modelLock_${model}` (or `modelLock___all` when model=null).
 */
export function isModelLockActive(connection, model) {
  if (!connection) return false;
  const now = Date.now();
  const key = getModelLockKey(model);
  const expiryKey = connection[key];
  const expiryAll = connection[MODEL_LOCK_ALL];
  const isKeyActive = Boolean(expiryKey && new Date(expiryKey).getTime() > now);
  const isAllActive = Boolean(expiryAll && new Date(expiryAll).getTime() > now);
  return isKeyActive || isAllActive;
}

/**
 * Get earliest active model lock expiry across all modelLock_* fields.
 * Used for UI cooldown display.
 */
export function getEarliestModelLockUntil(connection) {
  if (!connection) return null;
  let earliest = null;
  const now = Date.now();
  for (const [key, val] of Object.entries(connection)) {
    if (!key.startsWith(MODEL_LOCK_PREFIX) || !val) continue;
    const t = new Date(val).getTime();
    if (t <= now) continue;
    if (!earliest || t < earliest) earliest = t;
  }
  return earliest ? new Date(earliest).toISOString() : null;
}

/**
 * Build update object to set a model lock on a connection.
 */
export function buildModelLockUpdate(model, cooldownMs) {
  const key = getModelLockKey(model);
  return { [key]: new Date(Date.now() + cooldownMs).toISOString() };
}

/**
 * Build update object to clear all model locks on a connection.
 */
export function buildClearModelLocksUpdate(connection) {
  const cleared = {};
  for (const key of Object.keys(connection)) {
    if (key.startsWith(MODEL_LOCK_PREFIX)) cleared[key] = null;
  }
  return cleared;
}

/**
 * Filter available accounts (not in cooldown)
 */
export function filterAvailableAccounts(accounts, excludeId = null) {
  const now = Date.now();
  return accounts.filter(acc => {
    if (excludeId && acc.id === excludeId) return false;
    if (acc.rateLimitedUntil) {
      const until = new Date(acc.rateLimitedUntil).getTime();
      if (until > now) return false;
    }
    return true;
  });
}

/**
 * Reset account state when request succeeds
 * Clears cooldown and resets backoff level to 0
 * @param {object} account - Account object
 * @returns {object} Updated account with reset state
 */
export function resetAccountState(account) {
  if (!account) return account;
  return {
    ...account,
    rateLimitedUntil: null,
    backoffLevel: 0,
    lastError: null,
    status: "active"
  };
}

/**
 * Apply error state to account
 * @param {object} account - Account object
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message
 * @returns {object} Updated account with error state
 */
export function applyErrorState(account, status, errorText) {
  if (!account) return account;

  const backoffLevel = account.backoffLevel || 0;
  const { cooldownMs, newBackoffLevel } = checkFallbackError(status, errorText, backoffLevel);

  return {
    ...account,
    rateLimitedUntil: cooldownMs > 0 ? getUnavailableUntil(cooldownMs) : null,
    backoffLevel: newBackoffLevel ?? backoffLevel,
    lastError: { status, message: errorText, timestamp: new Date().toISOString() },
    status: "error"
  };
}
