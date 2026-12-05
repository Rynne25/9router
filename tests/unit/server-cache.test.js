import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import {
  getOrSetServerCache,
  invalidateServerCache,
  clearServerCache,
} from "../../src/lib/serverCache.js";

globalThis.__9routerTestServerCache = true;

describe("serverCache", () => {
  beforeEach(() => {
    globalThis.__9routerTestServerCache = true;
    clearServerCache();
    vi.useRealTimers();
  });

  afterAll(() => {
    delete globalThis.__9routerTestServerCache;
    clearServerCache();
  });

  it("caches value within TTL and deduplicates concurrent in-flight requests", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return `val-${calls}`;
    };

    const [a, b] = await Promise.all([
      getOrSetServerCache("k1", loader, { ttlMs: 5000 }),
      getOrSetServerCache("k1", loader, { ttlMs: 5000 }),
    ]);

    expect(a).toBe("val-1");
    expect(b).toBe("val-1");
    expect(calls).toBe(1);

    const c = await getOrSetServerCache("k1", loader, { ttlMs: 5000 });
    expect(c).toBe("val-1");
    expect(calls).toBe(1);
  });

  it("serves stale value immediately while refreshing in background during staleMs window", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return `v${calls}`;
    };

    const first = await getOrSetServerCache("swr", loader, { ttlMs: 15, staleMs: 500 });
    expect(first).toBe("v1");

    await new Promise((r) => setTimeout(r, 25));

    const staleHit = await getOrSetServerCache("swr", loader, { ttlMs: 15, staleMs: 500 });
    expect(staleHit).toBe("v1");

    await new Promise((r) => setTimeout(r, 30));
    const refreshed = await getOrSetServerCache("swr", loader, { ttlMs: 500, staleMs: 500 });
    expect(refreshed).toBe("v2");
    expect(calls).toBe(2);
  });

  it("prevents stale in-flight loaders from overwriting cache after invalidation", async () => {
    let version = 1;
    let releaseFirst;
    const firstGate = new Promise((r) => {
      releaseFirst = r;
    });

    const slowStaleLoader = async () => {
      await firstGate;
      return `stale-${version}`;
    };

    const pendingRead = getOrSetServerCache("race", slowStaleLoader, { ttlMs: 60000 });
    // Mutation happens while GET is still in flight
    version = 2;
    invalidateServerCache("race");

    // Fresh GET starts after invalidation
    const freshRead = await getOrSetServerCache("race", async () => `fresh-${version}`, { ttlMs: 60000 });
    expect(freshRead).toBe("fresh-2");

    // Old in-flight loader finishes later -> must NOT overwrite fresh-2
    releaseFirst();
    await pendingRead;

    const after = await getOrSetServerCache("race", async () => "unexpected", { ttlMs: 60000 });
    expect(after).toBe("fresh-2");
  });

  it("supports exact and prefix invalidation and force bypass", async () => {
    let calls = 0;
    const loader = async () => `v${++calls}`;

    await getOrSetServerCache("api:providers:full", loader, { ttlMs: 60000 });
    await getOrSetServerCache("api:providers:summary", loader, { ttlMs: 60000 });
    await getOrSetServerCache("api:models:list", loader, { ttlMs: 60000 });

    invalidateServerCache("api:providers:", { prefix: true });

    expect(await getOrSetServerCache("api:providers:full", loader, { ttlMs: 60000 })).toBe("v4");
    expect(await getOrSetServerCache("api:models:list", loader, { ttlMs: 60000 })).toBe("v3");
    expect(await getOrSetServerCache("api:models:list", loader, { ttlMs: 60000, force: true })).toBe("v5");
  });
});
