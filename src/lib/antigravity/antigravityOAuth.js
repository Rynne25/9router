import { ANTIGRAVITY_OAUTH_CLIENT, ANTIGRAVITY_IDE_USER_AGENT } from "../../../open-sse/providers/shared.js";
import { proxyAwareFetch } from "../../../open-sse/utils/proxyFetch.js";
import { getOAuthClientMetadata } from "./antigravityProtobuf.js";

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USER_INFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo";
const LOAD_CODE_ASSIST_ENDPOINT = "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist";

/**
 * 1. exchangeRefreshToken(refreshToken)
 * Calls Google OAuth token endpoint with Antigravity client credentials.
 *
 * @param {string} refreshToken
 * @returns {Promise<{ access_token: string, refresh_token: string, expires_in: number, scope: string, token_type: string }>}
 */
export async function exchangeRefreshToken(refreshToken) {
  if (!refreshToken || typeof refreshToken !== "string") {
    throw new Error("Refresh token is required");
  }

  const cleanToken = refreshToken.trim();
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: cleanToken,
      client_id: ANTIGRAVITY_OAUTH_CLIENT.clientId,
      client_secret: ANTIGRAVITY_OAUTH_CLIENT.clientSecret,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    let parsedError;
    try {
      parsedError = JSON.parse(errorBody);
    } catch {
      parsedError = null;
    }
    const message = parsedError?.error_description || parsedError?.error || errorBody;
    const err = new Error(`Google token exchange failed (${response.status}): ${message}`);
    err.status = response.status;
    err.details = parsedError;
    throw err;
  }

  const data = await response.json();
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || cleanToken,
    expires_in: data.expires_in || 3600,
    scope: data.scope || "",
    token_type: data.token_type || "Bearer",
  };
}

/**
 * 2. getUserInfo(accessToken)
 * Calls Google OAuth2 v3 userinfo endpoint.
 *
 * @param {string} accessToken
 * @returns {Promise<object>}
 */
export async function getUserInfo(accessToken) {
  if (!accessToken) {
    throw new Error("Access token is required to get user info");
  }

  const response = await fetch(USER_INFO_ENDPOINT, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    const err = new Error(`Failed to get Google user info (${response.status}): ${errorBody}`);
    err.status = response.status;
    throw err;
  }

  return await response.json();
}

/**
 * Normalizes any raw tier identifier into one of: 'free', 'plus', 'pro', 'pro_jiro', 'ultra', 'enterprise'.
 *
 * @param {string} rawTier
 * @returns {"free" | "plus" | "pro" | "pro_jiro" | "ultra" | "enterprise"}
 */
export function normalizeTier(rawTier) {
  if (!rawTier || typeof rawTier !== "string") return "free";
  const s = rawTier.toLowerCase().trim();
  if (s === "pro_jiro" || s === "pro jiro" || s === "pro-jiro") return "pro_jiro";
  if (s.includes("enterprise")) return "enterprise";
  if (s.includes("ultra")) return "ultra";
  if (s.includes("plus") || s.includes("g1-plus")) return "plus";
  if (s.includes("pro") || s.includes("g1-pro") || s.includes("advanced") || s.includes("premium")) return "pro";
  if (s.includes("free") || s.includes("legacy") || s.includes("starter")) return "free";
  return "free";
}

export {
  hasArgonOrG1Pro,
  getAntigravityEffectiveTier,
} from "../../shared/utils/antigravityTier.js";

/**
 * 3. fetchProjectAndTier(accessToken)
 * Calls https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist to fetch projectId
 * and normalize tier to 'free', 'pro', 'ultra', 'enterprise'.
 *
 * @param {string} accessToken
 * @returns {Promise<{ projectId: string, tier: "free" | "pro" | "ultra" | "enterprise", raw: object }>}
 */
export async function fetchProjectAndTier(accessToken) {
  if (!accessToken) {
    throw new Error("Access token is required to load code assist");
  }

  const metadata = getOAuthClientMetadata();
  const response = await proxyAwareFetch(LOAD_CODE_ASSIST_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "User-Agent": ANTIGRAVITY_IDE_USER_AGENT,
      "x-request-source": "local",
    },
    body: JSON.stringify({ metadata }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    const err = new Error(`loadCodeAssist failed (${response.status}): ${errorBody}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();

  // Extract projectId
  let projectId = "";
  if (typeof data.cloudaicompanionProject === "string") {
    projectId = data.cloudaicompanionProject.trim();
  } else if (data.cloudaicompanionProject && typeof data.cloudaicompanionProject === "object") {
    projectId = data.cloudaicompanionProject.id || "";
  }

  // Extract rawTier candidate
  let rawTier = "";
  if (data.paidTier?.id || data.paidTier?.name) {
    rawTier = data.paidTier.id || data.paidTier.name;
  } else if (data.currentTier?.id || data.currentTier?.name) {
    rawTier = data.currentTier.id || data.currentTier.name;
  } else if (Array.isArray(data.allowedTiers) && data.allowedTiers.length > 0) {
    const defaultTier = data.allowedTiers.find((t) => t.isDefault && (t.id || t.name));
    if (defaultTier) {
      rawTier = defaultTier.id || defaultTier.name;
    } else {
      rawTier = data.allowedTiers[0].id || data.allowedTiers[0].name || "";
    }
  }

  const tier = normalizeTier(rawTier);

  return {
    projectId,
    tier,
    rawTier: rawTier || "free",
    raw: data,
  };
}

/**
 * 4. checkErrorAndVerification(error)
 * Detects 403, 'Verify your account to continue', extracts validation_url / appeal_url.
 *
 * @param {any} error
 * @returns {{ isVerificationRequired: boolean, status: number|null, message: string, validationUrl: string|null, appealUrl: string|null }}
 */
export function checkErrorAndVerification(error) {
  if (!error) {
    return {
      isVerificationRequired: false,
      status: null,
      message: "",
      validationUrl: null,
      appealUrl: null,
    };
  }

  let status = error.status || error.statusCode || error.code || null;
  let message = error.message || (typeof error === "string" ? error : "");
  let validationUrl = error.validation_url || error.validationUrl || null;
  let appealUrl = error.appeal_url || error.appealUrl || null;

  const data = error.data || error.response?.data || error.body || error.details || null;
  if (data && typeof data === "object") {
    if (!status && data.error?.code) status = data.error.code;
    if (data.error?.message) message = `${message} ${data.error.message}`;
    if (data.validation_url) validationUrl = data.validation_url;
    if (data.appeal_url) appealUrl = data.appeal_url;
    if (data.context) {
      if (data.context.verificationUrl) validationUrl = data.context.verificationUrl;
      if (data.context.appealUrl) appealUrl = data.context.appealUrl;
      if (data.context.errorMessage) message = `${message} ${data.context.errorMessage}`;
    }
    if (Array.isArray(data.error?.details)) {
      for (const d of data.error.details) {
        if (d.validation_url || d.validationUrl) validationUrl = d.validation_url || d.validationUrl;
        if (d.appeal_url || d.appealUrl) appealUrl = d.appeal_url || d.appealUrl;
        if (d.metadata?.validation_url) validationUrl = d.metadata.validation_url;
        if (d.metadata?.appeal_url) appealUrl = d.metadata.appeal_url;
      }
    }
  }

  const messageStr = String(message);

  // Regex extract URL if not found in structured fields
  if (!validationUrl) {
    const vMatch =
      messageStr.match(/https:\/\/(?:accounts\.google\.com|support\.google\.com)[^\s"'>)]*(?:verify|validation|challenge)[^\s"'>)]*/i) ||
      messageStr.match(/https:\/\/[^\s"'>)]*(?:verify|validation|challenge)[^\s"'>)]*/i);
    if (vMatch) validationUrl = vMatch[0];
  }

  if (!appealUrl) {
    const aMatch = messageStr.match(/https:\/\/[^\s"'>)]*(?:appeal|compliance)[^\s"'>)]*/i);
    if (aMatch) appealUrl = aMatch[0];
  }

  const is403 = Number(status) === 403;
  const hasVerifyText =
    /verify\s+your\s+account\s+to\s+continue/i.test(messageStr) ||
    /verification\s+required/i.test(messageStr) ||
    /account\s+suspended/i.test(messageStr) ||
    /tos_violation/i.test(messageStr) ||
    /violation\s+of\s+terms\s+of\s+service/i.test(messageStr) ||
    /appeal/i.test(messageStr) ||
    /unauthorized_client/i.test(messageStr);

  const isTosViolation =
    /tos_violation/i.test(messageStr) ||
    /violation\s+of\s+terms\s+of\s+service/i.test(messageStr);
  const isValidation =
    /validation_required/i.test(messageStr) ||
    /verify\s+your\s+account\s+to\s+continue/i.test(messageStr);

  const reasonCode = isTosViolation
    ? "TOS_VIOLATION"
    : isValidation
      ? "VALIDATION_REQUIRED"
      : null;

  const displayReason = isTosViolation
    ? "Google khóa dịch vụ (403 TOS_VIOLATION) — cần gửi kháng nghị (Appeal)."
    : isValidation
      ? "Google yêu cầu xác minh danh tính (403 VALIDATION_REQUIRED)."
      : is403
        ? "Tài khoản bị Google từ chối quyền truy cập (HTTP 403)."
        : messageStr.trim();

  const isVerificationRequired = is403 || hasVerifyText || Boolean(validationUrl || appealUrl);

  return {
    isVerificationRequired,
    status: status ? Number(status) : is403 ? 403 : null,
    reasonCode,
    displayReason,
    message: messageStr.trim(),
    validationUrl,
    appealUrl,
  };
}
