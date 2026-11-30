import { createHash } from "node:crypto";
import { collectToolResultTextRefs } from "./toon.js";
import { stripAntigravityToolEnvelope } from "./stripEnvelope.js";

const DEFAULT_MIN_CHARS = 600;
const MIN_SAVINGS_CHARS = 200;
const SIMHASH_MIN_CHARS = 900;
const SIMHASH_MAX_HAMMING = 3;

const FNV_OFFSET_64 = 0xcbf29ce484222325n;
const FNV_PRIME_64 = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

function hash64(feature) {
  let h = FNV_OFFSET_64;
  for (let i = 0; i < feature.length; i++) {
    h ^= BigInt(feature.charCodeAt(i));
    h = (h * FNV_PRIME_64) & MASK_64;
  }
  // SplitMix64 avalanche finalizer for uniform 64-bit dispersion
  h ^= h >> 30n;
  h = (h * 0xbf58476d1ce4e5b9n) & MASK_64;
  h ^= h >> 27n;
  h = (h * 0x94d049bb133111ebn) & MASK_64;
  h ^= h >> 31n;
  return h;
}

/**
 * Compute a 64-bit SimHash fingerprint over 3-word shingles (or char 5-grams
 * when whitespace tokenization yields too few tokens).
 * @param {string} text
 * @returns {bigint}
 */
export function computeSimHash64(text) {
  const weights = new Int32Array(64);
  const tokens = text.split(/\s+/).filter(Boolean);
  const features = [];

  if (tokens.length >= 6) {
    for (let i = 0; i <= tokens.length - 3; i++) {
      features.push(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
    }
  } else {
    const windowSize = 5;
    const step = text.length > 2000 ? 2 : 1;
    for (let i = 0; i <= Math.max(0, text.length - windowSize); i += step) {
      features.push(text.slice(i, i + windowSize));
    }
  }

  for (let i = 0; i < features.length; i++) {
    const h = hash64(features[i]);
    for (let b = 0; b < 64; b++) {
      if ((h >> BigInt(b)) & 1n) weights[b] += 1;
      else weights[b] -= 1;
    }
  }

  let fp = 0n;
  for (let b = 0; b < 64; b++) {
    if (weights[b] > 0) fp |= 1n << BigInt(b);
  }
  return fp;
}

/**
 * Count differing bits between two 64-bit BigInt fingerprints.
 * @param {bigint} a
 * @param {bigint} b
 * @returns {number}
 */
export function hammingDistance64(a, b) {
  let x = (a ^ b) & MASK_64;
  let dist = 0;
  while (x !== 0n) {
    x &= x - 1n;
    dist++;
  }
  return dist;
}

const FILE_READ_TOOL_RE = /^(?:read_file|view_file|read_slices|view_file_outline|view_code_item|read|cat|file_read|open_file|get_file_contents|read_resource)$/i;

function normalizeFilePathKey(rawPath) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  let norm = trimmed.replace(/\\/g, "/");
  // Normalize Windows drive letter casing (D:/foo -> d:/foo)
  if (/^[A-Za-z]:\//.test(norm)) {
    norm = `${norm[0].toLowerCase()}${norm.slice(1)}`;
  }
  return norm.replace(/\/+$/, "");
}

function extractFileReadInfo(toolName, rawArgs) {
  if (!toolName || !FILE_READ_TOOL_RE.test(String(toolName))) return null;
  let args = rawArgs;
  if (typeof args === "string") {
    try { args = JSON.parse(args); } catch { return null; }
  }
  if (!args || typeof args !== "object") return null;

  const rawPath = args.AbsolutePath || args.path || args.Path || args.file_path || args.filePath || args.target_file || args.TargetFile || args.filename || args.Uri;
  const filePath = normalizeFilePathKey(rawPath);
  if (!filePath) return null;

  const startNum = Number(args.StartLine ?? args.start_line ?? args.startLine ?? args.offset ?? args.view_range?.[0]);
  const endNum = Number(args.EndLine ?? args.end_line ?? args.endLine ?? (Number.isFinite(startNum) && Number.isFinite(Number(args.limit)) ? startNum + Number(args.limit) - 1 : args.view_range?.[1]));
  const hasStart = Number.isFinite(startNum) && startNum > 0;
  const hasEnd = Number.isFinite(endNum) && endNum >= (hasStart ? startNum : 1);

  let rangeKey = "full";
  let rangeLabel = "full";
  if (Array.isArray(args.lineRanges) && args.lineRanges.length > 0) {
    rangeKey = args.lineRanges.join(",");
    rangeLabel = `ranges:${rangeKey}`;
  } else if (hasStart && hasEnd) {
    rangeKey = `L${startNum}-${endNum}`;
    rangeLabel = `L${startNum}-${endNum}`;
  } else if (hasStart) {
    rangeKey = `L${startNum}-end`;
    rangeLabel = `L${startNum}+`;
  }

  return {
    toolName: String(toolName),
    filePath,
    startLine: hasStart ? startNum : 1,
    endLine: hasEnd ? endNum : Number.POSITIVE_INFINITY,
    isFull: rangeKey === "full",
    rangeKey,
    rangeLabel,
  };
}

function doesLaterReadSupersede(laterMeta, earlierMeta) {
  if (!laterMeta || !earlierMeta) return false;
  if (laterMeta.isFull) return true;
  if (laterMeta.rangeKey === earlierMeta.rangeKey) return true;
  if (!earlierMeta.isFull && laterMeta.startLine <= earlierMeta.startLine && laterMeta.endLine >= earlierMeta.endLine) {
    return true;
  }
  // If ranges overlap heavily (>= 50% of earlier lines), the newer file view covers the stale slice
  if (!earlierMeta.isFull && Number.isFinite(earlierMeta.endLine) && Number.isFinite(laterMeta.endLine)) {
    const overlap = Math.max(0, Math.min(laterMeta.endLine, earlierMeta.endLine) - Math.max(laterMeta.startLine, earlierMeta.startLine) + 1);
    const earlierSpan = Math.max(1, earlierMeta.endLine - earlierMeta.startLine + 1);
    return overlap / earlierSpan >= 0.5;
  }
  return false;
}

function attachToolCallMetadata(body, refs) {
  if (!body || !refs.length) return;
  const callsById = new Map();
  const positionalCallsByName = new Map();

  const pushCall = (id, name, args) => {
    const info = extractFileReadInfo(name, args);
    if (!info) return;
    if (id) callsById.set(String(id), info);
    const nameKey = String(name).toLowerCase();
    if (!positionalCallsByName.has(nameKey)) positionalCallsByName.set(nameKey, []);
    positionalCallsByName.get(nameKey).push(info);
  };

  // Scan Gemini/Antigravity
  const geminiContents = Array.isArray(body.request?.contents)
    ? body.request.contents
    : Array.isArray(body.contents)
      ? body.contents
      : null;
  if (geminiContents) {
    const refOwnerInfo = new WeakMap();
    const markSubtree = (node, info, depth = 0) => {
      if (!node || typeof node !== "object" || depth > 8) return;
      refOwnerInfo.set(node, info);
      if (Array.isArray(node)) {
        for (const el of node) markSubtree(el, info, depth + 1);
      } else {
        for (const k of Object.keys(node)) markSubtree(node[k], info, depth + 1);
      }
    };
    for (const content of geminiContents) {
      for (const part of content?.parts || []) {
        if (part?.functionCall) {
          pushCall(part.functionCall.id, part.functionCall.name, part.functionCall.args);
        }
        if (part?.functionResponse) {
          const fr = part.functionResponse;
          let info = fr.id ? callsById.get(String(fr.id)) : null;
          if (!info && fr.name) {
            const queue = positionalCallsByName.get(String(fr.name).toLowerCase());
            if (queue?.length) info = queue.shift();
          }
          if (info) markSubtree(fr, info, 0);
        }
      }
    }
    for (const ref of refs) {
      if (ref.shape !== "gemini-tool-result") continue;
      const meta = refOwnerInfo.get(ref.container);
      if (meta) ref.meta = meta;
    }
    return;
  }

  // Scan OpenAI Chat, Claude, OpenAI Responses
  const items = Array.isArray(body.messages) ? body.messages : Array.isArray(body.input) ? body.input : [];
  for (const msg of items) {
    if (!msg || typeof msg !== "object") continue;
    if (msg.type === "function_call") {
      pushCall(msg.call_id || msg.id, msg.name, msg.arguments);
    }
    if (Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        pushCall(tc?.id, tc?.function?.name, tc?.function?.arguments);
      }
    }
    if (Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block?.type === "tool_use") {
          pushCall(block.id, block.name, block.input);
        }
      }
    }
  }

  for (const msg of items) {
    if (!msg || typeof msg !== "object") continue;
    if (msg.type === "function_call_output" && msg.call_id && callsById.has(String(msg.call_id))) {
      const meta = callsById.get(String(msg.call_id));
      for (const ref of refs) {
        if (ref.container === msg || (Array.isArray(msg.output) && msg.output.includes(ref.container))) {
          ref.meta = meta;
        }
      }
    } else if (msg.role === "tool" && msg.tool_call_id && callsById.has(String(msg.tool_call_id))) {
      const meta = callsById.get(String(msg.tool_call_id));
      for (const ref of refs) {
        if (ref.container === msg || (Array.isArray(msg.content) && msg.content.includes(ref.container))) {
          ref.meta = meta;
        }
      }
    } else if (Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block?.type === "tool_result" && block.tool_use_id && callsById.has(String(block.tool_use_id))) {
          const meta = callsById.get(String(block.tool_use_id));
          for (const ref of refs) {
            if (ref.container === block || (Array.isArray(block.content) && block.content.includes(ref.container))) {
              ref.meta = meta;
            }
          }
        }
      }
    }
  }
}

/**
 * Deduplicate identical and near-duplicate repeated tool_result blocks across conversation turns,
 * plus File-Path Window Dedup for repeated reads of the same file.
 * - mode === "cache-safe" (default): preserves earliest occurrence (index 0) so
 *   prompt cache prefixes remain intact; replaces duplicates 1..k with a backward ref.
 * - mode === "recency" (or epochActive): preserves latest occurrence for exact SHA-256 and
 *   superseded file-path reads, collapsing stale earlier reads to 1-line summaries.
 * Returns stats or null if disabled/invalid/failed.
 */
export function dedupeToolResultsInMessages(
  body,
  {
    enabled = true,
    mode = "cache-safe",
    minChars = DEFAULT_MIN_CHARS,
    fileDedupEnabled = true,
    epochActive = false,
  } = {}
) {
  if (!enabled || !body || typeof body !== "object") return null;

  const normalizedMode = mode === "recency" ? "recency" : "cache-safe";
  const stats = {
    hits: 0,
    groups: 0,
    simhashHits: 0,
    fileDedupHits: 0,
    fileDedupSaved: 0,
    mode: normalizedMode,
    bytesBefore: 0,
    bytesAfter: 0,
    saved: 0,
  };

  try {
    const refs = collectToolResultTextRefs(body);
    if (fileDedupEnabled) {
      attachToolCallMetadata(body, refs);
    }
    const groups = new Map();
    const allEntries = [];

    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      const text = ref.container[ref.key];
      if (typeof text !== "string") continue;

      stats.bytesBefore += text.length;
      stats.bytesAfter += text.length;

      if (text.length < minChars) continue;
      if (text.trimStart().startsWith("[9router-")) continue;
      const { body: strippedBody } = stripAntigravityToolEnvelope(text);
      const normalized = strippedBody.replace(/\r\n/g, "\n").trim();
      if (normalized.length === 0) continue;

      const fullHash = createHash("sha256").update(normalized, "utf8").digest("hex");
      const entry = {
        ref,
        meta: ref.meta || null,
        text,
        normalized,
        slot: i + 1,
        lines: normalized.split("\n").length,
        shortHash: fullHash.slice(0, 8),
        replaced: false,
        inGroup: false,
        simhash: null,
        simhashHex: null,
      };
      allEntries.push(entry);

      let list = groups.get(fullHash);
      if (!list) {
        list = [];
        groups.set(fullHash, list);
      }
      list.push(entry);
    }

    // Tier 1: Exact SHA-256 deduplication
    for (const entries of groups.values()) {
      if (entries.length < 2) continue;

      const isRecency = normalizedMode === "recency";
      const anchor = isRecency ? entries[entries.length - 1] : entries[0];
      const startIdx = isRecency ? 0 : 1;
      const endIdx = isRecency ? entries.length - 1 : entries.length;
      let groupReplaced = false;

      for (let j = startIdx; j < endIdx; j++) {
        const entry = entries[j];
        const estTokens = Math.max(1, Math.round(entry.text.length / 4));
        const placeholder = isRecency
          ? `[9router-dedup: identical to later tool_result #${anchor.slot} (sha256:${entry.shortHash}, ${entry.lines} lines, ~${estTokens} tokens saved) — see latest output verbatim]`
          : `[9router-dedup: identical to earlier tool_result #${anchor.slot} (sha256:${entry.shortHash}, ${entry.lines} lines, ~${estTokens} tokens saved) — reuse earlier output verbatim]`;

        const saved = entry.text.length - placeholder.length;
        if (saved < MIN_SAVINGS_CHARS) continue;

        entry.ref.container[entry.ref.key] = placeholder;
        entry.replaced = true;
        stats.hits += 1;
        stats.bytesAfter -= saved;
        stats.saved += saved;
        groupReplaced = true;
      }

      if (groupReplaced) {
        anchor.inGroup = true;
        stats.groups += 1;
      }
    }

    // Tier 1.5: File-Path Window Dedup (repeated file reads for the same filePath)
    if (fileDedupEnabled) {
      const byFilePath = new Map();
      for (const entry of allEntries) {
        if (entry.replaced || !entry.meta?.filePath) continue;
        if (!byFilePath.has(entry.meta.filePath)) byFilePath.set(entry.meta.filePath, []);
        byFilePath.get(entry.meta.filePath).push(entry);
      }

      const foldEarlierFileReads = normalizedMode === "recency" || epochActive;
      for (const entries of byFilePath.values()) {
        if (entries.length < 2) continue;

        if (foldEarlierFileReads) {
          // Keep newest covering read(s); collapse superseded earlier reads of the same file
          const latest = entries[entries.length - 1];
          for (let j = 0; j < entries.length - 1; j++) {
            const older = entries[j];
            if (older.replaced) continue;
            // Supersede if newer read covers older range or file was re-read later in full / matching slice
            if (!doesLaterReadSupersede(latest.meta, older.meta)) continue;
            const estTokens = Math.max(1, Math.round(older.text.length / 4));
            const placeholder = `[9router-file-dedup: earlier read of ${older.meta.filePath} (${older.meta.rangeLabel}, ${older.lines} lines, sha256:${older.shortHash}, ~${estTokens} tokens saved) superseded by later tool_result #${latest.slot} (${latest.meta.rangeLabel}) — see latest version]`;
            const saved = older.text.length - placeholder.length;
            if (saved < MIN_SAVINGS_CHARS) continue;
            older.ref.container[older.ref.key] = placeholder;
            older.replaced = true;
            stats.hits += 1;
            stats.fileDedupHits += 1;
            stats.fileDedupSaved += saved;
            stats.bytesAfter -= saved;
            stats.saved += saved;
          }
        } else {
          // Cache-safe prefix preservation: only fold later reads that repeat an identical file range
          // already cached earlier when content shifted negligibly (Hamming <= 6 on SimHash)
          const earliestByRange = new Map();
          for (const entry of entries) {
            const rKey = entry.meta.rangeKey;
            const anchor = earliestByRange.get(rKey);
            if (!anchor) {
              earliestByRange.set(rKey, entry);
              continue;
            }
            if (entry.normalized.length < SIMHASH_MIN_CHARS || anchor.normalized.length < SIMHASH_MIN_CHARS) continue;
            if (!anchor.simhash) anchor.simhash = computeSimHash64(anchor.normalized);
            if (!entry.simhash) entry.simhash = computeSimHash64(entry.normalized);
            const dist = hammingDistance64(anchor.simhash, entry.simhash);
            if (dist <= 6) {
              const estTokens = Math.max(1, Math.round(entry.text.length / 4));
              const placeholder = `[9router-file-dedup: repeat read of ${entry.meta.filePath} (${entry.meta.rangeLabel}, ${entry.lines} lines, sha256:${entry.shortHash}, hamming=${dist}, ~${estTokens} tokens saved) matches earlier tool_result #${anchor.slot}]`;
              const saved = entry.text.length - placeholder.length;
              if (saved >= MIN_SAVINGS_CHARS) {
                entry.ref.container[entry.ref.key] = placeholder;
                entry.replaced = true;
                stats.hits += 1;
                stats.fileDedupHits += 1;
                stats.fileDedupSaved += saved;
                stats.bytesAfter -= saved;
                stats.saved += saved;
              }
            }
          }
        }
      }
    }

    // Tier 2: 64-bit SimHash near-duplicate fallback (>= 900 chars, Hamming <= 3)
    // ALWAYS cache-safe: preserves the earliest live anchor to protect prompt cache prefixes.
    const simhashAnchors = [];
    for (let i = 0; i < allEntries.length; i++) {
      const entry = allEntries[i];
      if (entry.replaced || entry.normalized.length < SIMHASH_MIN_CHARS) continue;

      if (!entry.simhash) entry.simhash = computeSimHash64(entry.normalized);
      entry.simhashHex = entry.simhash.toString(16).padStart(16, "0");

      let matchedAnchor = null;
      let matchedDist = SIMHASH_MAX_HAMMING + 1;
      for (let a = 0; a < simhashAnchors.length; a++) {
        const anchor = simhashAnchors[a];
        const minLen = Math.min(anchor.normalized.length, entry.normalized.length);
        const maxLen = Math.max(anchor.normalized.length, entry.normalized.length);
        if (minLen / maxLen < 0.5) continue;
        const dist = hammingDistance64(anchor.simhash, entry.simhash);
        if (dist <= SIMHASH_MAX_HAMMING && dist < matchedDist) {
          matchedAnchor = anchor;
          matchedDist = dist;
          if (dist === 0) break;
        }
      }

      if (matchedAnchor) {
        const estTokens = Math.max(1, Math.round(entry.text.length / 4));
        const placeholder = `[9router-dedup: near-duplicate of earlier tool_result #${matchedAnchor.slot} (simhash:${matchedAnchor.simhashHex}, hamming=${matchedDist}, ${entry.lines} lines, ~${estTokens} tokens saved) — reuse earlier output with minor delta]`;
        const saved = entry.text.length - placeholder.length;
        if (saved >= MIN_SAVINGS_CHARS) {
          entry.ref.container[entry.ref.key] = placeholder;
          entry.replaced = true;
          stats.hits += 1;
          stats.simhashHits += 1;
          stats.bytesAfter -= saved;
          stats.saved += saved;
          if (!matchedAnchor.inGroup) {
            matchedAnchor.inGroup = true;
            stats.groups += 1;
          }
          continue;
        }
      }

      simhashAnchors.push(entry);
    }
  } catch (e) {
    console.warn("[DEDUP] dedupeToolResultsInMessages error:", e?.message || e);
    return null;
  }

  return stats;
}

/**
 * Format a concise log line for tool-result deduplication stats. Returns null if no hits.
 */
export function formatToolDedupLog(stats) {
  if (!stats || !stats.hits) return null;
  const saved = stats.bytesBefore - stats.bytesAfter;
  const pct = stats.bytesBefore > 0 ? ((saved / stats.bytesBefore) * 100).toFixed(1) : "0";
  return `[DEDUP:${stats.mode}] saved ${saved}B / ${stats.bytesBefore}B (${pct}%) hits=${stats.hits} groups=${stats.groups}`;
}
