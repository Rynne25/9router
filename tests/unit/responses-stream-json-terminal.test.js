import { describe, expect, it, vi } from "vitest";
import { convertResponsesStreamToJson } from "../../open-sse/transformer/streamToJsonConverter.js";
import { evaluateChatJson } from "../../open-sse/utils/upstreamOutcome.js";

const output = [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Final answer" }] }];

/** Encode one Responses SSE event. */
function event(type, body) {
  return new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify(body)}\n\n`);
}

/** Build an offline stream from complete event frames. */
function streamOf(...frames) {
  return new ReadableStream({ start(controller) {
    for (const frame of frames) controller.enqueue(frame);
    controller.close();
  } });
}

const completed = (type = "response.completed") => event(type, {
  response: { id: "resp_final", created_at: 123, status: "completed", output,
    usage: { input_tokens: 2, output_tokens: 3, total_tokens: 5 } },
});

describe("Responses SSE to JSON terminal handling", () => {
  it.each(["response.completed", "response.done"])("uses authoritative %s output and metadata", async (type) => {
    const result = await convertResponsesStreamToJson(streamOf(
      event("response.output_item.done", { output_index: 0, item: { type: "message", content: [] } }), completed(type),
    ));
    expect(result).toMatchObject({ id: "resp_final", created_at: 123, status: "completed", output,
      usage: { input_tokens: 2, output_tokens: 3, total_tokens: 5 } });
  });
  it("finishes a completed response without waiting for EOF", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ start(controller) { controller.enqueue(completed()); }, cancel });
    const result = await convertResponsesStreamToJson(stream);
    expect(result.output).toEqual(output);
    expect(cancel).toHaveBeenCalledOnce();
  }, 500);
  it("ignores socket reset after a valid completion", async () => {
    let reads = 0;
    const stream = new ReadableStream({ pull(controller) {
      if (reads++ === 0) controller.enqueue(completed());
      else controller.error(new Error("socket reset after completion"));
    } }, { highWaterMark: 0 });
    expect((await convertResponsesStreamToJson(stream)).output).toEqual(output);
  });
  it("keeps failure sticky even if a completion follows", async () => {
    const result = await convertResponsesStreamToJson(streamOf(
      event("response.failed", { response: { error: { message: "upstream failed" } } }), completed(),
    ));
    expect(result.status).toBe("failed");
    expect(evaluateChatJson(result)).toMatchObject({ ok: false, message: "upstream failed" });
  });
  it("rejects malformed JSON even if a completion follows", async () => {
    const malformed = new TextEncoder().encode("event: response.created\ndata: {broken\n\n");
    const result = await convertResponsesStreamToJson(streamOf(malformed, completed()));
    expect(evaluateChatJson(result)).toMatchObject({ ok: false, errorKind: "invalid_upstream_json" });
  });
  it.each(["response.incomplete", "response.done"])("does not accept %s with incomplete status", async (type) => {
    const result = await convertResponsesStreamToJson(streamOf(event(type, {
      response: { status: "incomplete", output, incomplete_details: { reason: "max_output_tokens" } },
    })));
    expect(evaluateChatJson(result)).toMatchObject({ ok: false, errorKind: "upstream_incomplete" });
  });
  it("does not accept EOF before a terminal event", async () => {
    const result = await convertResponsesStreamToJson(streamOf(
      event("response.output_item.done", { output_index: 0, item: output[0] }),
    ));
    expect(evaluateChatJson(result)).toMatchObject({ ok: false, errorKind: "upstream_incomplete" });
  });
  it("reports cancellation failure without discarding completion", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const stream = new ReadableStream({
      start(controller) { controller.enqueue(completed()); },
      cancel() { return Promise.reject(new Error("cleanup failed")); },
    });
    try {
      expect((await convertResponsesStreamToJson(stream)).output).toEqual(output);
      await vi.waitFor(() => expect(warning).toHaveBeenCalledWith(
        "[Responses SSE] Failed to cancel upstream reader after termination",
      ));
    } finally {
      warning.mockRestore();
    }
  });
  it("propagates abort before completion", async () => {
    const error = new DOMException("request aborted", "AbortError");
    const stream = new ReadableStream({ start(controller) { controller.error(error); } });
    await expect(convertResponsesStreamToJson(stream)).rejects.toBe(error);
  });
  it("keeps output-item events when a completion omits its output", async () => {
    const result = await convertResponsesStreamToJson(streamOf(
      event("response.output_item.done", { output_index: 0, item: output[0] }),
      event("response.completed", { response: { status: "completed" } }),
    ));
    expect(result.output).toEqual(output);
  });
});
