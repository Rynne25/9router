import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  isLocalRouterBase,
  isRouterTransportError,
  createRouterMonitor,
} = require("../../src/mitm/routerMonitor.js");

function loadFreshMitmHandlers(dataDir, failSafeConfig) {
  process.env.DATA_DIR = dataDir;
  mkdirSync(join(dataDir, "mitm"), { recursive: true });
  writeFileSync(join(dataDir, "mitm", "failsafe-config.json"), JSON.stringify(failSafeConfig));
  for (const key of Object.keys(require.cache)) {
    if (key.replace(/\\/g, "/").includes("/src/mitm/")) delete require.cache[key];
  }
  return {
    antigravity: require("../../src/mitm/handlers/antigravity.js"),
    copilot: require("../../src/mitm/handlers/copilot.js"),
    base: require("../../src/mitm/handlers/base.js"),
  };
}

function createMockRes() {
  const res = new EventEmitter();
  res.headersSent = false;
  res.destroyed = false;
  res.writableEnded = false;
  res.statusCode = null;
  res.headers = null;
  res.chunks = [];
  res.writeHead = vi.fn((status, headers) => {
    res.headersSent = true;
    res.statusCode = status;
    res.headers = headers;
  });
  res.write = vi.fn((chunk) => {
    res.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk));
  });
  res.end = vi.fn((chunk) => {
    if (chunk !== undefined) {
      res.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk));
    }
    res.writableEnded = true;
  });
  return res;
}

describe("MITM Auto Fail-Safe", () => {
  const originalFetch = globalThis.fetch;
  const originalDataDir = process.env.DATA_DIR;
  let tempDir = null;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
    vi.resetModules();
  });

  it("classifies router transport errors accurately and ignores client AbortError", () => {
    expect(isRouterTransportError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isRouterTransportError(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }))).toBe(true);
    expect(isRouterTransportError(Object.assign(new Error("timed out"), { code: "ETIMEDOUT" }))).toBe(true);
    expect(isRouterTransportError(new TypeError("fetch failed"))).toBe(true);
    expect(isRouterTransportError(Object.assign(new Error("down"), { __mitmRouterDown: true }))).toBe(true);

    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    expect(isRouterTransportError(abortErr)).toBe(false);
    expect(isRouterTransportError(new Error("Invalid JSON body"))).toBe(false);
  });

  it("detects local vs remote router base URLs", () => {
    expect(isLocalRouterBase("http://localhost:20128")).toBe(true);
    expect(isLocalRouterBase("http://127.0.0.1:20128")).toBe(true);
    expect(isLocalRouterBase("http://[::1]:20128")).toBe(true);
    expect(isLocalRouterBase("https://router.example.com")).toBe(false);
  });

  it("createRouterMonitor switches fail-open on 1st failure, recovers if healthy, and tears down on 3 consecutive failures", async () => {
    let probeResult = { ok: true, status: 200 };
    const onTeardown = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: "http://localhost:20128",
      parentPid: process.pid,
      isProcessAliveFn: () => true,
      probeFn: async () => probeResult,
      onTeardown,
      failureThreshold: 3,
    });

    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(onTeardown).not.toHaveBeenCalled();

    // Register a pre-header in-flight request
    const controller = new AbortController();
    let markedReason = null;
    monitor.registerInFlight({
      controller,
      canFallback: () => true,
      markRouterDown: (r) => { markedReason = r; },
    });

    // 1st failure: unhealthy + abort in-flight, no teardown yet
    probeResult = { ok: false, reason: "ECONNREFUSED" };
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(false);
    expect(controller.signal.aborted).toBe(true);
    expect(markedReason).toBe("ECONNREFUSED");
    expect(onTeardown).not.toHaveBeenCalled();

    // Recovery resets failure counter
    probeResult = { ok: true, status: 200 };
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(monitor.getState().consecutiveFailures).toBe(0);

    // 3 consecutive failures trigger teardown exactly once
    probeResult = { ok: false, reason: "timeout" };
    await monitor.tick();
    await monitor.tick();
    expect(onTeardown).not.toHaveBeenCalled();
    await monitor.tick();
    expect(onTeardown).toHaveBeenCalledTimes(1);
    expect(onTeardown).toHaveBeenCalledWith("router-unresponsive:timeout");
  });

  it("createRouterMonitor tears down immediately when local parent PID exits", async () => {
    let alive = true;
    const onTeardown = vi.fn();
    const probeFn = vi.fn(async () => ({ ok: true, status: 200 }));

    const monitor = createRouterMonitor({
      routerBase: "http://localhost:20128",
      parentPid: 999999,
      isProcessAliveFn: () => alive,
      probeFn,
      onTeardown,
    });

    const controller = new AbortController();
    let routerDownReason = null;
    monitor.registerInFlight({
      controller,
      canFallback: () => true,
      markRouterDown: (r) => { routerDownReason = r; },
    });

    alive = false;
    await monitor.tick();

    expect(controller.signal.aborted).toBe(true);
    expect(routerDownReason).toBe("parent-process-exited");
    expect(onTeardown).toHaveBeenCalledTimes(1);
    expect(onTeardown).toHaveBeenCalledWith("parent-process-exited");
    expect(probeFn).not.toHaveBeenCalled();
  });

  it("createRouterMonitor stays inert when Fail-Safe is disabled", async () => {
    const onTeardown = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: "http://localhost:20128",
      parentPid: 999999,
      isEnabledFn: () => false,
      isProcessAliveFn: () => false,
      probeFn: async () => ({ ok: false, reason: "ECONNREFUSED" }),
      onTeardown,
    });

    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(onTeardown).not.toHaveBeenCalled();
  });

  it("antigravity & copilot handlers fall back to passthrough on transport failure and pre-stream HTTP 502; 429 stays intact unless fallbackOn429 is on", async () => {
    tempDir = mkdtempSync(join(tmpdir(), "9router-failsafe-handlers-"));
    const { antigravity, copilot, base } = loadFreshMitmHandlers(tempDir, { enabled: true, fallbackOn429: false });
    base.setRouterMonitor(null);

    // 1. Transport error → passthrough called
    globalThis.fetch = vi.fn(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    });

    const agReq = { url: "/v1internal:streamGenerateContent", headers: { host: "cloudcode-pa.googleapis.com" } };
    const agRes = createMockRes();
    const agPassthrough = vi.fn(async () => {});
    await antigravity.intercept(
      agReq,
      agRes,
      Buffer.from(JSON.stringify({ model: "gemini-3.8-flash-medium", request: {} })),
      "mapped-model",
      agPassthrough
    );
    expect(agPassthrough).toHaveBeenCalledTimes(1);
    expect(agRes.writeHead).not.toHaveBeenCalled();

    const cpReq = { url: "/chat/completions", headers: { host: "api.individual.githubcopilot.com" } };
    const cpRes = createMockRes();
    const cpPassthrough = vi.fn(async () => {});
    await copilot.intercept(
      cpReq,
      cpRes,
      Buffer.from(JSON.stringify({ model: "gpt-4o", messages: [] })),
      "mapped-cp",
      cpPassthrough
    );
    expect(cpPassthrough).toHaveBeenCalledTimes(1);
    expect(cpRes.writeHead).not.toHaveBeenCalled();

    // 2. Pre-stream HTTP 502 from 9Router → Fail-Safe direct passthrough (v0.5.144)
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 502,
      headers: new Headers({ "content-type": "application/json" }),
      body: null,
      text: async () => JSON.stringify({ error: { message: "Upstream provider 502" } }),
    }));

    const agRes2 = createMockRes();
    const agPassthrough2 = vi.fn(async () => {});
    await antigravity.intercept(
      agReq,
      agRes2,
      Buffer.from(JSON.stringify({ model: "gemini-3.8-flash-medium", request: {} })),
      "mapped-model",
      agPassthrough2
    );
    expect(agPassthrough2).toHaveBeenCalledTimes(1);
    expect(agRes2.writeHead).not.toHaveBeenCalled();

    // 3. HTTP 429 with fallbackOn429 disabled → NO passthrough, 429 is forwarded intact
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      headers: new Headers({ "content-type": "application/json" }),
      body: null,
      text: async () => JSON.stringify({ error: { message: "Quota exhausted" } }),
    }));

    const agRes3 = createMockRes();
    const agPassthrough3 = vi.fn(async () => {});
    await antigravity.intercept(
      agReq,
      agRes3,
      Buffer.from(JSON.stringify({ model: "gemini-3.8-flash-medium", request: {} })),
      "mapped-model",
      agPassthrough3
    );
    expect(agPassthrough3).not.toHaveBeenCalled();
    expect(agRes3.statusCode).toBe(429);
    expect(agRes3.chunks.join("")).toContain("Quota exhausted");
  });

  it("HTTP 429 triggers pre-stream passthrough when fallbackOn429 is enabled", async () => {
    tempDir = mkdtempSync(join(tmpdir(), "9router-failsafe-429-"));
    const { antigravity, base } = loadFreshMitmHandlers(tempDir, { enabled: true, fallbackOn429: true });
    base.setRouterMonitor(null);

    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      headers: new Headers({ "content-type": "application/json" }),
      body: null,
      text: async () => JSON.stringify({ error: { message: "Quota exhausted" } }),
    }));

    const res = createMockRes();
    const passthrough = vi.fn(async () => {});
    await antigravity.intercept(
      { url: "/v1internal:streamGenerateContent", headers: { host: "cloudcode-pa.googleapis.com" } },
      res,
      Buffer.from(JSON.stringify({ model: "gemini-3.8-flash-medium", request: {} })),
      "mapped-model",
      passthrough
    );
    expect(passthrough).toHaveBeenCalledTimes(1);
    expect(res.writeHead).not.toHaveBeenCalled();
  });

  it("syncFailSafeConfigFile updates dbReader.isAutoFailSafeEnabled() live", async () => {
    tempDir = mkdtempSync(join(tmpdir(), "9router-failsafe-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();

    const credMod = await import("../../src/mitm/credentialStore.js");
    const dbReaderMod = await import("../../src/mitm/dbReader.js");
    const syncFn = credMod.syncFailSafeConfigFile || credMod.default?.syncFailSafeConfigFile;
    const isEnabledFn = dbReaderMod.isAutoFailSafeEnabled || dbReaderMod.default?.isAutoFailSafeEnabled;

    expect(isEnabledFn()).toBe(true);
    syncFn(false);
    expect(isEnabledFn()).toBe(false);
    syncFn(true);
    expect(isEnabledFn()).toBe(true);
  });

  it("PATCH /api/cli-tools/antigravity-mitm supports set-failsafe without sudo or tool", async () => {
    const updateSettingsMock = vi.fn(async () => ({}));
    const syncFailSafeMock = vi.fn();

    vi.doMock("next/server", () => ({
      NextResponse: {
        json: vi.fn((body, init) => ({ status: init?.status || 200, body })),
      },
    }));
    vi.doMock("@/lib/localDb", () => ({
      getSettings: vi.fn(async () => ({ mitmAutoFailSafe: true })),
      updateSettings: updateSettingsMock,
      getApiKeys: vi.fn(async () => []),
      createApiKey: vi.fn(),
    }));
    vi.doMock("@/mitm/credentialStore", () => ({
      syncFailSafeConfigFile: syncFailSafeMock,
    }));
    vi.doMock("@/mitm/manager", () => ({
      getMitmStatus: vi.fn(),
      startServer: vi.fn(),
      stopServer: vi.fn(),
      enableToolDNS: vi.fn(),
      disableToolDNS: vi.fn(),
      trustCert: vi.fn(),
      getCachedPassword: vi.fn(),
      setCachedPassword: vi.fn(),
      loadEncryptedPassword: vi.fn(),
      isSudoPasswordRequired: vi.fn(() => false),
      initDbHooks: vi.fn(),
    }));
    vi.doMock("@/shared/utils/machineId", () => ({
      getConsistentMachineId: vi.fn(async () => "machine-123"),
    }));

    const { PATCH } = await import("../../src/app/api/cli-tools/antigravity-mitm/route.js");
    const req = new Request("http://localhost/api/cli-tools/antigravity-mitm", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set-failsafe", enabled: false }),
    });
    const res = await PATCH(req);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, autoFailSafe: false });
    expect(updateSettingsMock).toHaveBeenCalledWith({ mitmAutoFailSafe: false });
    expect(syncFailSafeMock).toHaveBeenCalledWith(false);
  });
});
