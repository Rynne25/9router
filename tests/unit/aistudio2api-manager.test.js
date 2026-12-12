import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/localDb", () => ({
  getSettings: vi.fn(async () => ({ aistudio2apiAutoStart: true })),
  updateSettings: vi.fn(async () => ({})),
}));

import {
  parseOriginListenAddr,
  getInstallProgressState,
  probeAIStudio2Api,
  getAIStudio2ApiManagerStatus,
  resolveAIStudio2ApiRelease,
  startAIStudio2Api,
  compareSemver,
  needsAIStudio2ApiUpgrade,
  RECOMMENDED_MIN_VERSION,
} from "../../src/lib/aistudio2apiManager.js";

describe("AIStudio2API Manager", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses loopback and custom origin listen addresses accurately", () => {
    expect(parseOriginListenAddr("http://127.0.0.1:2048")).toEqual({
      origin: "http://127.0.0.1:2048",
      host: "127.0.0.1",
      port: 2048,
      listenAddr: "127.0.0.1:2048",
      isLoopback: true,
    });

    expect(parseOriginListenAddr("http://localhost:3099/")).toEqual({
      origin: "http://localhost:3099",
      host: "localhost",
      port: 3099,
      listenAddr: "localhost:3099",
      isLoopback: true,
    });

    expect(parseOriginListenAddr("https://api.example.com:8443")).toEqual({
      origin: "https://api.example.com:8443",
      host: "api.example.com",
      port: 8443,
      listenAddr: "api.example.com:8443",
      isLoopback: false,
    });
  });

  it("exposes initial install progress state", () => {
    const state = getInstallProgressState();
    expect(state).toHaveProperty("installing", false);
    expect(state).toHaveProperty("installStage");
    expect(state).toHaveProperty("installProgress");
  });

  it("probes running status when /api/status returns ok", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ state: "RUNNING", running: true, version: "v0.3.17", camoufox: { ready: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const probe = await probeAIStudio2Api("http://127.0.0.1:2048");
    expect(probe.running).toBe(true);
    expect(probe.status?.version).toBe("v0.3.17");
  });

  it("reports manager status cleanly even when service is offline", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const status = await getAIStudio2ApiManagerStatus("http://127.0.0.1:2048");
    expect(status.origin).toBe("http://127.0.0.1:2048");
    expect(status.isLoopback).toBe(true);
    expect(status.running).toBe(false);
    expect(status.autoStart).toBe(true);
    expect(status.diagnostics).toBeDefined();
  });

  it("resolves AIStudio2API release via zero-rate-limit GitHub web redirect + expanded_assets without hitting api.github.com", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    // 1. Redirect from /releases/latest -> /releases/tag/v0.3.17
    fetchMock.mockResolvedValueOnce(
      new Response("", {
        status: 302,
        headers: { Location: "https://github.com/Rynne25/AIStudio2API/releases/tag/v0.3.17" },
      })
    );
    // 2. HTML from /releases/expanded_assets/v0.3.17
    fetchMock.mockResolvedValueOnce(
      new Response(
        `<a href="/Rynne25/AIStudio2API/releases/download/v0.3.17/aistudio2api-v0.3.17-windows-amd64.zip">win</a>
         <a href="/Rynne25/AIStudio2API/releases/download/v0.3.17/aistudio2api-v0.3.17-darwin-arm64.tar.gz">mac</a>
         <a href="/Rynne25/AIStudio2API/releases/download/v0.3.17/aistudio2api-v0.3.17-linux-amd64.tar.gz">linux</a>`,
        { status: 200, headers: { "Content-Type": "text/html" } }
      )
    );

    const resolved = await resolveAIStudio2ApiRelease("latest");
    expect(resolved.tag).toBe("v0.3.17");
    expect(resolved.source).toBe("github-web-expanded");
    expect(resolved.asset.browser_download_url).toContain("https://github.com/Rynne25/AIStudio2API/releases/download/v0.3.17/");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("github.com/Rynne25/AIStudio2API/releases/latest");
  });

  it("falls back to direct predicted asset URL if expanded_assets fails", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(
      new Response("", {
        status: 302,
        headers: { Location: "https://github.com/Rynne25/AIStudio2API/releases/tag/v0.3.18" },
      })
    );
    fetchMock.mockResolvedValueOnce(new Response("error", { status: 503 }));

    const resolved = await resolveAIStudio2ApiRelease("latest");
    expect(resolved.tag).toBe("v0.3.18");
    expect(resolved.source).toBe("github-web-direct");
    expect(resolved.asset.browser_download_url).toContain("v0.3.18");
  });

  it("distinguishes reachable STOPPED desktop instance and triggers /api/control/start instead of spawning a duplicate binary", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    // 1. Initial probe: management API reachable on :2048, data-plane STOPPED
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ state: "STOPPED", running: false, version: "v0.3.17" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    // 2. POST /api/control/start
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, state: "LAUNCHING" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    // 3. Follow-up probe: RUNNING
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ state: "RUNNING", running: true, version: "v0.3.17" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    // 4. Optional background sync /api/accounts call
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ accounts: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await startAIStudio2Api({ origin: "http://127.0.0.1:2048", autoInstall: false });
    expect(res.ok).toBe(true);
    expect(res.status?.state).toBe("RUNNING");
    expect(String(fetchMock.mock.calls[1][0])).toBe("http://127.0.0.1:2048/api/control/start");
  });

  it("compares semver strings and flags legacy Mag1cFall / pre-v0.4.1 installations for upgrade", () => {
    expect(compareSemver("v0.4.0", "v0.4.1")).toBe(-1);
    expect(compareSemver("v0.4.1", "v0.4.1")).toBe(0);
    expect(compareSemver("v0.4.2", "v0.4.1")).toBe(1);
    expect(compareSemver("manual", "v0.4.1")).toBeNull();

    expect(
      needsAIStudio2ApiUpgrade({ installedVersion: "v0.4.0", meta: null, managedInstalled: false })
    ).toBe(true);
    expect(
      needsAIStudio2ApiUpgrade({
        installedVersion: RECOMMENDED_MIN_VERSION,
        meta: { version: RECOMMENDED_MIN_VERSION },
        managedInstalled: true,
      })
    ).toBe(true);
    expect(
      needsAIStudio2ApiUpgrade({
        installedVersion: "v0.4.1",
        meta: { version: "v0.4.1", repo: "Mag1cFall/AIStudio2API" },
        managedInstalled: true,
        targetRepo: "Rynne25/AIStudio2API",
      })
    ).toBe(true);
    expect(
      needsAIStudio2ApiUpgrade({ installedVersion: "v0.4.1", meta: null, managedInstalled: false })
    ).toBe(false);
    expect(
      needsAIStudio2ApiUpgrade({
        installedVersion: "v0.4.1",
        meta: { version: "v0.4.1", repo: "Rynne25/AIStudio2API" },
        managedInstalled: true,
        targetRepo: "Rynne25/AIStudio2API",
      })
    ).toBe(false);
  });
});
