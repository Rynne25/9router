import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const MITM_SRC = join(ROOT, "src", "mitm");
const { TOOL_HOSTS } = require("../../src/mitm/dns/dnsConfig.js");
const ALL_TOOL_HOSTS = Object.values(TOOL_HOSTS).flat();
const REAL_HOSTS_FILE = process.platform === "win32"
  ? join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts")
  : "/etc/hosts";

const originalDataDir = process.env.DATA_DIR;
const tempDirs = [];

function makeTempDir(prefix = "9router-v05144-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function loadFreshMitm(dataDir) {
  process.env.DATA_DIR = dataDir;
  for (const key of Object.keys(require.cache)) {
    if (key.replace(/\\/g, "/").includes("/src/mitm/")) delete require.cache[key];
  }
  return (rel) => require(join(MITM_SRC, rel));
}

function mitmFile(dataDir, name) {
  return join(dataDir, "mitm", name);
}

function writeMitmJson(dataDir, name, value) {
  mkdirSync(join(dataDir, "mitm"), { recursive: true });
  writeFileSync(mitmFile(dataDir, name), typeof value === "string" ? value : JSON.stringify(value));
}

function readMitmJson(dataDir, name) {
  return JSON.parse(readFileSync(mitmFile(dataDir, name), "utf8"));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(fn, { timeoutMs = 10000, intervalMs = 100, label = "condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolvePort(port));
    });
  });
}

afterEach(() => {
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
  vi.resetModules();
  vi.restoreAllMocks();
});

afterAll(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("v0.5.144 dbReader runtime-config / failsafe-config / bridge-events", () => {
  it("returns safe defaults when no JSON files exist", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");

    expect(db.readRuntimeConfig()).toEqual({ mode: "intercept", bypass: false, routerApiKey: null, routerBaseUrl: null });
    expect(db.isGlobalBypassEnabled()).toBe(false);
    expect(db.isAutoFailSafeEnabled()).toBe(true);
    expect(db.isFallbackOn429Enabled()).toBe(false);
    expect(db.getDynamicRouterApiKey()).toBeNull();
    expect(db.getDynamicRouterBaseUrl()).toBeNull();
    expect(db.readBridgeEvents()).toEqual([]);
  });

  it("hot-reloads isGlobalBypassEnabled from runtime-config.json (mode or bypass flag)", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");

    writeMitmJson(dataDir, "runtime-config.json", { mode: "bypass" });
    expect(db.isGlobalBypassEnabled()).toBe(true);

    writeMitmJson(dataDir, "runtime-config.json", { mode: "intercept", bypass: true });
    expect(db.isGlobalBypassEnabled()).toBe(true);

    writeMitmJson(dataDir, "runtime-config.json", { mode: "intercept" });
    expect(db.isGlobalBypassEnabled()).toBe(false);

    writeMitmJson(dataDir, "runtime-config.json", { mode: "off" });
    expect(db.isGlobalBypassEnabled()).toBe(false);
  });

  it("normalizes dynamic router key/base URL and survives corrupt runtime-config.json", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");

    writeMitmJson(dataDir, "runtime-config.json", {
      mode: "intercept",
      routerApiKey: "  sk_live_abc  ",
      routerBaseUrl: " http://127.0.0.1:20128/// ",
    });
    expect(db.getDynamicRouterApiKey()).toBe("sk_live_abc");
    expect(db.getDynamicRouterBaseUrl()).toBe("http://127.0.0.1:20128");

    writeMitmJson(dataDir, "runtime-config.json", "{ not valid json !!!");
    expect(db.readRuntimeConfig().mode).toBe("intercept");
    expect(db.isGlobalBypassEnabled()).toBe(false);
    expect(db.getDynamicRouterApiKey()).toBeNull();
  });

  it("reads failsafe-config.json: autoFailSafe default on, fallbackOn429 strictly opt-in", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");

    writeMitmJson(dataDir, "failsafe-config.json", { enabled: true });
    expect(db.isAutoFailSafeEnabled()).toBe(true);
    expect(db.isFallbackOn429Enabled()).toBe(false);

    writeMitmJson(dataDir, "failsafe-config.json", { enabled: false, fallbackOn429: true });
    expect(db.isAutoFailSafeEnabled()).toBe(false);
    expect(db.isFallbackOn429Enabled()).toBe(true);

    writeMitmJson(dataDir, "failsafe-config.json", { enabled: true, fallbackOn429: "yes" });
    expect(db.isFallbackOn429Enabled()).toBe(false);
  });

  it("bridge-events ring buffer caps at 50 newest-first, honours limit, and clears", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");

    const first = db.appendBridgeEvent({ type: "failsafe-http", tool: "antigravity", status: 502, model: "m", mappedModel: "mm", reason: "boom" });
    expect(first).toMatchObject({ type: "failsafe-http", tool: "antigravity", status: 502, model: "m", mappedModel: "mm", reason: "boom" });
    expect(typeof first.id).toBe("string");
    expect(Number.isNaN(Date.parse(first.ts))).toBe(false);

    for (let i = 1; i <= 54; i += 1) {
      db.appendBridgeEvent({ type: "info", reason: `event-${i}` });
    }

    const all = db.readBridgeEvents(500);
    expect(all).toHaveLength(50);
    expect(all[0].reason).toBe("event-54");
    expect(all[49].reason).toBe("event-5");
    expect(all.some((e) => e.type === "failsafe-http")).toBe(false);
    expect(readMitmJson(dataDir, "bridge-events.json")).toHaveLength(50);

    expect(db.readBridgeEvents()).toHaveLength(30);
    expect(db.readBridgeEvents(5)).toHaveLength(5);
    expect(db.readBridgeEvents(0)).toEqual([]);

    const defaults = db.appendBridgeEvent({});
    expect(defaults).toMatchObject({ type: "info", tool: null, status: null, model: null, mappedModel: null, reason: null });

    expect(db.clearBridgeEvents()).toBe(true);
    expect(db.readBridgeEvents(50)).toEqual([]);
  });

  it("syncRuntimeConfigFile + saveMitmModeSetting drive dbReader live (credentialStore round-trip)", () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const db = load("dbReader.js");
    const store = load("credentialStore.js");

    store.syncRuntimeConfigFile({ routerApiKey: "sk_abc", routerBaseUrl: "http://localhost:20128" });
    expect(db.getDynamicRouterApiKey()).toBe("sk_abc");
    expect(db.isGlobalBypassEnabled()).toBe(false);

    store.saveMitmModeSetting("bypass");
    expect(db.isGlobalBypassEnabled()).toBe(true);
    expect(db.getDynamicRouterApiKey()).toBe("sk_abc");

    store.saveMitmModeSetting("intercept");
    expect(db.isGlobalBypassEnabled()).toBe(false);

    store.syncFailSafeConfigFile(true, true);
    expect(db.isFallbackOn429Enabled()).toBe(true);
    store.syncFailSafeConfigFile(false);
    expect(db.isAutoFailSafeEnabled()).toBe(false);
    expect(db.isFallbackOn429Enabled()).toBe(true);
  });
});

describe("v0.5.144 HTTP Fail-Safe classification & passthrough", () => {
  function fakeRouterRes(status, text = "") {
    const cancel = vi.fn(async () => {});
    return {
      ok: status >= 200 && status < 300,
      status,
      clone: () => ({ text: async () => text }),
      body: { cancel },
      cancel,
    };
  }

  function fakeClientRes(overrides = {}) {
    return { headersSent: false, destroyed: false, writableEnded: false, ...overrides };
  }

  it("shouldTriggerHttpFailSafe status matrix", () => {
    const { shouldTriggerHttpFailSafe } = loadFreshMitm(makeTempDir())("handlers/base.js");

    for (const status of [401, 403, 404, 408, 500, 502, 503, 504, 529]) {
      expect(shouldTriggerHttpFailSafe(status, "", false), `status ${status}`).toBe(true);
    }
    for (const status of [200, 201, 204, 301, 302, 405, 409, 422, 501, 505]) {
      expect(shouldTriggerHttpFailSafe(status, "", false), `status ${status}`).toBe(false);
    }
  });

  it("400 only fails safe when the body matches model/combo/provider/api-key errors", () => {
    const { shouldTriggerHttpFailSafe } = loadFreshMitm(makeTempDir())("handlers/base.js");

    expect(shouldTriggerHttpFailSafe(400, "Model gpt-x not found")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "combo 'dev' has no models")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "No active credentials")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "provider foo not found")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "Unsupported model: x")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "Invalid API key")).toBe(true);
    expect(shouldTriggerHttpFailSafe(400, "messages must be an array")).toBe(false);
    expect(shouldTriggerHttpFailSafe(400, "")).toBe(false);
    expect(shouldTriggerHttpFailSafe(400)).toBe(false);
  });

  it("429 is gated strictly by fallbackOn429 === true", () => {
    const { shouldTriggerHttpFailSafe } = loadFreshMitm(makeTempDir())("handlers/base.js");

    expect(shouldTriggerHttpFailSafe(429, "quota", false)).toBe(false);
    expect(shouldTriggerHttpFailSafe(429, "quota")).toBe(false);
    expect(shouldTriggerHttpFailSafe(429, "quota", "true")).toBe(false);
    expect(shouldTriggerHttpFailSafe(429, "quota", true)).toBe(true);
  });

  it("tryHttpFailSafePassthrough passes through pre-stream 503 and records a failsafe-http bridge event", async () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const base = load("handlers/base.js");
    const passthrough = vi.fn(async () => {});
    const routerRes = fakeRouterRes(503, "Service unavailable: all accounts down");

    const handled = await base.tryHttpFailSafePassthrough(
      "antigravity", routerRes, { url: "/x" }, fakeClientRes(), Buffer.from("{}"), passthrough,
      { model: "gemini-3.8-flash", mappedModel: "combo/dev" }
    );

    expect(handled).toBe(true);
    expect(passthrough).toHaveBeenCalledTimes(1);
    expect(routerRes.cancel).toHaveBeenCalled();

    const events = readMitmJson(dataDir, "bridge-events.json");
    expect(events[0]).toMatchObject({
      type: "failsafe-http",
      tool: "antigravity",
      status: 503,
      model: "gemini-3.8-flash",
      mappedModel: "combo/dev",
    });
    expect(events[0].reason).toContain("all accounts down");
  });

  it("tryHttpFailSafePassthrough never fires for ok responses, headers-sent, disabled Fail-Safe or unmatched 400/429", async () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const base = load("handlers/base.js");
    const run = (routerRes, res = fakeClientRes(), pt = vi.fn(async () => {})) =>
      base.tryHttpFailSafePassthrough("antigravity", routerRes, {}, res, Buffer.from("{}"), pt).then((handled) => ({ handled, pt }));

    let r = await run(fakeRouterRes(200, "ok"));
    expect(r.handled).toBe(false);
    expect(r.pt).not.toHaveBeenCalled();

    r = await run(fakeRouterRes(502, "bad gateway"), fakeClientRes({ headersSent: true }));
    expect(r.handled).toBe(false);
    expect(r.pt).not.toHaveBeenCalled();

    r = await run(fakeRouterRes(400, "messages must be an array"));
    expect(r.handled).toBe(false);

    r = await run(fakeRouterRes(400, "model foo not found"));
    expect(r.handled).toBe(true);

    r = await run(fakeRouterRes(429, "quota"));
    expect(r.handled).toBe(false);
    expect(r.pt).not.toHaveBeenCalled();

    writeMitmJson(dataDir, "failsafe-config.json", { enabled: true, fallbackOn429: true });
    r = await run(fakeRouterRes(429, "quota"));
    expect(r.handled).toBe(true);
    expect(r.pt).toHaveBeenCalledTimes(1);

    writeMitmJson(dataDir, "failsafe-config.json", { enabled: false, fallbackOn429: true });
    r = await run(fakeRouterRes(502, "bad gateway"));
    expect(r.handled).toBe(false);
    expect(r.pt).not.toHaveBeenCalled();
  });

  it("tryFailSafePassthrough handles transport errors only, and records failsafe-transport", async () => {
    const dataDir = makeTempDir();
    const load = loadFreshMitm(dataDir);
    const base = load("handlers/base.js");
    const passthrough = vi.fn(async () => {});

    const handledLogic = await base.tryFailSafePassthrough(
      "antigravity", new Error("Invalid JSON body"), {}, fakeClientRes(), Buffer.from("{}"), passthrough
    );
    expect(handledLogic).toBe(false);
    expect(passthrough).not.toHaveBeenCalled();

    const transport = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:20128"), { code: "ECONNREFUSED" });
    const handled = await base.tryFailSafePassthrough(
      "antigravity", transport, {}, fakeClientRes(), Buffer.from("{}"), passthrough, { model: "m", mappedModel: "mm" }
    );
    expect(handled).toBe(true);
    expect(passthrough).toHaveBeenCalledTimes(1);
    expect(readMitmJson(dataDir, "bridge-events.json")[0]).toMatchObject({ type: "failsafe-transport", tool: "antigravity", model: "m" });
  });
});

describe("v0.5.144 createRouterMonitor (:20128 resilience)", () => {
  it("teardownOnUnhealthy:false never tears down, and recovers healthy after the router returns", async () => {
    const { createRouterMonitor } = require("../../src/mitm/routerMonitor.js");
    let probeResult = { ok: true, status: 200 };
    const onTeardown = vi.fn();
    const onUnhealthy = vi.fn();
    const onHealthyRecover = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: "http://localhost:20128",
      parentPid: process.pid,
      isProcessAliveFn: () => true,
      probeFn: async () => probeResult,
      teardownOnUnhealthy: false,
      onTeardown,
      onUnhealthy,
      onHealthyRecover,
      failureThreshold: 3,
    });

    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);

    probeResult = { ok: false, reason: "ECONNREFUSED" };
    for (let i = 0; i < 10; i += 1) await monitor.tick();

    expect(monitor.isRouterHealthy()).toBe(false);
    expect(monitor.getState().teardownTriggered).toBe(false);
    expect(onTeardown).not.toHaveBeenCalled();
    expect(onUnhealthy).toHaveBeenCalledTimes(1);
    expect(onUnhealthy).toHaveBeenCalledWith("ECONNREFUSED");

    probeResult = { ok: true, status: 200 };
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(monitor.getState().consecutiveFailures).toBe(0);
    expect(onHealthyRecover).toHaveBeenCalledTimes(1);
    expect(onTeardown).not.toHaveBeenCalled();

    // Single/double transient probe timeout must NOT flip unhealthy or abort in-flight requests
    const inFlightController = new AbortController();
    monitor.registerInFlight({
      controller: inFlightController,
      canFallback: () => true,
      markRouterDown: () => {},
    });
    probeResult = { ok: false, reason: "timeout" };
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(inFlightController.signal.aborted).toBe(false);
    expect(onUnhealthy).toHaveBeenCalledTimes(1);

    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(inFlightController.signal.aborted).toBe(false);
    expect(onUnhealthy).toHaveBeenCalledTimes(1);

    // 3rd consecutive timeout hits failureThreshold -> unhealthy + aborts pre-header in-flight
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(false);
    expect(inFlightController.signal.aborted).toBe(true);
    expect(onUnhealthy).toHaveBeenCalledTimes(2);
    expect(onUnhealthy).toHaveBeenLastCalledWith("timeout");
  });

  it("teardownOnUnhealthy:false keeps :443 alive when the parent PID exits and recovers on restart", async () => {
    const { createRouterMonitor } = require("../../src/mitm/routerMonitor.js");
    let parentAlive = true;
    let probeResult = { ok: true, status: 200 };
    const onTeardown = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: "http://127.0.0.1:20128",
      parentPid: 424242,
      isProcessAliveFn: () => parentAlive,
      probeFn: async () => probeResult,
      teardownOnUnhealthy: false,
      onTeardown,
    });

    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);

    parentAlive = false;
    probeResult = { ok: false, reason: "ECONNREFUSED" };
    await monitor.tick();
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(false);
    expect(onTeardown).not.toHaveBeenCalled();

    parentAlive = true;
    probeResult = { ok: true, status: 200 };
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);
    expect(onTeardown).not.toHaveBeenCalled();
  });

  it("flips unhealthy -> healthy across a simulated :20128 restart using the real HTTP probe", async () => {
    const { createRouterMonitor } = require("../../src/mitm/routerMonitor.js");
    const port = await getFreePort();
    const makeRouter = () => http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });
    const listen = (srv) => new Promise((r, j) => { srv.once("error", j); srv.listen(port, "127.0.0.1", r); });
    const close = (srv) => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); });

    const onTeardown = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: `http://127.0.0.1:${port}`,
      teardownOnUnhealthy: false,
      onTeardown,
      probeTimeoutMs: 1500,
    });

    let router = makeRouter();
    await listen(router);
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(true);

    await close(router);
    await monitor.tick();
    expect(monitor.isRouterHealthy()).toBe(false);
    await monitor.tick();
    await monitor.tick();
    await monitor.tick();
    expect(onTeardown).not.toHaveBeenCalled();

    router = makeRouter();
    await listen(router);
    try {
      await monitor.tick();
      expect(monitor.isRouterHealthy()).toBe(true);
      expect(monitor.getState().consecutiveFailures).toBe(0);
    } finally {
      await close(router);
    }
  });

  it("default teardownOnUnhealthy (true) still tears down after 3 consecutive failures", async () => {
    const { createRouterMonitor } = require("../../src/mitm/routerMonitor.js");
    const onTeardown = vi.fn();
    const monitor = createRouterMonitor({
      routerBase: "http://localhost:20128",
      probeFn: async () => ({ ok: false, reason: "ECONNREFUSED" }),
      onTeardown,
      failureThreshold: 3,
    });

    await monitor.tick();
    await monitor.tick();
    expect(onTeardown).not.toHaveBeenCalled();
    await monitor.tick();
    expect(onTeardown).toHaveBeenCalledTimes(1);
    expect(onTeardown).toHaveBeenCalledWith("router-unresponsive:ECONNREFUSED");
    expect(monitor.getState().teardownTriggered).toBe(true);

    await monitor.tick();
    expect(onTeardown).toHaveBeenCalledTimes(1);
  });
});

describe("v0.5.144 hostsGuardian runGuardianTick", () => {
  const HOSTS_BODY = [
    "127.0.0.1 localhost",
    "::1 localhost",
    ...ALL_TOOL_HOSTS.map((h) => `127.0.0.1 ${h}`),
    "10.0.0.5 my-nas.local",
    "",
  ].join("\r\n");

  function setup() {
    const dataDir = makeTempDir("9router-guardian-");
    const load = loadFreshMitm(dataDir);
    const guardian = load("hostsGuardian.js");
    const mitmDir = join(dataDir, "mitm");
    mkdirSync(mitmDir, { recursive: true });
    const hostsFile = join(dataDir, "hosts.test");
    writeFileSync(hostsFile, HOSTS_BODY, "utf8");
    expect(resolve(hostsFile).toLowerCase()).not.toBe(resolve(REAL_HOSTS_FILE).toLowerCase());
    const opts = {
      hostsFile,
      port: 65000,
      lockFile: join(mitmDir, ".mitm.lock"),
      pidFile: join(mitmDir, ".mitm.pid"),
      guardianPidFile: join(mitmDir, ".guardian.pid"),
      bridgeEventsFile: join(mitmDir, "bridge-events.json"),
    };
    return { guardian, dataDir, hostsFile, opts };
  }

  it("does nothing while :443 answers", async () => {
    const { guardian, hostsFile, opts } = setup();
    const removeHostsFn = vi.fn();
    const res = await guardian.runGuardianTick({
      ...opts, consecutiveDeadCount: 5, probePortFn: async () => true, isPidAliveFn: () => false, removeHostsFn,
    });
    expect(res).toMatchObject({ action: "ok", consecutiveDeadCount: 0, cleaned: false });
    expect(removeHostsFn).not.toHaveBeenCalled();
    expect(readFileSync(hostsFile, "utf8")).toBe(HOSTS_BODY);
  });

  it("does nothing while .mitm.lock holds a live pid even if :443 is dead", async () => {
    const { guardian, hostsFile, opts } = setup();
    writeFileSync(opts.lockFile, "31337", "utf8");
    const removeHostsFn = vi.fn();
    const isPidAliveFn = vi.fn((pid) => pid === 31337);
    const res = await guardian.runGuardianTick({
      ...opts, consecutiveDeadCount: 5, probePortFn: async () => false, isPidAliveFn, removeHostsFn,
    });
    expect(res).toMatchObject({ action: "locked", consecutiveDeadCount: 0, cleaned: false });
    expect(removeHostsFn).not.toHaveBeenCalled();
    expect(readFileSync(hostsFile, "utf8")).toBe(HOSTS_BODY);
  });

  it("strips TOOL_HOSTS after 2 consecutive dead probes and appends guardian-hosts-cleaned", async () => {
    const { guardian, hostsFile, opts } = setup();
    writeFileSync(opts.guardianPidFile, "1", "utf8");
    const common = { ...opts, probePortFn: async () => false, isPidAliveFn: () => false };

    const first = await guardian.runGuardianTick({ ...common, consecutiveDeadCount: 0 });
    expect(first).toMatchObject({ action: "dead-wait", consecutiveDeadCount: 1, cleaned: false });
    expect(readFileSync(hostsFile, "utf8")).toBe(HOSTS_BODY);

    const second = await guardian.runGuardianTick({ ...common, consecutiveDeadCount: first.consecutiveDeadCount });
    expect(second).toMatchObject({ action: "cleaned-and-exit", cleaned: true, reason: "port-443-dead" });

    const after = readFileSync(hostsFile, "utf8");
    for (const host of ALL_TOOL_HOSTS) expect(after).not.toContain(host);
    expect(after).toContain("127.0.0.1 localhost");
    expect(after).toContain("my-nas.local");
    expect(existsSync(opts.guardianPidFile)).toBe(false);

    const events = JSON.parse(readFileSync(opts.bridgeEventsFile, "utf8"));
    expect(events[0]).toMatchObject({ type: "guardian-hosts-cleaned", tool: "all", reason: "port-443-dead" });
    expect(typeof events[0].id).toBe("string");
  });

  it("a recovered :443 between dead probes resets the counter (no cleanup)", async () => {
    const { guardian, hostsFile, opts } = setup();
    const dead = await guardian.runGuardianTick({ ...opts, consecutiveDeadCount: 0, probePortFn: async () => false, isPidAliveFn: () => false });
    expect(dead.consecutiveDeadCount).toBe(1);
    const alive = await guardian.runGuardianTick({ ...opts, consecutiveDeadCount: dead.consecutiveDeadCount, probePortFn: async () => true, isPidAliveFn: () => false });
    expect(alive).toMatchObject({ action: "ok", consecutiveDeadCount: 0 });
    expect(readFileSync(hostsFile, "utf8")).toBe(HOSTS_BODY);
  });

  it("self-exits when hosts are clean and no MITM pid is alive", async () => {
    const { guardian, hostsFile, opts } = setup();
    writeFileSync(hostsFile, "127.0.0.1 localhost\r\n", "utf8");
    writeFileSync(opts.guardianPidFile, "1", "utf8");
    const probePortFn = vi.fn(async () => false);
    const res = await guardian.runGuardianTick({ ...opts, probePortFn, isPidAliveFn: () => false });
    expect(res).toMatchObject({ action: "exit", cleaned: false });
    expect(probePortFn).not.toHaveBeenCalled();
    expect(existsSync(opts.guardianPidFile)).toBe(false);
  });
});

describe("v0.5.144 mitmBridgeSync", () => {
  function mockBridgeDeps({ mappings, settings = {}, keys = [], combos = [], connections = [], modelAliases = {} } = {}) {
    const state = { mappings: structuredClone(mappings || {}) };
    const setMitmAliasAll = vi.fn(async (tool, updated) => { state.mappings[tool] = updated; });
    const writeAliasForTool = vi.fn();
    const appendBridgeEvent = vi.fn();
    const syncRuntimeConfigFile = vi.fn();
    const syncFailSafeConfigFile = vi.fn();
    const getMitmAlias = vi.fn(async (tool) => (tool ? state.mappings[tool] || {} : state.mappings));

    vi.doMock("@/models", () => ({
      getMitmAlias,
      setMitmAliasAll,
      getModelAliases: vi.fn(async () => modelAliases),
    }));
    vi.doMock("@/lib/mitmAliasCache", () => ({ writeAliasForTool }));
    vi.doMock("@/mitm/dbReader", () => ({ appendBridgeEvent }));
    vi.doMock("@/mitm/credentialStore", () => ({ syncRuntimeConfigFile, syncFailSafeConfigFile }));
    vi.doMock("@/lib/localDb", () => ({
      getSettings: vi.fn(async () => settings),
      getApiKeys: vi.fn(async () => keys),
      getCombos: vi.fn(async () => combos),
      getProviderConnections: vi.fn(async () => connections),
    }));
    return { state, setMitmAliasAll, writeAliasForTool, appendBridgeEvent, syncRuntimeConfigFile, syncFailSafeConfigFile };
  }

  beforeEach(() => {
    vi.resetModules();
  });

  it("reconcileMitmOnComboRename rewrites old name and combo/<old> slots across tools, caches JSON and logs combo-renamed", async () => {
    const deps = mockBridgeDeps({
      mappings: {
        antigravity: { "gemini-3.8-flash": "combo/dev", "gemini-3.8-pro": "dev", "claude-x": "openai/gpt-4o" },
        copilot: { "gpt-4o": "combo/dev" },
        kiro: { "claude-sonnet": "other" },
      },
    });
    const { reconcileMitmOnComboRename } = await import("../../src/lib/mitmBridgeSync.js");

    const result = await reconcileMitmOnComboRename("dev", "dev-v2");

    expect(result).toEqual({ updatedTools: ["antigravity", "copilot"], updatedSlots: 3 });
    expect(deps.state.mappings.antigravity).toEqual({ "gemini-3.8-flash": "dev-v2", "gemini-3.8-pro": "dev-v2", "claude-x": "openai/gpt-4o" });
    expect(deps.state.mappings.copilot).toEqual({ "gpt-4o": "dev-v2" });
    expect(deps.state.mappings.kiro).toEqual({ "claude-sonnet": "other" });
    expect(deps.setMitmAliasAll).toHaveBeenCalledTimes(2);
    expect(deps.writeAliasForTool).toHaveBeenCalledTimes(2);
    expect(deps.writeAliasForTool).toHaveBeenCalledWith("antigravity", deps.state.mappings.antigravity);
    expect(deps.appendBridgeEvent).toHaveBeenCalledTimes(1);
    expect(deps.appendBridgeEvent.mock.calls[0][0]).toMatchObject({ type: "combo-renamed", model: "dev", mappedModel: "dev-v2" });
  });

  it("reconcileMitmOnComboRename is a no-op (no event) when nothing matches or names are equal/empty", async () => {
    const deps = mockBridgeDeps({ mappings: { antigravity: { a: "combo/unrelated" } } });
    const { reconcileMitmOnComboRename } = await import("../../src/lib/mitmBridgeSync.js");

    expect(await reconcileMitmOnComboRename("dev", "dev-v2")).toEqual({ updatedTools: [], updatedSlots: 0 });
    expect(await reconcileMitmOnComboRename("dev", "dev")).toEqual({ updatedTools: [], updatedSlots: 0 });
    expect(await reconcileMitmOnComboRename("", "x")).toEqual({ updatedTools: [], updatedSlots: 0 });
    expect(deps.setMitmAliasAll).not.toHaveBeenCalled();
    expect(deps.appendBridgeEvent).not.toHaveBeenCalled();
  });

  it("reconcileMitmOnComboDelete removes stale slots so tools fall back to native passthrough, and logs combo-deleted", async () => {
    const deps = mockBridgeDeps({
      mappings: {
        antigravity: { "gemini-3.8-flash": "combo/dev", "gemini-3.8-pro": "dev", keep: "openai/gpt-4o" },
        copilot: { "gpt-4o": "other" },
      },
    });
    const { reconcileMitmOnComboDelete } = await import("../../src/lib/mitmBridgeSync.js");

    const result = await reconcileMitmOnComboDelete("dev");

    expect(result).toEqual({ updatedTools: ["antigravity"], clearedSlots: 2 });
    expect(deps.state.mappings.antigravity).toEqual({ keep: "openai/gpt-4o" });
    expect(deps.state.mappings.copilot).toEqual({ "gpt-4o": "other" });
    expect(deps.writeAliasForTool).toHaveBeenCalledWith("antigravity", { keep: "openai/gpt-4o" });
    expect(deps.appendBridgeEvent).toHaveBeenCalledTimes(1);
    expect(deps.appendBridgeEvent.mock.calls[0][0]).toMatchObject({ type: "combo-deleted", model: "dev" });

    deps.appendBridgeEvent.mockClear();
    expect(await reconcileMitmOnComboDelete("ghost")).toEqual({ updatedTools: [], clearedSlots: 0 });
    expect(await reconcileMitmOnComboDelete("")).toEqual({ updatedTools: [], clearedSlots: 0 });
    expect(deps.appendBridgeEvent).not.toHaveBeenCalled();
  });

  it("syncMitmRuntimeAuth pushes active key, router base and fail-safe flags to runtime JSON", async () => {
    const deps = mockBridgeDeps({
      settings: { mitmRouterBaseUrl: "http://127.0.0.1:20128///", mitmAutoFailSafe: false, mitmFallbackOn429: true },
      keys: [{ key: "sk_inactive", isActive: false }, { key: " sk_active ", isActive: true }],
    });
    const { syncMitmRuntimeAuth } = await import("../../src/lib/mitmBridgeSync.js");

    const result = await syncMitmRuntimeAuth();

    expect(result).toEqual({ routerApiKey: "sk_active", routerBaseUrl: "http://127.0.0.1:20128", autoFailSafe: false, fallbackOn429: true });
    expect(deps.syncRuntimeConfigFile).toHaveBeenCalledWith({ routerApiKey: "sk_active", routerBaseUrl: "http://127.0.0.1:20128" });
    expect(deps.syncFailSafeConfigFile).toHaveBeenCalledWith(false, true);
  });

  it("syncMitmRuntimeAuth falls back to sk_9router + localhost:20128 and defaults (fail-safe on, 429 fallback off)", async () => {
    const deps = mockBridgeDeps({ settings: {}, keys: [] });
    const { syncMitmRuntimeAuth } = await import("../../src/lib/mitmBridgeSync.js");

    const result = await syncMitmRuntimeAuth();

    expect(result).toEqual({ routerApiKey: "sk_9router", routerBaseUrl: "http://localhost:20128", autoFailSafe: true, fallbackOn429: false });
    expect(deps.syncFailSafeConfigFile).toHaveBeenCalledWith(true, false);
  });

  it("inspectMitmMappingsHealth flags missing/empty combos and unconnected providers as stale", async () => {
    mockBridgeDeps({
      mappings: {
        antigravity: {
          s1: "combo/alive",
          s2: "combo/gone",
          s3: "combo/empty",
          s4: "plainAlias",
          s5: "totally-unknown-prefix/model",
          s6: "",
        },
      },
      combos: [{ name: "alive", models: ["openai/gpt-4o"] }, { name: "empty", models: [] }],
      modelAliases: { plainAlias: "openai/gpt-4o" },
      connections: [],
    });
    const { inspectMitmMappingsHealth } = await import("../../src/lib/mitmBridgeSync.js");

    const health = await inspectMitmMappingsHealth();

    expect(health.totalMapped).toBe(5);
    expect(health.healthyCount).toBe(2);
    expect(health.staleTargets.map((t) => t.slot).sort()).toEqual(["s2", "s3", "s5"]);
    expect(health.staleTargets.find((t) => t.slot === "s2").reason).toMatch(/no longer exists/i);
    expect(health.staleTargets.find((t) => t.slot === "s3").reason).toMatch(/no models/i);
  });
});

describe("v0.5.144 live loopback HTTP/2 MITM (server.js child process)", () => {
  let child = null;
  let childLog = "";
  let dataDir = null;
  let fakeRouter = null;

  function connectH2(port) {
    return new Promise((resolveSession, reject) => {
      const session = http2.connect(`https://127.0.0.1:${port}`, { rejectUnauthorized: false });
      const onError = (e) => reject(e);
      session.once("error", onError);
      session.once("connect", () => {
        session.removeListener("error", onError);
        session.on("error", () => {});
        resolveSession(session);
      });
    });
  }

  function h2Get(session, path) {
    return new Promise((resolveReq, reject) => {
      const req = session.request({ ":path": path, ":method": "GET" });
      let status = 0;
      const chunks = [];
      req.on("response", (headers) => { status = headers[":status"]; });
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        try {
          resolveReq({ status, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch (e) {
          reject(e);
        }
      });
      req.on("error", reject);
      req.setTimeout(5000, () => req.close(http2.constants.NGHTTP2_CANCEL));
      req.end();
    });
  }

  function startFakeRouter(port) {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });
    return new Promise((r, j) => { srv.once("error", j); srv.listen(port, "127.0.0.1", () => r(srv)); });
  }

  function stopFakeRouter(srv) {
    return new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); });
  }

  afterAll(async () => {
    if (child && child.exitCode === null) {
      try { child.kill(); } catch { /* ignore */ }
    }
    if (fakeRouter) {
      try { await stopFakeRouter(fakeRouter); } catch { /* ignore */ }
    }
  });

  it("serves /_mitm_health over h2 and hot-flips intercept<->bypass on the SAME session; router :20128 restart flips routerHealthy", async () => {
    dataDir = makeTempDir("9router-live-mitm-");
    const mitmDir = join(dataDir, "mitm");
    mkdirSync(mitmDir, { recursive: true });

    const t0 = Date.now();
    const gen = spawnSync(
      process.execPath,
      ["-e", `require(${JSON.stringify(join(MITM_SRC, "cert", "rootCA.js"))}).generateRootCA()`],
      { env: { ...process.env, DATA_DIR: dataDir }, encoding: "utf8", timeout: 60000 }
    );
    const genMs = Date.now() - t0;
    expect(gen.status, `generateRootCA failed: ${gen.stderr}`).toBe(0);
    expect(existsSync(join(mitmDir, "rootCA.key"))).toBe(true);
    expect(existsSync(join(mitmDir, "rootCA.crt"))).toBe(true);
    console.log(`[live-mitm] Root CA generated in ${genMs}ms`);

    const mitmPort = await getFreePort();
    const routerPort = await getFreePort();
    fakeRouter = await startFakeRouter(routerPort);
    const routerBase = `http://127.0.0.1:${routerPort}`;
    const token = `test-token-${process.pid}-${Date.now()}`;

    writeMitmJson(dataDir, "runtime-config.json", { mode: "intercept", bypass: false, routerBaseUrl: routerBase, routerApiKey: "sk_test" });
    writeMitmJson(dataDir, "failsafe-config.json", { enabled: true, fallbackOn429: false });

    child = spawn(process.execPath, [join(MITM_SRC, "server.js")], {
      cwd: ROOT,
      env: {
        ...process.env,
        DATA_DIR: dataDir,
        MITM_PORT: String(mitmPort),
        MITM_DISABLE_KILL_PORT: "1",
        MITM_PARENT_PID: String(process.pid),
        MITM_ROUTER_BASE: routerBase,
        MITM_SHUTDOWN_TOKEN: token,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (d) => { childLog += d.toString(); });
    child.stderr.on("data", (d) => { childLog += d.toString(); });

    let session = null;
    try {
      session = await waitFor(async () => {
        if (child.exitCode !== null) throw new Error(`server.js exited early (${child.exitCode}): ${childLog}`);
        return connectH2(mitmPort);
      }, { timeoutMs: 20000, intervalMs: 250, label: "server.js :MITM_PORT h2 listener" });

      const health1 = await h2Get(session, "/_mitm_health");
      expect(health1.status).toBe(200);
      expect(health1.json).toMatchObject({ ok: true, h2: true, mode: "intercept", bypass: false, fallbackOn429: false, autoFailSafe: true });
      expect(health1.json.pid).toBe(child.pid);
      expect(health1.json.parentPid).toBe(process.pid);

      writeMitmJson(dataDir, "runtime-config.json", { mode: "bypass", bypass: true, routerBaseUrl: routerBase, routerApiKey: "sk_test" });
      const health2 = await waitFor(async () => {
        const h = await h2Get(session, "/_mitm_health");
        return h.json.mode === "bypass" ? h : null;
      }, { timeoutMs: 5000, intervalMs: 100, label: "mode=bypass on same h2 session" });
      expect(health2.json).toMatchObject({ h2: true, mode: "bypass", bypass: true });
      expect(session.destroyed).toBe(false);
      expect(session.closed).toBe(false);

      writeMitmJson(dataDir, "runtime-config.json", { mode: "intercept", bypass: false, routerBaseUrl: routerBase, routerApiKey: "sk_test" });
      const health3 = await waitFor(async () => {
        const h = await h2Get(session, "/_mitm_health");
        return h.json.mode === "intercept" ? h : null;
      }, { timeoutMs: 5000, intervalMs: 100, label: "mode=intercept on same h2 session" });
      expect(health3.json).toMatchObject({ h2: true, mode: "intercept", bypass: false });
      expect(session.destroyed).toBe(false);

      // Simulated :20128 restart: router goes down -> routerHealthy false (:443 stays up), comes back -> true
      await stopFakeRouter(fakeRouter);
      fakeRouter = null;
      const down = await waitFor(async () => {
        const h = await h2Get(session, "/_mitm_health");
        return h.json.routerHealthy === false ? h : null;
      }, { timeoutMs: 15000, intervalMs: 300, label: "routerHealthy=false after router stopped" });
      expect(down.json.h2).toBe(true);
      expect(down.json.teardownTriggered).toBe(false);

      fakeRouter = await startFakeRouter(routerPort);
      const up = await waitFor(async () => {
        const h = await h2Get(session, "/_mitm_health");
        return h.json.routerHealthy === true ? h : null;
      }, { timeoutMs: 15000, intervalMs: 300, label: "routerHealthy=true after router restarted" });
      expect(up.json.teardownTriggered).toBe(false);
      expect(child.exitCode).toBeNull();

      const events = readMitmJson(dataDir, "bridge-events.json").map((e) => e.type);
      expect(events).toContain("router-unhealthy");
      expect(events).toContain("router-recovered");

      // Graceful keep-hosts shutdown (never touches the system hosts file)
      const exited = new Promise((r) => child.once("exit", r));
      const shutdownRes = await new Promise((resolveReq, reject) => {
        const req = session.request({
          ":path": "/_mitm_shutdown",
          ":method": "POST",
          "x-mitm-shutdown-token": token,
          "x-mitm-keep-hosts": "1",
        });
        const chunks = [];
        let status = 0;
        req.on("response", (h) => { status = h[":status"]; });
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => resolveReq({ status, body: Buffer.concat(chunks).toString("utf8") }));
        req.on("error", reject);
        req.end();
      });
      expect(shutdownRes.status).toBe(200);
      expect(JSON.parse(shutdownRes.body)).toMatchObject({ ok: true, keepHosts: true });
      await Promise.race([exited, sleep(8000)]);
    } finally {
      try { session?.destroy(); } catch { /* ignore */ }
      if (child && child.exitCode === null) {
        try { child.kill(); } catch { /* ignore */ }
      }
    }
  }, 120000);
});
