import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendTokenSaverEvent,
  clearTokenSaverEventsForTest,
  computeTokenSaverStats,
  readTokenSaverEvents,
} from "../../src/lib/tokenSaver/events.js";
import { runTokenSaverSimulation } from "../../src/app/api/token-saver/simulate/route.js";

describe("v0.5.143 Token Saver Telemetry & Simulation", () => {
  const testDataDir = path.join(os.tmpdir(), `9router-token-saver-test-${Date.now()}`);
  const originalDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    process.env.DATA_DIR = testDataDir;
    clearTokenSaverEventsForTest();
  });

  afterEach(() => {
    clearTokenSaverEventsForTest();
    if (originalDataDir !== undefined) {
      process.env.DATA_DIR = originalDataDir;
    } else {
      delete process.env.DATA_DIR;
    }
    try {
      if (fs.existsSync(testDataDir)) {
        fs.rmSync(testDataDir, { recursive: true, force: true });
      }
    } catch {
      /* ignore cleanup error */
    }
  });

  describe("Token Saver Events Telemetry", () => {
    it("handles append and clear gracefully", () => {
      expect(() => appendTokenSaverEvent(null)).not.toThrow();
      expect(() => appendTokenSaverEvent("invalid")).not.toThrow();

      appendTokenSaverEvent({
        model: "claude-3-7-sonnet",
        tokensBeforeEst: 1000,
        tokensAfterEst: 700,
        tokensSaved: 300,
        bytesSaved: 1200,
        savedPct: 30,
        compressMs: 4.5,
      });

      const events = readTokenSaverEvents();
      expect(events.length).toBeGreaterThanOrEqual(1);
      const latest = events[events.length - 1];
      expect(latest.tokensSaved).toBe(300);
      expect(latest.model).toBe("claude-3-7-sonnet");

      clearTokenSaverEventsForTest();
      const eventsAfterClear = readTokenSaverEvents();
      expect(eventsAfterClear.length).toBe(0);
    });

    it("computes stats across periods and layers accurately", () => {
      const now = Date.now();
      const oneHourAgo = now - 3600 * 1000;
      const twoDaysAgo = now - 48 * 3600 * 1000;
      const tenDaysAgo = now - 10 * 24 * 3600 * 1000;

      const mockEvents = [
        {
          ts: now,
          tokensBeforeEst: 2000,
          tokensAfterEst: 1200,
          tokensSaved: 800,
          bytesSaved: 3200,
          savedPct: 40.0,
          compressMs: 5.2,
          rtk: { hits: 2, tokensSaved: 300, bytesSaved: 1200 },
          toon: { hits: 1, tokensSaved: 500, bytesSaved: 2000 },
          caveman: { active: true },
        },
        {
          ts: oneHourAgo,
          tokensBeforeEst: 1500,
          tokensAfterEst: 900,
          tokensSaved: 600,
          bytesSaved: 2400,
          savedPct: 40.0,
          compressMs: 3.8,
          dedup: { hits: 1, simhashHits: 1, tokensSaved: 400, bytesSaved: 1600 },
          headroom: { hits: 1, tokensSaved: 200, bytesSaved: 800 },
          ponytail: { active: true },
        },
        {
          ts: twoDaysAgo,
          tokensBeforeEst: 1000,
          tokensAfterEst: 800,
          tokensSaved: 200,
          bytesSaved: 800,
          savedPct: 20.0,
          compressMs: 2.1,
          pxpipe: { applied: true, hits: 2, tokensSaved: 200 },
        },
        {
          ts: tenDaysAgo,
          tokensBeforeEst: 500,
          tokensAfterEst: 400,
          tokensSaved: 100,
          bytesSaved: 400,
          savedPct: 20.0,
          compressMs: 1.5,
        },
      ];

      // Test 24h filter
      const stats24h = computeTokenSaverStats(mockEvents, { period: "24h" });
      expect(stats24h.period).toBe("24h");
      expect(stats24h.totals.requests).toBe(2);
      expect(stats24h.totals.compressedRequests).toBe(2);
      expect(stats24h.totals.tokensSaved).toBe(1400);
      expect(stats24h.totals.bytesSaved).toBe(5600);
      expect(stats24h.totals.pagesEquivalent).toBe(Math.round(1400 / 400));
      expect(stats24h.totals.estUsdSaved).toBe(+((1400 / 1_000_000) * 3).toFixed(4));
      expect(stats24h.totals.outputCompressedRequests).toBe(2);

      // Verify layer stats in 24h
      expect(stats24h.byLayer.rtk.requests).toBe(1);
      expect(stats24h.byLayer.rtk.hits).toBe(2);
      expect(stats24h.byLayer.toon.requests).toBe(1);
      expect(stats24h.byLayer.toon.hits).toBe(1);
      expect(stats24h.byLayer.dedup.requests).toBe(1);
      expect(stats24h.byLayer.dedup.simhashHits).toBe(1);
      expect(stats24h.byLayer.headroom.requests).toBe(1);
      expect(stats24h.byLayer.headroom.hits).toBe(1);
      expect(stats24h.byLayer.caveman.requests).toBe(1);
      expect(stats24h.byLayer.ponytail.requests).toBe(1);

      // Test 7d filter
      const stats7d = computeTokenSaverStats(mockEvents, { period: "7d" });
      expect(stats7d.totals.requests).toBe(3);
      expect(stats7d.totals.tokensSaved).toBe(1600);
      expect(stats7d.byLayer.pxpipe.requests).toBe(1);
      expect(stats7d.byLayer.pxpipe.hits).toBe(2);

      // Test all filter
      const statsAll = computeTokenSaverStats(mockEvents, { period: "all" });
      expect(statsAll.totals.requests).toBe(4);
      expect(statsAll.totals.tokensSaved).toBe(1700);
      expect(statsAll.totals.pagesEquivalent).toBe(Math.round(1700 / 400));

      // Test today filter
      const statsToday = computeTokenSaverStats(mockEvents, { period: "today" });
      expect(statsToday.totals.requests).toBeGreaterThanOrEqual(1);

      // Verify timeline structure
      expect(Array.isArray(stats24h.timeline)).toBe(true);
      expect(stats24h.timeline.length).toBeGreaterThan(0);
      expect(stats24h.timeline[0]).toHaveProperty("label");
      expect(stats24h.timeline[0]).toHaveProperty("ts");
      expect(stats24h.timeline[0]).toHaveProperty("tokensSaved");
      expect(stats24h.timeline[0]).toHaveProperty("requests");

      // Verify recent array
      expect(Array.isArray(stats24h.recent)).toBe(true);
      expect(stats24h.recent.length).toBe(2);
      expect(stats24h.recent[0].ts).toBeGreaterThanOrEqual(stats24h.recent[1].ts);
    });
  });

  describe("Token Saver Simulation Suite", () => {
    it("simulates git-log sample with positive savings and RTK layer", () => {
      const res = runTokenSaverSimulation({ sampleId: "git-log" });
      expect(res.sampleId).toBe("git-log");
      expect(res.beforeChars).toBeGreaterThan(0);
      expect(res.afterChars).toBeLessThan(res.beforeChars);
      expect(res.savedTokens).toBeGreaterThan(0);
      expect(res.savedPct).toBeGreaterThan(0);
      expect(res.appliedLayers).toContain("RTK");
      expect(res.layerBreakdown.rtk.savedTokens).toBeGreaterThan(0);
      expect(res.originalPreview.length).toBeGreaterThan(0);
      expect(res.compressedPreview.length).toBeGreaterThan(0);
    });

    it("simulates json-array sample with positive savings and TOON layer", () => {
      const res = runTokenSaverSimulation({ sampleId: "json-array" });
      expect(res.sampleId).toBe("json-array");
      expect(res.savedTokens).toBeGreaterThan(0);
      expect(res.savedPct).toBeGreaterThan(0);
      expect(res.appliedLayers).toContain("TOON");
      expect(res.layerBreakdown.toon.savedTokens).toBeGreaterThan(0);
    });

    it("simulates repeated-tool sample with positive savings and DEDUP layer", () => {
      const res = runTokenSaverSimulation({ sampleId: "repeated-tool" });
      expect(res.sampleId).toBe("repeated-tool");
      expect(res.savedTokens).toBeGreaterThan(0);
      expect(res.savedPct).toBeGreaterThan(0);
      expect(res.appliedLayers).toContain("DEDUP");
      expect(res.layerBreakdown.dedup.savedTokens).toBeGreaterThan(0);
    });

    it("simulates custom JSON text with real compression", () => {
      const customPayload = JSON.stringify(
        Array.from({ length: 15 }, (_, i) => ({
          id: i + 1,
          name: `operator_${i + 1}`,
          role: i % 2 === 0 ? "admin" : "member",
          active: true,
          cluster: `zone_${(i % 3) + 1}`,
        })),
        null,
        2
      );

      const res = runTokenSaverSimulation({ text: customPayload });
      expect(res.beforeChars).toBeGreaterThan(0);
      expect(res.afterChars).toBeLessThan(res.beforeChars);
      expect(res.savedTokens).toBeGreaterThan(0);
      expect(res.savedPct).toBeGreaterThan(0);
      expect(res.durationMs).toBeGreaterThanOrEqual(0);
    });
  });
});
