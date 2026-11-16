import crypto from "crypto";
import { homedir, platform as getOsPlatform, arch as getOsArch } from "os";
import { join, dirname } from "path";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { createRequire } from "module";
import { ANTIGRAVITY_OAUTH_CLIENT, ANTIGRAVITY_IDE_USER_AGENT, ANTIGRAVITY_IDE_VERSION } from "../../../open-sse/providers/shared.js";
import { getCandidateDbPaths } from "./dbScanner.js";

const nodeRequire = createRequire(import.meta.url);

/**
 * Get the platform enum value based on the current OS.
 * Matches Antigravity binary's ClientMetadata.Platform enum.
 */
function getOAuthPlatformEnum() {
  const os = getOsPlatform();
  const architecture = getOsArch();
  if (os === "darwin") return architecture === "arm64" ? 2 : 1;
  if (os === "linux") return architecture === "arm64" ? 4 : 3;
  if (os === "win32") return 5;
  return 0;
}

/**
 * Get client metadata using numeric enum values for API calls.
 * @returns {{ ideType: number, platform: number, pluginType: number }}
 */
export function getOAuthClientMetadata() {
  return { ideType: 9, platform: getOAuthPlatformEnum(), pluginType: 2 };
}

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USER_INFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo";
const LOAD_CODE_ASSIST_ENDPOINT = "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist";
const GENERATE_CONTENT_ENDPOINT = "https://daily-cloudcode-pa.googleapis.com/v1internal:generateContent";

/**
 * Encodes a BigInt or number as a Protobuf varint Buffer.
 */
function encodeVarint(val) {
  let v = BigInt(val);
  const bytes = [];
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}

/**
 * Encodes a Protobuf tag.
 */
function encodeTag(fieldNumber, wireType) {
  return encodeVarint((fieldNumber << 3) | wireType);
}

/**
 * Encodes a length-delimited Protobuf field.
 */
function encodeLengthDelimited(fieldNumber, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
  return Buffer.concat([
    encodeTag(fieldNumber, 2),
    encodeVarint(buf.length),
    buf,
  ]);
}

/**
 * Builds the Base64-encoded Protobuf payload for antigravityUnifiedStateSync.oauthToken.
 *
 * @param {object} params
 * @param {string} params.refreshToken
 * @param {string} [params.accessToken]
 * @param {string} [params.projectId]
 * @param {boolean} [params.isGcpTos]
 * @returns {string} Base64 encoded payload
 */
export function buildOauthTokenPayload({ refreshToken, accessToken = "", projectId = "", isGcpTos = false }) {
  // Inner Token Protobuf Message:
  // field 1: accessToken (string)
  // field 2: "Bearer" (string)
  // field 3: refreshToken (string)
  // field 4: submessage { field 1: expiry timestamp varint }
  const expiryTimestamp = Date.now() + 3600 * 1000;
  const expirySub = Buffer.concat([
    encodeTag(1, 0),
    encodeVarint(expiryTimestamp),
  ]);

  const innerBuf = Buffer.concat([
    encodeLengthDelimited(1, accessToken || ""),
    encodeLengthDelimited(2, "Bearer"),
    encodeLengthDelimited(3, refreshToken),
    encodeLengthDelimited(4, expirySub),
  ]);
  const innerBase64 = innerBuf.toString("base64");

  // Outer Map Entry 0: authStateWithContextSentinelKey
  const authContextJson = JSON.stringify({
    state: "signedIn",
    context: {
      project: projectId || "",
      showProjectError: false,
      errorMessage: "",
      ineligibleMessage: "",
      verificationUrl: "",
      isGcpTos: Boolean(isGcpTos),
      browserOpenFailed: false,
      appealUrl: "",
      appealLinkText: "",
    },
  });
  const authValSub = encodeLengthDelimited(1, authContextJson);
  const entry0 = Buffer.concat([
    encodeLengthDelimited(1, "authStateWithContextSentinelKey"),
    encodeLengthDelimited(2, authValSub),
  ]);

  // Outer Map Entry 1: oauthTokenInfoSentinelKey
  const tokenValSub = encodeLengthDelimited(1, innerBase64);
  const entry1 = Buffer.concat([
    encodeLengthDelimited(1, "oauthTokenInfoSentinelKey"),
    encodeLengthDelimited(2, tokenValSub),
  ]);

  const outerBuf = Buffer.concat([
    encodeLengthDelimited(1, entry0),
    encodeLengthDelimited(1, entry1),
  ]);

  return outerBuf.toString("base64");
}

/**
 * Builds the Base64-encoded Protobuf payload for antigravityUnifiedStateSync.enterprisePreferences.
 *
 * @param {string} enterpriseGcpProjectId
 * @returns {string} Base64 encoded payload
 */
export function buildEnterprisePreferencesPayload(enterpriseGcpProjectId) {
  if (!enterpriseGcpProjectId) return "";
  const valSub = encodeLengthDelimited(1, enterpriseGcpProjectId);
  const entry = Buffer.concat([
    encodeLengthDelimited(1, "enterpriseGcpProjectId"),
    encodeLengthDelimited(2, valSub),
  ]);
  const outerBuf = encodeLengthDelimited(1, entry);
  return outerBuf.toString("base64");
}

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
 * Normalizes any raw tier identifier into one of: 'free', 'pro', 'ultra', 'enterprise'.
 *
 * @param {string} rawTier
 * @returns {"free" | "pro" | "ultra" | "enterprise"}
 */
export function normalizeTier(rawTier) {
  if (!rawTier || typeof rawTier !== "string") return "free";
  const s = rawTier.toLowerCase().trim();
  if (s.includes("enterprise")) return "enterprise";
  if (s.includes("ultra")) return "ultra";
  if (s.includes("pro")) return "pro";
  if (s.includes("free") || s.includes("legacy")) return "free";
  return "free";
}

/**
 * Detects whether an Antigravity connection has access to Argon or G1 Pro models.
 * @param {object} connection
 * @param {object} [quotaEntry]
 * @returns {boolean}
 */
export function hasArgonOrG1Pro(connection, quotaEntry = null) {
  if (!connection && !quotaEntry) return false;

  // 1. Check connection.providerSpecificData.quotas
  const psdQuotas =
    connection?.providerSpecificData?.quotas ||
    connection?.providerSpecificData?.rawQuotas ||
    connection?.quotas;
  if (psdQuotas && typeof psdQuotas === "object") {
    if (Array.isArray(psdQuotas)) {
      if (
        psdQuotas.some((q) => {
          const k = String(q.modelKey || q.id || q.name || "").toLowerCase();
          return k.includes("argon") || k.includes("orchestrator") || k.includes("g1-pro") || k.includes("g1pro") || k.includes("g1 pro");
        })
      ) {
        return true;
      }
    } else {
      const keys = Object.keys(psdQuotas);
      if (
        keys.some((k) => {
          const lk = k.toLowerCase();
          return lk.includes("argon") || lk.includes("orchestrator") || lk.includes("g1-pro") || lk.includes("g1pro");
        })
      ) {
        return true;
      }
    }
  }

  // 2. Check live / cached quotaData in ProviderLimits
  const qList = quotaEntry?.quotas;
  if (Array.isArray(qList)) {
    if (
      qList.some((q) => {
        const k = String(q.modelKey || q.id || q.name || "").toLowerCase();
        return k.includes("argon") || k.includes("orchestrator") || k.includes("g1-pro") || k.includes("g1pro") || k.includes("g1 pro");
      })
    ) {
      return true;
    }
  }

  const rawObj = quotaEntry?.raw?.quotas || quotaEntry?.raw?.models;
  if (rawObj && typeof rawObj === "object") {
    const keys = Object.keys(rawObj);
    if (
      keys.some((k) => {
        const lk = k.toLowerCase();
        return lk.includes("argon") || lk.includes("orchestrator") || lk.includes("g1-pro") || lk.includes("g1pro");
      })
    ) {
      return true;
    }
  }

  // 3. Check models list if available
  const models = connection?.providerSpecificData?.models || connection?.models;
  if (Array.isArray(models)) {
    if (
      models.some((m) => {
        const id = String(typeof m === "string" ? m : m.id || m.name || "").toLowerCase();
        return id.includes("argon") || id.includes("orchestrator") || id.includes("g1-pro") || id.includes("g1pro");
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
  const response = await fetch(LOAD_CODE_ASSIST_ENDPOINT, {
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
    /appeal/i.test(messageStr) ||
    /unauthorized_client/i.test(messageStr);

  const isVerificationRequired = is403 || hasVerifyText || Boolean(validationUrl || appealUrl);

  return {
    isVerificationRequired,
    status: status ? Number(status) : is403 ? 403 : null,
    message: messageStr.trim(),
    validationUrl,
    appealUrl,
  };
}

/**
 * 5. warmupAccount(connection)
 * Sends prompt 'Say hi' (maxOutputTokens: 10) to gemini-3.8-flash-tiered/high to activate 7-day Weekly Quota Timer.
 *
 * @param {object} connection - Provider connection object
 * @returns {Promise<{ ok: boolean, model: string, text: string, activated: boolean, verification?: object }>}
 */
export async function warmupAccount(connection) {
  if (!connection) {
    throw new Error("Connection is required for warmup");
  }

  // Ensure fresh accessToken
  let accessToken = connection.accessToken;
  if (!accessToken && connection.refreshToken) {
    const tokens = await exchangeRefreshToken(connection.refreshToken);
    accessToken = tokens.access_token;
  }

  if (!accessToken) {
    throw new Error("No access token or refresh token available for connection warmup");
  }

  const projectId = connection.projectId || "";
  const candidateModels = ["gemini-3.8-flash-tiered", "gemini-3.8-flash-high"];
  let lastError = null;

  for (const model of candidateModels) {
    try {
      const payload = {
        project: projectId,
        model,
        userAgent: "antigravity",
        request: {
          contents: [
            {
              role: "user",
              parts: [{ text: "Say hi" }],
            },
          ],
          generationConfig: {
            maxOutputTokens: 10,
          },
        },
      };

      const response = await fetch(GENERATE_CONTENT_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "User-Agent": ANTIGRAVITY_IDE_USER_AGENT,
          "X-Client-Name": "antigravity",
          "X-Client-Version": ANTIGRAVITY_IDE_VERSION,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        let errorData = null;
        try {
          errorData = JSON.parse(errorText);
        } catch {
          // Ignore
        }
        const err = new Error(`Warmup failed on ${model} (${response.status}): ${errorText}`);
        err.status = response.status;
        err.data = errorData;
        lastError = err;

        // If 404 / model not found, try next candidate model
        if (response.status === 404 || errorText.includes("not found")) {
          continue;
        }

        const verification = checkErrorAndVerification(err);
        if (verification.isVerificationRequired) {
          return {
            ok: false,
            model,
            text: "",
            activated: false,
            error: err.message,
            verification,
          };
        }
        continue;
      }

      const data = await response.json();
      const text =
        data.candidates?.[0]?.content?.parts?.[0]?.text ||
        data.response?.candidates?.[0]?.content?.parts?.[0]?.text ||
        "OK";

      return {
        ok: true,
        model,
        text: text.trim(),
        activated: true,
      };
    } catch (err) {
      lastError = err;
    }
  }

  const verification = checkErrorAndVerification(lastError);
  return {
    ok: false,
    model: candidateModels[0],
    text: "",
    activated: false,
    error: lastError?.message || "Warmup failed on all candidate models",
    verification,
  };
}

/**
 * 6. switchAccount(connection, target)
 * - for 'ide': injects token & serviceMachineId into state.vscdb
 * - for 'agy': writes to ~/.gemini/antigravity-cli/antigravity-oauth-token
 * - for 'classic': writes to ~/.gemini/jetski-standalone-oauth-token
 *
 * @param {object} connection
 * @param {"ide" | "agy" | "classic" | "all"} [target="ide"]
 * @returns {Promise<{ success: boolean, target: string, path: string }>}
 */
export async function switchAccount(connection, target = "ide") {
  if (!connection) {
    throw new Error("Connection is required to switch account");
  }

  const refreshToken = connection.refreshToken;
  if (!refreshToken) {
    throw new Error("Connection does not contain a refresh token");
  }

  const home = homedir();
  const safeTarget = (target || "ide").toLowerCase();

  let targetDbPath = "";
  let cliTokenPath = "";

  // Target 1: 'ide' -> Injects into state.vscdb
  if (safeTarget === "ide" || safeTarget === "all") {
    const candidatePaths = getCandidateDbPaths();
    targetDbPath = candidatePaths.find((p) => existsSync(p)) || candidatePaths[0];

    // Ensure parent directory exists
    const dbDir = dirname(targetDbPath);
    if (!existsSync(dbDir)) {
      mkdirSync(dbDir, { recursive: true });
    }

    const Database = nodeRequire("better-sqlite3");
    const db = new Database(targetDbPath);

    try {
      // Ensure itemTable exists
      db.exec(`CREATE TABLE IF NOT EXISTS itemTable (key TEXT PRIMARY KEY, value BLOB);`);

      // Determine or reuse serviceMachineId
      let serviceMachineId = connection.providerSpecificData?.serviceMachineId;
      if (!serviceMachineId) {
        const existingRow = db.prepare("SELECT value FROM itemTable WHERE key = ?").get("storage.serviceMachineId");
        serviceMachineId = existingRow?.value || crypto.randomUUID();
      }

      // Upsert serviceMachineId
      const upsertStmt = db.prepare(`
        INSERT INTO itemTable (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value;
      `);

      upsertStmt.run("storage.serviceMachineId", String(serviceMachineId));
      upsertStmt.run("telemetry.serviceMachineId", String(serviceMachineId));

      // Build & upsert antigravityUnifiedStateSync.oauthToken
      const oauthPayload = buildOauthTokenPayload({
        refreshToken,
        accessToken: connection.accessToken || "",
        projectId: connection.projectId || "",
        isGcpTos: Boolean(connection.providerSpecificData?.isGcpTos),
      });
      upsertStmt.run("antigravityUnifiedStateSync.oauthToken", oauthPayload);

      // If projectId is present, update enterprise preferences
      if (connection.projectId) {
        const entPayload = buildEnterprisePreferencesPayload(connection.projectId);
        if (entPayload) {
          upsertStmt.run("antigravityUnifiedStateSync.enterprisePreferences", entPayload);
        }
      }

      db.close();
      if (safeTarget === "ide") {
        return { success: true, target: "ide", path: targetDbPath };
      }
    } catch (e) {
      try { db.close(); } catch {}
      throw new Error(`Failed to inject into state.vscdb at ${targetDbPath}: ${e.message}`);
    }
  }

  // Target 2: 'agy' -> ~/.gemini/antigravity-cli/antigravity-oauth-token
  if (safeTarget === "agy" || safeTarget === "all") {
    const cliDir = join(home, ".gemini", "antigravity-cli");
    if (!existsSync(cliDir)) mkdirSync(cliDir, { recursive: true });
    cliTokenPath = join(cliDir, "antigravity-oauth-token");

    const content = JSON.stringify({
      token: refreshToken,
      refresh_token: refreshToken,
      access_token: connection.accessToken || "",
      email: connection.email || "",
      projectId: connection.projectId || "",
      updatedAt: new Date().toISOString(),
    }, null, 2);

    writeFileSync(cliTokenPath, content, "utf8");
    if (safeTarget === "agy") {
      return { success: true, target: "agy", path: cliTokenPath };
    }
  }

  // Target 3: 'classic' -> ~/.gemini/jetski-standalone-oauth-token
  if (safeTarget === "classic" || safeTarget === "all") {
    const geminiDir = join(home, ".gemini");
    if (!existsSync(geminiDir)) mkdirSync(geminiDir, { recursive: true });
    const classicTokenPath = join(geminiDir, "jetski-standalone-oauth-token");

    const content = JSON.stringify({
      token: refreshToken,
      refresh_token: refreshToken,
      access_token: connection.accessToken || "",
      email: connection.email || "",
      projectId: connection.projectId || "",
      updatedAt: new Date().toISOString(),
    }, null, 2);

    writeFileSync(classicTokenPath, content, "utf8");
    if (safeTarget === "all") {
      return {
        success: true,
        target: "all",
        paths: {
          ide: targetDbPath,
          cli: cliTokenPath,
          classic: classicTokenPath,
        },
      };
    }
    return { success: true, target: "classic", path: classicTokenPath };
  }

  throw new Error(`Unsupported switch target: ${target}`);
}
