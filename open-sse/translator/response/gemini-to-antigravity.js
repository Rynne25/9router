import { register } from "../index.js";
import { FORMATS } from "../formats.js";

/**
 * Direct Gemini → Antigravity SSE response wrapper.
 * Wraps Gemini GenerateContentResponse chunks in Antigravity's `{ response }` envelope
 * so thought, thoughtSignature, functionCall, inlineData, groundingMetadata, and usageMetadata
 * pass back to the Antigravity IDE completely losslessly.
 */
export function geminiToAntigravityResponse(chunk) {
  if (!chunk || typeof chunk !== "object") return null;
  if (chunk.response && typeof chunk.response === "object") {
    return chunk;
  }
  return { response: chunk };
}

register(FORMATS.GEMINI, FORMATS.ANTIGRAVITY, null, geminiToAntigravityResponse);
