import fs from "fs";
import os from "os";
import path from "path";
import { describe, it, expect, vi, afterEach } from "vitest";
import { tryPruneJsonText, pruneJsonInMessages } from "../../open-sse/rtk/jsonPrune.js";
import { compactHybridContext } from "../../open-sse/rtk/contextCompactor.js";
import { dedupeToolResultsInMessages } from "../../open-sse/rtk/toolDedup.js";
import { compressWithHeadroom, isHeadroomPhantomSavings, resetHeadroomCircuitForTests } from "../../open-sse/rtk/headroom.js";
import { isBackgroundOrShortCall } from "../../open-sse/handlers/chatCore.js";
import { FORMATS } from "../../open-sse/translator/formats.js";
import {
  appendTokenSaverEvent,
  updateTokenSaverEventUsage,
  getTokenSaverStats,
  computeTokenSaverStats,
  clearTokenSaverEventsForTest,
} from "../../src/lib/tokenSaver/events.js";

describe("Real Token Saver v2 Modules", () => {
  describe("jsonPrune: losslessly minifies pretty-printed tool responses and removes empty fields", () => {
    it("minifies whitespace and drops null/empty fields meeting threshold", () => {
      const prettyJson = JSON.stringify(
        {
          status: "success",
          emptyField: null,
          nestedEmpty: { nothing: "", details: "ok" },
          records: Array.from({ length: 15 }, (_, i) => ({
            id: i + 1,
            title: `Item #${i + 1}`,
            note: null,
            tags: ["a", "b"],
          })),
        },
        null,
        4
      );

      const pruned = tryPruneJsonText(prettyJson, { minChars: 100, minSavingsPct: 5 });
      expect(pruned.length).toBeLessThan(prettyJson.length);
      expect(pruned).not.toContain("\n");
      expect(pruned).not.toContain("    ");
      expect(pruned).not.toContain('"note":null');
      expect(pruned).not.toContain('"emptyField":null');
      expect(pruned).toContain('"title":"Item #1"');
    });

    it("prunes JSON inside Gemini functionResponse objects in-place", () => {
      const geminiBody = {
        request: {
          contents: [
            {
              role: "user",
              parts: [
                {
                  functionResponse: {
                    name: "list_items",
                    response: {
                      status: "ok",
                      unused_null: null,
                      empty_note: "",
                      items: Array.from({ length: 20 }, (_, i) => ({ id: i, name: `name_${i}`, extra: null })),
                    },
                  },
                },
              ],
            },
          ],
        },
      };

      const stats = pruneJsonInMessages(geminiBody, { enabled: true, minChars: 100 });
      expect(stats.hits).toBeGreaterThan(0);
      expect(stats.saved).toBeGreaterThan(50);
      const resp = geminiBody.request.contents[0].parts[0].functionResponse.response;
      expect(resp.unused_null).toBeUndefined();
      expect(resp.empty_note).toBeUndefined();
      expect(resp.items[0].extra).toBeUndefined();
      expect(resp.items[0].name).toBe("name_0");
    });
  });

  describe("File-Path Dedup: collapses earlier superseded reads of the same file", () => {
    it("collapses earlier read of same file when a later read covers or repeats it", () => {
      const largeFileText1 = `// [File: src/router.ts, lines 1-100]\n${"export const x = 1;\n".repeat(60)}`;
      const largeFileText2 = `// [File: src/router.ts, lines 1-120]\n${"export const x = 1;\n".repeat(70)}`;

      const body = {
        messages: [
          { role: "user", content: "view file lines 1-100" },
          {
            role: "assistant",
            tool_calls: [{ id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"src/router.ts","start_line":1,"end_line":100}' } }],
          },
          { role: "tool", tool_call_id: "c1", content: largeFileText1 },
          { role: "user", content: "now read whole updated slice" },
          {
            role: "assistant",
            tool_calls: [{ id: "c2", type: "function", function: { name: "read_file", arguments: '{"path":"src/router.ts","start_line":1,"end_line":120}' } }],
          },
          { role: "tool", tool_call_id: "c2", content: largeFileText2 },
        ],
      };

      const stats = dedupeToolResultsInMessages(body, {
        enabled: true,
        mode: "recency",
        fileDedupEnabled: true,
        minChars: 200,
      });

      expect(stats.fileDedupHits).toBeGreaterThan(0);
      expect(stats.saved).toBeGreaterThan(200);
      expect(body.messages[2].content).toContain("[9router-file-dedup:");
      expect(body.messages[2].content).toContain("src/router.ts");
      expect(body.messages[5].content).toBe(largeFileText2);
    });
  });

  describe("Hybrid Compactor: prunes stale thought text and folds old tool outputs on heavy sessions", () => {
    it("prunes old thought text while preserving thoughtSignature on tool calls", () => {
      const geminiContents = [
        {
          role: "model",
          parts: [
            { text: "old thinking step 1 ".repeat(80), thought: true },
            { functionCall: { id: "call_1", name: "search", args: { q: "foo" } }, thoughtSignature: "sig_call_1" },
          ],
        },
        {
          role: "user",
          parts: [
            { functionResponse: { name: "search", response: { result: "found ".repeat(400) } } },
          ],
        },
        {
          role: "model",
          parts: [
            { text: "recent thinking step 2 ".repeat(20), thought: true },
            { text: "Answer to user" },
          ],
        },
      ];

      const body = { request: { contents: geminiContents } };
      const stats = compactHybridContext(body, {
        enabled: true,
        forceEpoch: true,
        keepThoughtTurns: 1,
        keepRecentTurns: 1,
      });

      expect(stats.triggered).toBe(true);
      expect(stats.thoughtPruned).toBeGreaterThanOrEqual(1);
      // Older turn had thought part pruned
      expect(geminiContents[0].parts.some((p) => p.thought === true)).toBe(false);
      // But functionCall and its thoughtSignature remained intact!
      const fc = geminiContents[0].parts.find((p) => p.functionCall);
      expect(fc).toBeTruthy();
      expect(fc.thoughtSignature).toBe("sig_call_1");
      // Recent turn still has thought
      expect(geminiContents[2].parts.some((p) => p.thought === true)).toBe(true);
    });
  });

  describe("Headroom Smart Gate & Large-Prompt Phantom Threshold", () => {
    const origFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = origFetch;
      resetHeadroomCircuitForTests();
      vi.restoreAllMocks();
    });

    it("skips < 1.5KB plain-text tool outputs via smartGate without hitting :8787", async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;
      const diagnostics = {};
      const body = {
        request: {
          contents: [
            { role: "user", parts: [{ functionResponse: { name: "read", response: { output: "small ok\n".repeat(40) } } }] },
          ],
        },
      };

      const res = await compressWithHeadroom(body, {
        enabled: true,
        url: "http://127.0.0.1:8787",
        model: "gemini-3-pro",
        format: FORMATS.ANTIGRAVITY,
        smartGate: true,
        diagnostics,
      });

      expect(res).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(diagnostics.smartSkipped).toBe(true);
    });

    it("skips >= 480KB Antigravity payload when plain-text tool output is < 3% of body", async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;
      const diagnostics = {};
      const largeStructuredHistory = Array.from({ length: 120 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "model",
        parts: [{ text: `history message ${i} ` + "x".repeat(4200) }],
      }));
      largeStructuredHistory.push({
        role: "user",
        parts: [{ functionResponse: { name: "grep", response: { output: "match line\n".repeat(250) } } }],
      });

      const res = await compressWithHeadroom({ request: { contents: largeStructuredHistory } }, {
        enabled: true,
        url: "http://127.0.0.1:8787",
        model: "claude-opus-4-6-thinking",
        format: FORMATS.ANTIGRAVITY,
        smartGate: true,
        diagnostics,
      });

      expect(res).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(diagnostics.smartSkipped).toBe(true);
    });

    it("accepts genuine >= 4KB savings on huge > 400KB payloads instead of flagging phantom", () => {
      const largeNotPhantom = isHeadroomPhantomSavings(
        { tokens_saved: 3200 },
        {
          before: { bodyBytes: 600_000, messageBytes: 580_000, toolHistoryBytes: 150_000 },
          after: { bodyBytes: 586_000, messageBytes: 566_000, toolHistoryBytes: 136_000 },
        }
      );
      expect(largeNotPhantom).toBe(false);

      const smallPhantom = isHeadroomPhantomSavings(
        { tokens_saved: 1200 },
        {
          before: { bodyBytes: 180_000, messageBytes: 160_000, toolHistoryBytes: 50_000 },
          after: { bodyBytes: 179_600, messageBytes: 159_600, toolHistoryBytes: 49_600 },
        }
      );
      expect(smallPhantom).toBe(true);
    });
  });

  describe("shortCallSkipEnabled gating", () => {
    it("skips short non-tool prompts when enabled, and allows savers when disabled", () => {
      const shortBody = { messages: [{ role: "user", content: "hi there" }] };
      expect(isBackgroundOrShortCall({ model: "gpt-4o", body: shortBody, translatedBody: shortBody, stream: true, shortCallSkipEnabled: true, shortCallMinChars: 1500 })).toBe("short-no-tools");
      expect(isBackgroundOrShortCall({ model: "gpt-4o", body: shortBody, translatedBody: shortBody, stream: true, shortCallSkipEnabled: false, shortCallMinChars: 1500 })).toBeNull();
      expect(isBackgroundOrShortCall({ model: "gemini-2.5-flash-lite", body: shortBody, translatedBody: shortBody, stream: true, shortCallSkipEnabled: false })).toBeNull();
    });
  });

  describe("Telemetry usagePatch, output savings, and diagnostics", () => {
    const origDataDir = process.env.DATA_DIR;
    let tempDir = null;

    afterEach(() => {
      clearTokenSaverEventsForTest();
      if (origDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = origDataDir;
      if (tempDir) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        tempDir = null;
      }
    });

    it("patches outputTokensSaved via usagePatch and aggregates compact/jsonMin/diagnostics", () => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-ts-v2-"));
      process.env.DATA_DIR = tempDir;
      clearTokenSaverEventsForTest();
      // Prime ringBuffer so appendTokenSaverEvent & updateTokenSaverEventUsage operate synchronously in memory too
      getTokenSaverStats({ period: "today" });

      appendTokenSaverEvent({
        eventId: "ev_test_1",
        provider: "antigravity",
        model: "claude-opus-4-6-thinking",
        tokensBeforeEst: 150_000,
        tokensAfterEst: 112_000,
        tokensSaved: 38_000,
        bytesSaved: 152_000,
        savedPct: 25.3,
        compressMs: 14,
        compact: { hits: 4, thoughtPruned: 3, foldedTurns: 1, tokensSaved: 30_000, bytesSaved: 120_000 },
        jsonMin: { hits: 2, tokensSaved: 4_000, bytesSaved: 16_000 },
        dedup: { hits: 2, fileDedupHits: 2, tokensSaved: 4_000, bytesSaved: 16_000 },
        headroom: { hits: 0, tokensSaved: 0, bytesSaved: 0, smartSkipped: true, phantom: false },
        caveman: { active: true, level: "full" },
        ponytail: { active: true, level: "full" },
      });

      updateTokenSaverEventUsage({
        eventId: "ev_test_1",
        completionTokens: 1_000,
        outputTokensSaved: 950,
        cavemanOutputSaved: 810,
        ponytailOutputSaved: 140,
      });

      const stats = getTokenSaverStats({ period: "today" });
      expect(stats.totals.tokensSaved).toBe(38_000);
      expect(stats.totals.outputTokensSavedEst).toBe(950);
      expect(stats.totals.totalEffectiveSaved).toBe(38_950);
      expect(stats.byLayer.compact.tokensSaved).toBe(30_000);
      expect(stats.byLayer.jsonMin.tokensSaved).toBe(4_000);
      expect(stats.byLayer.caveman.outputTokensSaved).toBe(810);
      expect(stats.byLayer.ponytail.outputTokensSaved).toBe(140);
      expect(stats.diagnostics.epochCompactions).toBe(1);
      expect(stats.diagnostics.thoughtPrunedCount).toBe(3);
      expect(stats.diagnostics.fileDedupHits).toBe(2);
      expect(stats.diagnostics.headroomSmartSkipped).toBe(1);

      // Verify computeTokenSaverStats aggregates phantom & shortSkipped flags accurately as well
      const agg = computeTokenSaverStats([
        {
          ts: Date.now(),
          tokensBeforeEst: 5000,
          tokensAfterEst: 5000,
          tokensSaved: 0,
          headroom: { phantom: true },
          shortSkipReason: "short-no-tools",
        },
      ], { period: "today" });
      expect(agg.diagnostics.headroomPhantomCount).toBe(1);
      expect(agg.diagnostics.shortSkipped).toBe(1);
    });
  });
});
