import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rotateLogIfNeeded, readTailLines } from "@/lib/logFileUtils.js";
import { compactHybridContext } from "../../open-sse/rtk/contextCompactor.js";
import { SCHEMA_VERSION, PRAGMA_SQL } from "@/lib/db/schema.js";
import { MIGRATIONS } from "@/lib/db/migrations/index.js";

describe("Wave 3 regressions: log rotation/tail, prompt-cache epoch stride, schema v5", () => {
  it("rotates oversized log file and reads bounded tail without full-file load", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-logutil-"));
    try {
      const logFile = path.join(tmpDir, "test.log");
      const lines = Array.from({ length: 400 }, (_, i) => `line-${String(i).padStart(4, "0")}-${"x".repeat(40)}`);
      fs.writeFileSync(logFile, lines.join("\n") + "\n", "utf8");

      const tail = readTailLines(logFile, 5, 1024, { filterEmpty: true });
      const tailArr = tail.split("\n");
      expect(tailArr).toHaveLength(5);
      expect(tailArr[0]).toContain("line-0395");
      expect(tailArr[4]).toContain("line-0399");

      // Should rotate when exceeding maxBytes
      const rotated = rotateLogIfNeeded(logFile, 1024);
      expect(rotated).toBe(true);
      expect(fs.existsSync(`${logFile}.1`)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("quantizes compactHybridContext cutoff to 10-turn epochs so consecutive turns preserve prefix", () => {
    const makeItems = (count) =>
      Array.from({ length: count }, (_, idx) => ({
        role: idx % 2 === 0 ? "user" : "assistant",
        content: idx % 2 === 0
          ? [{ type: "tool_result", tool_use_id: `t${idx}`, content: `output-${idx}\n` + "a".repeat(2500) }]
          : "ack",
      }));

    // 22 turns, keepRecentTurns=6 -> rawWindowStart=16 -> snapped to 10
    const bodyA = { messages: makeItems(22) };
    const statsA = compactHybridContext(bodyA, {
      enabled: true,
      strategy: "hybrid",
      epochThresholdTokens: 100,
      keepRecentTurns: 6,
      thoughtPruneEnabled: false,
      staleFoldEnabled: true,
    });
    expect(statsA.triggered).toBe(true);
    // Turn 12 is in [10..15] — must stay untouched until epoch 20!
    expect(bodyA.messages[12].content[0].content).not.toContain("[9router-epoch-compact:");
    // Turn 8 is < 10 — must be folded!
    expect(bodyA.messages[8].content[0].content).toContain("[9router-epoch-compact:");

    // Adding 2 more turns (24 turns -> rawWindowStart=18 -> still snapped to 10) must NOT fold turns 10..17!
    bodyA.messages.push(
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t22", content: "new" }] },
      { role: "assistant", content: "ok" }
    );
    const statsB = compactHybridContext(bodyA, {
      enabled: true,
      strategy: "hybrid",
      epochThresholdTokens: 100,
      keepRecentTurns: 6,
      thoughtPruneEnabled: false,
      staleFoldEnabled: true,
    });
    expect(statsB.foldedTurns).toBe(0);
    expect(bodyA.messages[12].content[0].content).not.toContain("[9router-epoch-compact:");
  });

  it("declares SCHEMA_VERSION 5, journal_size_limit pragma, and v2 composite-indexes migration", () => {
    expect(SCHEMA_VERSION).toBe(5);
    expect(PRAGMA_SQL).toContain("PRAGMA journal_size_limit = 33554432");
    expect(MIGRATIONS.some((m) => m.version === 2 && m.name === "composite-indexes-v5")).toBe(true);
  });

  it("prunes older inlineData audio/images above 5.5 MiB while preserving recent turns", () => {
    const makeB64 = (rawBytes) => Buffer.alloc(rawBytes, 0x41).toString("base64");
    const contents = [
      { role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: makeB64(2_500_000) } }, { text: "turn 0" }] },
      { role: "model", parts: [{ text: "reply 0" }] },
      { role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: makeB64(2_500_000) } }, { text: "turn 2" }] },
      { role: "model", parts: [{ text: "reply 2" }] },
      { role: "user", parts: [{ inlineData: { mimeType: "image/png", data: makeB64(2_000_000) } }, { text: "latest" }] },
    ];
    const body = { request: { contents } };

    // Total raw = 7.0 MB (> 5.5 MB). Should prune turn 0 and turn 2 until <= 4 MB and keep turn 4 intact.
    const stats = compactHybridContext(body, {
      enabled: true,
      epochThresholdTokens: 10_000_000,
    });
    expect(stats.triggered).toBe(true);
    expect(stats.prunedMedia).toBeGreaterThanOrEqual(2);
    expect(contents[0].parts[0].text).toContain("[9router-media-compact: audio/wav");
    expect(contents[2].parts[0].text).toContain("[9router-media-compact: audio/wav");
    expect(contents[4].parts[0].inlineData?.data).toBeTruthy();
  });

  it("leaves inlineData untouched below 5.5 MiB unless forceMediaCompact is set", () => {
    const makeB64 = (rawBytes) => Buffer.alloc(rawBytes, 0x42).toString("base64");
    const contents = [
      { role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: makeB64(1_500_000) } }] },
      { role: "model", parts: [{ text: "ok" }] },
      { role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: makeB64(1_500_000) } }] },
    ];
    const body = { contents };

    const normalStats = compactHybridContext(body, {
      enabled: true,
      epochThresholdTokens: 10_000_000,
    });
    expect(normalStats.triggered).toBe(false);
    expect(normalStats.prunedMedia).toBe(0);

    const forcedStats = compactHybridContext(body, {
      enabled: true,
      epochThresholdTokens: 10_000_000,
      forceMediaCompact: true,
    });
    expect(forcedStats.triggered).toBe(true);
    expect(forcedStats.prunedMedia).toBe(1);
    expect(contents[0].parts[0].text).toContain("[9router-media-compact:");
    expect(contents[2].parts[0].inlineData?.data).toBeTruthy();
  });
});
