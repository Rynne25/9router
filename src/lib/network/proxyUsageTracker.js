import { getProxyPools, updateProxyPool } from "@/models";

const FLUSH_INTERVAL_MS = 3000;

const g = globalThis.__9rProxyUsageSingleton ??= {
  deltasByKey: new Map(),
  flushTimer: null,
  flushingPromise: null,
  listenerRegistered: false,
};

function toFiniteNonNeg(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Derive a grouping key for pools that share the same paid proxy credential/host
 * (e.g. ScrapeOps Sticky Sessions sharing one monthly GB pool via the same API key).
 */
export function getSharedProxyAccountKey(pool) {
  if (!pool?.proxyUrl) return null;
  if (pool.type && pool.type !== "http") return null;

  try {
    const parsed = new URL(String(pool.proxyUrl).trim());
    const hostPort = `${parsed.hostname.toLowerCase()}:${parsed.port || "80"}`;
    const pass = parsed.password || "";
    const user = parsed.username || "";

    // ScrapeOps uses `username = scrapeops.country=vn.sticky_session=N` + API key in password.
    if (parsed.hostname.toLowerCase().includes("scrapeops.io") && pass) {
      return `scrapeops|${hostPort}|${pass}`;
    }
    if (pass) {
      return `cred|${hostPort}|${pass}`;
    }
    if (user) {
      return `user|${hostPort}|${user}`;
    }
    return `host|${hostPort}`;
  } catch {
    return null;
  }
}

export function formatBytesCompact(bytes) {
  const val = toFiniteNonNeg(bytes);
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)} GB`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)} MB`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)} KB`;
  return `${Math.round(val)} B`;
}

/**
 * Buffer a single proxied request's byte transfer in memory and schedule a batched DB flush.
 */
export function recordProxyUsage({ proxyPoolId = null, proxyUrl = "", txBytes = 0, rxBytes = 0 } = {}) {
  const tx = toFiniteNonNeg(txBytes);
  const rx = toFiniteNonNeg(rxBytes);
  const cleanUrl = typeof proxyUrl === "string" ? proxyUrl.trim() : "";
  const cleanId = typeof proxyPoolId === "string" && proxyPoolId.trim() ? proxyPoolId.trim() : null;
  const key = cleanId ? `id:${cleanId}` : (cleanUrl ? `url:${cleanUrl}` : null);
  if (!key) return;

  const prev = g.deltasByKey.get(key) || {
    proxyPoolId: cleanId,
    proxyUrl: cleanUrl,
    txBytes: 0,
    rxBytes: 0,
    requests: 0,
    lastUsedAt: null,
  };
  prev.txBytes += tx;
  prev.rxBytes += rx;
  prev.requests += 1;
  prev.lastUsedAt = new Date().toISOString();
  g.deltasByKey.set(key, prev);

  if (!g.flushTimer) {
    g.flushTimer = setTimeout(() => {
      g.flushTimer = null;
      void flushProxyUsage();
    }, FLUSH_INTERVAL_MS);
    g.flushTimer.unref?.();
  }
}

/**
 * Persist all buffered in-memory proxy byte deltas into SQLite `proxyPools`.
 */
export async function flushProxyUsage() {
  if (g.flushTimer) {
    clearTimeout(g.flushTimer);
    g.flushTimer = null;
  }
  if (g.flushingPromise) {
    await g.flushingPromise;
  }
  if (g.deltasByKey.size === 0) return;

  const snapshot = new Map(g.deltasByKey);
  g.deltasByKey.clear();

  const run = (async () => {
    try {
      const pools = await getProxyPools();
      const byId = new Map(pools.map((p) => [p.id, p]));
      const byUrl = new Map(pools.map((p) => [String(p.proxyUrl || "").trim(), p]));

      const mergedPerPool = new Map();
      for (const delta of snapshot.values()) {
        const target =
          (delta.proxyPoolId && byId.get(delta.proxyPoolId)) ||
          (delta.proxyUrl && byUrl.get(delta.proxyUrl));
        if (!target) continue;

        const agg = mergedPerPool.get(target.id) || {
          txBytes: 0,
          rxBytes: 0,
          requests: 0,
          lastUsedAt: delta.lastUsedAt,
        };
        agg.txBytes += delta.txBytes;
        agg.rxBytes += delta.rxBytes;
        agg.requests += delta.requests;
        if (delta.lastUsedAt && (!agg.lastUsedAt || delta.lastUsedAt > agg.lastUsedAt)) {
          agg.lastUsedAt = delta.lastUsedAt;
        }
        mergedPerPool.set(target.id, agg);
      }

      for (const [poolId, agg] of mergedPerPool.entries()) {
        const current = byId.get(poolId);
        if (!current) continue;
        const nextTx = toFiniteNonNeg(current.txBytes) + agg.txBytes;
        const nextRx = toFiniteNonNeg(current.rxBytes) + agg.rxBytes;
        // Preserve any pre-seeded baseline offset if usedBytes > tx + rx
        const baseUsed = toFiniteNonNeg(current.usedBytes);
        const sumTxRx = toFiniteNonNeg(current.txBytes) + toFiniteNonNeg(current.rxBytes);
        const baselineOffset = Math.max(0, baseUsed - sumTxRx);
        const nextUsed = baselineOffset + nextTx + nextRx;
        const nextCount = toFiniteNonNeg(current.requestCount) + agg.requests;

        await updateProxyPool(poolId, {
          txBytes: nextTx,
          rxBytes: nextRx,
          usedBytes: nextUsed,
          requestCount: nextCount,
          lastUsedAt: agg.lastUsedAt || current.lastUsedAt || null,
        });
      }
    } catch {
      // Restore deltas on transient DB failure so counts are not dropped
      for (const [k, delta] of snapshot.entries()) {
        const existing = g.deltasByKey.get(k);
        if (existing) {
          existing.txBytes += delta.txBytes;
          existing.rxBytes += delta.rxBytes;
          existing.requests += delta.requests;
        } else {
          g.deltasByKey.set(k, delta);
        }
      }
    } finally {
      g.flushingPromise = null;
    }
  })();

  g.flushingPromise = run;
  await run;
}

/**
 * Aggregate per-pool usage and shared credential/host quota groups (e.g. ScrapeOps multi-session pools).
 */
export function buildProxyUsageSummary(pools = [], connections = []) {
  const usageMap = new Map();
  for (const conn of connections) {
    const id = conn?.providerSpecificData?.proxyPoolId;
    if (!id) continue;
    usageMap.set(id, (usageMap.get(id) || 0) + 1);
  }

  const groupMap = new Map();
  for (const pool of pools) {
    const groupKey = getSharedProxyAccountKey(pool);
    const txBytes = toFiniteNonNeg(pool.txBytes);
    const rxBytes = toFiniteNonNeg(pool.rxBytes);
    const usedBytes = Math.max(toFiniteNonNeg(pool.usedBytes), txBytes + rxBytes);
    const requestCount = toFiniteNonNeg(pool.requestCount);
    const quotaLimitBytes =
      pool.quotaLimitBytes != null && Number(pool.quotaLimitBytes) > 0
        ? Number(pool.quotaLimitBytes)
        : null;

    if (!groupKey) continue;

    let label = pool.name;
    let host = "";
    try {
      const parsed = new URL(String(pool.proxyUrl).trim());
      host = `${parsed.hostname}:${parsed.port || "80"}`;
      label = parsed.hostname.toLowerCase().includes("scrapeops.io")
        ? `ScrapeOps Residential (${host})`
        : host;
    } catch {
      // fallback label
    }

    const grp = groupMap.get(groupKey) || {
      key: groupKey,
      label,
      host,
      poolIds: [],
      poolCount: 0,
      usedBytes: 0,
      txBytes: 0,
      rxBytes: 0,
      requestCount: 0,
      quotaLimitBytes: null,
    };
    grp.poolIds.push(pool.id);
    grp.poolCount += 1;
    grp.usedBytes += usedBytes;
    grp.txBytes += txBytes;
    grp.rxBytes += rxBytes;
    grp.requestCount += requestCount;
    if (quotaLimitBytes !== null) {
      grp.quotaLimitBytes = grp.quotaLimitBytes === null
        ? quotaLimitBytes
        : Math.max(grp.quotaLimitBytes, quotaLimitBytes);
    }
    groupMap.set(groupKey, grp);
  }

  const sharedQuotaGroups = [];
  const groupByKey = new Map();
  for (const grp of groupMap.values()) {
    const hasLimit = grp.quotaLimitBytes !== null && grp.quotaLimitBytes > 0;
    const remainingBytes = hasLimit ? Math.max(0, grp.quotaLimitBytes - grp.usedBytes) : null;
    const remainingPct = hasLimit
      ? Math.max(0, Math.min(100, Number(((remainingBytes / grp.quotaLimitBytes) * 100).toFixed(1))))
      : null;
    const finalized = {
      ...grp,
      remainingBytes,
      remainingPct,
    };
    groupByKey.set(grp.key, finalized);
    if (hasLimit || grp.poolCount > 1 || grp.usedBytes > 0) {
      sharedQuotaGroups.push(finalized);
    }
  }

  const enrichedPools = pools.map((pool) => {
    const txBytes = toFiniteNonNeg(pool.txBytes);
    const rxBytes = toFiniteNonNeg(pool.rxBytes);
    const usedBytes = Math.max(toFiniteNonNeg(pool.usedBytes), txBytes + rxBytes);
    const requestCount = toFiniteNonNeg(pool.requestCount);
    const quotaLimitBytes =
      pool.quotaLimitBytes != null && Number(pool.quotaLimitBytes) > 0
        ? Number(pool.quotaLimitBytes)
        : null;

    const groupKey = getSharedProxyAccountKey(pool);
    const grp = groupKey ? groupByKey.get(groupKey) : null;

    let remainingBytes = null;
    let remainingPct = null;
    if (quotaLimitBytes !== null) {
      const effectiveUsed = grp && grp.poolCount > 1 ? grp.usedBytes : usedBytes;
      remainingBytes = Math.max(0, quotaLimitBytes - effectiveUsed);
      remainingPct = Math.max(0, Math.min(100, Number(((remainingBytes / quotaLimitBytes) * 100).toFixed(1))));
    }

    return {
      ...pool,
      boundConnectionCount: usageMap.get(pool.id) || 0,
      txBytes,
      rxBytes,
      usedBytes,
      requestCount,
      quotaLimitBytes,
      remainingBytes,
      remainingPct,
      sharedQuota: grp && (grp.poolCount > 1 || grp.quotaLimitBytes !== null)
        ? {
            key: grp.key,
            label: grp.label,
            poolCount: grp.poolCount,
            usedBytes: grp.usedBytes,
            quotaLimitBytes: grp.quotaLimitBytes,
            remainingBytes: grp.remainingBytes,
            remainingPct: grp.remainingPct,
          }
        : null,
    };
  });

  return { enrichedPools, sharedQuotaGroups };
}
