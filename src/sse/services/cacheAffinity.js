/**
 * Session Cache-Affinity (24h LRU, max 5,000 sessions) & EWMA TTFT tracker.
 * Pins conversation sessionId -> connectionId to preserve upstream prompt cache
 * locality, and tracks per-account EWMA latency for least-busy + fastest selection.
 */

export const SESSION_AFFINITY_TTL_MS = 24 * 60 * 60 * 1000;
export const SESSION_AFFINITY_MAX_KEYS = 5000;
const DEFAULT_EWMA_ALPHA = 0.2;

// Persist across Next.js dev hot-reloads
const state = (globalThis.__9routerCacheAffinity ??= {
  sessions: new Map(), // sessionId -> { connectionId, pinnedAt, lastAccessedAt }
  latencies: new Map(), // connectionId -> { ewmaMs, samples, updatedAt }
});

/**
 * Look up the pinned connectionId for a sessionId (returns null if missing/expired).
 * Refreshes LRU position on hit.
 */
export function getPinnedConnection(sessionId, ttlMs = SESSION_AFFINITY_TTL_MS) {
  if (!sessionId || typeof sessionId !== "string") return null;
  const entry = state.sessions.get(sessionId);
  if (!entry) return null;

  const now = Date.now();
  if (now - entry.lastAccessedAt > ttlMs) {
    state.sessions.delete(sessionId);
    return null;
  }

  // Refresh LRU order
  entry.lastAccessedAt = now;
  state.sessions.delete(sessionId);
  state.sessions.set(sessionId, entry);
  return entry.connectionId;
}

/**
 * Pin a sessionId to a connectionId with 24h LRU eviction (max 5,000 keys).
 */
export function pinConnection(sessionId, connectionId, maxKeys = SESSION_AFFINITY_MAX_KEYS) {
  if (!sessionId || typeof sessionId !== "string" || !connectionId || connectionId === "noauth") {
    return;
  }
  const now = Date.now();
  if (state.sessions.has(sessionId)) {
    state.sessions.delete(sessionId);
  } else if (state.sessions.size >= maxKeys) {
    const oldestKey = state.sessions.keys().next().value;
    if (oldestKey !== undefined) state.sessions.delete(oldestKey);
  }
  state.sessions.set(sessionId, {
    connectionId,
    pinnedAt: now,
    lastAccessedAt: now,
  });
}

/**
 * Unpin a specific sessionId.
 */
export function unpinConnection(sessionId) {
  if (!sessionId || typeof sessionId !== "string") return false;
  return state.sessions.delete(sessionId);
}

/**
 * Unpin all sessions currently pinned to a specific connectionId (e.g. on 429/disabled).
 */
export function unpinConnectionById(connectionId) {
  if (!connectionId) return 0;
  let removed = 0;
  for (const [sessionId, entry] of state.sessions.entries()) {
    if (entry.connectionId === connectionId) {
      state.sessions.delete(sessionId);
      removed++;
    }
  }
  return removed;
}

/**
 * Record an observed TTFT / latency sample (ms) into the account's EWMA tracker.
 */
export function recordAccountLatency(connectionId, ms, alpha = DEFAULT_EWMA_ALPHA) {
  if (!connectionId || connectionId === "noauth") return null;
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return null;

  const prev = state.latencies.get(connectionId);
  const ewmaMs = prev ? alpha * value + (1 - alpha) * prev.ewmaMs : value;
  const next = {
    ewmaMs,
    samples: (prev?.samples || 0) + 1,
    updatedAt: Date.now(),
  };
  state.latencies.set(connectionId, next);
  return next.ewmaMs;
}

/**
 * Get the current EWMA latency (ms) for a connectionId, or null if no samples recorded.
 */
export function getAccountEwmaLatency(connectionId) {
  if (!connectionId) return null;
  const entry = state.latencies.get(connectionId);
  return entry ? entry.ewmaMs : null;
}

/**
 * Clear recorded latency for a connectionId.
 */
export function clearAccountLatency(connectionId) {
  if (!connectionId) return;
  state.latencies.delete(connectionId);
}

/**
 * Return cache sizes for diagnostics/tests.
 */
export function getCacheAffinityStats() {
  return {
    sessions: state.sessions.size,
    latencies: state.latencies.size,
  };
}

/**
 * Reset all cache affinity and latency state (tests only).
 */
export function clearCacheAffinityForTests() {
  state.sessions.clear();
  state.latencies.clear();
}
