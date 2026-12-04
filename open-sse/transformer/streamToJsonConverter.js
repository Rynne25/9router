/**
 * Stream-to-JSON Converter
 * Converts Responses API SSE stream to single JSON response
 * Used when client requests non-streaming but provider forces streaming (e.g., Codex)
 */

import { OUTCOME_ERROR } from "../utils/upstreamOutcome.js";

/**
 * Process a single SSE message and update state accordingly.
 */
function processSSEMessage(msg, state) {
  if (!msg.trim()) return;
  if (state.status === "failed") return;

  const eventMatch = msg.match(/^event:\s*(.+)$/m);
  const dataMatch = msg.match(/^data:\s*(.+)$/m);
  if (!eventMatch || !dataMatch) return;

  const eventType = eventMatch[1].trim();
  const dataStr = dataMatch[1].trim();
  if (dataStr === "[DONE]") return;

  let parsed;
  try { parsed = JSON.parse(dataStr); }
  catch {
    state.status = "failed";
    state.error = { message: "Upstream SSE contained malformed JSON", errorKind: OUTCOME_ERROR.INVALID };
    return;
  }

  if (eventType === "response.created") {
    state.responseId = parsed.response?.id || state.responseId;
    state.created = parsed.response?.created_at || state.created;
  } else if (eventType === "response.output_item.done") {
    state.items.set(parsed.output_index ?? 0, parsed.item);
  } else if (eventType === "response.incomplete" || parsed.response?.status === "incomplete") {
    state.status = "failed";
    state.error = { message: "Upstream response was incomplete", errorKind: OUTCOME_ERROR.INCOMPLETE };
  } else if (eventType === "response.failed" || parsed.response?.status === "failed" || parsed.response?.error) {
    state.status = "failed";
    state.error = parsed.response?.error || parsed.error || { message: "Upstream response failed" };
  } else if (eventType === "response.completed" || eventType === "response.done") {
    state.status = "completed";
    state.responseId = parsed.response?.id || state.responseId;
    state.created = parsed.response?.created_at || state.created;
    if (Array.isArray(parsed.response?.output)) state.output = parsed.response.output;
    if (parsed.response?.usage) {
      state.usage.input_tokens = parsed.response.usage.input_tokens || 0;
      state.usage.output_tokens = parsed.response.usage.output_tokens || 0;
      state.usage.total_tokens = parsed.response.usage.total_tokens || 0;
    }
  } else if (eventType === "error") {
    state.status = "failed";
    state.error = parsed.error || parsed.response?.error || { message: parsed.message || "Upstream stream emitted an error" };
  }
}

const EMPTY_RESPONSE = { input_tokens: 0, output_tokens: 0, total_tokens: 0 };

/**
 * Convert Responses API SSE stream to single JSON response
 * @param {ReadableStream} stream - SSE stream from provider
 * @returns {Promise<Object>} Final JSON response in Responses API format
 */
export async function convertResponsesStreamToJson(stream) {
  if (!stream || typeof stream.getReader !== "function") {
    return { id: `resp_${Date.now()}`, object: "response", created_at: Math.floor(Date.now() / 1000), status: "failed", error: { message: "Missing stream" }, output: [], usage: { ...EMPTY_RESPONSE } };
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const state = {
    responseId: "",
    created: Math.floor(Date.now() / 1000),
    status: "in_progress",
    error: null,
    usage: { ...EMPTY_RESPONSE },
    output: null,
    items: new Map()
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split("\n\n");
      buffer = messages.pop() || "";

      for (const msg of messages) {
        processSSEMessage(msg, state);
        if (state.status !== "in_progress") break;
      }
      if (state.status !== "in_progress") break;
    }

    // Flush remaining buffer (last event may not end with \n\n)
    if (state.status === "in_progress" && buffer.trim()) {
      processSSEMessage(buffer, state);
    }
    if (state.status === "in_progress") {
      state.status = "failed";
      state.error = { message: "Upstream stream ended before a terminal response", errorKind: OUTCOME_ERROR.INCOMPLETE };
    }
  } finally {
    // Terminal SSE is authoritative; cleanup must not wait for an upstream EOF.
    if (state.status !== "in_progress") {
      void reader.cancel().catch(() => {
        console.warn("[Responses SSE] Failed to cancel upstream reader after termination");
      });
    }
    reader.releaseLock();
  }

  // Build output array from accumulated items (ordered by index)
  const output = [];
  const maxIndex = state.items.size > 0 ? Math.max(...state.items.keys()) : -1;
  for (let i = 0; i <= maxIndex; i++) {
    output.push(state.items.get(i) || { type: "message", content: [], role: "assistant" });
  }

  return {
    id: state.responseId || `resp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    object: "response",
    created_at: state.created,
    status: state.status || "completed",
    error: state.error,
    output: state.output || output,
    usage: state.usage
  };
}
