import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handleChat: vi.fn(),
  getSettings: vi.fn(),
  isValidApiKey: vi.fn(),
  getProviderCredentials: vi.fn(),
  markAccountUnavailable: vi.fn(),
  clearAccountError: vi.fn(),
}));

vi.mock("@/sse/handlers/chat.js", () => ({
  handleChat: mocks.handleChat,
}));

vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: mocks.getProviderCredentials,
  isValidApiKey: mocks.isValidApiKey,
  markAccountUnavailable: mocks.markAccountUnavailable,
  clearAccountError: mocks.clearAccountError,
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: mocks.getSettings,
}));

const { POST } = await import("../../src/app/api/v1beta/models/[...path]/route.js");

function makeStreamRequest(model, body = { contents: [{ parts: [{ text: "hi" }] }] }) {
  return new Request(`https://router.test/v1beta/models/${model}:streamGenerateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer router-client-key",
    },
    body: JSON.stringify(body),
  });
}

function createSSEStreamResponse(chunks) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("Gemini stream thinking & error handling in v1beta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSettings.mockResolvedValue({ requireApiKey: false });
    mocks.isValidApiKey.mockResolvedValue(true);
  });

  it("forwards upstream SSE error chunks instead of silently swallowing them", async () => {
    mocks.handleChat.mockResolvedValueOnce(
      createSSEStreamResponse([
        `data: {"error":{"code":429,"message":"Rate limit exceeded","status":"RESOURCE_EXHAUSTED"}}\n\n`
      ])
    );

    const req = makeStreamRequest("gemini-4-hydrogen");
    const res = await POST(req, { params: Promise.resolve({ path: ["gemini-4-hydrogen:streamGenerateContent"] }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const text = await res.text();
    expect(text).toContain('"error"');
    expect(text).toContain('Rate limit exceeded');
    expect(text).toContain('RESOURCE_EXHAUSTED');
  });

  it("handles non-200 HTTP error responses by converting them to valid Gemini SSE error events", async () => {
    mocks.handleChat.mockResolvedValueOnce(
      Response.json(
        { error: { message: "All accounts cooling down", code: 429 } },
        { status: 429 }
      )
    );

    const req = makeStreamRequest("gemini-4-hydrogen");
    const res = await POST(req, { params: Promise.resolve({ path: ["gemini-4-hydrogen:streamGenerateContent"] }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const text = await res.text();
    expect(text).toContain('data: {"error":');
    expect(text).toContain('All accounts cooling down');
    expect(text).toContain('RESOURCE_EXHAUSTED');
  });

  it("emits a retriable SSE error frame instead of fake ellipsis when model only emitted thought parts", async () => {
    mocks.handleChat.mockResolvedValueOnce(
      createSSEStreamResponse([
        `data: {"choices":[{"delta":{"reasoning_content":"Thinking deeply about this..."},"finish_reason":null}]}\n\n`,
        `data: [DONE]\n\n`
      ])
    );

    const req = makeStreamRequest("gemini-4-hydrogen");
    const res = await POST(req, { params: Promise.resolve({ path: ["gemini-4-hydrogen:streamGenerateContent"] }) });

    const text = await res.text();
    // Must contain the reasoning text as thought: true
    expect(text).toContain('"thought":true');
    expect(text).toContain('Thinking deeply about this...');
    // Must emit a retriable SSE error frame rather than fabricating fake "..." STOP text
    expect(text).not.toContain('{"text":"..."}');
    expect(text).toContain('"status":"UNAVAILABLE"');
    expect(text).toContain('Upstream stream ended without output text or tool calls');
  });

  it("emits early zero-width thought frame after 150ms when upstream TTFT is slow", async () => {
    let controllerRef;
    const stream = new ReadableStream({
      start(c) {
        controllerRef = c;
      },
    });
    mocks.handleChat.mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    const req = makeStreamRequest("gemini-4-hydrogen");
    const res = await POST(req, { params: Promise.resolve({ path: ["gemini-4-hydrogen:streamGenerateContent"] }) });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    // Wait for the early thinking frame (scheduled at 150ms)
    await new Promise((r) => setTimeout(r, 220));

    const { value } = await reader.read();
    const decoded = decoder.decode(value);
    expect(decoded).toContain('"thought":true');
    expect(decoded).toContain('\u200b');

    try {
      controllerRef.close();
    } catch {}
    await reader.cancel();
  });
});
