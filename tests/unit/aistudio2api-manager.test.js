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
  });
});
