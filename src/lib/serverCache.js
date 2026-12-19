/**
 * Lightweight in-memory server cache with TTL, stale-while-revalidate,
 * in-flight request deduplication, and per-key epoch invalidation to
 * prevent stale in-flight loaders from overwriting fresh mutations.
 * Survives Next.js hot reloads via globalThis.
 */

const MAX_CACHE_ENTRIES = 512;
const MAX_GENERATION_KEYS = 1024;

const store = (globalThis.__9routerServerCache ??= new Map());
const inFlight = (globalThis.__9routerServerCacheInFlight ??= new Map());
const generations = (globalThis.__9routerServerCacheGen ??= new Map());

function setCacheEntry(key, value) {
  if (store.has(key)) store.delete(key);
  store.set(key, { value, updatedAt: Date.now() });
  while (store.size > MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

function getGen(key) {
  return generations.get(key) || 0;
}

function bumpGen(key) {
  const next = getGen(key) + 1;
  if (generations.has(key)) generations.delete(key);
  generations.set(key, next);
  if (generations.size > MAX_GENERATION_KEYS) {
    for (const k of generations.keys()) {
      if (generations.size <= MAX_GENERATION_KEYS) break;
      if (!store.has(k) && !inFlight.has(k) && k !== key) {
        generations.delete(k);
      }
    }
  }
  return next;
}

function isCacheBypassedInTests() {
  return Boolean(process.env.VITEST && !globalThis.__9routerTestServerCache);
}

/**
 * Read or compute a cached value with in-flight deduplication and optional SWR.
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} loader
 * @param {{ ttlMs?: number, staleMs?: number, force?: boolean }} [options]
 * @returns {Promise<T>}
 */
export async function getOrSetServerCache(key, loader, { ttlMs = 15000, staleMs = 0, force = false } = {}) {
  if (isCacheBypassedInTests()) {
    return loader();
  }

  const now = Date.now();
  const entry = store.get(key);

  if (!force && entry) {
    const age = now - entry.updatedAt;
    if (age < ttlMs) {
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    }
    if (staleMs > 0 && age < ttlMs + staleMs) {
      if (!inFlight.has(key)) {
        const capturedGen = getGen(key);
        const bg = Promise.resolve()
          .then(loader)
          .then((val) => {
            if (getGen(key) === capturedGen) {
              setCacheEntry(key, val);
            }
            return val;
          })
          .catch(() => entry.value)
          .finally(() => {
            if (inFlight.get(key) === bg) {
              inFlight.delete(key);
            }
          });
        inFlight.set(key, bg);
      }
      return entry.value;
    }
  }

  if (!force && inFlight.has(key)) {
    return inFlight.get(key);
  }

  const capturedGen = force ? bumpGen(key) : getGen(key);
  const promise = Promise.resolve()
    .then(loader)
    .then((val) => {
      if (getGen(key) === capturedGen) {
        setCacheEntry(key, val);
      }
      return val;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

/**
 * Invalidate an exact cache key or all keys starting with a prefix.
 * Also advances generation epochs and drops matching in-flight promises
 * so older loaders cannot write stale data back into the cache.
 * @param {string} keyOrPrefix
 * @param {{ prefix?: boolean }} [options]
 */
export function invalidateServerCache(keyOrPrefix, { prefix = false } = {}) {
  if (!prefix) {
    bumpGen(keyOrPrefix);
    store.delete(keyOrPrefix);
    inFlight.delete(keyOrPrefix);
    return;
  }

  const affected = new Set();
  for (const key of store.keys()) {
    if (key.startsWith(keyOrPrefix)) affected.add(key);
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(keyOrPrefix)) affected.add(key);
  }
  for (const key of generations.keys()) {
    if (key.startsWith(keyOrPrefix)) affected.add(key);
  }
  for (const key of affected) {
    bumpGen(key);
    store.delete(key);
    inFlight.delete(key);
  }
}

/**
 * Clear the entire server cache and advance all known key epochs.
 */
export function clearServerCache() {
  const affected = new Set([...store.keys(), ...inFlight.keys(), ...generations.keys()]);
  for (const key of affected) {
    bumpGen(key);
  }
  store.clear();
  inFlight.clear();
}
