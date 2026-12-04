import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fetchAIStudio2Api, getAIStudio2ApiConfig } from "@/lib/aistudio2apiClient";
import { getProviderConnections, createProviderConnection, updateProviderConnection } from "@/lib/localDb";

let _cachedAuthDir = null;
let _cachedAuthDirAt = 0;
const AUTH_DIR_CACHE_TTL_MS = 60_000;

/**
 * Resolve AIStudio2API's auth directory via GET /api/paths (cached 60s).
 */
export async function resolveAIStudio2ApiAuthDir(request = null) {
  if (_cachedAuthDir && Date.now() - _cachedAuthDirAt < AUTH_DIR_CACHE_TTL_MS) {
    return _cachedAuthDir;
  }
  try {
    const res = await fetchAIStudio2Api("/api/paths", { timeoutMs: 3000 }, request);
    if (!res.ok) return null;
    const data = await res.json();
    const authEntry = Array.isArray(data?.entries)
      ? data.entries.find((e) => e.name === "auth" && e.dir)
      : null;
    const authDir = authEntry?.path || (data?.path ? path.join(data.path, "auth") : null);
    if (authDir && fs.existsSync(authDir)) {
      _cachedAuthDir = authDir;
      _cachedAuthDirAt = Date.now();
      return authDir;
    }
  } catch {
    /* AIStudio2API may not be running */
  }
  return null;
}

/**
 * Read and gzip-compress an account's storage-state.json cookies for portable E2EE remote sync.
 */
export async function readLocalAccountCookiesGzip(accountId, request = null) {
  if (!accountId || typeof accountId !== "string") return null;
  try {
    const authDir = await resolveAIStudio2ApiAuthDir(request);
    if (!authDir) return null;

    // Prevent path traversal
    const safeName = path.basename(accountId);
    const stateFile = path.join(authDir, safeName, "storage-state.json");
    if (!fs.existsSync(stateFile)) return null;

    const raw = fs.readFileSync(stateFile, "utf8");
    const parsed = JSON.parse(raw);
    const cookies = Array.isArray(parsed?.cookies) ? parsed.cookies : null;
    if (!cookies || cookies.length === 0) return null;

    const jsonStr = JSON.stringify(cookies);
    const gzipped = zlib.gzipSync(Buffer.from(jsonStr, "utf8")).toString("base64");
    return gzipped;
  } catch {
    return null;
  }
}

/**
 * Decompress aistudioCookiesGzip back into JSON string for POST /api/accounts/import/cookies.
 */
export function decompressCookiesGzip(cookiesGzip) {
  if (!cookiesGzip || typeof cookiesGzip !== "string") return null;
  try {
    const buf = Buffer.from(cookiesGzip, "base64");
    const decompressed = zlib.gunzipSync(buf).toString("utf8");
    const parsed = JSON.parse(decompressed);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return decompressed;
  } catch {
    return null;
  }
}

/**
 * Synchronize AIStudio2API accounts array into 9Router's localDb connections.
 */
export async function syncAccountsArrayToLocalDb(accounts, origin, apiKey) {
  if (!Array.isArray(accounts) || accounts.length === 0) return { synced: 0 };
  const existingConns = await getProviderConnections({ provider: "aistudio2api" });

  const connByAccount = new Map();
  let poolConn = null;

  for (const conn of existingConns) {
    const acc = conn.providerSpecificData?.aistudioAccount;
    if (acc) {
      connByAccount.set(acc, conn);
    } else {
      poolConn = conn;
    }
  }

  const hasAnyReady = accounts.some(
    (acc) => acc.enabled !== false && acc.state === "ready" && !acc.verification_required
  );

  // Ensure 1 pool connection exists for load balancing across all ready accounts
  if (!poolConn) {
    await createProviderConnection({
      provider: "aistudio2api",
      name: "AIStudio2API (Pool xoay vòng)",
      authType: "apikey",
      apiKey: apiKey || "",
      priority: 1,
      isActive: hasAnyReady,
      testStatus: hasAnyReady ? "active" : "error",
      lastError: null,
      providerSpecificData: {
        baseUrl: origin,
        aistudioAccount: "",
        isPoolConnection: true,
      },
    }).catch(() => {});
  } else if (hasAnyReady && (poolConn.testStatus === "error" || poolConn.isActive === false)) {
    await updateProviderConnection(poolConn.id, {
      isActive: true,
      testStatus: "active",
      lastError: null,
      lastErrorType: null,
      providerSpecificData: {
        ...(poolConn.providerSpecificData || {}),
        baseUrl: origin,
        isPoolConnection: true,
      },
    }).catch(() => {});
  }

  let synced = 0;
  for (const acc of accounts) {
    const isVerif = Boolean(acc.verification_required);
    const isDisabled = acc.enabled === false || acc.state === "disabled";
    const isRestricted = acc.state === "restricted" && !isVerif;
    const isReady = acc.enabled !== false && acc.state === "ready" && !isVerif;
    const existing = connByAccount.get(acc.id);

    const testStatus = isReady
      ? "active"
      : isDisabled
        ? "disabled"
        : isVerif
          ? "verification_required"
          : isRestricted
            ? "restricted"
            : "unknown";

    const lastError = isReady
      ? null
      : acc.message ||
        (isVerif
          ? "Google yêu cầu xác minh tài khoản"
          : isRestricted
            ? "Tài khoản bị Google hạn chế"
            : null);

    const psd = {
      baseUrl: origin,
      aistudioAccount: acc.id,
      benefitTier: acc.benefit_tier || "Free",
      state: acc.state || "unknown",
      enabled: acc.enabled !== false,
      modelsCount: Array.isArray(acc.models) ? acc.models.length : 0,
      verificationRequired: isVerif,
      message: acc.message || "",
      locale: acc.locale || "",
      timezone: acc.timezone || "",
    };

    if (existing) {
      await updateProviderConnection(existing.id, {
        name: acc.label || acc.id,
        email: acc.id,
        isActive: isReady,
        testStatus,
        lastError,
        lastErrorType: isVerif ? "verification_required" : isReady ? null : existing.lastErrorType,
        providerSpecificData: {
          ...(existing.providerSpecificData || {}),
          ...psd,
        },
      }).catch(() => {});
    } else {
      await createProviderConnection({
        provider: "aistudio2api",
        name: acc.label || acc.id,
        email: acc.id,
        authType: "apikey",
        apiKey: apiKey || "",
        priority: 1,
        isActive: isReady,
        testStatus,
        lastError,
        lastErrorType: isVerif ? "verification_required" : null,
        providerSpecificData: psd,
      }).catch(() => {});
    }
    synced++;
  }

  return { synced };
}

/**
 * Pull live accounts from local AIStudio2API (:2048) and sync into 9Router localDb.
 * Safe to call from background workers or export hooks; fails open if AIStudio2API is offline.
 */
export async function syncLocalAIStudio2ApiToDb(request = null) {
  try {
    const { origin, apiKey } = await getAIStudio2ApiConfig(request);
    const res = await fetchAIStudio2Api("/api/accounts", { timeoutMs: 4000 }, request);
    if (!res.ok) return { synced: 0, accounts: [] };
    const data = await res.json();
    const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
    const result = await syncAccountsArrayToLocalDb(accounts, origin, apiKey);
    return { synced: result.synced, accounts };
  } catch {
    return { synced: 0, accounts: [] };
  }
}

/**
 * Auto-import a remote AIStudio2API Google account (with portable cookies) into local AIStudio2API (:2048).
 */
export async function importRemoteAIStudio2ApiAccount(remoteAccount, request = null) {
  const psd = remoteAccount?.providerSpecificData || {};
  const accountId = psd.aistudioAccount || remoteAccount?.email;
  const cookiesGzip = psd.aistudioCookiesGzip;
  if (!accountId || !cookiesGzip) {
    return { imported: false, reason: "missing_cookies" };
  }

  // Only import ready accounts (don't push broken/restricted accounts into local AIStudio2API)
  if (psd.verificationRequired || psd.state === "restricted" || remoteAccount.isActive === false) {
    return { imported: false, reason: "not_ready" };
  }

  const cookiesJson = decompressCookiesGzip(cookiesGzip);
  if (!cookiesJson) {
    return { imported: false, reason: "invalid_gzip" };
  }

  try {
    const listRes = await fetchAIStudio2Api("/api/accounts", { timeoutMs: 4000 }, request);
    if (!listRes.ok) {
      return { imported: false, reason: `local_aistudio2api_http_${listRes.status}` };
    }
    const listData = await listRes.json();
    const existingAcc = (listData?.accounts || []).find(
      (a) => String(a.id).toLowerCase() === String(accountId).toLowerCase()
    );

    if (existingAcc && existingAcc.enabled !== false && existingAcc.state === "ready") {
      return { imported: false, reason: "already_ready_locally" };
    }

    const importRes = await fetchAIStudio2Api(
      "/api/accounts/import/cookies",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ email: accountId, cookies: cookiesJson, auth_user: 0 }],
          proxy: psd.proxy || "",
          locale: psd.locale || "vi-VN",
          timezone: psd.timezone || "Asia/Ho_Chi_Minh",
        }),
        timeoutMs: 10000,
      },
      request
    );

    return { imported: importRes.ok, status: importRes.status };
  } catch (err) {
    return { imported: false, reason: err.message };
  }
}
