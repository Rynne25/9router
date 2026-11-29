import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "../translator/registerAll.js";

const { executeMock, refreshCredentialsMock, saveRequestDetailMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
  refreshCredentialsMock: vi.fn(),
  saveRequestDetailMock: vi.fn(async () => {}),
}));

const proxyFetchMock = vi.hoisted(() => vi.fn());

vi.mock("../../open-sse/executors/index.js", () => ({
  getExecutor: () => ({
    noAuth: false,
    execute: executeMock,
    refreshCredentials: refreshCredentialsMock,
  }),
}));

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: (...args) => proxyFetchMock(...args),
}));

vi.mock("../../open-sse/utils/requestLogger.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createRequestLogger: async () => ({
      logClientRawRequest: vi.fn(),
      logRawRequest: vi.fn(),
      logTargetRequest: vi.fn(),
      logProviderResponse: vi.fn(),
      logConvertedResponse: vi.fn(),
      appendProviderChunk: vi.fn(),
      appendOpenAIChunk: vi.fn(),
      appendConvertedChunk: vi.fn(),
      logError: vi.fn(),
    }),
  };
});

vi.mock("@/lib/usageDb.js", () => ({
  trackPendingRequest: vi.fn(),
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: saveRequestDetailMock,
  saveRequestUsage: vi.fn(async () => {}),
}));

const { stripAntigravityToolEnvelope } = await import("../../open-sse/rtk/stripEnvelope.js");
const { compressMessages } = await import("../../open-sse/rtk/index.js");
const { tryCompressJsonText } = await import("../../open-sse/rtk/toon.js");
const { dedupeToolResultsInMessages, computeSimHash64, hammingDistance64 } = await import("../../open-sse/rtk/toolDedup.js");
const { compressWithHeadroom } = await import("../../open-sse/rtk/headroom.js");
const { injectSystemPrompt } = await import("../../open-sse/rtk/systemInject.js");
const { FORMATS } = await import("../../open-sse/translator/formats.js");
const { CLAUDE_BLOCK, RESPONSES_ITEM } = await import("../../open-sse/translator/schema/blocks.js");
const { ROLE } = await import("../../open-sse/translator/schema/roles.js");
const { BaseExecutor } = await import("../../open-sse/executors/base.js");
const { createStreamController, createDisconnectAwareStream } = await import("../../open-sse/utils/streamHandler.js");
const { createSSEStream } = await import("../../open-sse/utils/stream.js");
const { maskSensitiveHeaders } = await import("../../open-sse/utils/requestLogger.js");
const { handleChatCore, isBackgroundOrShortCall } = await import("../../open-sse/handlers/chatCore.js");
const { handleStreamingResponse, buildOnStreamComplete } = await import("../../open-sse/handlers/chatCore/streamingHandler.js");

function makeLongDiff() {
  const lines = [
    "diff --git a/src/app.js b/src/app.js",
    "index 1111111..2222222 100644",
    "--- a/src/app.js",
    "+++ b/src/app.js",
    "@@ -1,3 +1,180 @@",
  ];
  for (let i = 0; i < 180; i++) {
    lines.push(`+const addedLine_${i} = "MARKER_${i}_" + "${"x".repeat(20)}";`);
  }
  return lines.join("\n");
}

function makeLargeStructuredText(lines = 40, overrideLine = -1, overrideText = "") {
  return Array.from({ length: lines }, (_, i) =>
    i === overrideLine
      ? overrideText
      : `[mod-${i}] function handleOperation_${i}(ctx, payload) { return ctx.dispatch("action_${i}", payload.item_${i}); }`
  ).join("\n");
}

async function readStreamText(readable) {
  const reader = readable.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("1. stripAntigravityToolEnvelope + RTK/TOON/Dedup integration", () => {
  it("strips two-line Antigravity timestamp envelope and preserves prefix+body invariant", () => {
    const env = "Created At: 2026-11-29T13:58:44+07:00\nCompleted At: 2026-11-29T13:58:47+07:00\n\n";
    const payload = "diff --git a/a.js b/a.js\n+line";
    const res = stripAntigravityToolEnvelope(env + payload);
    expect(res).toEqual({ prefix: env, body: payload, stripped: true });
    expect(res.prefix + res.body).toBe(env + payload);

    const crlfEnv = "Created At: 2026-11-29T13:58:44Z\r\nCompleted At: 2026-11-29T13:58:47Z\r\n\r\n";
    const crlfRes = stripAntigravityToolEnvelope(crlfEnv + payload);
    expect(crlfRes).toEqual({ prefix: crlfEnv, body: payload, stripped: true });

    expect(stripAntigravityToolEnvelope(payload)).toEqual({ prefix: "", body: payload, stripped: false });
    expect(stripAntigravityToolEnvelope(null)).toEqual({ prefix: "", body: "", stripped: false });
  });

  it("RTK compresses Antigravity-enveloped git diff and preserves enveloped JSON intact", () => {
    const env = "Created At: 2026-11-29T13:58:44+07:00\nCompleted At: 2026-11-29T13:58:47+07:00\n\n";
    const diff = makeLongDiff();
    const jsonPayload = JSON.stringify({ items: Array.from({ length: 80 }, (_, i) => ({ id: i, val: "duplicate-value-item" })) }, null, 2);

    const body = {
      request: {
        contents: [
          {
            role: "user",
            parts: [
              { functionResponse: { id: "c1", name: "Bash", response: { result: env + diff } } },
              { functionResponse: { id: "c2", name: "Fetch", response: { result: env + jsonPayload } } },
            ],
          },
        ],
      },
    };

    const stats = compressMessages(body, true);
    expect(stats.hits.length).toBe(1);
    expect(stats.hits[0].filter).toBe("git-diff");
    const outDiff = body.request.contents[0].parts[0].functionResponse.response.result;
    expect(outDiff.startsWith(env)).toBe(true);
    expect(outDiff).toContain("truncated");
    expect(body.request.contents[0].parts[1].functionResponse.response.result).toBe(env + jsonPayload);
  });

  it("TOON strips Antigravity envelope before JSON detection and samples large non-uniform JSON arrays", () => {
    const env = "Created At: 2026-11-29T13:58:44+07:00\nCompleted At: 2026-11-29T13:58:47+07:00\n\n";
    const uniform = JSON.stringify({
      items: Array.from({ length: 15 }, (_, i) => ({ id: i + 1, name: `user_${i}`, active: i % 2 === 0 })),
    }, null, 2);
    const toonOut = tryCompressJsonText(env + uniform);
    expect(toonOut.startsWith(`${env}[TOON]\n`)).toBe(true);

    // Non-uniform array > 4096 chars and >= 8 elements -> [JSON-SAMPLE total=N]
    const mixed = Array.from({ length: 30 }, (_, i) =>
      i % 2 === 0
        ? { id: i, kind: "event", payload: { nested: "data_".repeat(25) } }
        : { title: `Entry ${i}`, tags: ["a", "b", "c"], extra: "padding_".repeat(20) }
    );
    const mixedRaw = JSON.stringify(mixed, null, 2);
    expect(mixedRaw.length).toBeGreaterThan(4096);

    const sampled = tryCompressJsonText(env + mixedRaw);
    expect(sampled.startsWith(`${env}[JSON-SAMPLE total=30]`)).toBe(true);
    expect(sampled).toContain("head(3):");
    expect(sampled).toContain("tail(1):");
    expect(sampled.length).toBeLessThan((env + mixedRaw).length * 0.7);
  });

  it("ToolDedup hashes body after stripping envelope and uses cache-safe 64-bit SimHash for >=900c near-duplicates", () => {
    const env1 = "Created At: 2026-11-29T10:00:00Z\nCompleted At: 2026-11-29T10:00:01Z\n\n";
    const env2 = "Created At: 2026-11-29T10:05:00Z\nCompleted At: 2026-11-29T10:05:02Z\n\n";
    const baseText = makeLargeStructuredText(35);
    const nearText = makeLargeStructuredText(35, 17, '[mod-17] function handleOperation_17(ctx, payload) { return ctx.dispatch("action_17_v2", payload.item_17); }');
    expect(baseText.length).toBeGreaterThanOrEqual(900);

    const dist = hammingDistance64(computeSimHash64(baseText), computeSimHash64(nearText));
    expect(dist).toBeLessThanOrEqual(3);

    const body = {
      messages: [
        { role: "tool", tool_call_id: "c1", content: env1 + baseText },
        { role: "tool", tool_call_id: "c2", content: env2 + baseText.replace(/\n/g, "\r\n") },
        { role: "tool", tool_call_id: "c3", content: env2 + nearText },
      ],
    };

    const stats = dedupeToolResultsInMessages(body, { mode: "cache-safe" });
    expect(stats.hits).toBe(2);
    expect(stats.simhashHits).toBe(1);
    expect(body.messages[0].content).toBe(env1 + baseText);
    expect(body.messages[1].content).toContain("identical to earlier tool_result #1");
    expect(body.messages[2].content).toContain("near-duplicate of earlier tool_result #1");
    expect(body.messages[2].content).toContain("simhash:");

    // Even when mode is "recency", SimHash near-duplicate fallback MUST stay "cache-safe" (preserve earliest anchor)
    const recencyBody = {
      messages: [
        { role: "tool", tool_call_id: "r1", content: env1 + baseText },
        { role: "tool", tool_call_id: "r2", content: env2 + nearText },
      ],
    };
    const recencyStats = dedupeToolResultsInMessages(recencyBody, { mode: "recency" });
    expect(recencyStats.simhashHits).toBe(1);
    expect(recencyBody.messages[0].content).toBe(env1 + baseText);
    expect(recencyBody.messages[1].content).toContain("near-duplicate of earlier tool_result #1");
  });
});

describe("2. Headroom fail-fast & SystemInject (#5775, #3652)", () => {
  it("normalizes timeout to 1800ms, rewrites localhost to 127.0.0.1, and skips tiny payloads", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      messages: [{ role: "user", content: "compressed" }],
      tokens_before: 600,
      tokens_after: 50,
      tokens_saved: 550,
    }), { status: 200 }));
    global.fetch = fetchMock;
    const timeoutCalls = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      timeoutCalls.push(ms);
      return new AbortController().signal;
    });

    // Small payload (< 1024 toolHistoryBytes && < 2048 messageBytes when thresholds are passed) skips fetch
    const tinyBody = { messages: [{ role: "user", content: "hello" }] };
    const tinyDiag = {};
    expect(await compressWithHeadroom(tinyBody, {
      enabled: true,
      url: "http://localhost:8787",
      minToolHistoryBytes: 1024,
      minMessageBytes: 2048,
      diagnostics: tinyDiag,
    })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tinyDiag.reason).toContain("below headroom size threshold");

    // Large payload hits 127.0.0.1 with 1800ms default timeout
    const bigBody = { messages: [{ role: "user", content: "x".repeat(2500) }] };
    const stats = await compressWithHeadroom(bigBody, { enabled: true, url: "http://localhost:8787" });
    expect(stats.tokens_saved).toBe(550);
    expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:8787/v1/compress", expect.any(Object));
    expect(timeoutCalls).toContain(1800);
  });

  it("preserves sys[0] Claude Code identity block when lastCacheIdx === 0 (#5775)", () => {
    const body = {
      system: [
        { type: CLAUDE_BLOCK.TEXT, text: "You are Claude Code, Anthropic's official CLI for Claude.", cache_control: { type: "ephemeral" } },
      ],
    };
    injectSystemPrompt(body, FORMATS.CLAUDE, "CAVEMAN_PROMPT");
    expect(body.system.length).toBe(2);
    expect(body.system[0].text).toContain("You are Claude Code");
    expect(body.system[1]).toEqual({ type: CLAUDE_BLOCK.TEXT, text: "CAVEMAN_PROMPT" });
  });

  it("supports Responses input[] items with role but omitted type (#3652)", () => {
    const body = {
      input: [
        { role: ROLE.SYSTEM, content: "base system" },
        { role: ROLE.USER, content: "hello" },
      ],
    };
    injectSystemPrompt(body, FORMATS.OPENAI_RESPONSES, "PONYTAIL_PROMPT");
    expect(body.input.length).toBe(2);
    expect(body.input[0].content).toBe("base system\n\nPONYTAIL_PROMPT");
    // Idempotent second call
    injectSystemPrompt(body, FORMATS.OPENAI_RESPONSES, "PONYTAIL_PROMPT");
    expect(body.input[0].content).toBe("base system\n\nPONYTAIL_PROMPT");
  });
});

describe("3. BaseExecutor abort guard (#5639), immediate disconnect (#5374), and log masking (#4817)", () => {
  it("never retries or falls back when caller signal is already aborted (#5639)", async () => {
    const ex = new BaseExecutor("test", {
      baseUrls: ["https://a.example/v1", "https://b.example/v1"],
      retry: { 502: { attempts: 3, delayMs: 10 } },
    });
    const ac = new AbortController();
    proxyFetchMock.mockImplementationOnce(async () => {
      ac.abort(new Error("user clicked stop"));
      throw new Error("socket closed");
    });

    await expect(ex.execute({
      model: "m",
      body: {},
      stream: false,
      credentials: { apiKey: "k" },
      signal: ac.signal,
    })).rejects.toThrow("socket closed");
    expect(proxyFetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts upstream signal immediately on handleDisconnect without 500ms delay (#5374)", () => {
    const ctrl = createStreamController({ provider: "openai", model: "gpt-4o" });
    expect(ctrl.signal.aborted).toBe(false);
    ctrl.handleDisconnect("client_closed");
    expect(ctrl.signal.aborted).toBe(true);
  });

  it("masks sensitive headers in requestLogger (#4817)", () => {
    const masked = maskSensitiveHeaders({
      Authorization: "Bearer sk-ant-secret-token-1234567890",
      "x-api-key": "short-key",
      Cookie: "session=supersecretcookievalue123",
      "x-custom-token": "tok_12345",
      "content-type": "application/json",
    });
    expect(masked.Authorization).not.toContain("secret-token");
    expect(masked["x-api-key"]).toBe("[REDACTED]");
    expect(masked.Cookie).not.toContain("supersecretcookievalue123");
    expect(masked["x-custom-token"]).toBe("[REDACTED]");
    expect(masked["content-type"]).toBe("application/json");
  });
});

describe("4. Forensic stream fixes: Antigravity content, empty SSE filter (#5441), and abort detail cleanup", () => {
  it("accumulates Antigravity wrapped candidates text & thinking in createSSEStream", async () => {
    const onComplete = vi.fn();
    const sseStream = createSSEStream({
      mode: "translate",
      targetFormat: FORMATS.ANTIGRAVITY,
      sourceFormat: FORMATS.OPENAI,
      provider: "antigravity",
      model: "gemini-3-flash",
      onStreamComplete: onComplete,
    });

    const writer = sseStream.writable.getWriter();
    const readP = readStreamText(sseStream.readable);
    const enc = new TextEncoder();

    await writer.write(enc.encode(`data: ${JSON.stringify({ response: { candidates: [{ content: { parts: [{ text: "step1 ", thought: true }, { text: "Hello " }] } }] } })}\n\n`));
    await writer.write(enc.encode(`data: ${JSON.stringify({ response: { candidates: [{ content: { parts: [{ text: "world!" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } } })}\n\n`));
    await writer.write(enc.encode("data: [DONE]\n\n"));
    await writer.close();
    await readP;

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toEqual({ content: "Hello world!", thinking: "step1 " });
  });

  it("filters empty SSE data frames in passthrough mode (#5441)", async () => {
    const sseStream = createSSEStream({ mode: "passthrough", provider: "openai" });
    const writer = sseStream.writable.getWriter();
    const readP = readStreamText(sseStream.readable);
    const enc = new TextEncoder();

    await writer.write(enc.encode("data: \n\n"));
    await writer.write(enc.encode("data: {}\n\n"));
    await writer.write(enc.encode('data: {"choices":[]}\n\n'));
    await writer.write(enc.encode('data: {"id":"chatcmpl-12345678","choices":[{"index":0,"delta":{},"finish_reason":null}]}\n\n'));
    await writer.write(enc.encode('data: {"id":"chatcmpl-12345678","choices":[{"index":0,"delta":{"content":"real"},"finish_reason":null}]}\n\n'));
    await writer.write(enc.encode('data: {"id":"chatcmpl-12345678","choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2}}\n\n'));
    await writer.write(enc.encode("data: [DONE]\n\n"));
    await writer.close();

    const out = await readP;
    expect(out).not.toContain("data: {}\n");
    expect(out).not.toContain('"delta":{}');
    expect(out).toContain('"content":"real"');
    expect(out).toContain('"prompt_tokens":5');
  });

  it("calls onStreamAbort / finalizeStream before writer.abort() so streaming rows never stay stuck", async () => {
    const onStreamAbort = vi.fn();
    const finalizeStream = vi.fn();
    const writerAbort = vi.fn(async () => {
      expect(finalizeStream).toHaveBeenCalled();
      expect(onStreamAbort).toHaveBeenCalled();
    });

    const upstream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode("data: partial\n\n"));
      },
    });
    const out = createDisconnectAwareStream(
      {
        readable: upstream,
        writable: { getWriter: () => ({ abort: writerAbort }) },
        finalizeStream,
      },
      createStreamController({ provider: "openai", model: "gpt-4o" }),
      null,
      onStreamAbort
    );

    const reader = out.getReader();
    await reader.read();
    await reader.cancel("user_stop");

    expect(finalizeStream).toHaveBeenCalledWith({ status: "aborted", error: "user_stop" });
    expect(onStreamAbort).toHaveBeenCalledWith({ status: "aborted", error: "user_stop" });
    expect(writerAbort).toHaveBeenCalled();
  });

  it("updates saveRequestDetail to aborted with spans on handleStreamingResponse cancel", async () => {
    const ctrl = createStreamController({ provider: "openai", model: "gpt-4o" });
    const reqBody = { model: "gpt-4o", stream: true, messages: [{ role: "user", content: "x".repeat(2000) }] };
    const { onStreamComplete, streamDetailId } = buildOnStreamComplete({
      provider: "openai",
      model: "gpt-4o",
      connectionId: "conn-1",
      apiKey: "k",
      requestStartTime: Date.now() - 100,
      body: reqBody,
      stream: true,
      request: reqBody,
      spans: { compressMs: 4, authMs: 2, connectMs: 15 },
    });

    const upstream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('data: {"id":"chatcmpl-12345678","choices":[{"index":0,"delta":{"content":"partial text"}}]}\n\n'));
      },
    });

    const res = await handleStreamingResponse({
      providerResponse: new Response(upstream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      provider: "openai",
      model: "gpt-4o",
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.OPENAI,
      body: reqBody,
      stream: true,
      requestStartTime: Date.now() - 100,
      connectionId: "conn-1",
      streamController: ctrl,
      onStreamComplete,
      streamDetailId,
      spans: { compressMs: 4, authMs: 2, connectMs: 15 },
      routerMeta: { provider: "openai", resolvedModel: "gpt-4o", contextWindow: 128000 },
    });

    expect(res.response.headers.get("x-9router-provider")).toBe("openai");
    expect(res.response.headers.get("x-9router-resolved-model")).toBe("gpt-4o");
    expect(res.response.headers.get("x-9router-context-window")).toBe("128000");

    const reader = res.response.body.getReader();
    await reader.read();
    await reader.cancel("client_abort");

    const lastDetail = saveRequestDetailMock.mock.calls.at(-1)[0];
    expect(lastDetail.id).toBe(streamDetailId);
    expect(lastDetail.status).toBe("aborted");
    expect(lastDetail.response.content).toContain("partial text");
    expect(lastDetail.spans).toMatchObject({ compressMs: 4, authMs: 2, connectMs: 15 });
  });
});

describe("5. chatCore integration: 0 MSG fix, auto-skip short/flash-lite, P0-5 retry (#5793), headers (#5802) & spans", () => {
  it("logs real message count for Antigravity passthrough instead of 0 MSG", async () => {
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), line: vi.fn() };
    executeMock.mockResolvedValueOnce({
      response: new Response(JSON.stringify({
        response: { candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }] },
      }), { status: 200, headers: { "content-type": "application/json" } }),
      url: "https://cloudcode-pa.googleapis.com/v1internal:generateContent",
      headers: {},
      transformedBody: null,
    });

    const res = await handleChatCore({
      body: {
        model: "gemini-3-flash",
        request: {
          contents: [
            { role: "user", parts: [{ text: "one ".repeat(400) }] },
            { role: "model", parts: [{ text: "two" }] },
            { role: "user", parts: [{ text: "three" }] },
          ],
        },
      },
      modelInfo: { provider: "antigravity", model: "gemini-3-flash" },
      credentials: { accessToken: "tok" },
      sourceFormatOverride: FORMATS.ANTIGRAVITY,
      log,
      clientRawRequest: { endpoint: "/v1beta/models", body: {}, headers: { "user-agent": "antigravity", accept: "application/json" } },
    });

    const reqLine = log.line.mock.calls.find((c) => c[1] === "▶");
    expect(reqLine[2]).toContain("3 MSG");
    expect(res.response.headers.get("x-9router-provider")).toBe("antigravity");
    expect(res.response.headers.get("x-9router-resolved-model")).toBeTruthy();
    expect(Number(res.response.headers.get("x-9router-context-window"))).toBeGreaterThan(0);
  });

  it("skips Caveman, Ponytail, and Headroom on flash-lite, <1500c no-tool calls, and small classifier calls", async () => {
    expect(isBackgroundOrShortCall({ model: "gemini-3.5-flash-lite", body: { messages: [{ role: "user", content: "x".repeat(3000) }] }, stream: true })).toBe("flash-lite");
    expect(isBackgroundOrShortCall({ model: "gpt-4o", body: { messages: [{ role: "user", content: "hi" }] }, stream: true })).toBe("short-no-tools");
    expect(isBackgroundOrShortCall({ model: "gpt-4o", body: { max_tokens: 64, messages: [{ role: "user", content: "x".repeat(2000) }] }, stream: false })).toBe("classifier-title");
    expect(isBackgroundOrShortCall({
      model: "gpt-4o",
      body: { messages: [{ role: "tool", tool_call_id: "1", content: "ok" }] },
      stream: false,
    })).toBeNull();

    const headroomFetch = vi.fn();
    global.fetch = headroomFetch;
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), line: vi.fn() };
    executeMock.mockResolvedValueOnce({
      response: new Response(JSON.stringify({
        id: "chatcmpl-short",
        object: "chat.completion",
        choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }],
      }), { status: 200, headers: { "content-type": "application/json" } }),
      url: "https://api.openai.com/v1/chat/completions",
      headers: {},
      transformedBody: null,
    });

    await handleChatCore({
      body: { model: "gpt-4o", stream: false, messages: [{ role: "user", content: "hello" }] },
      modelInfo: { provider: "openai", model: "gpt-4o" },
      credentials: { apiKey: "k" },
      log,
      headroomEnabled: true,
      headroomUrl: "http://localhost:8787",
      cavemanEnabled: true,
      cavemanLevel: "full",
      ponytailEnabled: true,
      ponytailLevel: "full",
      clientRawRequest: { endpoint: "/v1/chat/completions", body: {}, headers: { accept: "application/json" } },
    });

    expect(headroomFetch).not.toHaveBeenCalled();
    const dispatched = executeMock.mock.calls[0][0].body;
    expect(dispatched.messages).toEqual([{ role: "user", content: "hello" }]);
    const xfLine = log.line.mock.calls.find((c) => c[1] === "⚙");
    expect(xfLine[2]).toContain("SKIP_SHORT");
  });

  it("P0-5 (#5793): retains non-2xx retry response after token refresh instead of stale 401", async () => {
    const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), line: vi.fn(), errorLine: vi.fn() };
    executeMock
      .mockResolvedValueOnce({
        response: new Response(JSON.stringify({ error: { message: "expired token" } }), { status: 401 }),
        url: "https://api.example/v1/1",
        headers: {},
        transformedBody: { step: 1 },
      })
      .mockResolvedValueOnce({
        response: new Response(JSON.stringify({ error: { message: "rate limited after refresh" } }), {
          status: 429,
          headers: { "retry-after": "15" },
        }),
        url: "https://api.example/v1/2",
        headers: { authorization: "Bearer new" },
        transformedBody: { step: 2 },
      });
    refreshCredentialsMock.mockResolvedValueOnce({ accessToken: "fresh-token" });

    const res = await handleChatCore({
      body: { model: "gpt-4o", stream: false, messages: [{ role: "user", content: "x".repeat(2000) }] },
      modelInfo: { provider: "openai", model: "gpt-4o" },
      credentials: { accessToken: "old-token" },
      log,
      clientRawRequest: { endpoint: "/v1/chat/completions", body: {}, headers: { accept: "application/json" } },
    });

    expect(res.status).toBe(429);
    expect(res.response.headers.get("retry-after")).toBe("15");
    expect(res.response.headers.get("x-9router-provider")).toBe("openai");
    const errDetail = saveRequestDetailMock.mock.calls.at(-1)[0];
    expect(errDetail.response.status).toBe(429);
    expect(errDetail.spans).toBeDefined();
    expect(typeof errDetail.spans.authMs).toBe("number");
    expect(typeof errDetail.spans.connectMs).toBe("number");
  });
});
