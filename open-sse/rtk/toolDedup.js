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

/**
 * Deduplicate identical and near-duplicate repeated tool_result blocks across conversation turns.
 * - mode === "cache-safe" (default): preserves earliest occurrence (index 0) so
 *   prompt cache prefixes remain intact; replaces duplicates 1..k with a backward ref.
 * - mode === "recency": preserves latest occurrence (index k) for exact SHA-256 matches;
 *   64-bit SimHash near-duplicate fallback ALWAYS runs in "cache-safe" mode so prefix cache holds.
 * Returns stats or null if disabled/invalid/failed.
 */
export function dedupeToolResultsInMessages(
  body,
  { enabled = true, mode = "cache-safe", minChars = DEFAULT_MIN_CHARS } = {}
) {
  if (!enabled || !body || typeof body !== "object") return null;

  const normalizedMode = mode === "recency" ? "recency" : "cache-safe";
  const stats = { hits: 0, groups: 0, simhashHits: 0, mode: normalizedMode, bytesBefore: 0, bytesAfter: 0, saved: 0 };

  try {
    const refs = collectToolResultTextRefs(body);
    const groups = new Map();
    const allEntries = [];

    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      const text = ref.container[ref.key];
      if (typeof text !== "string") continue;

      stats.bytesBefore += text.length;
      stats.bytesAfter += text.length;

      if (text.length < minChars) continue;
      const { body: strippedBody } = stripAntigravityToolEnvelope(text);
      const normalized = strippedBody.replace(/\r\n/g, "\n").trim();
      if (normalized.length === 0) continue;

      const fullHash = createHash("sha256").update(normalized, "utf8").digest("hex");
      const entry = {
        ref,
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

    // Tier 2: 64-bit SimHash near-duplicate fallback (>= 900 chars, Hamming <= 3)
    // ALWAYS cache-safe: preserves the earliest live anchor to protect prompt cache prefixes.
    const simhashAnchors = [];
    for (let i = 0; i < allEntries.length; i++) {
      const entry = allEntries[i];
      if (entry.replaced || entry.normalized.length < SIMHASH_MIN_CHARS) continue;

      entry.simhash = computeSimHash64(entry.normalized);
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
