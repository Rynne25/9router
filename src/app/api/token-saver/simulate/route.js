import { NextResponse } from "next/server";
import { compressMessages } from "open-sse/rtk/index.js";
import { compressToonInMessages } from "open-sse/rtk/toon.js";
import { dedupeToolResultsInMessages } from "open-sse/rtk/toolDedup.js";

const MAX_INPUT_CHARS = 100 * 1024;
const PREVIEW_LIMIT = 8000;

const SAMPLE_GIT_LOG = [
  "commit 9a8f1c3b4d2e5f6a7b8c9d0e1f2a3b4c5d6e7f80",
  "Author: Elena Vance <elena@9router.dev>",
  "Date:   Thu Nov 28 14:22:18 2026 +0700",
  "",
  "    feat(token-saver): add real-time telemetry ring buffer and stats aggregator",
  "",
  "    Add JSONL persistence under DATA_DIR/token-saver/events.jsonl with 5MB rotation.",
  "    Keep an in-memory ring buffer of the latest 500 events for sub-ms dashboard polling.",
  "    Track per-layer savings across RTK, TOON, ToolDedup, Headroom, PXPIPE, Caveman, and Ponytail.",
  "    Ensure appendTokenSaverEvent never throws or blocks the SSE request pipeline.",
  "    Add unit tests for hourly and daily timeline bucketing.",
  "    Signed-off-by: Elena Vance <elena@9router.dev>",
  "    Co-authored-by: Marcus Chen <marcus@9router.dev>",
  "",
  "commit 7b6e5d4c3b2a1908f7e6d5c4b3a291807f6e5d4c",
  "Author: Marcus Chen <marcus@9router.dev>",
  "Date:   Thu Nov 28 11:05:41 2026 +0700",
  "",
  "    fix(headroom): ignore phantom savings when body and messages shrink under 5%",
  "",
  "    Verify before/after bodyBytes and messageBytes snapshots around Headroom proxy calls.",
  "    Emit diagnostic warning log when reported token delta disagrees with actual byte delta.",
  "    Preserve fail-open circuit breaker state on upstream timeout.",
  "    Add regression test covering system-prompt-only shrinkage edge case.",
  "    Signed-off-by: Marcus Chen <marcus@9router.dev>",
  "",
  "commit 5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d",
  "Author: Aria Patel <aria@9router.dev>",
  "Date:   Wed Nov 27 19:48:03 2026 +0700",
  "",
  "    perf(dedup): add 64-bit SimHash near-duplicate tier for repeated tool outputs",
  "",
  "    Compute 3-word shingle SimHash fingerprints for tool_result payloads >= 900 chars.",
  "    Match Hamming distance <= 3 against earlier cache-safe anchors in the conversation.",
  "    Emit cache-safe placeholder referencing the earlier tool slot and SHA/SimHash tag.",
  "    Avoid invalidating upstream Anthropic prompt-cache prefix breakpoints.",
  "    Signed-off-by: Aria Patel <aria@9router.dev>",
  "",
  "commit 3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b",
  "Author: Elena Vance <elena@9router.dev>",
  "Date:   Wed Nov 27 15:12:55 2026 +0700",
  "",
  "    feat(toon): convert uniform JSON object arrays into compact tabular notation",
  "",
  "    Detect uniform plain-object arrays with >= 3 elements in tool_result payloads.",
  "    Require >= 15% savings threshold before mutating the outbound tool message.",
  "    Preserve quoted scalars containing commas, quotes, newlines, or leading whitespace.",
  "    Signed-off-by: Elena Vance <elena@9router.dev>",
].join("\n");

const SAMPLE_JSON_ARRAY = JSON.stringify(
  Array.from({ length: 18 }, (_, i) => ({
    id: `req_${String(1040 + i)}`,
    provider: ["anthropic", "openai", "gemini", "codex"][i % 4],
    model: ["claude-sonnet-4-6", "gpt-5.3-codex", "gemini-2.5-pro", "gpt-5.2"][i % 4],
    status: i % 7 === 0 ? "cached" : "ok",
    promptTokens: 4200 + i * 310,
    cachedTokens: 3100 + i * 240,
    completionTokens: 480 + (i % 5) * 95,
    latencyMs: 320 + (i % 6) * 85,
    region: ["us-east-1", "eu-west-1", "ap-southeast-1"][i % 3],
  })),
  null,
  2
);

const SAMPLE_REPEATED_TOOL = [
  "=== 9Router Runtime Diagnostics Snapshot (src/sse/handlers/chat.js) ===",
  "Service: 9router-edge-gateway | Version: 0.5.143 | Transport: HTTP/2 SSE",
  "Active Layers: RTK=enabled, TOON=enabled, ToolDedup=cache-safe, Headroom=standby",
  "Route Pipeline:",
  "  1. detectFormat(body) -> openai | claude | gemini | openai-responses",
  "  2. resolveTransport(provider, sourceFormat) -> native passthrough check",
  "  3. translateRequest(sourceFormat -> targetFormat) + stripContinuityFields",
  "  4. dedupeTools(translatedBody.tools, { clientTool, model, messages })",
  "  5. compressMessages(translatedBody, rtkEnabled)",
  "  6. compressToonInMessages(translatedBody, { enabled: toonEnabled })",
  "  7. dedupeToolResultsInMessages(translatedBody, { enabled: toolDedupEnabled, mode })",
  "  8. anchorClaudeCache(translatedBody, { messageCacheTtl })",
  "Connection Pool Metrics:",
  "  pool[anthropic-primary]: active=4 idle=12 p50_ttft=284ms p95_ttft=610ms hit_rate=99.4%",
  "  pool[openai-codex]:      active=2 idle=8  p50_ttft=215ms p95_ttft=490ms hit_rate=99.8%",
  "  pool[gemini-vertex]:     active=1 idle=6  p50_ttft=192ms p95_ttft=430ms hit_rate=99.1%",
  "Cache Breakpoint Verification: prefix hash stable across turns 1..14, zero bust events.",
].join("\n");

const SAMPLES = {
  "git-log": SAMPLE_GIT_LOG,
  "json-array": SAMPLE_JSON_ARRAY,
  "repeated-tool": SAMPLE_REPEATED_TOOL,
};

function buildSimulationBody(inputStr, isRepeatedTool) {
  if (isRepeatedTool) {
    return {
      messages: [
        { role: "user", content: "Analyze the tool outputs" },
        {
          role: "assistant",
          tool_calls: [{ id: "t1", type: "function", function: { name: "run", arguments: "{}" } }],
        },
        { role: "tool", tool_call_id: "t1", content: inputStr },
        { role: "assistant", content: "Re-verifying state..." },
        {
          role: "assistant",
          tool_calls: [{ id: "t2", type: "function", function: { name: "run", arguments: "{}" } }],
        },
        { role: "tool", tool_call_id: "t2", content: inputStr },
      ],
    };
  }

  return {
    messages: [
      { role: "user", content: "Analyze" },
      {
        role: "assistant",
        tool_calls: [{ id: "t1", type: "function", function: { name: "run", arguments: "{}" } }],
      },
      { role: "tool", tool_call_id: "t1", content: inputStr },
    ],
  };
}

function collectToolContent(body) {
  const toolMsgs = (body?.messages || []).filter((m) => m?.role === "tool");
  if (toolMsgs.length <= 1) {
    return toolMsgs[0]?.content || "";
  }
  return toolMsgs
    .map((m, idx) => `--- [Tool Output #${idx + 1}] ---\n${m.content || ""}`)
    .join("\n\n");
}

function sumToolChars(body) {
  return (body?.messages || [])
    .filter((m) => m?.role === "tool")
    .reduce((sum, m) => sum + (typeof m.content === "string" ? m.content.length : 0), 0);
}

/**
 * Pure simulation helper running the real RTK, TOON, and ToolDedup pipelines.
 * @param {object} [options]
 * @returns {object}
 */
export function runTokenSaverSimulation({
  text = "",
  sampleId = null,
  rtkEnabled = true,
  toonEnabled = true,
  toolDedupEnabled = true,
  toolDedupMode = "cache-safe",
} = {}) {
  const rawInput = sampleId && Object.hasOwn(SAMPLES, sampleId)
    ? SAMPLES[sampleId]
    : String(text || "");
  const inputStr = rawInput.slice(0, MAX_INPUT_CHARS);
  const isRepeatedTool = sampleId === "repeated-tool";

  const body = buildSimulationBody(inputStr, isRepeatedTool);
  const originalFull = collectToolContent(body);
  const beforeChars = sumToolChars(body);

  const startedAt = performance.now();
  const rtkStats = compressMessages(body, Boolean(rtkEnabled));
  const toonStats = compressToonInMessages(body, { enabled: Boolean(toonEnabled) });
  const dedupStats = dedupeToolResultsInMessages(body, {
    enabled: Boolean(toolDedupEnabled),
    mode: toolDedupMode || "cache-safe",
  });
  const durationMs = +(performance.now() - startedAt).toFixed(2);

  const compressedFull = collectToolContent(body);
  const afterChars = sumToolChars(body);

  const rtkSavedChars = Math.max(0, (rtkStats?.bytesBefore || 0) - (rtkStats?.bytesAfter || 0));
  const toonSavedChars = Math.max(0, toonStats?.saved ?? ((toonStats?.bytesBefore || 0) - (toonStats?.bytesAfter || 0)));
  const dedupSavedChars = Math.max(0, dedupStats?.saved ?? ((dedupStats?.bytesBefore || 0) - (dedupStats?.bytesAfter || 0)));

  const appliedLayers = [];
  if (rtkSavedChars > 0 || (rtkStats?.hits?.length || 0) > 0) appliedLayers.push("RTK");
  if (toonSavedChars > 0 || (toonStats?.hits || 0) > 0) appliedLayers.push("TOON");
  if (dedupSavedChars > 0 || (dedupStats?.hits || 0) > 0) appliedLayers.push("DEDUP");

  const beforeTokensEst = Math.round(beforeChars / 4);
  const afterTokensEst = Math.round(afterChars / 4);
  const savedTokens = Math.max(0, beforeTokensEst - afterTokensEst);
  const savedPct = beforeChars > 0
    ? +(((beforeChars - afterChars) / beforeChars) * 100).toFixed(1)
    : 0;
  const estUsdPer1kCalls = +(((savedTokens * 1000) / 1_000_000) * 3).toFixed(2);

  return {
    sampleId: sampleId && Object.hasOwn(SAMPLES, sampleId) ? sampleId : null,
    beforeChars,
    afterChars,
    beforeTokensEst,
    afterTokensEst,
    savedTokens,
    savedPct,
    estUsdPer1kCalls,
    durationMs,
    appliedLayers,
    layerBreakdown: {
      rtk: {
        enabled: Boolean(rtkEnabled),
        hits: rtkStats?.hits?.length || 0,
        savedChars: rtkSavedChars,
        savedTokens: Math.round(rtkSavedChars / 4),
      },
      toon: {
        enabled: Boolean(toonEnabled),
        hits: toonStats?.hits || 0,
        savedChars: toonSavedChars,
        savedTokens: Math.round(toonSavedChars / 4),
      },
      dedup: {
        enabled: Boolean(toolDedupEnabled),
        hits: dedupStats?.hits || 0,
        simhashHits: dedupStats?.simhashHits || 0,
        savedChars: dedupSavedChars,
        savedTokens: Math.round(dedupSavedChars / 4),
      },
    },
    originalPreview: originalFull.slice(0, PREVIEW_LIMIT),
    compressedPreview: compressedFull.slice(0, PREVIEW_LIMIT),
  };
}

export async function POST(request) {
  try {
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const {
      text = "",
      sampleId = null,
      rtkEnabled = true,
      toonEnabled = true,
      toolDedupEnabled = true,
      toolDedupMode = "cache-safe",
    } = payload;

    const hasSample = typeof sampleId === "string" && Object.hasOwn(SAMPLES, sampleId);
    const hasText = typeof text === "string" && text.trim().length > 0;
    if (!hasSample && !hasText) {
      return NextResponse.json({ error: "Provide non-empty text or a valid sampleId" }, { status: 400 });
    }

    const result = runTokenSaverSimulation({
      text,
      sampleId,
      rtkEnabled,
      toonEnabled,
      toolDedupEnabled,
      toolDedupMode,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Simulation failed" }, { status: 500 });
  }
}
