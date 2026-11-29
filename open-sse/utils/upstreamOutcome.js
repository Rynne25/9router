// Evaluates upstream responses (even when returned with HTTP 200) to detect error envelopes,
// empty completions, or truncated streams so 9Router can route them as errors instead of marking success.
import { createErrorResult } from "./error.js";

export const OUTCOME_ERROR = Object.freeze({
  PAYLOAD_ERROR: "upstream_payload_error",
  EMPTY: "empty_upstream_response",
  INCOMPLETE: "upstream_incomplete",
  INVALID: "invalid_upstream_json",
  INVALID_CONTENT_TYPE: "invalid_upstream_content_type",
  RESET: "upstream_reset",
  STALL: "upstream_stall",
  ABORTED: "aborted",
});

/**
 * createErrorResult plus a machine-readable `errorKind` (see OUTCOME_ERROR).
 */
export function outcomeErrorResult(statusCode, message, errorKind) {
  return { ...createErrorResult(statusCode, message), errorKind };
}

function asMessage(value, fallback = "Upstream returned an error payload") {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (!value || typeof value !== "object") return fallback;
  const nested = value.message || value.detail;
  if (typeof nested === "string" && nested.trim()) return nested.trim();
  if (nested && typeof nested === "object") return asMessage(nested, fallback);
  return value.code || value.type || fallback;
}

/**
 * Extract error message, errorKind, and upstream status from an error payload.
 * Returns null if the payload is not an error envelope.
 */
export function extractPayloadError(payload) {
  if (!payload || typeof payload !== "object") return null;

  if (payload.error) {
    const rawStatus = Number(payload.error.code ?? payload.error.status);
    const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : null;
    return {
      message: asMessage(payload.error),
      errorKind: payload.errorKind || payload.error.errorKind || OUTCOME_ERROR.PAYLOAD_ERROR,
      status,
    };
  }

  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const rawStatus = Number(payload.errors[0]?.code ?? payload.errors[0]?.status);
    const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : null;
    return {
      message: asMessage(payload.errors[0]),
      errorKind: OUTCOME_ERROR.PAYLOAD_ERROR,
      status,
    };
  }

  if (payload.response && typeof payload.response === "object" && payload.response.error) {
    const rawStatus = Number(payload.response.error.code ?? payload.response.error.status);
    const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : null;
    return {
      message: asMessage(payload.response.error),
      errorKind: OUTCOME_ERROR.PAYLOAD_ERROR,
      status,
    };
  }

  return null;
}

/**
 * Inspect a non-streaming chat body to ensure it is not an error envelope or an empty/failed response.
 */
export function evaluateChatJson(payload) {
  const err = extractPayloadError(payload);
  if (err) return { ok: false, ...err };

  if (!payload || typeof payload !== "object") {
    return { ok: false, errorKind: OUTCOME_ERROR.EMPTY, message: "Upstream returned an empty response" };
  }

  if (payload.status === "failed" || payload.response?.status === "failed") {
    const msg = asMessage(payload.error || payload.response?.error, "Upstream response marked as failed");
    return { ok: false, errorKind: OUTCOME_ERROR.PAYLOAD_ERROR, message: msg };
  }

  if (Array.isArray(payload.choices) && payload.choices.length === 0) {
    return { ok: false, errorKind: OUTCOME_ERROR.EMPTY, message: "Chat response returned empty choices" };
  }

  if (Array.isArray(payload.candidates) && payload.candidates.length === 0 && !payload.promptFeedback) {
    return { ok: false, errorKind: OUTCOME_ERROR.EMPTY, message: "Gemini response returned empty candidates" };
  }

  if (Array.isArray(payload.response?.candidates) && payload.response.candidates.length === 0 && !payload.response?.promptFeedback) {
    return { ok: false, errorKind: OUTCOME_ERROR.EMPTY, message: "Gemini response returned empty candidates" };
  }

  return { ok: true };
}
