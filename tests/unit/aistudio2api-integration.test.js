import { describe, expect, it } from "vitest";
import REGISTRY from "../../open-sse/providers/registry/index.js";
import aistudio2apiRegistry from "../../open-sse/providers/registry/aistudio2api.js";
import { PROVIDERS, PROVIDER_MODELS, PROVIDER_MEDIA } from "../../open-sse/providers/index.js";
import { getExecutor } from "../../open-sse/executors/index.js";
import { AIStudio2APIExecutor, parseAIStudio2ApiResetAtMs } from "../../open-sse/executors/aistudio2api.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import { getThinkingLevels } from "../../open-sse/providers/thinkingLevels.js";
import { applyThinking } from "../../open-sse/translator/concerns/thinkingUnified.js";
import { translateRequest, translateResponse } from "../../open-sse/translator/index.js";
import { FORMATS } from "../../open-sse/translator/formats.js";
import { antigravityToGeminiRequest } from "../../open-sse/translator/request/antigravity-to-gemini.js";
import { geminiToAntigravityResponse } from "../../open-sse/translator/response/gemini-to-antigravity.js";
import { normalizeAIStudio2ApiModel, isBuildChannelModelId } from "../../open-sse/services/aistudio2apiModels.js";
import { getImageAdapter } from "../../open-sse/handlers/imageProviders/index.js";
import { getTtsAdapter } from "../../open-sse/handlers/ttsProviders/index.js";
import { getVideoAdapter } from "../../open-sse/handlers/videoProviders/index.js";
import "../../tests/translator/registerAll.js";

describe("AIStudio2API Provider Registration & Transports", () => {
  it("registers in REGISTRY with id, alias, aliases, and correct priority", () => {
    const entry = REGISTRY.find((e) => e.id === "aistudio2api");
    expect(entry).toBeDefined();
    expect(entry.alias).toBe("aistudio2api");
    expect(entry.aliases).toContain("as2a");
    expect(entry.aliases).toContain("aistudio");
    expect(entry.display?.name).toBe("AIStudio2API");
    expect(entry.category).toBe("freeTier");
    expect(entry.apiKeyOptionalWith).toBe("baseUrl");
  });

  it("exposes multi-endpoint transports for gemini, openai, openai-responses, claude", () => {
    const p = PROVIDERS.aistudio2api;
    expect(p).toBeDefined();
    expect(p.format).toBe("gemini");
    expect(Array.isArray(p.transports)).toBe(true);

    const fmts = p.transports.map((t) => t.format);
    expect(fmts).toContain("gemini");
    expect(fmts).toContain("openai");
    expect(fmts).toContain("openai-responses");
    expect(fmts).toContain("claude");
  });

  it("registers media services: image, tts, stt, video, systemone, searchViaChat", () => {
    const entry = aistudio2apiRegistry;
    expect(entry.serviceKinds).toContain("image");
    expect(entry.serviceKinds).toContain("tts");
    expect(entry.serviceKinds).toContain("stt");
    expect(entry.serviceKinds).toContain("video");
    expect(entry.serviceKinds).toContain("systemone");
    expect(entry.serviceKinds).toContain("webSearch");

    expect(getImageAdapter("aistudio2api")).toBeDefined();
    expect(getTtsAdapter("aistudio2api")).toBeDefined();
    expect(getVideoAdapter("aistudio2api")).toBeDefined();
    expect(PROVIDER_MEDIA.aistudio2api?.systemoneConfig).toBeDefined();
    expect(PROVIDER_MEDIA.aistudio2api?.searchViaChat).toBeDefined();
  });
});

describe("AIStudio2APIExecutor", () => {
  const executor = getExecutor("aistudio2api");

  it("is an instance of AIStudio2APIExecutor", () => {
    expect(executor).toBeInstanceOf(AIStudio2APIExecutor);
    expect(getExecutor("as2a")).toBeInstanceOf(AIStudio2APIExecutor);
    expect(getExecutor("aistudio")).toBeInstanceOf(AIStudio2APIExecutor);
  });

  it("builds correct URL per transport format and honors custom baseUrl", () => {
    const defaultOrigin = "http://127.0.0.1:2048";
    const customCreds = {
      providerSpecificData: { baseUrl: "http://192.168.1.50:2048/v1" },
    };
    const customOrigin = "http://192.168.1.50:2048";

    // Default gemini format
    expect(executor.buildUrl("gemini-4-hydrogen", true)).toBe(
      `${defaultOrigin}/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse`
    );
    expect(executor.buildUrl("gemini-4-hydrogen", false)).toBe(
      `${defaultOrigin}/v1beta/models/gemini-4-hydrogen:generateContent`
    );
    expect(executor.buildUrl("gemini-4-hydrogen", true, 0, customCreds)).toBe(
      `${customOrigin}/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse`
    );

    // OpenAI format
    const openaiCreds = { runtimeTransport: { format: "openai", baseUrl: `${defaultOrigin}/v1/chat/completions` } };
    expect(executor.buildUrl("gemini-4-hydrogen", true, 0, openaiCreds)).toBe(
      `${defaultOrigin}/v1/chat/completions`
    );

    // OpenAI Responses format
    const respCreds = { runtimeTransport: { format: "openai-responses", baseUrl: `${defaultOrigin}/v1/responses` } };
    expect(executor.buildUrl("gemini-4-hydrogen", true, 0, respCreds)).toBe(
      `${defaultOrigin}/v1/responses`
    );

    // Claude format
    const claudeCreds = { runtimeTransport: { format: "claude", baseUrl: `${defaultOrigin}/v1/messages` } };
    expect(executor.buildUrl("gemini-4-hydrogen", true, 0, claudeCreds)).toBe(
      `${defaultOrigin}/v1/messages`
    );
  });

  it("injects auth and X-AIStudio-Account headers correctly", () => {
    const creds = {
      apiKey: "test-secret-key",
      providerSpecificData: { aistudioAccount: "dev@example.com" },
    };

    // Gemini
    const gemHeaders = executor.buildHeaders(creds, true);
    expect(gemHeaders["x-goog-api-key"]).toBe("test-secret-key");
    expect(gemHeaders["X-AIStudio-Account"]).toBe("dev@example.com");
    expect(gemHeaders["Accept"]).toBe("text/event-stream");

    // OpenAI
    const oaiCreds = { ...creds, runtimeTransport: { format: "openai" } };
    const oaiHeaders = executor.buildHeaders(oaiCreds, false);
    expect(oaiHeaders["Authorization"]).toBe("Bearer test-secret-key");
    expect(oaiHeaders["X-AIStudio-Account"]).toBe("dev@example.com");
    expect(oaiHeaders["Accept"]).toBeUndefined();

    // Claude
    const claudeCreds = { ...creds, runtimeTransport: { format: "claude" } };
    const claudeHeaders = executor.buildHeaders(claudeCreds, true);
    expect(claudeHeaders["x-api-key"]).toBe("test-secret-key");
    expect(claudeHeaders["anthropic-version"]).toBe("2023-06-01");
    expect(claudeHeaders["X-AIStudio-Account"]).toBe("dev@example.com");
  });

  it("transforms request cleanly for gemini format (strips non-gemini keys, normalizes thinkingLevel)", () => {
    const rawBody = {
      model: "gemini-4-hydrogen",
      stream: true,
      reasoning_effort: "extra",
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      generationConfig: {
        thinkingConfig: { thinkingLevel: "extra", includeThoughts: true },
      },
    };

    const out = executor.transformRequest("gemini-4-hydrogen", rawBody, true, {});
    expect(out.model).toBeUndefined();
    expect(out.stream).toBeUndefined();
    expect(out.reasoning_effort).toBeUndefined();
    expect(out.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "EXTRA_HIGH",
      includeThoughts: true,
    });
  });

  it("auto-enables includeThoughts: true for reasoning Gemini models when thinkingConfig is omitted or partial", () => {
    const outNoConfig = executor.transformRequest(
      "gemini-3.8-flash-high",
      { contents: [{ role: "user", parts: [{ text: "hi" }] }] },
      true,
      null
    );
    expect(outNoConfig.generationConfig).toEqual({
      thinkingConfig: { includeThoughts: true },
    });

    const outPartial = executor.transformRequest(
      "gemini-4-argon",
      {
        contents: [{ role: "user", parts: [{ text: "hi" }] }],
        generationConfig: { thinkingConfig: { thinkingLevel: "medium" } },
      },
      true,
      null
    );
    expect(outPartial.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "MEDIUM",
      includeThoughts: true,
    });
  });

  it("normalizes reasoning_effort for openai and claude transports", () => {
    const oaiCreds = { runtimeTransport: { format: "openai" } };
    const bodyOai = { model: "gemini-4-hydrogen(extra)", reasoning_effort: "extra" };
    const outOai = executor.transformRequest("gemini-4-hydrogen", bodyOai, true, oaiCreds);
    expect(outOai.model).toBe("gemini-4-hydrogen");
    expect(outOai.reasoning_effort).toBe("extra_high");
    expect(outOai.stream_options).toEqual({ include_usage: true });

    const claudeCreds = { runtimeTransport: { format: "claude" } };
    const bodyClaude = { model: "gemini-4-hydrogen", output_config: { effort: "extra" } };
    const outClaude = executor.transformRequest("gemini-4-hydrogen", bodyClaude, true, claudeCreds);
    expect(outClaude.output_config.effort).toBe("extra_high");
  });
});

describe("Direct Antigravity ↔ Gemini Translation", () => {
  it("translates Antigravity request directly to Gemini format without data loss", () => {
    const agRequest = {
      userAgent: "antigravity",
      model: "gemini-4-hydrogen",
      request: {
        contents: [
          {
            role: "user",
            parts: [
              { text: "What is in this file?" },
              { inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } },
            ],
          },
          {
            role: "model",
            parts: [
              { thought: true, text: "I need to inspect the tool result." },
              {
                functionCall: {
                  id: "call_read_1",
                  name: "read_file",
                  args: { path: "package.json" },
                },
                thoughtSignature: "sig_abc_123",
              },
            ],
          },
          {
            role: "user",
            parts: [
              {
                functionResponse: {
                  id: "call_read_1",
                  name: "read_file",
                  response: { content: '{"name":"test"}' },
                },
              },
            ],
          },
        ],
        systemInstruction: {
          role: "user",
          parts: [{ text: "You are a coding assistant." }],
        },
        generationConfig: {
          thinkingConfig: { thinkingLevel: "EXTRA_HIGH", includeThoughts: true },
          temperature: 0.2,
        },
        tools: [
          {
            functionDeclarations: [
              {
                name: "read_file",
                description: "Read a file",
                parameters: { type: "object", properties: { path: { type: "string" } } },
              },
            ],
            googleSearch: {},
          },
        ],
      },
    };

    const directGemini = antigravityToGeminiRequest("gemini-4-hydrogen", agRequest);
    expect(directGemini.model).toBe("gemini-4-hydrogen");
    expect(directGemini.contents.length).toBe(3);

    // Turn 1: user text + inlineData
    expect(directGemini.contents[0].role).toBe("user");
    expect(directGemini.contents[0].parts[0].text).toBe("What is in this file?");
    expect(directGemini.contents[0].parts[1].inlineData).toEqual({
      mimeType: "image/png",
      data: "iVBORw0KGgo=",
    });

    // Turn 2: model thought + functionCall with thoughtSignature
    expect(directGemini.contents[1].role).toBe("model");
    expect(directGemini.contents[1].parts[0].thought).toBe(true);
    expect(directGemini.contents[1].parts[0].text).toBe("I need to inspect the tool result.");
    expect(directGemini.contents[1].parts[1].functionCall).toEqual({
      id: "call_read_1",
      name: "read_file",
      args: { path: "package.json" },
    });
    expect(directGemini.contents[1].parts[1].thoughtSignature).toBe("sig_abc_123");

    // Turn 3: functionResponse
    expect(directGemini.contents[2].role).toBe("user");
    expect(directGemini.contents[2].parts[0].functionResponse).toBeDefined();
    expect(directGemini.contents[2].parts[0].functionResponse.id).toBe("call_read_1");

    // Tools & generationConfig
    expect(directGemini.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "EXTRA_HIGH",
      includeThoughts: true,
    });
    expect(directGemini.tools.length).toBe(2);
    expect(directGemini.tools[0].functionDeclarations).toHaveLength(1);
    expect(directGemini.tools[1].googleSearch).toBeDefined();

    // System instruction
    expect(directGemini.systemInstruction.parts[0].text).toBe("You are a coding assistant.");
  });

  it("wraps Gemini chunks in Antigravity envelope losslessly", () => {
    const gemChunk = {
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text: "Hello from AIStudio2API" }],
          },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 15,
        candidatesTokenCount: 10,
        totalTokenCount: 25,
      },
    };

    const wrapped = geminiToAntigravityResponse(gemChunk);
    expect(wrapped).toEqual({ response: gemChunk });

    // Idempotent if already wrapped
    expect(geminiToAntigravityResponse(wrapped)).toBe(wrapped);
  });

  it("handles antigravity→gemini→antigravity end-to-end direct route in translator index", () => {
    const agBody = {
      userAgent: "antigravity",
      model: "gemini-4-hydrogen",
      request: {
        contents: [{ role: "user", parts: [{ text: "ping" }] }],
        generationConfig: { thinkingConfig: { thinkingLevel: "HIGH" } },
      },
    };

    const translatedReq = translateRequest(FORMATS.ANTIGRAVITY, FORMATS.GEMINI, "gemini-4-hydrogen", agBody, true);
    expect(translatedReq.contents[0].parts[0].text).toBe("ping");
    expect(translatedReq.generationConfig.thinkingConfig).toBeDefined();

    const translatedRes = translateResponse(FORMATS.GEMINI, FORMATS.ANTIGRAVITY, { candidates: [{ content: { role: "model", parts: [{ text: "pong" }] } }] });
    expect(translatedRes[0]).toEqual({
      response: {
        candidates: [{ content: { role: "model", parts: [{ text: "pong" }] } }],
      },
    });
  });
});

describe("Thinking Levels & Capabilities for AIStudio2API", () => {
  it("resolves capabilities with reasoning=true and longDecode=false", () => {
    const caps = getCapabilitiesForModel("aistudio2api", "gemini-4-hydrogen");
    expect(caps.reasoning).toBe(true);
    expect(caps.thinkingFormat).toBe("gemini-level");
    expect(caps.thinkingCanDisable).toBe(false);
    expect(caps.longDecode).toBe(false);
    expect(caps.vision).toBe(true);
    expect(caps.search).toBe(true);
  });

  it("resolves exact thinking levels per model", () => {
    expect(getThinkingLevels("aistudio2api", "gemini-4-hydrogen")).toEqual(["low", "medium", "high", "extra"]);
    expect(getThinkingLevels("aistudio2api", "gemini-4-neon")).toEqual(["low", "medium", "high", "extra"]);
    expect(getThinkingLevels("aistudio2api", "gemini-4-argon")).toEqual(["low", "medium", "high"]);
    expect(getThinkingLevels("aistudio2api", "gemini-3.8-flash")).toEqual(["low", "medium", "high"]);
    expect(getThinkingLevels("aistudio2api", "gemini-3.5-flash-lite")).toEqual(["minimal", "low", "medium", "high"]);
    expect(getThinkingLevels("aistudio2api", "gemini-decision-1")).toBeNull();
  });

  it("applies extra thinkingLevel to wire format correctly", () => {
    const bodyGemini = { generationConfig: {} };
    applyThinking("gemini", "gemini-4-hydrogen(extra)", bodyGemini, "aistudio2api");
    expect(bodyGemini.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "EXTRA_HIGH",
      includeThoughts: true,
    });

    const bodyOai = {};
    applyThinking("openai", "gemini-4-hydrogen(extra)", bodyOai, "aistudio2api");
    expect(bodyOai.reasoning_effort).toBe("extra_high");
  });
});

describe("Model Discovery & Normalization", () => {
  it("identifies build channel models by pattern", () => {
    expect(isBuildChannelModelId("gemini-3.8-flash-build")).toBe(true);
    expect(isBuildChannelModelId("gemini-4-argon-build(low)")).toBe(true);
    expect(isBuildChannelModelId("gemini-3.8-flash")).toBe(false);
    expect(isBuildChannelModelId("gemini-4-hydrogen")).toBe(false);
  });

  it("normalizes AIStudio2API model item correctly", () => {
    const raw = {
      name: "models/gemini-4-hydrogen",
      displayName: "Gemini 4 Hydrogen",
      inputTokenLimit: 1048576,
      outputTokenLimit: 65536,
      thinking: true,
      thinkingLevels: ["LOW", "MEDIUM", "HIGH", "EXTRA_HIGH"],
      capabilities: { google_search: true, function_declarations: true },
      supportedGenerationMethods: ["generateContent", "countTokens"],
    };

    const norm = normalizeAIStudio2ApiModel(raw);
    expect(norm).toBeDefined();
    expect(norm.id).toBe("gemini-4-hydrogen");
    expect(norm.name).toBe("Gemini 4 Hydrogen");
    expect(norm.kind).toBe("llm");
    expect(norm.contextLength).toBe(1048576);
    expect(norm.maxOutputTokens).toBe(65536);
    expect(norm.thinkingLevels).toEqual(["low", "medium", "high", "extra"]);
    expect(norm.capabilities.search).toBe(true);
    expect(norm.capabilities.tools).toBe(true);
    expect(norm.capabilities.reasoning).toBe(true);
  });

  it("classifies media kinds correctly", () => {
    expect(normalizeAIStudio2ApiModel({ name: "gemini-3.8-flash-tts", capabilities: { speech_route: true }, supportedGenerationMethods: ["generateContent"] })?.kind).toBe("tts");
    expect(normalizeAIStudio2ApiModel({ name: "gemini-3.5-transcribe", capabilities: { transcription_output: true }, supportedGenerationMethods: ["generateContent"] })?.kind).toBe("stt");
    expect(normalizeAIStudio2ApiModel({ name: "gemini-nano-banana-2.1", capabilities: { image_route: true }, supportedGenerationMethods: ["generateContent"] })?.kind).toBe("image");
    expect(normalizeAIStudio2ApiModel({ name: "gemini-decision-1", supportedGenerationMethods: ["createDecision"] })?.kind).toBe("systemone");
  });
});

describe("AIStudio2API Verification Fallback", () => {
  it("triggers immediate fallback & cooldown on verification_required or restricted errors", async () => {
    const { checkFallbackError } = await import("open-sse/services/accountFallback.js");
    const verif = checkFallbackError(403, "Google 要求先验证该账户才能继续使用 Gemini API https://aistudio.google.com/verify-account", 0, "aistudio2api");
    expect(verif.shouldFallback).toBe(true);
    expect(verif.cooldownMs).toBeGreaterThanOrEqual(3600000);

    const restricted = checkFallbackError(403, "account_restricted: Google 已限制该账户使用 AI Studio", 0, "aistudio2api");
    expect(restricted.shouldFallback).toBe(true);
    expect(restricted.cooldownMs).toBeGreaterThanOrEqual(3600000);
  });

  it("fails over immediately on 429/503 with zero same-account retries and skips OAuth refresh", () => {
    expect(aistudio2apiRegistry.transport.retry["429"]).toEqual({ attempts: 0, delayMs: 0 });
    expect(aistudio2apiRegistry.transport.retry["503"]).toEqual({ attempts: 0, delayMs: 0 });
    const exec = new AIStudio2APIExecutor();
    expect(exec.noAuth).toBe(true);
  });

  it("parses ISO earliest-available, Chinese reset time, relative resets-in, and Retry-After on 429", () => {
    const now = Date.parse("2026-12-06T00:50:00+07:00");

    const isoOnly = parseAIStudio2ApiResetAtMs(
      null,
      '{"error":{"code":429,"message":"All available accounts for model gemini-4-neon are cooling down, earliest available at 2026-12-06T01:08:16+07:00"}}',
      now
    );
    expect(isoOnly).toBe(Date.parse("2026-12-06T01:08:16+07:00"));

    const zhIso = parseAIStudio2ApiResetAtMs(
      null,
      "模型 gemini-4-neon 的可用账户均在冷却，最早恢复时间 2026-12-06T01:08:16+07:00；套餐限额",
      now
    );
    expect(zhIso).toBe(Date.parse("2026-12-06T01:08:16+07:00"));

    const rel = parseAIStudio2ApiResetAtMs(
      null,
      "You've reached your usage limit for this model (resets in 14 hours, 6 minutes)",
      now
    );
    expect(rel).toBe(now + (14 * 60 + 6) * 60 * 1000);

    const retryAfterResp = { headers: new Headers({ "retry-after": "180" }) };
    expect(parseAIStudio2ApiResetAtMs(retryAfterResp, "rate limit", now)).toBe(now + 180_000);

    const exec = new AIStudio2APIExecutor();
    const parsed = exec.parseError(
      { status: 429, headers: new Headers() },
      "You've reached your usage limit (resets in 45 minutes)"
    );
    expect(parsed.status).toBe(429);
    expect(parsed.resetsAtMs).toBeGreaterThan(Date.now() + 44 * 60 * 1000);
  });

  it("never aborts failover on 400 missing/disabled account, 403 entitlement, or 429 without timestamp", async () => {
    const { checkFallbackError } = await import("open-sse/services/accountFallback.js");

    const missing = checkFallbackError(
      400,
      '{"error":{"code":400,"message":"No eligible AI Studio accounts: account hiuz25hg@gmail.com does not exist","status":"INVALID_ARGUMENT"}}',
      0,
      "aistudio2api"
    );
    expect(missing.shouldFallback).toBe(true);
    expect(missing.accountMissing).toBe(true);
    expect(missing.cooldownMs).toBeGreaterThanOrEqual(3600000);

    const noAccount503 = checkFallbackError(
      503,
      '{"error":{"code":503,"message":"No account can serve this request (accounts service restricted: 8)","status":"UNAVAILABLE"}}',
      0,
      "aistudio2api"
    );
    expect(noAccount503.shouldFallback).toBe(true);

    const entitlementEn = checkFallbackError(
      403,
      "Model gemini-4-neon requires one of these entitlements, which the accounts available to this request (free@gmail.com) do not have: Paid API key; Google AI Pro or Ultra subscription",
      0,
      "aistudio2api"
    );
    expect(entitlementEn.shouldFallback).toBe(true);
    expect(entitlementEn.modelScoped).toBe(true);
    expect(entitlementEn.modelUnsupported).toBeFalsy();
    expect(entitlementEn.cooldownMs).toBeGreaterThanOrEqual(6 * 3600000);

    const entitlementZh = checkFallbackError(
      403,
      "模型 gemini-4-neon 需要以下任一权益，本次请求可用的账户 free@gmail.com 都不具备：付费 API key；Google AI Pro 或 Ultra 订阅",
      0,
      "aistudio2api"
    );
    expect(entitlementZh.shouldFallback).toBe(true);
    expect(entitlementZh.modelScoped).toBe(true);

    const plain429 = checkFallbackError(429, "Rate limit exceeded", 0, "aistudio2api");
    expect(plain429.shouldFallback).toBe(true);
    expect(plain429.cooldownMs).toBeGreaterThanOrEqual(60000);
  });
});

describe("AIStudio2API Dedicated Flagship Thinking Variants", () => {
  it("resolves upstream model IDs with thinking suffixes for 3.8 Flash, Neon, Argon, Hydrogen without touching Antigravity", async () => {
    const { getModelUpstreamId } = await import("open-sse/config/providerModels.js");
    expect(getModelUpstreamId("aistudio2api", "gemini-3.8-flash-low")).toBe("gemini-3.8-flash(low)");
    expect(getModelUpstreamId("aistudio2api", "gemini-3.8-flash-medium")).toBe("gemini-3.8-flash(medium)");
    expect(getModelUpstreamId("aistudio2api", "gemini-3.8-flash-high")).toBe("gemini-3.8-flash(high)");
    expect(getModelUpstreamId("aistudio2api", "gemini-4-neon-extra")).toBe("gemini-4-neon(extra)");
    expect(getModelUpstreamId("aistudio2api", "gemini-4-argon-medium")).toBe("gemini-4-argon(medium)");
    expect(getModelUpstreamId("aistudio2api", "gemini-4-hydrogen-extra")).toBe("gemini-4-hydrogen(extra)");
    expect(getModelUpstreamId("aistudio2api", "gemini-4-hydrogen(extra)")).toBe("gemini-4-hydrogen(extra)");

    // Antigravity remains untouched
    expect(getModelUpstreamId("ag", "gemini-4-neon-extra")).toBe("gemini-4-neon-extra(extra)");
    expect(getModelUpstreamId("ag", "gemini-4-hydrogen-extra")).toBe("gemini-4-hydrogen-xhigh(extra)");
  });

  it("registers v0.4.0+ models (Nano Banana 3, Transcribe 1, Decision 2, Deep Research, Gemma 4 26B) and passes Nano Banana 3 params", async () => {
    const modelIds = aistudio2apiRegistry.models.map((m) => m.id);
    expect(modelIds).toContain("gemini-nano-banana-3");
    expect(modelIds).toContain("gemini-nano-banana-3-search");
    expect(modelIds).toContain("gemini-transcribe-1");
    expect(modelIds).toContain("gemini-decision-2");
    expect(modelIds).toContain("deep-research-preview-04-2026");
    expect(modelIds).toContain("deep-research-max-preview-04-2026");
    expect(modelIds).toContain("gemma-4-26b-a4b-it");
    expect(modelIds).toContain("gemini-2.5-pro-preview-tts");
    expect(modelIds).toContain("gemini-2.5-flash-preview-tts");

    expect(getThinkingLevels("aistudio2api", "gemini-nano-banana-3")).toEqual(["minimal", "medium", "high"]);
    expect(getThinkingLevels("aistudio2api", "gemma-4-31b-it")).toEqual(["none", "minimal", "high"]);
    expect(getCapabilitiesForModel("aistudio2api", "gemini-transcribe-1").contextWindow).toBe(1048576);
    expect(getCapabilitiesForModel("aistudio2api", "gemini-decision-2").maxOutput).toBe(1);

    const imgAdapter = getImageAdapter("aistudio2api");
    const gifBody = await imgAdapter.buildBody("gemini-nano-banana-3", {
      prompt: "animated cat",
      output_format: "gif",
      frame_count: 8,
      background: "transparent",
      complexity: "high",
      output_compression: 85,
    });
    expect(gifBody.size).toBeUndefined();
    expect(gifBody.output_format).toBe("gif");
    expect(gifBody.frame_count).toBe(8);
    expect(gifBody.background).toBe("transparent");
    expect(gifBody.complexity).toBe("high");
    expect(gifBody.output_compression).toBe(85);
  });

  it("registers Gemini Helium, filters build-search models, and merges live AIStudio2API models in buildModelGroups", async () => {
    const { getModelUpstreamId } = await import("open-sse/config/providerModels.js");
    const { isBuildChannelModelId } = await import("open-sse/services/aistudio2apiModels.js");
    const { buildModelGroups } = await import("@/shared/utils/selectableModels.js");
    const { getAIStudio2ApiSubGroups } = await import("@/shared/components/model-select/modelTheme.js");

    const modelIds = aistudio2apiRegistry.models.map((m) => m.id);
    expect(modelIds).toContain("gemini-helium");
    expect(modelIds).toContain("gemini-helium-search");
    expect(getModelUpstreamId("aistudio2api", "gemini-helium-minimal")).toBe("gemini-helium(minimal)");
    expect(getModelUpstreamId("aistudio2api", "gemini-helium-extra")).toBe("gemini-helium(extra)");
    expect(getThinkingLevels("aistudio2api", "gemini-helium")).toEqual(["minimal", "low", "medium", "high", "extra"]);
    expect(getCapabilitiesForModel("aistudio2api", "gemini-helium")).toMatchObject({
      vision: true,
      reasoning: true,
      contextWindow: 1048576,
      maxOutput: 65536,
    });

    expect(isBuildChannelModelId("gemini-helium-build")).toBe(true);
    expect(isBuildChannelModelId("gemini-helium-build-search")).toBe(true);
    expect(isBuildChannelModelId("gemini-helium-search")).toBe(false);

    const groups = buildModelGroups({
      connections: [{ id: "as2a-1", provider: "aistudio2api", isActive: true }],
      liveModels: {
        aistudio2api: [
          {
            id: "gemini-future-lithium",
            name: "Gemini Future Lithium",
            kind: "llm",
            thinkingLevels: ["low", "medium", "high", "extra"],
            capabilities: { vision: true, reasoning: true },
          },
        ],
      },
    });

    const as2aModels = groups.aistudio2api?.models || [];
    expect(as2aModels.some((m) => m.id === "gemini-helium")).toBe(true);
    const liveOnly = as2aModels.find((m) => m.id === "gemini-future-lithium");
    expect(liveOnly).toMatchObject({
      id: "gemini-future-lithium",
      value: "aistudio2api/gemini-future-lithium",
      thinkingLevels: ["low", "medium", "high", "extra"],
    });

    const subGroups = getAIStudio2ApiSubGroups(as2aModels);
    const flagship = subGroups.find((sg) => sg.key === "as2a-flagship");
    const flagshipSearch = subGroups.find((sg) => sg.key === "as2a-flagship-search");
    expect(flagship?.models[0]?.id).toBe("gemini-helium");
    expect(flagshipSearch?.models.some((m) => m.id === "gemini-helium-search")).toBe(true);
  });
});
