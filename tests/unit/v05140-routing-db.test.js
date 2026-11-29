import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("v0.5.140 Gemini 4 Carbon, Orchestrator & Flash-Lite Passthrough", () => {
  it("registers Gemini 4 Carbon Orchestrator and X-High across Antigravity and other registries", async () => {
    const [
      { default: antigravity },
      { default: gemini },
      { default: vertex },
      { default: github },
      { MITM_TOOLS },
    ] = await Promise.all([
      import("../../open-sse/providers/registry/antigravity.js"),
      import("../../open-sse/providers/registry/gemini.js"),
      import("../../open-sse/providers/registry/vertex.js"),
      import("../../open-sse/providers/registry/github.js"),
      import("../../src/shared/constants/cliTools.js"),
    ]);

    const agOrchCarbon = antigravity.models.find((m) => m.id === "gemini-pro-orchestrator-carbon");
    const agXhighCarbon = antigravity.models.find((m) => m.id === "gemini-4-carbon-xhigh");
    expect(agOrchCarbon).toMatchObject({
      id: "gemini-pro-orchestrator-carbon",
      name: "Orchestrator (Gemini 4 Carbon)",
      upstreamModelId: "gemini-4-carbon-medium(medium)",
      capabilities: ["thinking", "vision"],
    });
    expect(agXhighCarbon).toMatchObject({
      id: "gemini-4-carbon-xhigh",
      name: "Gemini 4 Carbon (X-High)",
      upstreamModelId: "gemini-4-carbon-extra(extra)",
    });

    expect(gemini.models.some((m) => m.id === "gemini-4-carbon")).toBe(true);
    expect(vertex.models.some((m) => m.id === "gemini-4-carbon")).toBe(true);
    expect(github.models.some((m) => m.id === "gemini-4-carbon")).toBe(true);

    expect(MITM_TOOLS.antigravity.modelAliases).toContain("gemini-pro-orchestrator-carbon");
    expect(MITM_TOOLS.antigravity.modelAliases).toContain("gemini-4-carbon-xhigh");

    const flashLite = MITM_TOOLS.antigravity.defaultModels.find((m) => m.id === "gemini-3.5-flash-lite");
    expect(flashLite?.defaultPassthrough).toBe(true);
  });

  it("matches orchestrator patterns before generic carbon/neon/argon in MITM config", async () => {
    const mitmConfig = await import("../../src/mitm/config.js");
    const { MODEL_SYNONYMS, MODEL_PATTERNS } = mitmConfig.default ?? mitmConfig;

    expect(MODEL_SYNONYMS.antigravity["gemini-pro-orchestrator-carbon"]).toBe("gemini-pro-orchestrator-carbon");
    expect(MODEL_SYNONYMS.antigravity["gemini-4-carbon-xhigh"]).toBe("gemini-4-carbon-xhigh");

    const resolvePattern = (name) => {
      for (const rule of MODEL_PATTERNS.antigravity) {
        if (rule.match.test(name)) return rule.alias;
      }
      return null;
    };

    expect(resolvePattern("gemini-pro-orchestrator-carbon")).toBe("gemini-pro-orchestrator-carbon");
    expect(resolvePattern("orchestrator-neon-preview")).toBe("gemini-pro-orchestrator-neon");
    expect(resolvePattern("orchestrator-argon-preview")).toBe("gemini-pro-orchestrator-argon");
    expect(resolvePattern("orchestrator-opus-preview")).toBe("claude-opus-5-5-orchestrator");
    expect(resolvePattern("gemini-4-carbon-xhigh")).toBe("gemini-4-carbon-xhigh");
    expect(resolvePattern("gemini-4-carbon")).toBe("gemini-4-carbon");
  });

  it("includes full gemini-4-carbon suite in CLI provider menu", () => {
    const cliProvidersPath = path.resolve(process.cwd(), "../cli/src/cli/menus/providers.js");
    const content = fs.readFileSync(cliProvidersPath, "utf8");
    for (const id of [
      "gemini-pro-orchestrator-carbon",
      "gemini-4-carbon-extra",
      "gemini-4-carbon-xhigh",
      "gemini-4-carbon-high",
      "gemini-4-carbon-medium",
      "gemini-4-carbon-low",
      "gemini-4-carbon",
    ]) {
      expect(content).toContain(`"${id}"`);
    }
  });
});

describe("v0.5.140 Transport Hardening & HTTP/2 Bypass Pool", () => {
  afterEach(() => {
    delete process.env.ALLOW_INSECURE_TLS_FALLBACK;
    delete process.env.ANTIGRAVITY_TLS_IMPERSONATION;
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("configures custom-server keepAliveTimeout/headersTimeout and 127.0.0.1 in MITM base handler", () => {
    const customServer = fs.readFileSync(path.resolve(process.cwd(), "../custom-server.js"), "utf8");
    expect(customServer).toContain("server.keepAliveTimeout = 65000");
    expect(customServer).toContain("server.headersTimeout = 66000");

    const mitmBase = fs.readFileSync(path.resolve(process.cwd(), "../src/mitm/handlers/base.js"), "utf8");
    expect(mitmBase).toContain("http://127.0.0.1:20128");
    expect(mitmBase).not.toContain("http://localhost:20128");

    const mitmManager = fs.readFileSync(path.resolve(process.cwd(), "../src/mitm/manager.js"), "utf8");
    expect(mitmManager).toContain("if (!status?.running) return;");
  });

  it("gates insecure TLS fallback behind ALLOW_INSECURE_TLS_FALLBACK=true and wreq-js CloudCode opt-in", async () => {
    const undiciFetchMock = vi.fn().mockRejectedValue(
      Object.assign(new Error("self signed cert"), { code: "SELF_SIGNED_CERT_IN_CHAIN" })
    );
    vi.doMock("undici", () => ({
      fetch: undiciFetchMock,
      Agent: class {},
      ProxyAgent: class {},
    }));
    vi.doMock("dns", () => ({
      default: { lookup: (_h, cb) => cb(null, { address: "142.250.72.106", family: 4 }) },
      lookup: (_h, cb) => cb(null, { address: "142.250.72.106", family: 4 }),
    }));

    const {
      proxyAwareFetch,
      isAntigravityTlsImpersonationEnabled,
      resetDirectDispatchersForTests,
      resetDnsCacheForTests,
    } = await import("../../open-sse/utils/proxyFetch.js");
    resetDirectDispatchersForTests();
    resetDnsCacheForTests();

    expect(isAntigravityTlsImpersonationEnabled({}, {})).toBe(false);
    expect(isAntigravityTlsImpersonationEnabled({}, { antigravityTlsImpersonation: true })).toBe(true);
    process.env.ANTIGRAVITY_TLS_IMPERSONATION = "true";
    expect(isAntigravityTlsImpersonationEnabled({}, {})).toBe(true);
    delete process.env.ANTIGRAVITY_TLS_IMPERSONATION;

    // Default: insecure TLS fallback disabled (#5095) -> rejects on first try
    await expect(proxyAwareFetch("https://api.example.com/v1/chat", { method: "POST", body: "{}" })).rejects.toThrow(
      /self signed/i
    );
    expect(undiciFetchMock).toHaveBeenCalledTimes(1);

    // Opt-in enabled: retries once with insecure dispatcher
    process.env.ALLOW_INSECURE_TLS_FALLBACK = "true";
    undiciFetchMock.mockClear();
    undiciFetchMock
      .mockRejectedValueOnce(Object.assign(new Error("self signed cert"), { code: "SELF_SIGNED_CERT_IN_CHAIN" }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const res = await proxyAwareFetch("https://api.example.com/v1/chat", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(undiciFetchMock).toHaveBeenCalledTimes(2);
  });

  it("multiplexes HTTP/2 bypass pool and falls back cleanly to HTTP/1.1 on stream error", async () => {
    vi.doMock("dns", () => ({
      default: {
        lookup: (_h, cb) => cb(null, { address: "127.0.0.1", family: 4 }),
        getServers: () => ["8.8.8.8"],
        Resolver: class {
          setServers() {}
          resolve4(_h, cb) { cb(null, ["172.217.114.4"]); }
          cancel() {}
        },
      },
      lookup: (_h, cb) => cb(null, { address: "127.0.0.1", family: 4 }),
      getServers: () => ["8.8.8.8"],
    }));

    let h2Attempts = 0;
    vi.doMock("node:http2", () => ({
      default: {
        constants: { NGHTTP2_CANCEL: 8 },
        connect: () => {
          const client = new EventEmitter();
          client.destroyed = false;
          client.closed = false;
          client.destroy = () => { client.destroyed = true; };
          client.ping = (cb) => cb?.(null);
          client.request = () => {
            h2Attempts++;
            const stream = new EventEmitter();
            stream.write = () => {};
            stream.end = () => {
              queueMicrotask(() => stream.emit("error", new Error("GOAWAY stream reset")));
            };
            stream.destroy = () => {};
            return stream;
          };
          queueMicrotask(() => client.emit("connect"));
          return client;
        },
      },
    }));

    vi.doMock("https", () => ({
      default: {
        Agent: class { destroy() {} },
        get: () => {},
        createServer: () => {},
        request: (_opts, cb) => {
          const resStream = Readable.from([Buffer.from('{"via":"http1-fallback"}')]);
          resStream.statusCode = 200;
          resStream.statusMessage = "OK";
          resStream.headers = { "content-type": "application/json" };
          cb(resStream);
          return { on() {}, write() {}, end() {}, destroy() {} };
        },
      },
    }));

    const { proxyAwareFetch, resetDnsCacheForTests } = await import("../../open-sse/utils/proxyFetch.js");
    resetDnsCacheForTests();

    const res = await proxyAwareFetch("https://daily-cloudcode-pa.googleapis.com/v1internal:generateContent", {
      method: "POST",
      body: "{}",
    });
    expect(res.status).toBe(200);
    expect(h2Attempts).toBe(1);
    expect(await res.json()).toEqual({ via: "http1-fallback" });
  });
});

describe("v0.5.140 Cache-Affinity, Least-Busy/EWMA, Family Cooldown, 4-State 429 & Eligibility", () => {
  beforeEach(() => {
    delete global._pendingRequests;
  });

  afterEach(() => {
    delete global._pendingRequests;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("enforces 24h TTL and 5000-entry LRU in cacheAffinity + tracks EWMA latency", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:00:00.000Z"));
    const {
      pinConnection,
      getPinnedConnection,
      unpinConnectionById,
      recordAccountLatency,
      getAccountEwmaLatency,
      clearCacheAffinityForTests,
      SESSION_AFFINITY_TTL_MS,
    } = await import("../../src/sse/services/cacheAffinity.js");

    clearCacheAffinityForTests();
    pinConnection("sess-1", "conn-a", 2);
    pinConnection("sess-2", "conn-b", 2);
    // Touch sess-1 so sess-2 becomes LRU
    expect(getPinnedConnection("sess-1")).toBe("conn-a");
    pinConnection("sess-3", "conn-c", 2);

    expect(getPinnedConnection("sess-2")).toBeNull();
    expect(getPinnedConnection("sess-1")).toBe("conn-a");
    expect(getPinnedConnection("sess-3")).toBe("conn-c");

    // 24h TTL expiry
    vi.advanceTimersByTime(SESSION_AFFINITY_TTL_MS + 1000);
    expect(getPinnedConnection("sess-1")).toBeNull();

    // Unpin by connectionId
    pinConnection("sess-4", "conn-x");
    unpinConnectionById("conn-x");
    expect(getPinnedConnection("sess-4")).toBeNull();

    // EWMA: first sample 100ms, second 200ms with alpha=0.2 -> 120ms
    expect(recordAccountLatency("conn-fast", 100)).toBe(100);
    expect(recordAccountLatency("conn-fast", 200)).toBe(120);
    expect(getAccountEwmaLatency("conn-fast")).toBe(120);
  });

  it("isolates Antigravity family cooldowns (claude_gpt vs gemini) and blocks xhigh/extra on standard pro", async () => {
    const {
      getAntigravityModelFamily,
      getAntigravityModelQuota,
      isAntigravityQuotaExhausted,
      getAntigravityQuotaCache,
    } = await import("../../src/sse/services/antigravityQuota.js");
    const { isConnectionEligibleForModel } = await import("../../src/sse/services/modelEligibility.js");

    expect(getAntigravityModelFamily("claude-opus-4-6-thinking")).toBe("claude_gpt");
    expect(getAntigravityModelFamily("gemini-4-carbon")).toBe("gemini_argon");
    expect(getAntigravityModelFamily("gemini-3.8-flash")).toBe("gemini");

    const future = new Date(Date.now() + 3600_000).toISOString();
    getAntigravityQuotaCache().set("ag-family-test", {
      claude_gpt_session: { remainingPercentage: 0, resetAt: future },
      gemini_session: { remainingPercentage: 100, resetAt: future },
      gemini_argon_session: { remainingPercentage: 95, resetAt: future },
    });

    expect(isAntigravityQuotaExhausted("ag-family-test", "claude-opus-4-6-thinking").exhausted).toBe(true);
    expect(isAntigravityQuotaExhausted("ag-family-test", "gemini-4-carbon").exhausted).toBe(false);
    expect(isAntigravityQuotaExhausted("ag-family-test", "gemini-4-neon").exhausted).toBe(false);
    expect(getAntigravityModelQuota(getAntigravityQuotaCache().get("ag-family-test"), "gemini-4-carbon")?.remainingPercentage).toBe(95);

    const standardPro = { id: "ag-pro-1", providerSpecificData: { tier: "pro" } };
    const proJiro = { id: "ag-jiro-1", providerSpecificData: { tier: "pro_jiro" } };
    const ultra = { id: "ag-ultra-1", providerSpecificData: { tier: "ultra" } };

    expect(isConnectionEligibleForModel(standardPro, "gemini-4-neon-xhigh").eligible).toBe(false);
    expect(isConnectionEligibleForModel(standardPro, "gemini-4-carbon-extra").eligible).toBe(false);
    expect(isConnectionEligibleForModel(proJiro, "gemini-4-carbon-xhigh").eligible).toBe(false);
    expect(isConnectionEligibleForModel(ultra, "gemini-4-neon-xhigh").eligible).toBe(true);
    expect(isConnectionEligibleForModel(ultra, "gemini-4-carbon-xhigh").eligible).toBe(true);
  });

  it("classifies 4-state 429 (`reset in 0s` burst retry), 503/529 overload, and requestScoped 400", async () => {
    const { AntigravityExecutor, classify429State } = await import("../../open-sse/executors/antigravity.js");
    const { checkFallbackError } = await import("../../open-sse/services/accountFallback.js");

    const burstBody = JSON.stringify({
      error: { status: "RESOURCE_EXHAUSTED", message: "Quota limit reached. Resets in 0s", details: [{ retryDelay: "0s" }] },
    });
    expect(classify429State(429, burstBody).state).toBe("burst_zero_reset");

    const burstRes = new Response(burstBody, { status: 429 });
    const executor = new AntigravityExecutor();
    expect(await executor.computeRetryDelay(burstRes, 1)).toBe(500);

    const overloadRes = new Response("Overloaded", { status: 529 });
    expect(await executor.computeRetryDelay(overloadRes, 1)).toBe(2000);

    expect(checkFallbackError(429, "Quota limit reached. Reset in 0s", 0, "antigravity")).toMatchObject({
      shouldFallback: false,
      burstRetry: true,
      classifiedAs: "burstZeroReset",
    });

    // P1 (#4958+#5054+#4879): improperly formed request is requestScoped, never locks account
    expect(checkFallbackError(400, "Improperly formed request: invalid schema", 0, "antigravity")).toEqual({
      shouldFallback: false,
      cooldownMs: 0,
      requestScoped: true,
    });
  });

  it("auth.js: pins session affinity, selects least-busy+EWMA, skips DB write on round-robin, keeps testStatus on 404, extracts validationUrl", async () => {
    vi.resetModules();
    const mockDb = {
      getProviderConnections: vi.fn(),
      getProviderConnectionById: vi.fn(),
      updateProviderConnection: vi.fn(async () => ({})),
      getSettings: vi.fn(async () => ({ fallbackStrategy: "round-robin" })),
      getProxyPools: vi.fn(async () => []),
      validateApiKey: vi.fn(async () => true),
    };
    vi.doMock("@/lib/localDb", () => mockDb);
    vi.doMock("@/lib/network/connectionProxy", () => ({
      resolveConnectionProxyConfig: vi.fn(async () => ({})),
      pickProxyPoolId: vi.fn(),
    }));
    vi.doMock("@/sse/utils/logger.js", () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

    const { getProviderCredentials, markAccountUnavailable, resetRamSelectionStateForTests } = await import(
      "../../src/sse/services/auth.js"
    );
    const { recordAccountLatency, clearCacheAffinityForTests, getPinnedConnection } = await import(
      "../../src/sse/services/cacheAffinity.js"
    );
    resetRamSelectionStateForTests();
    clearCacheAffinityForTests();

    const conns = [
      { id: "c-busy", email: "busy@test.com", isActive: true, priority: 1, testStatus: "active" },
      { id: "c-slow", email: "slow@test.com", isActive: true, priority: 2, testStatus: "active" },
      { id: "c-fast", email: "fast@test.com", isActive: true, priority: 3, testStatus: "active" },
    ];
    mockDb.getProviderConnections.mockResolvedValue(conns);
    global._pendingRequests = { byAccount: { "c-busy": { "gemini-4-carbon": 2 } }, byModel: {} };
    recordAccountLatency("c-slow", 900);
    recordAccountLatency("c-fast", 120);

    // New session selects c-fast (0 pending + lowest EWMA) with ZERO synchronous DB writes
    const picked1 = await getProviderCredentials("antigravity", null, "gemini-4-carbon", { sessionId: "s-affinity" });
    expect(picked1.connectionId).toBe("c-fast");
    expect(mockDb.updateProviderConnection).not.toHaveBeenCalled();
    expect(getPinnedConnection("s-affinity")).toBe("c-fast");

    // Subsequent call with same session stays pinned to c-fast even if c-fast gets busy
    global._pendingRequests = { byAccount: { "c-fast": { "gemini-4-carbon": 5 } }, byModel: {} };
    const picked2 = await getProviderCredentials("antigravity", null, "gemini-4-carbon", { sessionId: "s-affinity" });
    expect(picked2.connectionId).toBe("c-fast");

    // 404 model error: awaits disabledModels update, does NOT set testStatus: "unavailable"
    mockDb.getProviderConnectionById.mockResolvedValue({
      id: "c-fast",
      providerSpecificData: { disabledModels: [] },
    });
    await markAccountUnavailable("c-fast", 404, "Requested entity was not found", "antigravity", "gemini-4-carbon-extra");
    expect(mockDb.updateProviderConnection).toHaveBeenCalledTimes(1);
    const [patchId, patchPayload] = mockDb.updateProviderConnection.mock.calls[0];
    expect(patchId).toBe("c-fast");
    expect(patchPayload.testStatus).toBeUndefined();
    expect(patchPayload.providerSpecificData.disabledModels).toContain("gemini-4-carbon-extra");

    // 403 VALIDATION_REQUIRED extracts validationUrl (#3635)
    mockDb.updateProviderConnection.mockClear();
    mockDb.getProviderConnectionById.mockResolvedValue({
      id: "c-slow",
      providerSpecificData: {},
    });
    await markAccountUnavailable(
      "c-slow",
      403,
      "VALIDATION_REQUIRED: Verify at https://accounts.google.com/signin/continue?challenge=123",
      "antigravity",
      "gemini-4-carbon"
    );
    expect(mockDb.updateProviderConnection).toHaveBeenCalledWith(
      "c-slow",
      expect.objectContaining({
        providerSpecificData: expect.objectContaining({
          validationUrl: "https://accounts.google.com/signin/continue?challenge=123",
        }),
      })
    );
  });

  it("chat.js returns HTTP 429 + retry-after when all accounts are rate-limited (#5491+#5806)", async () => {
    vi.resetModules();
    const futureIso = new Date(Date.now() + 45_000).toISOString();
    vi.doMock("@/lib/db/repos/errorEventsRepo.js", () => ({
      recordErrorEvent: vi.fn(),
      accountRefOf: vi.fn(() => "ref"),
    }));
    vi.doMock("open-sse/index.js", () => ({}));
    vi.doMock("open-sse/handlers/chatCore.js", () => ({
      handleChatCore: vi.fn(),
    }));
    vi.doMock("@/sse/services/tokenRefresh.js", () => ({
      checkAndRefreshToken: vi.fn(async (_p, c) => c),
      updateProviderCredentials: vi.fn(async () => {}),
    }));
    vi.doMock("@/lib/headroom/detect", () => ({ DEFAULT_HEADROOM_URL: "http://localhost:8787" }));
    vi.doMock("@/lib/pxpipe/loader.js", () => ({ getTransform: vi.fn(async () => null) }));
    vi.doMock("@/lib/pxpipe/events.js", () => ({ appendPxpipeEvent: vi.fn() }));
    vi.doMock("@/sse/services/systemoneRouter.js", () => ({ resolveSmartChoice: vi.fn() }));
    vi.doMock("@/lib/network/connectionProxy", () => ({
      resolveConnectionProxyConfig: vi.fn(async () => ({})),
      pickProxyPoolId: vi.fn(),
    }));
    vi.doMock("@/lib/localDb", () => ({
      getProviderConnections: vi.fn(async () => [
        { id: "ag-1", isActive: true, "modelLock_gemini-4-carbon": futureIso, errorCode: 429, lastError: "Rate limited" },
      ]),
      getProviderConnectionById: vi.fn(async () => null),
      updateProviderConnection: vi.fn(async () => ({})),
      getSettings: vi.fn(async () => ({})),
      getProxyPools: vi.fn(async () => []),
      validateApiKey: vi.fn(async () => true),
    }));
    vi.doMock("@/sse/services/model.js", () => ({
      getModelInfo: vi.fn(async () => ({ provider: "antigravity", model: "gemini-4-carbon" })),
      getComboModels: vi.fn(async () => null),
    }));
    vi.doMock("@/sse/services/keyAccess.js", () => ({
      getKeyAccessContext: vi.fn(async () => null),
      enforceKeyAccess: vi.fn(async () => null),
      filterAdapterModels: vi.fn(async (_ctx, m) => m),
    }));
    vi.doMock("@/sse/utils/logger.js", () => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      maskKey: vi.fn(() => "sk-***"),
    }));

    const { handleChat } = await import("../../src/sse/handlers/chat.js");
    const req = new Request("http://127.0.0.1:20128/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "ag/gemini-4-carbon", messages: [{ role: "user", content: "hi" }] }),
    });
    const res = await handleChat(req);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("supports opt-in Antigravity Auto-Ping (#5684)", async () => {
    vi.resetModules();
    vi.doMock("open-sse/index.js", () => ({}), { virtual: true });
    vi.doMock("@/lib/localDb", () => ({
      getSettings: vi.fn(),
      getProviderConnections: vi.fn(),
      updateProviderConnection: vi.fn(),
    }));
    vi.doMock("@/lib/network/connectionProxy", () => ({ resolveConnectionProxyConfig: vi.fn() }));
    vi.doMock("@/app/api/usage/[connectionId]/route.js", () => ({ refreshAndUpdateCredentials: vi.fn() }));
    vi.doMock("open-sse/services/usage/google.js", () => ({
      getAntigravityUsage: vi.fn(async () => ({
        quotas: { gemini_session: { remainingPercentage: 100, resetAt: "2026-11-29T00:00:02.000Z" } },
      })),
    }));

    const { hasAnyAutoPingEnabled, runQuotaAutoPingTick } = await import("../../src/shared/services/quotaAutoPing.js");
    expect(hasAnyAutoPingEnabled({ antigravityAutoPing: { connections: { "ag-1": true } } })).toBe(true);

    const execSpy = vi.fn(async () => ({ response: { ok: true, text: async () => "ok" } }));
    const deps = {
      getSettings: vi.fn(async () => ({ antigravityAutoPing: { connections: { "ag-1": true } } })),
      getProviderConnections: vi.fn(async ({ provider }) => (
        provider === "antigravity"
          ? [{ id: "ag-1", authType: "oauth", accessToken: "tok", projectId: "p-1" }]
          : []
      )),
      updateProviderConnection: vi.fn(async () => ({})),
      resolveConnectionProxyConfig: vi.fn(async () => ({})),
      refreshAndUpdateCredentials: vi.fn(async (c) => ({ connection: c, refreshed: false })),
      proxyAwareFetch: vi.fn(),
      getExecutor: vi.fn(() => ({ execute: execSpy })),
    };

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:00:00.000Z"));
    await runQuotaAutoPingTick(deps, { running: false, resetCache: {}, failureCache: {} });
    expect(execSpy).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-3.5-flash-lite" }));
    expect(deps.updateProviderConnection).toHaveBeenCalledTimes(1);
  });
});

describe("v0.5.140 SQLite Hardening, Batch Usage, SWR /v1/models, Slim /api/providers & Plugin Catalog", () => {
  let tempDir;
  const origDataDir = process.env.DATA_DIR;

  afterEach(() => {
    if (origDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = origDataDir;
    if (tempDir) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
      tempDir = null;
    }
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("connectionsRepo preserves unexpired modelLock_* on testStatus='active' (P0-7 #4389)", async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-v05140-conn-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();
    const db = await import("@/lib/db/index.js");
    await db.initDb();

    const futureLock = new Date(Date.now() + 3600_000).toISOString();
    const pastLock = new Date(Date.now() - 60_000).toISOString();
    const created = await db.createProviderConnection({
      provider: "antigravity",
      authType: "oauth",
      email: "lock@test.com",
      accessToken: "old",
    });

    await db.updateProviderConnection(created.id, {
      testStatus: "unavailable",
      "modelLock_claude-opus-4-6-thinking": futureLock,
      "modelLock_gemini-3.8-flash": pastLock,
    });

    const refreshed = await db.updateProviderConnection(created.id, {
      accessToken: "new-token",
      testStatus: "active",
    });

    expect(refreshed["modelLock_claude-opus-4-6-thinking"]).toBe(futureLock);
    expect(refreshed["modelLock_gemini-3.8-flash"]).toBeNull();
  });

  it("migrate.js: isFreshDb only treats no-such-table _meta as fresh and enables auto_vacuum=INCREMENTAL", async () => {
    vi.resetModules();
    const { runMigrationOnce } = await import("../../src/lib/db/migrate.js");

    const busyAdapter = {
      driver: "mock",
      get: vi.fn(() => { throw new Error("SQLITE_BUSY: database is locked"); }),
      all: vi.fn(() => []),
      run: vi.fn(),
      exec: vi.fn(),
      transaction: (fn) => fn(),
    };

    await expect(runMigrationOnce(busyAdapter)).rejects.toThrow(/SQLITE_BUSY/);
    expect(busyAdapter.get).toHaveBeenCalledWith("PRAGMA quick_check");

    const execCalls = [];
    const freshAdapter = {
      driver: "mock",
      get: vi.fn((sql) => {
        if (sql === "PRAGMA quick_check") return { quick_check: "ok" };
        if (sql.includes("FROM _meta") && sql.includes("COUNT")) throw new Error("no such table: _meta");
        if (sql.includes("FROM _meta")) return { value: "1" };
        return null;
      }),
      all: vi.fn(() => []),
      run: vi.fn(),
      exec: vi.fn((sql) => execCalls.push(sql)),
      transaction: (fn) => fn(),
    };
    await runMigrationOnce(freshAdapter);
    expect(execCalls.some((sql) => sql.includes("PRAGMA auto_vacuum = INCREMENTAL"))).toBe(true);
  });

  it("requestDetailsRepo caps maxJsonSize<=32768, strips >1024b base64, preserves spans, vacuums on prune", async () => {
    vi.resetModules();
    const { __test__, saveRequestDetail, getRequestDetails } = await import("../../src/lib/db/repos/requestDetailsRepo.js");
    expect(__test__.clampMaxJsonSize(100_000)).toBe(32768);
    expect(__test__.clampMaxJsonSize(4096)).toBe(4096);

    const largeBase64 = "A".repeat(2048);
    const cleaned = __test__.stripLargeBase64({
      inlineData: { mimeType: "image/png", data: largeBase64 },
      url: `data:image/png;base64,${largeBase64}`,
      shortText: "hello",
    });
    expect(cleaned.inlineData.data).toMatch(/^\[base64-stripped:/);
    expect(cleaned.url).toMatch(/^\[base64-stripped:/);
    expect(cleaned.shortText).toBe("hello");

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-v05140-reqdet-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();
    const db = await import("@/lib/db/index.js");
    await db.initDb();
    await db.updateSettings({ enableObservability: true, observabilityBatchSize: 1, observabilityMaxRecords: 10 });

    await db.saveRequestDetail({
      id: "det-spans-1",
      provider: "antigravity",
      model: "gemini-4-carbon",
      status: "ok",
      spans: [{ name: "compress", durationMs: 4 }, { name: "ttft", durationMs: 210 }],
      request: { image: largeBase64 },
      response: { ok: true },
    });

    await new Promise((r) => setTimeout(r, 50));
    const res = await db.getRequestDetails({ provider: "antigravity" });
    expect(res.details[0].spans).toEqual([
      { name: "compress", durationMs: 4 },
      { name: "ttft", durationMs: 210 },
    ]);
    expect(res.details[0].request.image).toMatch(/^\[base64-stripped:/);
    expect(typeof saveRequestDetail).toBe("function");
    expect(typeof getRequestDetails).toBe("function");
  });

  it("usageRepo batches saveRequestUsage in async queue (batchSize=25, flushIntervalMs=1500) + flushUsageBuffer", async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-v05140-usage-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();
    const db = await import("@/lib/db/index.js");
    await db.initDb();

    const hookCounts = [];
    db.setUsageFlushHook((n) => hookCounts.push(n));

    await db.saveRequestUsage({
      timestamp: "2026-11-29T01:00:00.000Z",
      provider: "antigravity",
      model: "gemini-4-carbon",
      tokens: { prompt_tokens: 100, completion_tokens: 50 },
    });
    expect(db.getUsageBufferSize()).toBe(1);

    const flushed = await db.flushUsageBuffer();
    expect(flushed).toBe(1);
    expect(db.getUsageBufferSize()).toBe(0);
    expect(hookCounts).toEqual([1]);

    // 25 items trigger automatic single-transaction batch flush
    for (let i = 0; i < 25; i++) {
      await db.saveRequestUsage({
        timestamp: `2026-11-29T02:00:${String(i).padStart(2, "0")}.000Z`,
        provider: "antigravity",
        model: "gemini-4-carbon",
        tokens: { prompt_tokens: 10, completion_tokens: 5 },
      });
    }
    expect(db.getUsageBufferSize()).toBe(0);
    expect(hookCounts).toEqual([1, 25]);
  });

  it("/v1/models applies SWR cache (#3866) and strips thinking suffix in comboSeatCapabilities (#5662+#5853)", async () => {
    vi.resetModules();
    const getCombosMock = vi.fn(async () => [
      { name: "carbon-combo", models: ["ag/gemini-4-carbon-high(high)"] },
    ]);
    const getConnsMock = vi.fn(async () => [
      { id: "c1", provider: "antigravity", isActive: true },
    ]);
    vi.doMock("@/lib/localDb", () => ({
      getProviderConnections: getConnsMock,
      getCombos: getCombosMock,
      getCustomModels: vi.fn(async () => []),
      getModelAliases: vi.fn(async () => ({})),
    }));
    vi.doMock("@/lib/disabledModelsDb", () => ({
      getDisabledModels: vi.fn(async () => ({})),
    }));
    vi.doMock("@/sse/services/keyAccess.js", () => ({
      getKeyAccessContext: vi.fn(async () => null),
      filterModelsListForKey: vi.fn(async (_ctx, data) => data),
    }));

    const { GET, buildModelsList, clearModelsSwrCacheForTests } = await import("../../src/app/api/v1/models/route.js");
    clearModelsSwrCacheForTests();

    const list = await buildModelsList(["llm"]);
    const comboEntry = list.find((m) => m.id === "carbon-combo");
    expect(comboEntry.capabilities).toMatchObject({ reasoning: true, vision: true });

    // SWR cache on GET /v1/models
    getConnsMock.mockClear();
    const res1 = await GET(new Request("http://127.0.0.1:20128/v1/models"));
    const res2 = await GET(new Request("http://127.0.0.1:20128/v1/models"));
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(getConnsMock).toHaveBeenCalledTimes(1);
  });

  it("/api/providers?summary=true returns slim payload (<15KB) stripping locks and giant metadata", async () => {
    vi.resetModules();
    const bigQuotas = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`model-${i}`, { remainingPercentage: 90, resetAt: "2026-12-01T00:00:00Z" }])
    );
    const conns = Array.from({ length: 20 }, (_, i) => ({
      id: `conn-${i}`,
      provider: "antigravity",
      authType: "oauth",
      name: `Account ${i}`,
      email: `user${i}@example.com`,
      accessToken: "secret-tok",
      isActive: true,
      modelLock_claude: "2026-12-01T00:00:00Z",
      providerSpecificData: {
        tier: "pro",
        validationUrl: i === 0 ? "https://accounts.google.com/verify" : undefined,
        quotas: bigQuotas,
        availableModels: Array.from({ length: 50 }, (_, j) => `m-${j}`),
      },
    }));

    vi.doMock("@/models", () => ({
      getProviderConnections: vi.fn(async () => conns),
      createProviderConnection: vi.fn(),
      getProviderNodeById: vi.fn(),
      getProviderNodes: vi.fn(async () => []),
      getProxyPoolById: vi.fn(),
    }));

    const { GET } = await import("../../src/app/api/providers/route.js");
    const fullRes = await GET(new Request("http://127.0.0.1:20128/api/providers"));
    const fullText = await fullRes.text();
    const summaryRes = await GET(new Request("http://127.0.0.1:20128/api/providers?summary=true"));
    const summaryText = await summaryRes.text();
    const summaryJson = JSON.parse(summaryText);

    expect(summaryText.length).toBeLessThan(15 * 1024);
    expect(summaryText.length).toBeLessThan(fullText.length / 4);
    expect(summaryJson.connections[0].modelLock_claude).toBeUndefined();
    expect(summaryJson.connections[0].providerSpecificData.quotas).toBeUndefined();
    expect(summaryJson.connections[0].providerSpecificData.validationUrl).toBe("https://accounts.google.com/verify");
  });

  it("pluginCatalog exposes official mksglu/context-mode, engram (memory), and upstash/context7", async () => {
    const { getPluginById, ANTIGRAVITY_PLUGIN_IDS } = await import("../../src/lib/antigravity/pluginCatalog.js");
    expect(ANTIGRAVITY_PLUGIN_IDS).toEqual(expect.arrayContaining(["context-mode", "engram", "context7"]));

    const ctxMode = getPluginById("context-mode");
    expect(ctxMode.repo).toBe("mksglu/context-mode");
    expect(ctxMode.stars).toBe(34570);

    const engram = getPluginById("engram");
    expect(engram.repo).toBe("Gentleman-Programming/engram");
    expect(engram.stars).toBe(8343);
    expect(engram.slot).toBe("memory");

    const context7 = getPluginById("context7");
    expect(context7.repo).toBe("upstash/context7");
  });
});
