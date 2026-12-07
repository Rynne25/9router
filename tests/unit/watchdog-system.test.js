import { describe, it, expect } from "vitest";
import {
  redactSecrets,
  normalizeConsoleEntry,
  normalizeRequestLogEntry,
} from "@/lib/watchdog/collector.js";
import {
  detectAnomalies,
  buildRuleBasedReport,
  compareSeverity,
} from "@/lib/watchdog/detector.js";
import {
  parseWatchdogModelSpec,
  extractJsonObject,
} from "@/lib/watchdog/analyzer.js";

describe("AI System Watchdog — Collector, Detector & Analyzer", () => {
  it("redacts Bearer tokens, API keys, and JSON secrets before storing or sending to LLM", () => {
    const raw =
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secret "apiKey":"AIzaSyDummyKey123456789012345" sk-proj-abcdefghijklmnop token=my_secret_tok';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain("eyJhbGciOiJIUzI1NiJ9.secret");
    expect(clean).not.toContain("AIzaSyDummyKey123456789012345");
    expect(clean).not.toContain("sk-proj-abcdefghijklmnop");
    expect(clean).not.toContain("my_secret_tok");
    expect(clean).toContain("[REDACTED]");
  });

  it("reports healthy (ok) with deterministic signature when all 4 layers are clean", () => {
    const snapshot = {
      collectedAt: "2026-12-06T00:00:00.000Z",
      console: { enabled: true, errorCount: 0, warnCount: 1, recentErrors: [], repeatedPatterns: [] },
      requests: {
        enabled: true,
        totalRequests: 25,
        count4xx: 0,
        count5xx: 0,
        count429: 0,
        slowCount: 0,
        avgLatencyMs: 650,
        p95LatencyMs: 1400,
        errorRatePct: 0,
        upstreamEventTotal: 0,
        upstream429Count: 0,
        upstream5xxCount: 0,
        failedSamples: [],
        errorSummary: [],
        recentErrorEvents: [],
      },
      providers: {
        enabled: true,
        fullyDownProviders: [],
        brokenAccounts: [],
        expiredTokens: [],
        rateLimitedAccounts: [],
      },
      sidecars: {
        enabled: true,
        mitm: { running: true },
        headroom: { configured: true, running: true, url: "http://localhost:8787" },
        pxpipe: { enabled: false, running: false },
        tunnel: { configured: false, running: false },
        aistudio2api: { installed: true, running: true, origin: "http://127.0.0.1:2048" },
        runtime: { uptimeSec: 3600, heapUsedMB: 140, heapTotalMB: 256, rssMB: 310 },
      },
    };

    const detection = detectAnomalies(snapshot);
    expect(detection.severity).toBe("ok");
    expect(detection.findings).toHaveLength(0);
    expect(detection.signature).toHaveLength(16);

    const ruleReport = buildRuleBasedReport(snapshot, detection, { trigger: "manual" });
    expect(ruleReport.severity).toBe("ok");
    expect(ruleReport.status).toBe("resolved");
    expect(ruleReport.issues).toEqual([]);
  });

  it("detects multi-layer critical failures and builds structured Vietnamese rule-based fallback report", () => {
    const snapshot = {
      collectedAt: "2026-12-06T00:00:00.000Z",
      console: {
        enabled: true,
        errorCount: 16,
        warnCount: 4,
        recentErrors: [{ level: "error", message: "ECONNREFUSED 127.0.0.1:2048" }],
        repeatedPatterns: [{ pattern: "error:ECONNREFUSED 127.0.0.1:2048", count: 10 }],
      },
      requests: {
        enabled: true,
        totalRequests: 20,
        count4xx: 6,
        count5xx: 5,
        count429: 4,
        slowCount: 4,
        avgLatencyMs: 9200,
        p95LatencyMs: 28000,
        errorRatePct: 55,
        upstreamEventTotal: 9,
        upstream429Count: 4,
        upstream5xxCount: 4,
        failedSamples: [{ provider: "antigravity", model: "gemini-4-argon", status: 429, error: "Quota exceeded" }],
        errorSummary: [{ provider: "antigravity", model: "gemini-4-argon", reason: "QUOTA_EXHAUSTED", count: 4 }],
        recentErrorEvents: [],
      },
      providers: {
        enabled: true,
        fullyDownProviders: [{ provider: "antigravity", active: 2, errored: 2, rateLimited: 0 }],
        brokenAccounts: [{ provider: "antigravity", name: "acc1", testStatus: "unavailable", errorCode: "401", lastError: "Token expired" }],
        expiredTokens: [{ provider: "antigravity", name: "acc1", expiresAt: "2026-12-05T00:00:00.000Z" }],
        rateLimitedAccounts: [],
      },
      sidecars: {
        enabled: true,
        mitm: { running: true },
        headroom: { configured: true, running: false, url: "http://localhost:8787" },
        pxpipe: { enabled: false, running: false },
        tunnel: { configured: false, running: false },
        aistudio2api: { installed: true, running: false, origin: "http://127.0.0.1:2048" },
        runtime: { uptimeSec: 3600, heapUsedMB: 180, heapTotalMB: 300, rssMB: 410 },
      },
    };

    const detection = detectAnomalies(snapshot);
    expect(detection.severity).toBe("critical");
    const codes = detection.findings.map((f) => f.code);
    expect(codes).toContain("CONSOLE_ERROR_BURST");
    expect(codes).toContain("HTTP_5XX_OR_ERROR_SPIKE");
    expect(codes).toContain("RATE_LIMIT_STORM");
    expect(codes).toContain("LATENCY_SPIKE");
    expect(codes).toContain("PROVIDER_ALL_DOWN");
    expect(codes).toContain("SIDECAR_HEADROOM_DOWN");
    expect(codes).toContain("SIDECAR_AISTUDIO2API_DOWN");

    const ruleReport = buildRuleBasedReport(snapshot, detection, {
      trigger: "anomaly",
      fallbackReason: "AIStudio2API offline",
    });
    expect(ruleReport.severity).toBe("critical");
    expect(ruleReport.status).toBe("open");
    expect(ruleReport.engine).toBe("rule-based");
    expect(ruleReport.issues.length).toBeGreaterThanOrEqual(7);
    expect(ruleReport.summary).toContain("AIStudio2API offline");
  });

  it("parses AIStudio2API and custom provider model specs with thinking level suffixes", () => {
    expect(parseWatchdogModelSpec("gemini-3.8-flash", "low")).toEqual({
      isAIStudio2Api: true,
      modelId: "gemini-3.8-flash",
      rawValue: "gemini-3.8-flash",
      thinkingLevel: "low",
    });

    expect(parseWatchdogModelSpec("aistudio2api/gemini-3.8-flash(high)", "low")).toEqual({
      isAIStudio2Api: true,
      modelId: "gemini-3.8-flash",
      rawValue: "aistudio2api/gemini-3.8-flash(high)",
      thinkingLevel: "high",
    });

    expect(parseWatchdogModelSpec("as2a/gemini-3.8-flash", "medium")).toEqual({
      isAIStudio2Api: true,
      modelId: "gemini-3.8-flash",
      rawValue: "as2a/gemini-3.8-flash(medium)",
      thinkingLevel: "medium",
    });

    expect(parseWatchdogModelSpec("ag/gemini-4-argon(medium)", "low")).toEqual({
      isAIStudio2Api: false,
      modelId: "ag/gemini-4-argon",
      rawValue: "ag/gemini-4-argon(medium)",
      thinkingLevel: "medium",
    });
  });

  it("extracts valid JSON from fenced markdown or noisy LLM output", () => {
    const fenced = '```json\n{"severity":"warning","title":"Test","summary":"OK","issues":[]}\n```';
    expect(extractJsonObject(fenced)?.severity).toBe("warning");

    const noisy = 'Here is the analysis:\n{"severity":"critical","title":"Down","summary":"Err","issues":[]}\nDone.';
    expect(extractJsonObject(noisy)?.title).toBe("Down");

    expect(extractJsonObject("not json at all")).toBeNull();
  });

  it("compares severities monotonically", () => {
    expect(compareSeverity("critical", "warning")).toBeGreaterThan(0);
    expect(compareSeverity("warning", "ok")).toBeGreaterThan(0);
    expect(compareSeverity("ok", "ok")).toBe(0);
  });

  it("normalizes structured and string console log entries without losing error/warn level", () => {
    const fixedNow = Date.parse("2026-12-07T06:00:00.000Z");
    expect(
      normalizeConsoleEntry({
        timestamp: "2026-12-07T05:58:00.000Z",
        level: "ERROR",
        message: "upstream timeout",
      }, fixedNow)
    ).toEqual({
      timestamp: "2026-12-07T05:58:00.000Z",
      level: "error",
      message: "upstream timeout",
    });

    expect(
      normalizeConsoleEntry("[12:55:01] [ERROR] ❌ socket hang up", fixedNow)
    ).toEqual({
      timestamp: "2026-12-07T06:00:00.000Z",
      level: "error",
      message: "[12:55:01] [ERROR] ❌ socket hang up",
    });

    expect(
      normalizeConsoleEntry("[12:55:01] [WARN] ⚠️ high latency", fixedNow)?.level
    ).toBe("warn");
  });

  it("normalizes structured usageHistory rows and pipe-delimited getRecentLogs strings", () => {
    expect(
      normalizeRequestLogEntry({
        timestamp: "2026-12-07T05:59:00.000Z",
        provider: "AISTUDIO2API",
        model: "gemini-4-hydrogen",
        status: "200",
        latency: 420,
      })
    ).toEqual({
      timestamp: "2026-12-07T05:59:00.000Z",
      provider: "aistudio2api",
      model: "gemini-4-hydrogen",
      status: 200,
      duration: 420,
      error: "",
    });

    const parsedPipe = normalizeRequestLogEntry(
      "07-12-2026 12:55:10 | gemini-4-neon | AISTUDIO2API | acc1 | 1200 | 350 | 502"
    );
    expect(parsedPipe?.provider).toBe("aistudio2api");
    expect(parsedPipe?.model).toBe("gemini-4-neon");
    expect(parsedPipe?.status).toBe(502);
    expect(parsedPipe?.timestamp).toBeTruthy();
  });
});
