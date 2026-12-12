import { describe, it, expect, vi, afterEach } from "vitest";
import { createRequire } from "module";
import { beginActiveStream, getActiveStreamCount, trackStreamingResponse } from "@/lib/activeStreams.js";
import { checkFallbackError } from "open-sse/services/accountFallback.js";

const require = createRequire(import.meta.url);
const mitmBase = require("../../src/mitm/handlers/base.js");

describe("MITM Hold-and-Retry & Blue/Green Dynamic Router Switch", () => {
  afterEach(() => {
    mitmBase.setRouterBaseOverride(null);
    vi.restoreAllMocks();
  });

  it("switches effective routerBase dynamically and resets cleanly", () => {
    const original = mitmBase.getEffectiveRouterBaseUrl();
    mitmBase.setRouterBaseOverride("http://127.0.0.1:20138/");
    expect(mitmBase.getEffectiveRouterBaseUrl()).toBe("http://127.0.0.1:20138");
    mitmBase.setRouterBaseOverride(null);
    expect(mitmBase.getEffectiveRouterBaseUrl()).toBe(original);
  });

  it("holds request across transient ECONNREFUSED until router recovers or swaps port", async () => {
    let calls = 0;
    const seenUrls = [];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      calls += 1;
      seenUrls.push(String(url));
      if (calls < 3) {
        const err = new TypeError("fetch failed");
        err.cause = { code: "ECONNREFUSED" };
        if (calls === 2) {
          mitmBase.setRouterBaseOverride("http://127.0.0.1:20138");
        }
        throw err;
      }
      return new Response("data: ok\n\n", {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

    const res = await mitmBase.fetchRouterWithFailSafe(
      { model: "aistudio2api/gemini-4-neon" },
      "/v1/chat/completions",
      {},
      null,
      { holdOnDisconnect: true, holdMaxMs: 2000, holdPollMs: 15 }
    );

    expect(res.status).toBe(200);
    expect(calls).toBe(3);
    expect(seenUrls[2]).toBe("http://127.0.0.1:20138/v1/chat/completions");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("Active Stream Tracking & AIStudio2API 503 Overload Micro-Cooldown", () => {
  it("tracks active SSE streams accurately on completion and cancel", async () => {
    const baseline = getActiveStreamCount();
    const release = beginActiveStream();
    expect(getActiveStreamCount()).toBe(baseline + 1);
    release();
    release(); // idempotent
    expect(getActiveStreamCount()).toBe(baseline);

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("data: hi\n\n"));
        controller.close();
      },
    });
    const tracked = trackStreamingResponse(
      new Response(stream, { headers: { "Content-Type": "text/event-stream" } })
    );
    expect(getActiveStreamCount()).toBe(baseline + 1);
    const text = await tracked.text();
    expect(text).toContain("data: hi");
    expect(getActiveStreamCount()).toBe(baseline);
  });

  it("applies brief 2.5s micro-cooldown on AIStudio2API 503 high demand instead of 15s pool lock", () => {
    const result = checkFallbackError(
      503,
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
      0,
      "aistudio2api"
    );
    expect(result.shouldFallback).toBe(true);
    expect(result.modelScoped).toBe(true);
    expect(result.cooldownMs).toBeLessThanOrEqual(3000);
    expect(result.classifiedAs).toBe("overloaded");
  });
});
