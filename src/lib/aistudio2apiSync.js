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
  const poolConns = [];

  for (const conn of existingConns) {
    const acc = conn.providerSpecificData?.aistudioAccount;
    if (acc) {
      connByAccount.set(acc, conn);
    } else {
      poolConns.push(conn);
    }
  }

  // An account in "busy" state is healthy and actively serving a request.
  // An account in "cooldown" is temporarily rate-limited on :2048 and must remain isActive: true
  // (with testStatus: "unavailable") so brief cooldowns never cause a 5-minute 404 blackout.
  const isOperationalAccount = (acc) =>
    acc.enabled !== false &&
    (acc.state === "ready" || acc.state === "busy") &&
    !acc.verification_required;

  const isEligibleAccount = (acc) =>
    acc.enabled !== false &&
    acc.state !== "disabled" &&
    acc.state !== "restricted" &&
    !acc.verification_required;

  const readyIndividualCount = accounts.filter(isOperationalAccount).length;
  const hasAnyEligible = accounts.some(isEligibleAccount);
  const desiredPoolPriority = readyIndividualCount > 0 ? 50 : 1;

  // Keep 1 pool connection as automatic fallback (low priority when individual accounts exist)
  // and deactivate duplicate legacy pool entries so individual rotation stays balanced.
  const primaryPool =
    poolConns.find((c) => c.providerSpecificData?.isPoolConnection) || poolConns[0] || null;
  if (!primaryPool) {
    await createProviderConnection({
      provider: "aistudio2api",
      name: "AIStudio2API (Pool xoay vòng)",
      authType: "apikey",
      apiKey: apiKey || "",
      priority: desiredPoolPriority,
      isActive: hasAnyEligible,
      testStatus: hasAnyEligible ? "active" : "error",
      lastError: null,
      providerSpecificData: {
        baseUrl: origin,
        aistudioAccount: "",
        isPoolConnection: true,
      },
    }).catch(() => {});
  } else {
    const needsPoolUpdate =
      primaryPool.providerSpecificData?.isPoolConnection !== true ||
      primaryPool.priority !== desiredPoolPriority ||
      (hasAnyEligible && (primaryPool.testStatus === "error" || primaryPool.isActive === false));
    if (needsPoolUpdate) {
      await updateProviderConnection(primaryPool.id, {
        isActive: hasAnyEligible,
        priority: desiredPoolPriority,
        testStatus: hasAnyEligible ? "active" : primaryPool.testStatus,
        lastError: hasAnyEligible ? null : primaryPool.lastError,
        lastErrorType: hasAnyEligible ? null : primaryPool.lastErrorType,
        providerSpecificData: {
          ...(primaryPool.providerSpecificData || {}),
          baseUrl: origin,
          aistudioAccount: "",
          isPoolConnection: true,
        },
      }).catch(() => {});
    }
    for (const dup of poolConns) {
      if (dup.id === primaryPool.id) continue;
      if (dup.isActive !== false || dup.providerSpecificData?.isPoolConnection !== true) {
        await updateProviderConnection(dup.id, {
          isActive: false,
          priority: 99,
          providerSpecificData: {
            ...(dup.providerSpecificData || {}),
            baseUrl: origin,
            aistudioAccount: "",
            isPoolConnection: true,
          },
        }).catch(() => {});
      }
    }
  }

  let synced = 0;
  const liveAccountIds = new Set();
  for (const acc of accounts) {
    if (acc?.id) liveAccountIds.add(String(acc.id).toLowerCase().trim());
    const isVerif = Boolean(acc.verification_required);
    const isDisabled = acc.enabled === false || acc.state === "disabled";
    const isRestricted = acc.state === "restricted" && !isVerif;
    const isReady = isOperationalAccount(acc);
    const isEligible = isEligibleAccount(acc);
    const existing = connByAccount.get(acc.id);

    const testStatus = isReady
      ? "active"
      : isDisabled
        ? "disabled"
        : isVerif
          ? "verification_required"
          : isRestricted
            ? "restricted"
            : acc.state === "cooldown"
              ? "unavailable"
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
      deviceBoundSession: Boolean(acc.device_bound_session),
      message: acc.message || "",
      locale: acc.locale || "",
      timezone: acc.timezone || "",
    };

    if (existing) {
      await updateProviderConnection(existing.id, {
        name: acc.label || acc.id,
        email: acc.id,
        isActive: isEligible,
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
        isActive: isEligible,
        testStatus,
        lastError,
        lastErrorType: isVerif ? "verification_required" : null,
        providerSpecificData: psd,
      }).catch(() => {});
    }
    synced++;
  }

  // Deactivate stale individual connections that no longer exist in AIStudio2API (:2048)
  // so 9Router never sends X-AIStudio-Account for deleted accounts (400 "account does not exist").
  let deactivatedStale = 0;
  for (const [accId, staleConn] of connByAccount.entries()) {
    const key = String(accId || "").toLowerCase().trim();
    if (!key || liveAccountIds.has(key)) continue;
    if (staleConn.isActive !== false || staleConn.testStatus !== "error") {
      await updateProviderConnection(staleConn.id, {
        isActive: false,
        testStatus: "error",
        lastError: "Tài khoản không còn tồn tại trong AIStudio2API (đã tự động ngắt)",
        providerSpecificData: {
          ...(staleConn.providerSpecificData || {}),
          state: "missing",
          enabled: false,
        },
      }).catch(() => {});
      deactivatedStale++;
    }
  }

  return { synced, deactivatedStale };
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

    if (existingAcc) {
      // Never overwrite an existing local account via /import/cookies:
      // cookie-only import strips Google DBSC device binding and turns the account into a ~2h expiring session.
      return { imported: false, reason: "already_exists_locally" };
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
