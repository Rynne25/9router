import { describe, expect, it } from "vitest";
import {
  LED_CLASS,
  STATUS_LABEL,
  TIER_CLASS,
  computeFleetTelemetry,
  extractAccountChannels,
  formatCompactReset,
  pctTone,
  splitEmailParts,
} from "../../src/app/(dashboard)/dashboard/quota/components/quotaTelemetry.js";

describe("v0.5.142 Quota Telemetry Utilities", () => {
  describe("pctTone", () => {
    it("returns muted slate tone for null/undefined/NaN", () => {
      expect(pctTone(null).stroke).toBe("#52525b");
      expect(pctTone(undefined).stroke).toBe("#52525b");
      expect(pctTone("invalid").stroke).toBe("#52525b");
    });

    it("returns emerald for > 30%", () => {
      const tone = pctTone(75);
      expect(tone.stroke).toBe("#34d399");
      expect(tone.bar).toContain("bg-emerald-400");
      expect(tone.text).toContain("text-emerald-300");
    });

    it("returns amber for 6% to 30%", () => {
      const tone = pctTone(25);
      expect(tone.stroke).toBe("#fbbf24");
      expect(tone.bar).toContain("bg-amber-400");
      expect(tone.text).toContain("text-amber-300");
    });

    it("returns rose for <= 5%", () => {
      const tone = pctTone(4);
      expect(tone.stroke).toBe("#fb7185");
      expect(tone.bar).toContain("bg-rose-500");
      expect(tone.text).toContain("text-rose-300");
    });
  });

  describe("splitEmailParts", () => {
    it("splits standard emails into user and domain", () => {
      expect(splitEmailParts("duongtronghieu16@gmail.com")).toEqual({
        user: "duongtronghieu16",
        domain: "@gmail.com",
      });
      expect(splitEmailParts("test.user+tag@company.co.uk")).toEqual({
        user: "test.user+tag",
        domain: "@company.co.uk",
      });
    });

    it("handles non-email labels without errors", () => {
      expect(splitEmailParts("conn-local-123")).toEqual({
        user: "conn-local-123",
        domain: "",
      });
      expect(splitEmailParts("")).toEqual({
        user: "",
        domain: "",
      });
    });
  });

  describe("formatCompactReset", () => {
    it("returns '-' for empty or expired timestamps", () => {
      expect(formatCompactReset(null)).toBe("-");
      expect(formatCompactReset(new Date(Date.now() - 50000).toISOString())).toBe("-");
    });

    it("formats minutes for < 60m", () => {
      const target = new Date(Date.now() + 25 * 60 * 1000).toISOString();
      expect(formatCompactReset(target)).toBe("25m");
    });

    it("formats hours and minutes for < 24h", () => {
      const target = new Date(Date.now() + (4 * 60 + 15) * 60 * 1000).toISOString();
      expect(formatCompactReset(target)).toBe("4h15m");
    });

    it("formats days and hours for >= 24h", () => {
      const target = new Date(Date.now() + (3 * 24 + 18) * 3600 * 1000).toISOString();
      expect(formatCompactReset(target)).toBe("3d18h");
    });
  });

  describe("extractAccountChannels", () => {
    it("parses full Antigravity quota windows correctly", () => {
      const futureReset = new Date(Date.now() + 3600000).toISOString();
      const weeklyReset = new Date(Date.now() + 86400000).toISOString();

      const conn = { id: "c1", provider: "antigravity", name: "user1@gmail.com" };
      const quota = {
        quotas: [
          { modelKey: "gemini_session", name: "Gemini 5 giờ", remainingPercentage: 80, resetAt: futureReset, total: 100 },
          { modelKey: "gemini_weekly", name: "Gemini Tuần", remainingPercentage: 65, resetAt: weeklyReset, total: 100 },
          { modelKey: "claude_gpt_session", name: "Claude 5 giờ", remainingPercentage: 100, resetAt: futureReset, total: 100 },
          { modelKey: "claude_gpt_weekly", name: "Claude Tuần", remainingPercentage: 90, resetAt: weeklyReset, total: 100 },
          { modelKey: "gemini-3.1-flash-image", name: "Gemini 3.1 Flash Image", remainingPercentage: 50, resetAt: futureReset, total: 100 },
        ],
      };

      const ch = extractAccountChannels(conn, quota);
      expect(ch.isAntigravity).toBe(true);
      expect(ch.g5h?.pct).toBe(80);
      expect(ch.gw?.pct).toBe(65);
      expect(ch.c5h?.pct).toBe(100);
      expect(ch.cw?.pct).toBe(90);
      expect(ch.img?.pct).toBe(50);
      expect(ch.minPct).toBe(50);
      expect(ch.avgPct).toBe(77); // (80 + 65 + 100 + 90 + 50) / 5 = 77
      expect(ch.earliestResetAt).toBe(futureReset);
      expect(ch.windowCount).toBe(5);
    });

    it("handles non-Antigravity providers by mapping slots 0..3", () => {
      const conn = { id: "c2", provider: "openai", name: "OpenAI Key" };
      const quota = {
        quotas: [
          { name: "Tier 1 Daily", remainingPercentage: 40, total: 100 },
          { name: "Monthly Limit", remainingPercentage: 90, total: 100 },
        ],
      };

      const ch = extractAccountChannels(conn, quota);
      expect(ch.isAntigravity).toBe(false);
      expect(ch.g5h?.pct).toBe(40);
      expect(ch.gw?.pct).toBe(90);
      expect(ch.minPct).toBe(40);
      expect(ch.avgPct).toBe(65);
    });
  });

  describe("computeFleetTelemetry", () => {
    it("aggregates fleet health counts and cluster averages", () => {
      const connections = [
        { id: "c1", provider: "antigravity", isActive: true },
        { id: "c2", provider: "antigravity", isActive: true },
        { id: "c3", provider: "antigravity", isActive: false },
      ];

      const quotaData = {
        c1: {
          quotas: [
            { modelKey: "gemini_session", remainingPercentage: 90, total: 100 },
            { modelKey: "claude_gpt_session", remainingPercentage: 80, total: 100 },
          ],
        },
        c2: {
          quotas: [
            { modelKey: "gemini_session", remainingPercentage: 20, total: 100 }, // low <= 30%
            { modelKey: "claude_gpt_session", remainingPercentage: 60, total: 100 },
          ],
        },
        c3: {
          quotas: [
            { modelKey: "gemini_session", remainingPercentage: 100, total: 100 },
          ],
        },
      };

      const telem = computeFleetTelemetry(connections, quotaData, {});
      expect(telem.counts.total).toBe(3);
      expect(telem.counts.healthy).toBe(1); // c1
      expect(telem.counts.low).toBe(1);     // c2 (has 20% <= 30%)
      expect(telem.counts.disabled).toBe(1);// c3
      expect(telem.counts.down).toBe(0);

      // Gemini avg across active c1 (90) and c2 (20) = 55%
      expect(telem.geminiAvgPct).toBe(55);
      // Claude avg across active c1 (80) and c2 (60) = 70%
      expect(telem.claudeAvgPct).toBe(70);
    });
  });
});
