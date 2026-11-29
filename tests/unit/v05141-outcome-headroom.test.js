import { afterEach, describe, expect, it, vi } from "vitest";
import { extractPayloadError, evaluateChatJson, OUTCOME_ERROR } from "../../open-sse/utils/upstreamOutcome.js";
import { handleNonStreamingResponse } from "../../open-sse/handlers/chatCore/nonStreamingHandler.js";
import { handleForcedSSEToJson } from "../../open-sse/handlers/chatCore/sseToJsonHandler.js";
import { handleStreamingResponse } from "../../open-sse/handlers/chatCore/streamingHandler.js";
import { convertResponsesStreamToJson } from "../../open-sse/transformer/streamToJsonConverter.js";
import { compressWithHeadroom, resetHeadroomCircuitForTests } from "../../open-sse/rtk/headroom.js";
import { FORMATS } from "../../open-sse/translator/formats.js";

const origFetch = global.fetch;

afterEach(() => {
  global.fetch = origFetch;
  resetHeadroomCircuitForTests();
  vi.restoreAllMocks();
});

function noopLogger() {
  return {
    logProviderResponse: vi.fn(),
    logClientResponse: vi.fn(),
    logConvertedChunk: vi.fn(),
    appendConvertedChunk: vi.fn(),
  };
}

describe("v0.5.141 PR #5864 upstreamOutcome guards", () => {
  it("extracts nested error envelopes and preserves valid status codes", () => {
    expect(extractPayloadError({ error: { message: "rate limit", code: 429 } })).toEqual({
      message: "rate limit",
      errorKind: OUTCOME_ERROR.PAYLOAD_ERROR,
      status: 429,
    });
    expect(extractPayloadError({ response: { error: { message: "quota exceeded", status: 429 } } }).status).toBe(429);
    expect(extractPayloadError({ errors: ["upstream overload"] }).message).toBe("upstream overload");
    expect(evaluateChatJson({ choices: [] }).ok).toBe(false);
    expect(evaluateChatJson({ choices: [{ message: { role: "assistant", content: "hi" } }] }).ok).toBe(true);
  });

  it("handleNonStreamingResponse treats HTTP 200 error payload as failure without calling onRequestSuccess", async () => {
    const onRequestSuccess = vi.fn();
    const appendLog = vi.fn();
    const providerResponse = new Response(
      JSON.stringify({ response: { error: { code: 429, message: "Resource exhausted" } } }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

    const res = await handleNonStreamingResponse({
      providerResponse,
      provider: "antigravity",
      model: "gemini-4-carbon-medium",
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.ANTIGRAVITY,
      body: { model: "ag/gemini-4-carbon-medium", stream: false, messages: [{ role: "user", content: "hi" }] },
      stream: false,
      requestStartTime: Date.now(),
      connectionId: "conn-1",
      onRequestSuccess,
      reqLogger: noopLogger(),
      trackDone: vi.fn(),
      appendLog,
      log: { line: vi.fn() },
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe(429);
    expect(res.errorKind).toBe(OUTCOME_ERROR.PAYLOAD_ERROR);
    expect(onRequestSuccess).not.toHaveBeenCalled();
    expect(appendLog).toHaveBeenCalledWith({ status: "FAILED 429" });
  });

  it("handleStreamingResponse catches HTTP 200 JSON error envelope before streaming or marking success", async () => {
    const onRequestSuccess = vi.fn();
    const streamController = {
      signal: new AbortController().signal,
      startTime: Date.now(),
      isConnected: () => true,
      handleComplete: vi.fn(),
      handleError: vi.fn(),
      handleDisconnect: vi.fn(),
      abort: vi.fn(),
    };
    const providerResponse = new Response(
      JSON.stringify({ error: { message: "Upstream model overloaded", status: 503 } }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

    const res = await handleStreamingResponse({
      providerResponse,
      provider: "openai",
      model: "gpt-4o",
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.OPENAI,
      body: { model: "gpt-4o", stream: true, messages: [] },
      stream: true,
      requestStartTime: Date.now(),
      connectionId: "conn-2",
      onRequestSuccess,
      streamController,
      onStreamComplete: vi.fn(),
      streamDetailId: "d-2",
      log: { errorLine: vi.fn() },
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe(503);
    expect(res.errorKind).toBe(OUTCOME_ERROR.PAYLOAD_ERROR);
    expect(onRequestSuccess).not.toHaveBeenCalled();
    expect(streamController.handleError).toHaveBeenCalledTimes(1);
  });

  it("convertResponsesStreamToJson keeps failed sticky and handleForcedSSEToJson rejects it", async () => {
    const sse = [
      "event: response.failed\ndata: {\"response\":{\"status\":\"failed\",\"error\":{\"message\":\"boom\"}}}\n\n",
      "event: response.completed\ndata: {\"response\":{\"status\":\"completed\",\"usage\":{\"input_tokens\":1,\"output_tokens\":0,\"total_tokens\":1}}}\n\n",
    ].join("");
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(sse));
        c.close();
      },
    });
    const converted = await convertResponsesStreamToJson(stream);
    expect(converted.status).toBe("failed");
    expect(converted.error?.message).toBe("boom");

    const onRequestSuccess = vi.fn();
    const sseStream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(sse));
        c.close();
      },
    });
    const res = await handleForcedSSEToJson({
      providerResponse: new Response(sseStream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      provider: "codex",
      model: "gpt-5.3",
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.OPENAI_RESPONSES,
      body: { model: "cx/gpt-5.3", stream: false, messages: [] },
      stream: false,
      requestStartTime: Date.now(),
      connectionId: "conn-3",
      onRequestSuccess,
      trackDone: vi.fn(),
      appendLog: vi.fn(),
    });
    expect(res.success).toBe(false);
    expect(onRequestSuccess).not.toHaveBeenCalled();
  });
});

describe("v0.5.141 Headroom ECONNREFUSED circuit breaker", () => {
  it("opens 15s circuit on ECONNREFUSED and fast-skips second call without fetch", async () => {
    const fetchMock = vi.fn(async () => {
      const err = new Error("fetch failed");
      err.cause = { code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:8787" };
      throw err;
    });
    global.fetch = fetchMock;

    const d1 = {};
    const r1 = await compressWithHeadroom(
      { messages: [{ role: "user", content: "hello world" }] },
      { enabled: true, url: "http://127.0.0.1:8787", model: "gpt-4o", enableCircuitBreaker: true, diagnostics: d1 }
    );
    expect(r1).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const d2 = {};
    const r2 = await compressWithHeadroom(
      { messages: [{ role: "user", content: "hello again" }] },
      { enabled: true, url: "http://127.0.0.1:8787", model: "gpt-4o", enableCircuitBreaker: true, diagnostics: d2 }
    );
    expect(r2).toBeNull();
    expect(d2.circuitOpen).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
