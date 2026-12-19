import { createHash } from "node:crypto";
import { collectToolResultTextRefs } from "./toon.js";
import { stripAntigravityToolEnvelope } from "./stripEnvelope.js";

export const DEFAULT_EPOCH_THRESHOLD_TOKENS = 120_000;
export const DEFAULT_MEDIA_INLINE_LIMIT_BYTES = 5_500_000;
export const DEFAULT_MEDIA_TARGET_BYTES = 4_000_000;
const DEFAULT_KEEP_THOUGHT_TURNS = 2;
const DEFAULT_KEEP_RECENT_TOOL_TURNS = 4;
const DEFAULT_KEEP_RECENT_MEDIA_TURNS = 2;
const MIN_FOLD_TOOL_CHARS = 2000;
const MIN_FOLD_NET_SAVINGS = 400;
const FOLD_HEAD_LINES = 14;
const FOLD_TAIL_LINES = 8;
const FOLD_LINE_CHAR_CAP = 280;

const COMPACTED_PREFIXES = [
  "[9router-dedup:",
  "[9router-file-dedup:",
  "[9router-epoch-compact:",
  "[TOON]\n",
];

function isAlreadyCompacted(text) {
  if (typeof text !== "string") return false;
  const trimmed = text.trimStart();
  return COMPACTED_PREFIXES.some((p) => trimmed.startsWith(p));
}

export function estimateBodyTokens(body) {
  if (!body || typeof body !== "object") return 0;
  try {
    const len = JSON.stringify(body)?.length || 0;
    return Math.round(len / 4);
  } catch {
    return 0;
  }
}

function getConversationArray(body) {
  if (!body || typeof body !== "object") return null;
  if (Array.isArray(body.request?.contents)) return { kind: "gemini", items: body.request.contents };
  if (Array.isArray(body.contents)) return { kind: "gemini", items: body.contents };
  if (Array.isArray(body.messages)) return { kind: "messages", items: body.messages };
  if (Array.isArray(body.input)) return { kind: "responses", items: body.input };
  return null;
}

/**
 * Remove old model `thought` text while preserving the most recent turns and
 * keeping EVERY `thoughtSignature` intact for functionCall continuity.
 */
function pruneOldThoughtBlocks(body, conv, keepThoughtTurns) {
  const stats = { prunedParts: 0, bytesSaved: 0 };
  const cutoffIdx = Math.max(0, conv.items.length - keepThoughtTurns);

  if (conv.kind === "gemini") {
    for (let i = 0; i < cutoffIdx; i++) {
      const turn = conv.items[i];
      if (!Array.isArray(turn?.parts)) continue;
      const kept = [];
      let changed = false;
      for (const part of turn.parts) {
        // Keep functionCall (even if it carries thoughtSignature) and non-thought parts
        if (part && part.thought === true && !part.functionCall) {
          const partLen = JSON.stringify(part).length;
          stats.prunedParts += 1;
          stats.bytesSaved += partLen;
          changed = true;
          continue;
        }
        kept.push(part);
      }
      if (changed) {
        turn.parts = kept.length > 0 ? kept : [{ text: "" }];
      }
    }
    return stats;
  }

  if (conv.kind === "messages") {
    const thinkingEnabled = body?.thinking?.type === "enabled";
    for (let i = 0; i < cutoffIdx; i++) {
      const msg = conv.items[i];
      if (!msg || msg.role !== "assistant") continue;

      if (typeof msg.reasoning_content === "string" && (msg.content || msg.tool_calls?.length)) {
        stats.prunedParts += 1;
        stats.bytesSaved += msg.reasoning_content.length;
        delete msg.reasoning_content;
      }
      if (typeof msg.reasoning === "string" && (msg.content || msg.tool_calls?.length)) {
        stats.prunedParts += 1;
        stats.bytesSaved += msg.reasoning.length;
        delete msg.reasoning;
      }

      if (Array.isArray(msg.content)) {
        const hasToolUse = msg.content.some((b) => b?.type === "tool_use");
        // Anthropic rejects tool_use turns missing leading thinking blocks when thinking is enabled
        if (thinkingEnabled && hasToolUse) continue;
        const kept = [];
        let changed = false;
        for (const block of msg.content) {
          if (block && (block.type === "thinking" || block.type === "redacted_thinking") && typeof block.thinking === "string") {
            stats.prunedParts += 1;
            stats.bytesSaved += block.thinking.length;
            changed = true;
            continue;
          }
          kept.push(block);
        }
        if (changed && kept.length > 0) {
          msg.content = kept;
        }
      }
    }
    return stats;
  }

  if (conv.kind === "responses") {
    for (let i = 0; i < cutoffIdx; i++) {
      const item = conv.items[i];
      if (!item || item.type !== "reasoning") continue;
      if (Array.isArray(item.summary) && item.summary.length > 0) {
        const len = JSON.stringify(item.summary).length;
        if (len > 40) {
          stats.prunedParts += 1;
          stats.bytesSaved += len;
          item.summary = [];
        }
      }
    }
  }

  return stats;
}

function clampLine(line) {
  if (line.length <= FOLD_LINE_CHAR_CAP) return line;
  return `${line.slice(0, FOLD_LINE_CHAR_CAP)}…`;
}

/**
 * Deterministic & idempotent head+tail digest for bulky old tool outputs.
 * Repeating compaction on subsequent turns yields 0 mutation on already-folded items,
 * allowing prompt cache prefixes to re-anchor cleanly.
 */
function foldStaleToolText(text) {
  if (typeof text !== "string" || text.length < MIN_FOLD_TOOL_CHARS) return null;
  if (isAlreadyCompacted(text)) return null;

  const { prefix, body, stripped } = stripAntigravityToolEnvelope(text);
  const normalized = body.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const totalLines = lines.length;
  const estTokens = Math.max(1, Math.round(text.length / 4));
  const shortHash = createHash("sha256").update(normalized, "utf8").digest("hex").slice(0, 8);

  let snippet;
  if (totalLines > FOLD_HEAD_LINES + FOLD_TAIL_LINES + 4) {
    const head = lines.slice(0, FOLD_HEAD_LINES).map(clampLine).join("\n");
    const tail = lines.slice(-FOLD_TAIL_LINES).map(clampLine).join("\n");
    const omitted = totalLines - FOLD_HEAD_LINES - FOLD_TAIL_LINES;
    snippet = `${head}\n... [${omitted} lines folded] ...\n${tail}`;
  } else {
    // Single-line / few-line giant blob (e.g. minified script or bundle)
    snippet = `${normalized.slice(0, 900)}\n... [${normalized.length - 1300} chars folded] ...\n${normalized.slice(-400)}`;
  }

  const savedCharsRaw = text.length - snippet.length - 90;
  if (savedCharsRaw < MIN_FOLD_NET_SAVINGS) return null;
  const savedTokensEst = Math.max(1, Math.round(savedCharsRaw / 4));
  const header = `[9router-epoch-compact: tool output folded (${totalLines} lines, sha256:${shortHash}, ~${savedTokensEst} tokens saved, orig ~${estTokens} tok)]`;
  const folded = `${stripped ? prefix : ""}${header}\n${snippet}`;

  if (text.length - folded.length < MIN_FOLD_NET_SAVINGS) return null;
  return folded;
}

function buildContainerToTurnIndex(conv) {
  const map = new Map();
  if (!conv) return map;
  conv.items.forEach((turn, idx) => {
    const visit = (node, depth = 0) => {
      if (!node || typeof node !== "object" || depth > 8) return;
      map.set(node, idx);
      if (Array.isArray(node)) {
        for (const el of node) visit(el, depth + 1);
      } else {
        for (const k of Object.keys(node)) visit(node[k], depth + 1);
      }
    };
    visit(turn);
  });
  return map;
}

function formatCompactMediaSize(rawBytes) {
  if (rawBytes >= 1024 * 1024) return `${(rawBytes / (1024 * 1024)).toFixed(2)} MiB`;
  if (rawBytes >= 1024) return `${Math.round(rawBytes / 1024)} KiB`;
  return `${rawBytes} B`;
}

function estimateBase64DecodedBytes(b64) {
  if (typeof b64 !== "string" || !b64.length) return 0;
  let pad = 0;
  if (b64.endsWith("==")) pad = 2;
  else if (b64.endsWith("=")) pad = 1;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

function collectMediaPartRefs(conv) {
  const refs = [];
  const pushRef = (turnIdx, container, key, mime, b64Data, replaceFn) => {
    if (typeof b64Data !== "string" || !b64Data.length) return;
    refs.push({
      turnIdx,
      container,
      key,
      mime: mime || "application/octet-stream",
      rawBytes: estimateBase64DecodedBytes(b64Data),
      b64Len: b64Data.length,
      replaceFn,
    });
  };

  conv.items.forEach((turn, turnIdx) => {
    if (!turn || typeof turn !== "object") return;
    if (conv.kind === "gemini" && Array.isArray(turn.parts)) {
      turn.parts.forEach((part, idx) => {
        const inline = part?.inlineData || part?.inline_data;
        if (!inline || typeof inline.data !== "string") return;
        const mime = inline.mimeType || inline.mime_type || "application/octet-stream";
        pushRef(turnIdx, turn.parts, idx, mime, inline.data, (placeholder) => {
          turn.parts[idx] = { text: placeholder };
        });
      });
      return;
    }

    if (conv.kind === "messages" && Array.isArray(turn.content)) {
      turn.content.forEach((block, idx) => {
        if (!block || typeof block !== "object") return;
        if (block.type === "input_audio" && typeof block.input_audio?.data === "string") {
          const mime = `audio/${block.input_audio.format || "wav"}`;
          pushRef(turnIdx, turn.content, idx, mime, block.input_audio.data, (placeholder) => {
            turn.content[idx] = { type: "text", text: placeholder };
          });
        } else if (block.type === "image_url" && typeof block.image_url?.url === "string" && block.image_url.url.startsWith("data:")) {
          const comma = block.image_url.url.indexOf(",");
          if (comma > 0) {
            const meta = block.image_url.url.slice(5, comma);
            const mime = meta.split(";")[0] || "image/png";
            const b64 = block.image_url.url.slice(comma + 1);
            pushRef(turnIdx, turn.content, idx, mime, b64, (placeholder) => {
              turn.content[idx] = { type: "text", text: placeholder };
            });
          }
        } else if ((block.type === "image" || block.type === "document") && block.source?.type === "base64" && typeof block.source?.data === "string") {
          const mime = block.source.media_type || (block.type === "image" ? "image/png" : "application/octet-stream");
          pushRef(turnIdx, turn.content, idx, mime, block.source.data, (placeholder) => {
            turn.content[idx] = { type: "text", text: placeholder };
          });
        }
      });
      return;
    }

    if (conv.kind === "responses") {
      if (turn.type === "input_audio" && typeof turn.data === "string") {
        const mime = `audio/${turn.format || "wav"}`;
        pushRef(turnIdx, conv.items, turnIdx, mime, turn.data, (placeholder) => {
          conv.items[turnIdx] = { type: "input_text", text: placeholder };
        });
      } else if (Array.isArray(turn.content)) {
        turn.content.forEach((block, idx) => {
          if (!block || typeof block !== "object") return;
          if (block.type === "input_image" && typeof block.image_url === "string" && block.image_url.startsWith("data:")) {
            const comma = block.image_url.indexOf(",");
            if (comma > 0) {
              const mime = block.image_url.slice(5, comma).split(";")[0] || "image/png";
              const b64 = block.image_url.slice(comma + 1);
              pushRef(turnIdx, turn.content, idx, mime, b64, (placeholder) => {
                turn.content[idx] = { type: "input_text", text: placeholder };
              });
            }
          } else if (block.type === "input_audio" && typeof block.input_audio?.data === "string") {
            const mime = `audio/${block.input_audio.format || "wav"}`;
            pushRef(turnIdx, turn.content, idx, mime, block.input_audio.data, (placeholder) => {
              turn.content[idx] = { type: "input_text", text: placeholder };
            });
          }
        });
      }
    }
  });

  return refs;
}

/**
 * Prune inline media attachments (audio/images/files) from older turns when total
 * decoded inline payload approaches gateway limits (e.g., 8 MiB on AIStudio2API).
 * Leaves payloads below `mediaInlineLimitBytes` untouched to preserve prompt cache.
 */
export function pruneOldInlineMedia(
  body,
  {
    enabled = true,
    mediaInlineLimitBytes = DEFAULT_MEDIA_INLINE_LIMIT_BYTES,
    mediaTargetBytes = DEFAULT_MEDIA_TARGET_BYTES,
    keepRecentMediaTurns = DEFAULT_KEEP_RECENT_MEDIA_TURNS,
    forceMediaCompact = false,
  } = {}
) {
  const empty = { prunedMedia: 0, bytesSaved: 0, rawBytesBefore: 0, rawBytesAfter: 0 };
  if (!enabled || !body || typeof body !== "object") return empty;
  const conv = getConversationArray(body);
  if (!conv || conv.items.length === 0) return empty;

  const refs = collectMediaPartRefs(conv);
  if (refs.length === 0) return empty;

  let totalRawBytes = refs.reduce((sum, r) => sum + r.rawBytes, 0);
  const rawBytesBefore = totalRawBytes;
  if (!forceMediaCompact && totalRawBytes <= mediaInlineLimitBytes) {
    return { ...empty, rawBytesBefore, rawBytesAfter: rawBytesBefore };
  }

  const targetBytes = forceMediaCompact ? Math.min(mediaTargetBytes, mediaInlineLimitBytes) : mediaTargetBytes;
  const cutoffIdx = Math.max(0, conv.items.length - Math.max(1, keepRecentMediaTurns));
  let prunedMedia = 0;
  let bytesSaved = 0;

  // Pass 1: prune oldest media strictly before recent-turn window until <= targetBytes
  // (or prune all pre-window media when forceMediaCompact is true, e.g., during /compact).
  for (const ref of refs) {
    if (!forceMediaCompact && totalRawBytes <= targetBytes) break;
    if (ref.turnIdx >= cutoffIdx) continue;
    const placeholder = `[9router-media-compact: ${ref.mime} (${formatCompactMediaSize(ref.rawBytes)}) pruned from earlier turn]`;
    ref.replaceFn(placeholder);
    totalRawBytes -= ref.rawBytes;
    prunedMedia += 1;
    bytesSaved += Math.max(0, ref.b64Len - placeholder.length);
  }

  // Pass 2: if still above hard inline limit (e.g. giant single/recent turns), prune oldest
  // remaining turns up to the final turn so the request does not hit HTTP 413/400.
  const hardCeiling = mediaInlineLimitBytes;
  if (totalRawBytes > hardCeiling) {
    const lastTurnIdx = conv.items.length - 1;
    for (const ref of refs) {
      if (totalRawBytes <= targetBytes) break;
      if (ref.turnIdx < cutoffIdx || ref.turnIdx >= lastTurnIdx) continue;
      const placeholder = `[9router-media-compact: ${ref.mime} (${formatCompactMediaSize(ref.rawBytes)}) pruned from earlier turn]`;
      ref.replaceFn(placeholder);
      totalRawBytes -= ref.rawBytes;
      prunedMedia += 1;
      bytesSaved += Math.max(0, ref.b64Len - placeholder.length);
    }
  }

  return {
    prunedMedia,
    bytesSaved,
    rawBytesBefore,
    rawBytesAfter: Math.max(0, totalRawBytes),
  };
}

/**
 * Hybrid Smart context compaction:
 * - Below `epochThresholdTokens` (120K default): zero mutation to cached history prefix.
 * - Above `epochThresholdTokens` (or forceEpoch): prunes old `thought` text safely and
 *   idempotently folds bulky tool outputs strictly older than `keepRecentTurns` turns.
 * - Above `mediaInlineLimitBytes` (5.5 MiB decoded default): prunes old inline media
 *   attachments so multi-turn voice/screenshot sessions stay below upstream 8 MiB caps.
 */
export function compactHybridContext(
  body,
  {
    enabled = true,
    strategy = "hybrid",
    epochThresholdTokens = DEFAULT_EPOCH_THRESHOLD_TOKENS,
    keepRecentTurns = DEFAULT_KEEP_RECENT_TOOL_TURNS,
    keepThoughtTurns = DEFAULT_KEEP_THOUGHT_TURNS,
    thoughtPruneEnabled = true,
    staleFoldEnabled = true,
    forceEpoch = false,
    mediaCompactEnabled = true,
    mediaInlineLimitBytes = DEFAULT_MEDIA_INLINE_LIMIT_BYTES,
    mediaTargetBytes = DEFAULT_MEDIA_TARGET_BYTES,
    keepRecentMediaTurns = DEFAULT_KEEP_RECENT_MEDIA_TURNS,
    forceMediaCompact = false,
  } = {}
) {
  const emptyResult = {
    triggered: false,
    skippedReason: null,
    estTokensBefore: 0,
    thoughtPruned: 0,
    foldedTurns: 0,
    prunedMedia: 0,
    bytesSaved: 0,
    tokensSaved: 0,
  };
  if (!enabled || !body || typeof body !== "object") {
    return { ...emptyResult, skippedReason: "disabled" };
  }
  if (strategy === "cache-only" && !forceEpoch && !forceMediaCompact) {
    return { ...emptyResult, skippedReason: "cache-only-mode" };
  }

  const conv = getConversationArray(body);
  if (!conv || conv.items.length === 0) {
    return { ...emptyResult, skippedReason: "no-conversation" };
  }

  try {
    const estTokensBefore = estimateBodyTokens(body);
    let bytesSaved = 0;
    let thoughtPruned = 0;
    let foldedTurns = 0;
    let prunedMedia = 0;

    if (mediaCompactEnabled) {
      const mediaStats = pruneOldInlineMedia(body, {
        enabled: true,
        mediaInlineLimitBytes,
        mediaTargetBytes,
        keepRecentMediaTurns,
        forceMediaCompact,
      });
      prunedMedia = mediaStats.prunedMedia;
      bytesSaved += mediaStats.bytesSaved;
    }

    const shouldCompact = forceEpoch || strategy === "aggressive" || estTokensBefore >= epochThresholdTokens;
    if (!shouldCompact && prunedMedia === 0) {
      return {
        ...emptyResult,
        estTokensBefore,
        skippedReason: "below-epoch-threshold",
      };
    }

    if (shouldCompact && thoughtPruneEnabled) {
      const thStats = pruneOldThoughtBlocks(body, conv, keepThoughtTurns);
      thoughtPruned = thStats.prunedParts;
      bytesSaved += thStats.bytesSaved;
    }

    if (shouldCompact && staleFoldEnabled && conv.items.length > keepRecentTurns) {
      const rawWindowStart = Math.max(0, conv.items.length - keepRecentTurns);
      // Quantize cutoff to fixed 10-turn epoch boundaries on normal sessions so the
      // cached prompt prefix stays frozen across turns instead of sliding every turn.
      const EPOCH_STRIDE_TURNS = 10;
      const activeWindowStart =
        forceEpoch || strategy === "aggressive" || rawWindowStart < EPOCH_STRIDE_TURNS
          ? rawWindowStart
          : Math.floor(rawWindowStart / EPOCH_STRIDE_TURNS) * EPOCH_STRIDE_TURNS;
      const containerTurnMap = buildContainerToTurnIndex(conv);
      const refs = collectToolResultTextRefs(body);

      for (const ref of refs) {
        const turnIdx = containerTurnMap.get(ref.container);
        if (typeof turnIdx !== "number" || turnIdx >= activeWindowStart) continue;
        const original = ref.container[ref.key];
        const folded = foldStaleToolText(original);
        if (folded && folded.length < original.length) {
          bytesSaved += original.length - folded.length;
          ref.container[ref.key] = folded;
          foldedTurns += 1;
        }
      }
    }

    const triggered = thoughtPruned > 0 || foldedTurns > 0 || prunedMedia > 0;
    return {
      triggered,
      skippedReason: triggered ? null : "no-eligible-history",
      estTokensBefore,
      thoughtPruned,
      foldedTurns,
      prunedMedia,
      bytesSaved,
      tokensSaved: Math.round(bytesSaved / 4),
    };
  } catch (e) {
    console.warn("[COMPACTOR] compactHybridContext error:", e?.message || e);
    return { ...emptyResult, skippedReason: "error" };
  }
}

export function formatCompactContextLog(stats) {
  if (!stats || !stats.triggered) return null;
  const parts = [];
  if (stats.thoughtPruned > 0) parts.push(`thoughts=${stats.thoughtPruned}`);
  if (stats.foldedTurns > 0) parts.push(`folded=${stats.foldedTurns}`);
  if (stats.prunedMedia > 0) parts.push(`media=${stats.prunedMedia}`);
  return `[COMPACT] saved ~${stats.tokensSaved}tok (${stats.bytesSaved}B) [${parts.join(", ")}]`;
}
