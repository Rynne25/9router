import { RAW_CAP, HEADROOM_TOOL_OUTPUT_MAX_DEPTH } from "./constants.js";
import { stripAntigravityToolEnvelope } from "./stripEnvelope.js";
import { collectToolResultTextRefs } from "./toon.js";

const DEFAULT_MIN_CHARS = 200;
const DEFAULT_MIN_SAVINGS_PCT = 8;
const MIN_ABSOLUTE_SAVED_CHARS = 60;
const MAX_PRUNE_DEPTH = 10;

function pruneEmptyJsonFields(value, depth = 0) {
  if (depth > MAX_PRUNE_DEPTH) return value;
  if (value === null || value === undefined || value === "") return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => {
      const cleaned = pruneEmptyJsonFields(item, depth + 1);
      return cleaned === undefined ? null : cleaned;
    });
  }
  if (typeof value === "object") {
    const out = {};
    let hasKeys = false;
    for (const [k, v] of Object.entries(value)) {
      const cleaned = pruneEmptyJsonFields(v, depth + 1);
      if (cleaned !== undefined) {
        out[k] = cleaned;
        hasKeys = true;
      }
    }
    return hasKeys ? out : undefined;
  }
  return value;
}

/**
 * Losslessly minify pretty-printed JSON and prune null/empty-string fields
 * inside a tool-result string when savings meet minChars/minSavingsPct thresholds.
 */
export function tryPruneJsonText(
  text,
  { minChars = DEFAULT_MIN_CHARS, minSavingsPct = DEFAULT_MIN_SAVINGS_PCT } = {}
) {
  if (typeof text !== "string") return text;
  const beforeLen = text.length;
  if (beforeLen < minChars || beforeLen > RAW_CAP) return text;

  try {
    const { prefix, body, stripped } = stripAntigravityToolEnvelope(text);
    const trimmed = body.trim();
    const looksLikeObject = trimmed.startsWith("{") && trimmed.endsWith("}");
    const looksLikeArray = trimmed.startsWith("[") && trimmed.endsWith("]");
    if (!looksLikeObject && !looksLikeArray) return text;
    if (trimmed.startsWith("[TOON]\n") || trimmed.startsWith("[JSON-SAMPLE")) return text;

    const parsed = JSON.parse(trimmed);
    const pruned = pruneEmptyJsonFields(parsed);
    if (pruned === undefined) return text;

    const minified = JSON.stringify(pruned);
    const out = stripped ? `${prefix}${minified}` : minified;
    const saved = beforeLen - out.length;
    if (saved < MIN_ABSOLUTE_SAVED_CHARS) return text;
    if ((saved / beforeLen) * 100 < minSavingsPct) return text;
    return out;
  } catch {
    return text;
  }
}

function pruneGeminiResponseObjects(body, stats, { minSavingsPct = DEFAULT_MIN_SAVINGS_PCT } = {}) {
  const contents = Array.isArray(body?.request?.contents)
    ? body.request.contents
    : Array.isArray(body?.contents)
      ? body.contents
      : null;
  if (!contents) return;

  for (const content of contents) {
    if (!Array.isArray(content?.parts)) continue;
    for (const part of content.parts) {
      const fr = part?.functionResponse;
      if (!fr || !fr.response || typeof fr.response !== "object") continue;
      if (fr.error !== undefined || fr.response.error !== undefined || fr.response.is_error === true || fr.response.status === "error") {
        continue;
      }

      const beforeRaw = JSON.stringify(fr.response);
      const beforeLen = beforeRaw.length;
      stats.bytesBefore += beforeLen;

      if (beforeLen < DEFAULT_MIN_CHARS || beforeLen > RAW_CAP) {
        stats.bytesAfter += beforeLen;
        continue;
      }

      const pruned = pruneEmptyJsonFields(fr.response, 0);
      if (!pruned || typeof pruned !== "object") {
        stats.bytesAfter += beforeLen;
        continue;
      }

      // Also minify any JSON-stringified nested leaves bounded by depth
      const minifyNestedStrings = (obj, depth = 0) => {
        if (!obj || typeof obj !== "object" || depth > HEADROOM_TOOL_OUTPUT_MAX_DEPTH) return;
        for (const key of Object.keys(obj)) {
          const val = obj[key];
          if (typeof val === "string") {
            const next = tryPruneJsonText(val, { minChars: DEFAULT_MIN_CHARS, minSavingsPct });
            if (next !== val) obj[key] = next;
          } else if (typeof val === "object") {
            minifyNestedStrings(val, depth + 1);
          }
        }
      };
      minifyNestedStrings(pruned);

      const afterRaw = JSON.stringify(pruned);
      const afterLen = afterRaw.length;
      const saved = beforeLen - afterLen;
      if (saved >= MIN_ABSOLUTE_SAVED_CHARS && (saved / beforeLen) * 100 >= minSavingsPct) {
        fr.response = pruned;
        stats.hits += 1;
        stats.bytesAfter += afterLen;
        stats.saved += saved;
      } else {
        stats.bytesAfter += beforeLen;
      }
    }
  }
}

/**
 * Minify pretty-printed JSON and prune null/empty boilerplate keys across all
 * non-error tool results (Claude, OpenAI Chat/Responses, Gemini/Antigravity, Kiro).
 */
export function pruneJsonInMessages(
  body,
  { enabled = true, minChars = DEFAULT_MIN_CHARS, minSavingsPct = DEFAULT_MIN_SAVINGS_PCT } = {}
) {
  if (!enabled || !body || typeof body !== "object") return null;

  const stats = { hits: 0, bytesBefore: 0, bytesAfter: 0, saved: 0 };
  try {
    pruneGeminiResponseObjects(body, stats, { minSavingsPct });

    const refs = collectToolResultTextRefs(body);
    for (let i = 0; i < refs.length; i++) {
      const { container, key, shape } = refs[i];
      if (shape === "gemini-tool-result") continue; // already handled cleanly in pruneGeminiResponseObjects
      const text = container[key];
      if (typeof text !== "string") continue;

      const beforeLen = text.length;
      stats.bytesBefore += beforeLen;
      const out = tryPruneJsonText(text, { minChars, minSavingsPct });
      if (out !== text) {
        container[key] = out;
        stats.hits += 1;
        stats.bytesAfter += out.length;
        stats.saved += beforeLen - out.length;
      } else {
        stats.bytesAfter += beforeLen;
      }
    }
  } catch (e) {
    console.warn("[JSON_PRUNE] pruneJsonInMessages error:", e?.message || e);
    return null;
  }
  return stats;
}

export function formatJsonPruneLog(stats) {
  if (!stats || !stats.hits) return null;
  const pct = stats.bytesBefore > 0 ? ((stats.saved / stats.bytesBefore) * 100).toFixed(1) : "0";
  return `[JSON_PRUNE] saved ${stats.saved}B / ${stats.bytesBefore}B (${pct}%) hits=${stats.hits}`;
}
