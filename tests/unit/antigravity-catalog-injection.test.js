import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import zlib from "zlib";
import { MITM_TOOLS } from "@/shared/constants/cliTools";

const require = createRequire(import.meta.url);
const {
  COUNT_TOKENS_FALLBACK_MODEL,
  PLACEHOLDER_MIN,
  PLACEHOLDER_MAX,
  isFetchAvailableModelsRequest,
  isCountTokensRequest,
  sanitizeCustomModelId,
  normalizeCustomModelList,
  inferModelProvider,
  collectUsedPlaceholders,
  allocatePlaceholder,
  injectCustomModelsIntoCatalog,
  decompressResponseBody,
  rewriteCountTokensBodyForCustomModel,
} = require("../../src/mitm/antigravityCatalog.js");
const { MODEL_SYNONYMS, MODEL_PATTERNS } = require("../../src/mitm/config.js");

describe("Antigravity 2.0 custom model catalog injection", () => {
  it("detects :fetchAvailableModels and :countTokens POST requests only for antigravity", () => {
    expect(isFetchAvailableModelsRequest("antigravity", {
      method: "POST",
      url: "/v1internal:fetchAvailableModels",
    })).toBe(true);
    expect(isFetchAvailableModelsRequest("antigravity", {
      method: "GET",
      url: "/v1internal:fetchAvailableModels",
    })).toBe(false);
    expect(isFetchAvailableModelsRequest("kiro", {
      method: "POST",
      url: "/v1internal:fetchAvailableModels",
    })).toBe(false);

    expect(isCountTokensRequest("antigravity", {
      method: "POST",
      url: "/v1internal:countTokens",
    })).toBe(true);
    expect(isCountTokensRequest("antigravity", {
      method: "POST",
      url: "/v1internal:streamGenerateContent?alt=sse",
    })).toBe(false);
  });

  it("sanitizes custom IDs and normalizes list without duplicates", () => {
    expect(sanitizeCustomModelId("cx/GPT 5.4 (High)!")).toBe("cx-gpt-5.4-high");
    expect(sanitizeCustomModelId("---bad")).toBe("bad");
    expect(sanitizeCustomModelId("", "9r-My Custom")).toBe("9r-my-custom");

    const list = normalizeCustomModelList([
      { id: "9r-gpt-5-4", displayName: "GPT-5.4 High", targetModel: "cx/gpt-5.4" },
      { id: "9R-GPT-5-4", displayName: "Duplicate", targetModel: "cx/other" },
      { id: "missing-target", displayName: "Broken", targetModel: "   " },
      { displayName: "DeepSeek R1", targetModel: "or/deepseek/deepseek-r1", enabled: false, tagTitle: "OR" },
    ]);

    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      id: "9r-gpt-5-4",
      displayName: "GPT-5.4 High",
      targetModel: "cx/gpt-5.4",
      tagTitle: "9Router",
      enabled: true,
    });
    expect(list[1]).toMatchObject({
      id: "9r-deepseek-r1",
      displayName: "DeepSeek R1",
      targetModel: "or/deepseek/deepseek-r1",
      tagTitle: "OR",
      enabled: false,
    });
  });

  it("maps target models to valid Antigravity 2.0 MODEL_PROVIDER enums", () => {
    expect(inferModelProvider("cc/claude-opus-5-5")).toBe("MODEL_PROVIDER_ANTHROPIC");
    expect(inferModelProvider("cx/gpt-5.4")).toBe("MODEL_PROVIDER_OPENAI");
    expect(inferModelProvider("or/deepseek/deepseek-r1")).toBe("MODEL_PROVIDER_DEEPSEEK");
    expect(inferModelProvider("zai/glm-5")).toBe("MODEL_PROVIDER_GLM");
    expect(inferModelProvider("kmc/kimi-k2.5")).toBe("MODEL_PROVIDER_KIMI");
    expect(inferModelProvider("xai/grok-4")).toBe("MODEL_PROVIDER_XAI");
    expect(inferModelProvider("as2a/gemini-4-neon")).toBe("MODEL_PROVIDER_GOOGLE");
    expect(inferModelProvider("my-router-combo")).toBe("MODEL_PROVIDER_ANTIGRAVITY");
  });

  it("allocates collision-free MODEL_PLACEHOLDER_M enums inside [700..1649]", () => {
    const used = collectUsedPlaceholders({
      a: { model: "MODEL_PLACEHOLDER_M532" },
      b: { model: "MODEL_PLACEHOLDER_M900" },
      c: { model: "MODEL_GOOGLE_GEMINI_2_5_FLASH" },
    });
    expect(used.has(532)).toBe(true);
    expect(used.has(900)).toBe(true);

    const p1 = allocatePlaceholder(used);
    expect(p1).toBe("MODEL_PLACEHOLDER_M901");
    const num = Number(p1.replace("MODEL_PLACEHOLDER_M", ""));
    expect(num).toBeGreaterThanOrEqual(PLACEHOLDER_MIN);
    expect(num).toBeLessThanOrEqual(PLACEHOLDER_MAX);
  });

  it("injects enabled custom models into catalog models and agentModelSorts without overwriting upstream models", () => {
    const sampleCatalog = {
      defaultAgentModelId: "gemini-4-neon-high",
      models: {
        "gemini-4-neon-high": {
          displayName: "Gemini 4 Neon (High)",
          model: "MODEL_PLACEHOLDER_M532",
          supportedMimeTypes: { "image/png": true, "text/plain": true },
        },
      },
      agentModelSorts: [
        {
          displayName: "Recommended",
          groups: [
            { modelIds: ["gemini-4-neon-high"] },
          ],
        },
      ],
    };

    const result = injectCustomModelsIntoCatalog(
      sampleCatalog,
      [
        // Attempt to collide with built-in upstream key -> must be skipped
        { id: "gemini-4-neon-high", displayName: "Hijack", targetModel: "cx/gpt-5.4", enabled: true },
        // Disabled -> must be skipped
        { id: "9r-disabled", displayName: "Disabled", targetModel: "cx/gpt-4o", enabled: false },
        // Valid custom models
        { id: "9r-gpt-5-4", displayName: "GPT-5.4 (Codex)", targetModel: "cx/gpt-5.4", tagTitle: "Codex", enabled: true },
        { id: "9r-claude-opus", displayName: "Claude Opus (9R)", targetModel: "cc/claude-opus-4-6", enabled: true },
      ],
      { nowMs: Date.UTC(2026, 11, 6, 0, 0, 0) }
    );

    expect(result.modified).toBe(true);
    expect(result.injectedIds).toEqual(["9r-gpt-5-4", "9r-claude-opus"]);
    expect(result.placeholderToModelId).toEqual({
      MODEL_PLACEHOLDER_M900: "9r-gpt-5-4",
      MODEL_PLACEHOLDER_M901: "9r-claude-opus",
    });

    // Original upstream entry untouched
    expect(result.catalog.models["gemini-4-neon-high"].displayName).toBe("Gemini 4 Neon (High)");
    expect(result.catalog.models["9r-disabled"]).toBeUndefined();

    // Injected entries follow exact ModelDetails schema
    expect(result.catalog.models["9r-gpt-5-4"]).toMatchObject({
      displayName: "GPT-5.4 (Codex)",
      recommended: true,
      supportsImages: true,
      supportsThinking: true,
      apiProvider: "API_PROVIDER_GOOGLE_GEMINI",
      modelProvider: "MODEL_PROVIDER_OPENAI",
      model: "MODEL_PLACEHOLDER_M900",
      tagTitle: "Codex",
      quotaInfo: { remainingFraction: 1 },
      supportedMimeTypes: { "image/png": true, "text/plain": true },
    });
    expect(result.catalog.models["9r-claude-opus"]).toMatchObject({
      model: "MODEL_PLACEHOLDER_M901",
      modelProvider: "MODEL_PROVIDER_ANTHROPIC",
      tagTitle: "9Router",
    });

    expect(result.catalog.agentModelSorts[0].groups[0].modelIds).toEqual([
      "gemini-4-neon-high",
      "9r-gpt-5-4",
      "9r-claude-opus",
    ]);
  });

  it("round-trips gzip, brotli, deflate and identity catalog payloads", () => {
    const raw = Buffer.from(JSON.stringify({ models: { a: 1 } }), "utf8");
    expect(decompressResponseBody(raw, "").equals(raw)).toBe(true);
    expect(decompressResponseBody(zlib.gzipSync(raw), "gzip").equals(raw)).toBe(true);
    expect(decompressResponseBody(zlib.brotliCompressSync(raw), "br").equals(raw)).toBe(true);
    expect(decompressResponseBody(zlib.deflateSync(raw), "deflate").equals(raw)).toBe(true);
  });

  it("rewrites :countTokens model IDs only when targeting an injected custom model", () => {
    const customModels = [{ id: "9r-gpt-5-4", displayName: "GPT-5.4", targetModel: "cx/gpt-5.4", enabled: true }];
    const hitBuf = Buffer.from(JSON.stringify({ model: "9r-gpt-5-4", request: { contents: [] } }), "utf8");
    const rewritten = rewriteCountTokensBodyForCustomModel(hitBuf, customModels);
    expect(rewritten).not.toBeNull();
    expect(JSON.parse(rewritten.toString("utf8")).model).toBe(COUNT_TOKENS_FALLBACK_MODEL);

    const builtinBuf = Buffer.from(JSON.stringify({ model: "gemini-4-neon-high", request: { contents: [] } }), "utf8");
    expect(rewriteCountTokensBodyForCustomModel(builtinBuf, customModels)).toBeNull();
  });

  it("registers gemini-4-neon-xhigh across MITM tool definitions, synonyms, and patterns", () => {
    expect(MITM_TOOLS.antigravity.modelAliases).toContain("gemini-4-neon-xhigh");
    expect(MITM_TOOLS.antigravity.defaultModels.some((m) => m.alias === "gemini-4-neon-xhigh")).toBe(true);
    expect(MODEL_SYNONYMS.antigravity["gemini-4-neon-xhigh"]).toBe("gemini-4-neon-xhigh");
    const matched = MODEL_PATTERNS.antigravity.find((p) => p.match.test("gemini-4-neon-xhigh"));
    expect(matched?.alias).toBe("gemini-4-neon-xhigh");
  });

  it("expands thinkingLevels into groupedModels + Thinking effort submenu variants and hides eye-disabled built-in models", () => {
    const upstreamCatalog = {
      models: {
        "gemini-4-neon-high": { displayName: "Gemini 4 Neon (High)" },
        "claude-opus-5-5-medium": { displayName: "Claude Opus 5.5 (Medium)" },
      },
      groupedModels: {
        "gemini-4-neon": {
          displayName: "Gemini 4 Neon",
          supportedThinkingLevels: [{ thinkingSuffix: "high", thinkingDisplayName: "High" }],
        },
        "claude-opus-5-5": {
          displayName: "Claude Opus 5.5",
          supportedThinkingLevels: [{ thinkingSuffix: "medium", thinkingDisplayName: "Medium" }],
        },
      },
      agentModelSorts: [
        {
          displayName: "Recommended",
          groups: [{ modelIds: ["gemini-4-neon-high", "claude-opus-5-5-medium"] }],
        },
      ],
    };

    const customModels = [
      {
        id: "9r-gemini-4-neon",
        displayName: "Gemini 4 Neon",
        targetModel: "aistudio2api/gemini-4-neon",
        supportsThinking: true,
        thinkingLevels: ["low", "medium", "high", "xhigh"],
      },
    ];

    const result = injectCustomModelsIntoCatalog(upstreamCatalog, customModels, {
      hiddenModels: ["claude-opus-5-5-medium"],
    });

    expect(result.modified).toBe(true);
    // Eye-disabled built-in model (and its group) is removed from menu
    expect(result.catalog.models["claude-opus-5-5-medium"]).toBeUndefined();
    expect(result.catalog.groupedModels["claude-opus-5-5"]).toBeUndefined();
    expect(result.catalog.agentModelSorts[0].groups[0].modelIds).not.toContain("claude-opus-5-5-medium");

    // Injected 9Router model creates groupedModels submenu with 4 thinking effort levels
    expect(result.catalog.groupedModels["9r-gemini-4-neon"]).toEqual({
      displayName: "Gemini 4 Neon",
      supportedThinkingLevels: [
        { thinkingSuffix: "low", thinkingDisplayName: "Low" },
        { thinkingSuffix: "medium", thinkingDisplayName: "Medium" },
        { thinkingSuffix: "high", thinkingDisplayName: "High" },
        { thinkingSuffix: "xhigh", thinkingDisplayName: "Extra High" },
      ],
    });
    expect(result.catalog.models["9r-gemini-4-neon-high"].displayName).toBe("Gemini 4 Neon [9Router] (High)");
    expect(result.catalog.models["9r-gemini-4-neon-xhigh"].displayName).toBe("Gemini 4 Neon (Extra High)");
    expect(result.catalog.models["9r-gemini-4-neon-xhigh"].thinkingLevel).toBe(100);
    expect(result.mappings["9r-gemini-4-neon-xhigh"]).toBe("aistudio2api/gemini-4-neon(extra)");
    expect(result.mappings["9r-gemini-4-neon-high"]).toBe("aistudio2api/gemini-4-neon(high)");
  });
});
