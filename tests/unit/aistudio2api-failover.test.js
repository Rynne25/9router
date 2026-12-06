import { describe, expect, it, vi, beforeEach } from "vitest";

const state = {
  connections: [],
  settings: { fallbackStrategy: "round-robin", stickyRoundRobinLimit: 3 },
};

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: vi.fn(async (filter = {}) => {
    return state.connections.filter((c) => {
      if (filter.provider && c.provider !== filter.provider) return false;
      if (filter.isActive !== undefined && c.isActive !== filter.isActive) return false;
      return true;
    });
  }),
  getProviderConnectionById: vi.fn(async (id) => state.connections.find((c) => c.id === id) || null),
  createProviderConnection: vi.fn(async (conn) => {
    const created = { id: `conn_${state.connections.length + 1}`, ...conn };
    state.connections.push(created);
    return created;
  }),
  updateProviderConnection: vi.fn(async (id, patch) => {
    const idx = state.connections.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const next = { ...state.connections[idx], ...patch };
    for (const [k, v] of Object.entries(next)) {
      if (v === null && k.startsWith("modelLock_")) delete next[k];
    }
    state.connections[idx] = next;
    return next;
  }),
  getSettings: vi.fn(async () => state.settings),
  getProxyPools: vi.fn(async () => []),
  validateApiKey: vi.fn(async () => true),
}));

import { getProviderCredentials, markAccountUnavailable, clearAccountError } from "@/sse/services/auth.js";
import { syncAccountsArrayToLocalDb } from "@/lib/aistudio2apiSync.js";

beforeEach(() => {
  state.connections = [];
  state.settings = { fallbackStrategy: "round-robin", stickyRoundRobinLimit: 3 };
});

describe("AIStudio2API account rotation, failover & sync", () => {
  it("normalizes thinking-suffix modelLock so locking gemini-4-neon(high) also blocks gemini-4-neon(medium)", async () => {
    state.connections = [
      {
        id: "c1",
        provider: "aistudio2api",
        name: "pro1@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "pro1@gmail.com", state: "ready", benefitTier: "Pro", enabled: true },
      },
      {
        id: "c2",
        provider: "aistudio2api",
        name: "pro2@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "pro2@gmail.com", state: "ready", benefitTier: "Pro", enabled: true },
      },
    ];

    const resetsAtMs = Date.now() + 15 * 60 * 1000;
    const mark = await markAccountUnavailable("c1", 429, "Plan limit reached", "aistudio2api", "gemini-4-neon(high)", resetsAtMs);
    expect(mark.shouldFallback).toBe(true);
    expect(mark.cooldownMs).toBeGreaterThan(14 * 60 * 1000);
    expect(state.connections[0]["modelLock_gemini-4-neon"]).toBeTruthy();

    // Selecting gemini-4-neon(medium) must skip c1 and pick c2
    const picked = await getProviderCredentials("aistudio2api", null, "gemini-4-neon(medium)");
    expect(picked.connectionId).toBe("c2");

    // Clearing error on gemini-4-neon(high) clears the base lock
    await clearAccountError("c1", state.connections[0], "gemini-4-neon(high)");
    expect(state.connections[0]["modelLock_gemini-4-neon"]).toBeUndefined();
  });

  it("auto-deactivates stale connection on 400 account-does-not-exist and rotates to next healthy account", async () => {
    state.connections = [
      {
        id: "stale",
        provider: "aistudio2api",
        name: "deleted@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "deleted@gmail.com", state: "ready", enabled: true },
      },
      {
        id: "healthy",
        provider: "aistudio2api",
        name: "pro@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "pro@gmail.com", state: "ready", enabled: true },
      },
    ];

    const mark = await markAccountUnavailable(
      "stale",
      400,
      '{"error":{"code":400,"message":"No eligible AI Studio accounts: account deleted@gmail.com does not exist"}}',
      "aistudio2api",
      "gemini-4-neon"
    );
    expect(mark.shouldFallback).toBe(true);
    expect(state.connections[0].isActive).toBe(false);
    expect(state.connections[0].providerSpecificData.state).toBe("missing");

    const next = await getProviderCredentials("aistudio2api", new Set(["stale"]), "gemini-4-neon");
    expect(next.connectionId).toBe("healthy");
  });

  it("keeps Free account globally active on 403 entitlement while locking only the paid model", async () => {
    state.connections = [
      {
        id: "free1",
        provider: "aistudio2api",
        name: "free@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "free@gmail.com", state: "ready", benefitTier: "Free", enabled: true },
      },
    ];

    const mark = await markAccountUnavailable(
      "free1",
      403,
      "Model gemini-4-neon requires one of these entitlements: Google AI Pro or Ultra subscription",
      "aistudio2api",
      "gemini-4-neon(high)"
    );
    expect(mark.shouldFallback).toBe(true);
    expect(mark.cooldownMs).toBeGreaterThanOrEqual(6 * 3600000);
    expect(state.connections[0].testStatus).toBe("active");
    expect(state.connections[0]["modelLock_gemini-4-neon"]).toBeTruthy();

    // Still selectable for Free models!
    const forFlash = await getProviderCredentials("aistudio2api", null, "gemini-3.5-flash-lite");
    expect(forFlash.connectionId).toBe("free1");
  });

  it("prefers individual ready accounts over busy accounts and over Pool fallback", async () => {
    state.connections = [
      {
        id: "pool",
        provider: "aistudio2api",
        name: "AIStudio2API Local",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "", isPoolConnection: false },
      },
      {
        id: "busy1",
        provider: "aistudio2api",
        name: "busy@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "busy@gmail.com", state: "busy", enabled: true },
      },
      {
        id: "ready1",
        provider: "aistudio2api",
        name: "ready@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "ready@gmail.com", state: "ready", enabled: true },
      },
    ];

    // Picks ready individual first
    const first = await getProviderCredentials("aistudio2api", null, "gemini-4-neon");
    expect(first.connectionId).toBe("ready1");

    // When ready1 is excluded, picks busy1 (does NOT skip busy!)
    const second = await getProviderCredentials("aistudio2api", new Set(["ready1"]), "gemini-4-neon");
    expect(second.connectionId).toBe("busy1");

    // When all individual accounts are excluded, falls back to pool
    const third = await getProviderCredentials("aistudio2api", new Set(["ready1", "busy1"]), "gemini-4-neon");
    expect(third.connectionId).toBe("pool");
  });

  it("sync keeps busy accounts active, deactivates deleted accounts, and deduplicates pool connections", async () => {
    state.connections = [
      {
        id: "legacy_pool",
        provider: "aistudio2api",
        name: "AIStudio2API Local",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { baseUrl: "http://127.0.0.1:2048", aistudioAccount: "" },
      },
      {
        id: "sync_pool",
        provider: "aistudio2api",
        name: "AIStudio2API (Pool xoay vòng)",
        isActive: true,
        priority: 2,
        testStatus: "active",
        providerSpecificData: { baseUrl: "http://127.0.0.1:2048", aistudioAccount: "", isPoolConnection: true },
      },
      {
        id: "deleted_acc",
        provider: "aistudio2api",
        name: "gone@gmail.com",
        isActive: true,
        priority: 1,
        testStatus: "active",
        providerSpecificData: { aistudioAccount: "gone@gmail.com", state: "ready", enabled: true },
      },
    ];

    const res = await syncAccountsArrayToLocalDb(
      [
        { id: "pro1@gmail.com", enabled: true, state: "busy", benefit_tier: "Pro", models: ["gemini-4-neon"] },
        { id: "cool1@gmail.com", enabled: true, state: "cooldown", benefit_tier: "Pro", models: ["gemini-4-neon"] },
      ],
      "http://127.0.0.1:2048",
      ""
    );

    expect(res.synced).toBe(2);
    expect(res.deactivatedStale).toBe(1);

    const busyConn = state.connections.find((c) => c.providerSpecificData?.aistudioAccount === "pro1@gmail.com");
    expect(busyConn.isActive).toBe(true);
    expect(busyConn.testStatus).toBe("active");

    const coolConn = state.connections.find((c) => c.providerSpecificData?.aistudioAccount === "cool1@gmail.com");
    expect(coolConn.isActive).toBe(false);
    expect(coolConn.testStatus).toBe("unavailable");

    const deletedConn = state.connections.find((c) => c.id === "deleted_acc");
    expect(deletedConn.isActive).toBe(false);
    expect(deletedConn.providerSpecificData.state).toBe("missing");

    const primaryPool = state.connections.find((c) => c.id === "sync_pool");
    expect(primaryPool.isActive).toBe(true);
    expect(primaryPool.priority).toBe(50);

    const legacyPool = state.connections.find((c) => c.id === "legacy_pool");
    expect(legacyPool.isActive).toBe(false);
  });
});
