import { describe, it, expect, vi, beforeEach } from "vitest";

const routeMocks = vi.hoisted(() => ({
  handleChat: vi.fn(),
  getSettings: vi.fn(),
  isValidApiKey: vi.fn(),
  getProviderCredentials: vi.fn(),
  markAccountUnavailable: vi.fn(),
  clearAccountError: vi.fn(),
}));

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));

vi.mock("@/sse/handlers/chat.js", () => ({
  handleChat: routeMocks.handleChat,
}));

vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: routeMocks.getProviderCredentials,
  isValidApiKey: routeMocks.isValidApiKey,
  markAccountUnavailable: routeMocks.markAccountUnavailable,
  clearAccountError: routeMocks.clearAccountError,
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: routeMocks.getSettings,
}));

vi.mock("@/sse/services/keyAccess.js", () => ({
  getKeyAccessContext: vi.fn(async () => ({})),
  enforceKeyAccessResolved: vi.fn(async () => null),
}));

// P0-1 imports
const { cloakClaudeTools } = await import("../../open-sse/utils/claudeCloaking.js");
const { cloakTools } = await import("../../open-sse/executors/antigravityTools.js");
const { CLAUDE_TOOL_SUFFIX, AG_TOOL_SUFFIX } = await import("../../open-sse/config/appConstants.js");

// P0-2 imports
const { cleanJSONSchemaForAntigravity } = await import("../../open-sse/translator/formats/gemini.js");
const { DefaultExecutor } = await import("../../open-sse/executors/default.js");

// P0-3 & P2 imports
const { openaiToAntigravityRequest } = await import("../../open-sse/translator/request/openai-to-gemini.js");
const { geminiToOpenAIRequest } = await import("../../open-sse/translator/request/gemini-to-openai.js");
const { CLAUDE_BLOCK } = await import("../../open-sse/translator/schema/index.js");
const { FORMATS } = await import("../../open-sse/translator/formats.js");

// P0-4 & P1 imports
const { translateNonStreamingResponse } = await import("../../open-sse/handlers/chatCore/nonStreamingHandler.js");
const { parseSSEToOpenAIResponse, handleForcedSSEToJson } = await import("../../open-sse/handlers/chatCore/sseToJsonHandler.js");
const { geminiToOpenAIResponse } = await import("../../open-sse/translator/response/gemini-to-openai.js");
const { POST: v1betaPost } = await import("../../src/app/api/v1beta/models/[...path]/route.js");

describe("v05140 translator fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeMocks.getSettings.mockResolvedValue({ requireApiKey: false });
    routeMocks.isValidApiKey.mockResolvedValue(true);
  });

  describe("P0-1: Idempotent tool cloaking (#5879)", () => {
    it("cloakClaudeTools does not double-suffix tool names on repeated runs", () => {
      const initial = {
        tools: [
          { name: "lookup_file", description: "find file", input_schema: { type: "object", properties: {} } }
        ],
        messages: [
          {
            role: "assistant",
            content: [{ type: "tool_use", id: "t1", name: "lookup_file", input: {} }]
          }
        ]
      };

      const pass1 = cloakClaudeTools(initial);
      const suffixed1 = `lookup_file${CLAUDE_TOOL_SUFFIX}`;
      expect(pass1.body.tools.some(t => t.name === suffixed1)).toBe(true);
      expect(pass1.body.messages[0].content[0].name).toBe(suffixed1);

      // Run second pass on already cloaked body
      const pass2 = cloakClaudeTools(pass1.body);
      expect(pass2.body.tools.some(t => t.name === `${suffixed1}${CLAUDE_TOOL_SUFFIX}`)).toBe(false);
      expect(pass2.body.tools.filter(t => t.name === suffixed1)).toHaveLength(1);
      expect(pass2.body.messages[0].content[0].name).toBe(suffixed1);
    });

    it("cloakTools (Antigravity) does not double-suffix tool names on repeated runs", () => {
      const initial = {
        request: {
          tools: [{
            functionDeclarations: [
              { name: "custom_query", description: "query db", parameters: { type: "object", properties: {} } }
            ]
          }],
          contents: [
            {
              role: "model",
              parts: [{ functionCall: { id: "c1", name: "custom_query", args: {} } }]
            },
            {
              role: "user",
              parts: [{ functionResponse: { id: "c1", name: "custom_query", response: { result: "ok" } } }]
            }
          ]
        }
      };

      const pass1 = cloakTools(initial);
      const suffixed1 = `custom_query${AG_TOOL_SUFFIX}`;
      const decls1 = pass1.cloakedBody.request.tools[0].functionDeclarations;
      expect(decls1.some(d => d.name === suffixed1)).toBe(true);
      expect(pass1.cloakedBody.request.contents[0].parts[0].functionCall.name).toBe(suffixed1);
      expect(pass1.cloakedBody.request.contents[1].parts[0].functionResponse.name).toBe(suffixed1);

      // Run pass 2
      const pass2 = cloakTools(pass1.cloakedBody);
      const decls2 = pass2.cloakedBody.request.tools[0].functionDeclarations;
      expect(decls2.some(d => d.name === `${suffixed1}${AG_TOOL_SUFFIX}`)).toBe(false);
      expect(decls2.filter(d => d.name === suffixed1)).toHaveLength(1);
      expect(pass2.cloakedBody.request.contents[0].parts[0].functionCall.name).toBe(suffixed1);
      expect(pass2.cloakedBody.request.contents[1].parts[0].functionResponse.name).toBe(suffixed1);
    });
  });

  describe("P0-2: Schema property keywords preservation, enum cleanup, and thinking suffix in URL (#4831, #5599, #4973, #5836)", () => {
    it("preserves dictionary parameter keys matching JSON Schema keywords inside properties", () => {
      const schema = {
        type: "object",
        properties: {
          title: { type: "string", description: "Document title" },
          default: { type: "string", description: "Default value" },
          format: { type: "string", description: "Date format" },
          const: { type: "string", description: "Constant field" },
          examples: { type: "array", items: { type: "string" } },
          items: { type: "string", description: "Comma separated items" },
          required: { type: "boolean", description: "Is field required" },
          properties: { type: "object", properties: { nestedKey: { type: "string" } } }
        },
        required: ["title", "items", "required"]
      };

      const cleaned = cleanJSONSchemaForAntigravity(structuredClone(schema));
      expect(cleaned.properties).toHaveProperty("title");
      expect(cleaned.properties).toHaveProperty("default");
      expect(cleaned.properties).toHaveProperty("format");
      expect(cleaned.properties).toHaveProperty("const");
      expect(cleaned.properties).toHaveProperty("examples");
      expect(cleaned.properties).toHaveProperty("items");
      expect(cleaned.properties).toHaveProperty("required");
      expect(cleaned.properties).toHaveProperty("properties");
      expect(cleaned.properties.properties.properties).toHaveProperty("nestedKey");
      expect(cleaned.required).toEqual(["title", "items", "required"]);
    });

    it("filters empty strings from enum and deletes enum key if empty", () => {
      const schema = {
        type: "object",
        properties: {
          role: { type: "string", enum: ["admin", "", "user"] },
          emptyField: { type: "string", enum: ["", ""] }
        }
      };

      const cleaned = cleanJSONSchemaForAntigravity(structuredClone(schema));
      expect(cleaned.properties.role.enum).toEqual(["admin", "user"]);
      expect(cleaned.properties.emptyField).not.toHaveProperty("enum");
    });

    it("DefaultExecutor strips thinking suffix from model ID in Gemini API URL (#5836)", () => {
      const executor = new DefaultExecutor("gemini");
      const urlStream = executor.buildUrl("gemini-2.5-pro(high)", true);
      const urlNonStream = executor.buildUrl("gemini-2.5-pro(medium)", false);

      expect(urlStream).toContain("/gemini-2.5-pro:streamGenerateContent?alt=sse");
      expect(urlStream).not.toContain("(high)");
      expect(urlNonStream).toContain("/gemini-2.5-pro:generateContent");
      expect(urlNonStream).not.toContain("(medium)");
    });
  });

  describe("P0-3: CLAUDE_BLOCK.IMAGE and CLAUDE_BLOCK.DOCUMENT in Claude envelope for Antigravity (#3968)", () => {
    it("maps user message and tool_result image/document blocks to inlineData", () => {
      const request = {
        model: "claude-3-5-sonnet",
        messages: [
          {
            role: "user",
            content: [
              {
                type: CLAUDE_BLOCK.IMAGE,
                source: { type: "base64", media_type: "image/jpeg", data: "BASE64_USER_IMG" }
              },
              {
                type: CLAUDE_BLOCK.DOCUMENT,
                source: { type: "base64", media_type: "application/pdf", data: "BASE64_USER_DOC" }
              }
            ]
          },
          {
            role: "assistant",
            content: [
              { type: CLAUDE_BLOCK.TOOL_USE, id: "call_tool_1", name: "screenshot", input: {} }
            ]
          },
          {
            role: "user",
            content: [
              {
                type: CLAUDE_BLOCK.TOOL_RESULT,
                tool_use_id: "call_tool_1",
                content: [
                  { type: CLAUDE_BLOCK.TEXT, text: "Here is screenshot" },
                  {
                    type: CLAUDE_BLOCK.IMAGE,
                    source: { type: "base64", media_type: "image/png", data: "BASE64_TOOL_IMG" }
                  },
                  {
                    type: CLAUDE_BLOCK.DOCUMENT,
                    source: { type: "base64", media_type: "application/pdf", data: "BASE64_TOOL_DOC" }
                  }
                ]
              }
            ]
          }
        ]
      };

      const result = openaiToAntigravityRequest("claude-3-5-sonnet", request, false);
      const contents = result.request.contents;

      // User turn 1
      const userParts1 = contents[0].parts;
      expect(userParts1.some(p => p.inlineData?.mimeType === "image/jpeg" && p.inlineData?.data === "BASE64_USER_IMG")).toBe(true);
      expect(userParts1.some(p => p.inlineData?.mimeType === "application/pdf" && p.inlineData?.data === "BASE64_USER_DOC")).toBe(true);

      // User turn 2 (tool response)
      const userParts2 = contents[contents.length - 1].parts;
      expect(userParts2.some(p => p.functionResponse && p.functionResponse.id === "call_tool_1")).toBe(true);
      expect(userParts2.some(p => p.inlineData?.mimeType === "image/png" && p.inlineData?.data === "BASE64_TOOL_IMG")).toBe(true);
      expect(userParts2.some(p => p.inlineData?.mimeType === "application/pdf" && p.inlineData?.data === "BASE64_TOOL_DOC")).toBe(true);
    });
  });

  describe("P2: response_format json_schema translation in openai-to-gemini (#4667)", () => {
    it("maps response_format json_schema to responseMimeType and cleaned responseSchema", () => {
      const request = {
        model: "gemini-2.5-flash",
        messages: [{ role: "user", content: "Extract info" }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "extract",
            schema: {
              type: "object",
              properties: {
                title: { type: "string", description: "name" },
                extra_unsupported: { type: "string", minLength: 5 }
              },
              required: ["title"]
            }
          }
        }
      };

      const result = openaiToAntigravityRequest("gemini-2.5-flash", request, false);
      const genConfig = result.request.generationConfig;
      expect(genConfig.responseMimeType).toBe("application/json");
      expect(genConfig.responseSchema).toBeDefined();
      expect(genConfig.responseSchema.properties).toHaveProperty("title");
      expect(genConfig.responseSchema.properties.extra_unsupported).not.toHaveProperty("minLength");
    });
  });

  describe("P0-4 & P1: translateNonStreamingResponse & sseToJsonHandler to sourceFormat and token addition (#5094, #4412)", () => {
    it.each([FORMATS.ANTIGRAVITY, FORMATS.GEMINI, FORMATS.GEMINI_CLI, FORMATS.VERTEX])(
      "translates %s non-streaming response into Claude message format when sourceFormat is CLAUDE",
      (targetFormat) => {
        const geminiBody = {
          response: {
            responseId: "resp_123",
            candidates: [{
              content: {
                role: "model",
                parts: [{ text: "Hello from Gemini" }]
              },
              finishReason: "STOP"
            }],
            usageMetadata: {
              promptTokenCount: 15,
              candidatesTokenCount: 10
            }
          }
        };

        const out = translateNonStreamingResponse(geminiBody, targetFormat, FORMATS.CLAUDE);
        expect(out.type).toBe("message");
        expect(out.role).toBe("assistant");
        expect(out.content[0]).toEqual({ type: "text", text: "Hello from Gemini" });
        expect(out.usage.input_tokens).toBe(15);
        expect(out.usage.output_tokens).toBe(10);
      }
    );

    it("translates Claude non-streaming response into Responses API format when sourceFormat is OPENAI_RESPONSES", () => {
      const claudeBody = {
        id: "msg_123",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4-5",
        content: [{ type: "text", text: "Hi from Claude" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 4 }
      };

      const out = translateNonStreamingResponse(claudeBody, FORMATS.CLAUDE, FORMATS.OPENAI_RESPONSES);
      expect(out.object).toBe("response");
      expect(out.output[0].content[0].text).toBe("Hi from Claude");
    });

    it("translates Gemini non-streaming response into Responses API format when sourceFormat is OPENAI_RESPONSES", () => {
      const geminiBody = {
        response: {
          responseId: "resp_456",
          candidates: [{
            content: {
              role: "model",
              parts: [{
                functionCall: {
                  name: "execute_cmd",
                  args: { command: "ls" }
                }
              }]
            },
            finishReason: "STOP"
          }],
          usageMetadata: {
            promptTokenCount: 20,
            candidatesTokenCount: 5,
            totalTokenCount: 25
          }
        }
      };

      const out = translateNonStreamingResponse(geminiBody, FORMATS.GEMINI, FORMATS.OPENAI_RESPONSES);
      expect(out.object).toBe("response");
      expect(out.status).toBe("completed");
      const fc = out.output.find(item => item.type === "function_call");
      expect(fc).toBeDefined();
      expect(fc.name).toBe("execute_cmd");
      expect(JSON.parse(fc.arguments)).toEqual({ command: "ls" });
    });

    it("computes total_tokens as prompt + completion when totalTokenCount is omitted", () => {
      const geminiBody = {
        response: {
          candidates: [{ content: { parts: [{ text: "hi" }] }, finishReason: "STOP" }],
          usageMetadata: {
            promptTokenCount: 12,
            candidatesTokenCount: 8
          }
        }
      };

      const out = translateNonStreamingResponse(geminiBody, FORMATS.GEMINI, FORMATS.OPENAI);
      expect(out.usage.total_tokens).toBe(20);
    });

    it("handleForcedSSEToJson translates Gemini SSE into Claude Message when sourceFormat is CLAUDE", async () => {
      const geminiSSE = [
        'data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}',
        'data: {"candidates":[{"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5}}'
      ].join("\n\n");

      const res = await handleForcedSSEToJson({
        providerResponse: new Response(geminiSSE, { headers: { "content-type": "text/event-stream" } }),
        sourceFormat: FORMATS.CLAUDE,
        targetFormat: FORMATS.GEMINI,
        provider: "gemini",
        model: "gemini-2.5-flash",
        body: { model: "gemini-2.5-flash", stream: false, messages: [] },
        stream: false,
        requestStartTime: Date.now(),
        connectionId: "conn_1",
        trackDone: vi.fn(),
        appendLog: vi.fn(),
      });

      expect(res.success).toBe(true);
      const json = await res.response.json();
      expect(json.type).toBe("message");
      expect(json.content).toEqual([{ type: "text", text: "Hello" }]);
      expect(json.usage).toEqual({ input_tokens: 10, output_tokens: 5 });
    });

    it("parseSSEToOpenAIResponse translates Gemini SSE stream into OpenAI hub format with computed total_tokens", () => {
      const geminiSSE = [
        'data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}',
        'data: {"candidates":[{"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5}}'
      ].join("\n\n");

      const out = parseSSEToOpenAIResponse(geminiSSE, "gemini", FORMATS.GEMINI);
      expect(out.object).toBe("chat.completion");
      expect(out.choices[0].message.content).toBe("Hello");
      expect(out.choices[0].finish_reason).toBe("stop");
      expect(out.usage.total_tokens).toBe(15);
    });
  });

  describe("P1: promptFeedback blockReason and abnormal finishReason detection (#4486)", () => {
    it("geminiToOpenAIResponse reports content_filter when promptFeedback.blockReason is present", () => {
      const state = {};
      const chunk = {
        promptFeedback: {
          blockReason: "SAFETY",
          blockReasonMessage: "Harmful content detected"
        }
      };

      const chunks = geminiToOpenAIResponse(chunk, state);
      expect(chunks).toBeDefined();
      expect(state.finishReason).toBe("content_filter");
      const finishChunk = chunks.find(c => c.choices?.[0]?.finish_reason);
      expect(finishChunk.choices[0].finish_reason).toBe("content_filter");
      const contentChunk = chunks.find(c => c.choices?.[0]?.delta?.content);
      expect(contentChunk.choices[0].delta.content).toContain("[Prompt blocked: SAFETY");
    });

    it("geminiToOpenAIResponse handles stream flush without finishReason gracefully", () => {
      const state = { messageId: "msg_init" };
      geminiToOpenAIResponse({
        candidates: [{
          content: { parts: [{ text: "interrupted" }] }
        }]
      }, state);

      const flushed = geminiToOpenAIResponse(null, state);
      expect(flushed).toBeDefined();
      expect(state.finishReason).toBe("stop");
      expect(flushed[0].choices[0].finish_reason).toBe("stop");
    });

    it("geminiToOpenAIResponse emits explicit error message on 0-token abnormal close without finishReason", () => {
      const state = { messageId: "msg_empty" };
      const flushed = geminiToOpenAIResponse(null, state);
      expect(flushed).toBeDefined();
      expect(flushed.some(c => c.choices?.[0]?.delta?.content?.includes("abnormal"))).toBe(true);
      expect(flushed.some(c => c.choices?.[0]?.finish_reason === "stop")).toBe(true);
    });
  });

  describe("P1: Gemini native route and request converter preserve tools, calls, and inlineData (#5386)", () => {
    it("geminiToOpenAIRequest preserves tools, functionCalls, functionResponses, and inlineData", () => {
      const geminiBody = {
        systemInstruction: { parts: [{ text: "You are an assistant" }] },
        contents: [
          {
            role: "user",
            parts: [
              { text: "Describe this image" },
              { inlineData: { mimeType: "image/png", data: "PNG_B64" } }
            ]
          },
          {
            role: "model",
            parts: [
              { functionCall: { id: "fn_1", name: "tool_inspect", args: { file: "test.png" } } }
            ]
          },
          {
            role: "user",
            parts: [
              { functionResponse: { id: "fn_1", name: "tool_inspect", response: { result: "inspect_ok" } } }
            ]
          }
        ],
        tools: [{
          functionDeclarations: [{
            name: "tool_inspect",
            description: "inspect file",
            parameters: { type: "object", properties: { file: { type: "string" } } }
          }]
        }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json"
        }
      };

      const internal = geminiToOpenAIRequest("gemini-pro", geminiBody, false);
      expect(internal.messages.some(m => m.role === "system")).toBe(true);

      const userMsg = internal.messages.find(m => m.role === "user");
      expect(userMsg.content.some(c => c.type === "image_url" && c.image_url.url.includes("data:image/png;base64,PNG_B64"))).toBe(true);

      const modelMsg = internal.messages.find(m => m.role === "assistant");
      expect(modelMsg.tool_calls[0].function.name).toBe("tool_inspect");
      expect(JSON.parse(modelMsg.tool_calls[0].function.arguments)).toEqual({ file: "test.png" });

      const toolMsg = internal.messages.find(m => m.role === "tool");
      expect(toolMsg.tool_call_id).toBe("fn_1");
      expect(toolMsg.content).toBe('"inspect_ok"');

      expect(internal.tools[0].function.name).toBe("tool_inspect");
      expect(internal.response_format).toEqual({ type: "json_object" });
    });

    it("v1beta POST forwards tools, functionCall/functionResponse, and inlineData to handleChat and converts tool_calls back", async () => {
      routeMocks.handleChat.mockResolvedValue(
        Response.json({
          id: "chatcmpl_1",
          model: "gemini-2.5-flash",
          choices: [{
            index: 0,
            message: {
              role: "assistant",
              tool_calls: [{ id: "tc_1", type: "function", function: { name: "get_weather", arguments: '{"city":"Hanoi"}' } }]
            },
            finish_reason: "tool_calls"
          }]
        })
      );

      const req = new Request("https://router.test/v1beta/models/gemini-2.5-flash:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: "check weather" },
              { inlineData: { mimeType: "image/png", data: "IMG_DATA" } }
            ]
          }],
          tools: [{
            functionDeclarations: [{ name: "get_weather", description: "weather", parameters: { type: "object", properties: { city: { type: "string" } } } }]
          }]
        })
      });

      const res = await v1betaPost(req, { params: Promise.resolve({ path: ["gemini-2.5-flash:generateContent"] }) });
      expect(res.status).toBe(200);

      const forwardedBody = await routeMocks.handleChat.mock.calls[0][0].json();
      expect(forwardedBody.tools[0].function.name).toBe("get_weather");
      expect(forwardedBody.messages[0].content.some(c => c.type === "image_url")).toBe(true);

      const geminiResp = await res.json();
      expect(geminiResp.candidates[0].content.parts[0].functionCall).toEqual({
        id: "tc_1",
        name: "get_weather",
        args: { city: "Hanoi" }
      });
    });
  });
});
