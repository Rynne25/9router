import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import bcrypt from "bcryptjs";

const mockGetSettings = vi.fn();
vi.mock("@/lib/localDb", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getSettings: (...args) => mockGetSettings(...args),
  };
});

import { verifyDashboardPassword } from "@/lib/auth/dashboardSession.js";
import {
  getOrSetServerCache,
  invalidateServerCache,
  clearServerCache,
} from "@/lib/serverCache.js";
import {
  beginActiveStream,
  getActiveStreamCount,
  reapStaleStreams,
} from "@/lib/activeStreams.js";
import {
  initConsoleLogCapture,
  getConsoleLogs,
  getConsoleLogEntries,
  clearConsoleLogs,
} from "@/lib/consoleLogBuffer.js";
import { isBenignRecoveredFailoverLog } from "@/lib/watchdog/collector.js";

describe("Wave 4 — Hardening, Watchdog, Cache & Memory Hygiene", () => {
  const origInitialPw = process.env.INITIAL_PASSWORD;

  beforeEach(() => {
    mockGetSettings.mockReset();
    delete process.env.INITIAL_PASSWORD;
    globalThis.__9routerTestServerCache = true;
    clearServerCache();
    globalThis.__9routerServerCacheGen?.clear?.();
    globalThis.__ninerouterActiveStreams?.active?.clear?.();
    clearConsoleLogs();
  });

  afterEach(() => {
    if (origInitialPw === undefined) delete process.env.INITIAL_PASSWORD;
    else process.env.INITIAL_PASSWORD = origInitialPw;
    delete globalThis.__9routerTestServerCache;
    clearServerCache();
    globalThis.__ninerouterActiveStreams?.active?.clear?.();
    clearConsoleLogs();
  });

  it("rejects hardcoded 123456 fallback in verifyDashboardPassword when unset", async () => {
    mockGetSettings.mockResolvedValue({});
    expect(await verifyDashboardPassword("123456")).toBe(false);

    process.env.INITIAL_PASSWORD = "MyStrongInitPassword!99";
    expect(await verifyDashboardPassword("123456")).toBe(false);
    expect(await verifyDashboardPassword("MyStrongInitPassword!99")).toBe(true);

    const hash = await bcrypt.hash("BcryptSecret#42", 4);
    mockGetSettings.mockResolvedValue({ password: hash });
    expect(await verifyDashboardPassword("MyStrongInitPassword!99")).toBe(false);
    expect(await verifyDashboardPassword("BcryptSecret#42")).toBe(true);
  });

  it("enforces 512 LRU cap and prunes generations map at 1024 in serverCache", async () => {
    for (let i = 0; i < 520; i++) {
      await getOrSetServerCache(`k:${i}`, async () => i, { ttlMs: 60000 });
    }
    expect(globalThis.__9routerServerCache.size).toBe(512);
    expect(globalThis.__9routerServerCache.has("k:0")).toBe(false);
    expect(globalThis.__9routerServerCache.has("k:519")).toBe(true);

    // Touch k:8 (currently oldest) to promote its LRU recency before inserting k:999
    expect(await getOrSetServerCache("k:8", async () => -1, { ttlMs: 60000 })).toBe(8);
    await getOrSetServerCache("k:999", async () => 999, { ttlMs: 60000 });
    expect(globalThis.__9routerServerCache.has("k:8")).toBe(true);
    expect(globalThis.__9routerServerCache.has("k:9")).toBe(false);

    // Generations map pruning beyond 1024 invalidated keys
    for (let i = 0; i < 1200; i++) {
      invalidateServerCache(`ephemeral:${i}`);
    }
    expect(globalThis.__9routerServerCacheGen.size).toBeLessThanOrEqual(1024);
  });

  it("tracks activeStreams by ID and reaps stale streams beyond TTL", () => {
    const baseNow = Date.now();
    const relFresh = beginActiveStream(baseNow);
    beginActiveStream(baseNow - 31 * 60 * 1000); // leaked >30m ago

    expect(globalThis.__ninerouterActiveStreams.active.size).toBe(2);
    const reaped = reapStaleStreams(baseNow);
    expect(reaped).toBe(1);
    expect(getActiveStreamCount()).toBe(1);

    relFresh();
    relFresh(); // idempotent double release
    expect(getActiveStreamCount()).toBe(0);
  });

  it("truncates >2048-char console args and derives getConsoleLogs from single entries array", () => {
    initConsoleLogCapture();
    clearConsoleLogs();
    const hugePayload = "A".repeat(4000);
    console.log("prefix", hugePayload);

    const entries = getConsoleLogEntries();
    const logs = getConsoleLogs();
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(logs.length).toBe(entries.length);
    const last = entries[entries.length - 1];
    expect(last.message).toContain("... [truncated]");
    expect(last.message.length).toBeLessThan(2200);
  });

  it("filters benign recovered failover logs while keeping real fatal errors", () => {
    expect(isBenignRecoveredFailoverLog("[FAILOVER] Switching to next account after 429")).toBe(true);
    expect(isBenignRecoveredFailoverLog("Client disconnected cleanly (ERR_STREAM_PREMATURE_CLOSE)")).toBe(true);
    expect(isBenignRecoveredFailoverLog("TypeError: Cannot read properties of undefined")).toBe(false);
    expect(isBenignRecoveredFailoverLog("[MITM] EADDRINUSE port 443 failed")).toBe(false);
  });
});
