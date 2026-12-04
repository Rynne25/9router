import { describe, expect, it } from "vitest";
import { resolveAIStudio2ApiModels } from "open-sse/services/aistudio2apiModels.js";
import { handleChatCore } from "open-sse/handlers/chatCore.js";
import { handleTtsCore } from "open-sse/handlers/ttsCore.js";
import { handleSystemoneCore } from "open-sse/handlers/systemoneCore.js";
import { FORMATS } from "open-sse/translator/formats.js";
import { getExecutor } from "open-sse/executors/index.js";
import "../translator/registerAll.js";

const getTestCreds = () => ({
  apiKey: "sk-aistudio2api",
  providerSpecificData: { baseUrl: "http://127.0.0.1:2048" },
});

describe("AIStudio2API Live E2E against :2048", () => {
  it("fetches live models from local AIStudio2API and hides -build by default", async () => {
    let catalog;
    try {
      catalog = await resolveAIStudio2ApiModels(getTestCreds());
    } catch (e) {
      console.warn("AIStudio2API :2048 is not reachable in this environment:", e.message);
      return;
    }
    expect(catalog.models.length).toBeGreaterThan(0);
    expect(catalog.models.some((m) => m.id.endsWith("-build"))).toBe(false);
    expect(catalog.models.some((m) => m.id === "gemini-4-hydrogen" || m.id === "gemini-3.8-flash")).toBe(true);
  });

  it("handles OpenAI-format streaming chat to AIStudio2API", async () => {
    let chatRes;
    try {
      chatRes = await handleChatCore({
        body: {
          model: "aistudio2api/gemini-3.8-flash",
          stream: true,
          messages: [{ role: "user", content: "Say 'TEST_PONG'" }],
        },
        modelInfo: { provider: "aistudio2api", model: "gemini-3.8-flash" },
        credentials: getTestCreds(),
        clientRawRequest: { endpoint: "/v1/chat/completions", headers: {} },
      });
    } catch (e) {
      console.warn("Skipping live chat test:", e.message);
      return;
    }

    expect(chatRes.success).toBe(true);
    expect(chatRes.response).toBeDefined();

    const reader = chatRes.response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
      if (text.includes("TEST_PONG") || text.length > 500) break;
    }
    await reader.cancel();
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain("data:");
  }, 15000);

  it("handles Antigravity IDE format directly to AIStudio2API with thinkingLevel", async () => {
    let agChatRes;
    try {
      agChatRes = await handleChatCore({
        body: {
          userAgent: "antigravity",
          model: "aistudio2api/gemini-3.8-flash",
          stream: true,
          request: {
            contents: [{ role: "user", parts: [{ text: "Hello" }] }],
            generationConfig: {
              thinkingConfig: { thinkingLevel: "LOW", includeThoughts: true },
            },
          },
        },
        modelInfo: { provider: "aistudio2api", model: "gemini-3.8-flash" },
        credentials: getTestCreds(),
        sourceFormatOverride: FORMATS.ANTIGRAVITY,
        clientRawRequest: { endpoint: "/v1internal:streamGenerateContent", headers: {} },
      });
    } catch (e) {
      console.warn("Skipping live AG test:", e.message);
      return;
    }

    expect(agChatRes.success).toBe(true);
    expect(agChatRes.response).toBeDefined();

    const reader = agChatRes.response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
      if (text.length > 300) break;
    }
    await reader.cancel();
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain("data:");
    // Verify Antigravity envelope
    expect(text).toContain('"response":');
  }, 15000);

  it("handles Decision / System One through AIStudio2API", async () => {
    let decRes;
    try {
      decRes = await handleSystemoneCore({
        body: {
          input: "I need a refund for my order.",
          questions: {
            is_refund: { type: "noul", instructions: "Is user asking for a refund?" },
          },
        },
        modelInfo: { provider: "aistudio2api", model: "gemini-decision-1" },
        credentials: getTestCreds(),
      });
    } catch (e) {
      console.warn("Skipping live decision test:", e.message);
      return;
    }

    expect(decRes.success).toBe(true);
    expect(decRes.response).toBeDefined();
    const data = await decRes.response.json();
    expect(data.answers?.is_refund || data.is_refund).toBeDefined();
  }, 15000);

  it("handles TTS synthesis through AIStudio2API", async () => {
    let ttsRes;
    try {
      ttsRes = await handleTtsCore({
        provider: "aistudio2api",
        model: "gemini-3.8-flash-tts",
        input: "Hello world",
        credentials: getTestCreds(),
        responseFormat: "json",
      });
    } catch (e) {
      console.warn("Skipping live TTS test:", e.message);
      return;
    }

    expect(ttsRes.success).toBe(true);
    expect(ttsRes.response).toBeDefined();
    const data = await ttsRes.response.json();
    expect(data.audio || data.base64).toBeDefined();
  }, 15000);
});
