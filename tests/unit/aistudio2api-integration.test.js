import { describe, expect, it } from "vitest";
import REGISTRY from "../../open-sse/providers/registry/index.js";
import aistudio2apiRegistry from "../../open-sse/providers/registry/aistudio2api.js";
import { PROVIDERS, PROVIDER_MODELS, PROVIDER_MEDIA } from "../../open-sse/providers/index.js";
import { getExecutor } from "../../open-sse/executors/index.js";
import { AIStudio2APIExecutor } from "../../open-sse/executors/aistudio2api.js";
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
});
