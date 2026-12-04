import { BaseExecutor } from "./base.js";
import { DefaultExecutor } from "./default.js";
import { resolveAIStudio2ApiBaseUrl } from "../config/providers.js";
import { ANTHROPIC_API_VERSION } from "../providers/shared.js";
import { stripThinkingSuffix } from "../translator/concerns/thinkingUnified.js";

const NON_GEMINI_REQUEST_KEYS = [
  "model",
  "stream",
  "stream_options",
  "reasoning_effort",
  "reasoning",
  "thinking",
  "output_config",
  "enable_thinking",
  "thinking_budget",
  "thinkingConfig",
];

const GEMINI_THINKING_LEVEL_WIRE = {
  "1": "MINIMAL",
  "100": "XHIGH",
  "extra": "EXTRA_HIGH",
  "extra_high": "EXTRA_HIGH",
  "extra-high": "EXTRA_HIGH",
  "extra high": "EXTRA_HIGH",
};

function normalizeGeminiThinkingLevel(raw) {
  if (raw === undefined || raw === null) return raw;
  const key = String(raw).trim().toLowerCase();
  if (!key) return raw;
  return GEMINI_THINKING_LEVEL_WIRE[key] || key.toUpperCase();
}

function normalizeOpenAIReasoningLevel(raw) {
  if (typeof raw !== "string") return raw;
  const lower = raw.trim().toLowerCase();
  return lower === "extra" ? "extra_high" : raw;
}

export class AIStudio2APIExecutor extends DefaultExecutor {
  constructor() {
    super("aistudio2api");
  }

  // Bypass DefaultExecutor's withGeminiLongDecode wrapper because AIStudio2API
  // handles output_continuation natively inside its Go server.
  async execute(args) {
    return BaseExecutor.prototype.execute.call(this, args);
  }

  resolveFormat(credentials = null) {
    return credentials?.runtimeTransport?.format || this.config?.format || "gemini";
  }

  buildUrl(model, stream, _urlIndex = 0, credentials = null) {
    const origin = resolveAIStudio2ApiBaseUrl(credentials);
    const fmt = this.resolveFormat(credentials);
    if (fmt === "openai") return `${origin}/v1/chat/completions`;
    if (fmt === "openai-responses") return `${origin}/v1/responses`;
    if (fmt === "claude") return `${origin}/v1/messages`;

    const cleanModel = stripThinkingSuffix(String(model || "")).replace(/^models\//, "");
    const action = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    return `${origin}/v1beta/models/${encodeURIComponent(cleanModel)}:${action}`;
  }

  buildHeaders(credentials, stream = true) {
    const fmt = this.resolveFormat(credentials);
    const headers = { "Content-Type": "application/json" };
    const token = String(credentials?.apiKey || credentials?.accessToken || "").trim();
    const account = String(credentials?.providerSpecificData?.aistudioAccount || "").trim();

    if (fmt === "claude") {
      if (token) headers["x-api-key"] = token;
      headers["anthropic-version"] = ANTHROPIC_API_VERSION;
    } else if (fmt === "gemini") {
      if (token) headers["x-goog-api-key"] = token;
    } else {
      if (token) headers["Authorization"] = `Bearer ${token}`;
    }

    if (account) {
      headers["X-AIStudio-Account"] = account;
    }
    if (stream) {
      headers["Accept"] = "text/event-stream";
    }
    return headers;
  }

  transformRequest(model, body, stream, credentials) {
    const fmt = this.resolveFormat(credentials);
    let transformed = super.transformRequest(model, body, stream, credentials);
    if (!transformed || typeof transformed !== "object" || Array.isArray(transformed)) {
      return transformed;
    }

    transformed = { ...transformed };

    if (fmt === "gemini") {
      for (const k of NON_GEMINI_REQUEST_KEYS) delete transformed[k];
      if (transformed.generationConfig && typeof transformed.generationConfig === "object") {
        transformed.generationConfig = { ...transformed.generationConfig };
        if (transformed.generationConfig.thinkingConfig && typeof transformed.generationConfig.thinkingConfig === "object") {
          const tc = { ...transformed.generationConfig.thinkingConfig };
          if (tc.thinkingLevel !== undefined) {
            tc.thinkingLevel = normalizeGeminiThinkingLevel(tc.thinkingLevel);
          }
          transformed.generationConfig.thinkingConfig = tc;
        }
      }
      return transformed;
    }

    if (transformed.model) {
      transformed.model = stripThinkingSuffix(String(transformed.model)).replace(/^models\//, "");
    }

    if (fmt === "openai") {
      if (transformed.reasoning_effort !== undefined) {
        transformed.reasoning_effort = normalizeOpenAIReasoningLevel(transformed.reasoning_effort);
      }
      if (stream === true && transformed.stream_options === undefined) {
        transformed.stream_options = { include_usage: true };
      }
    } else if (fmt === "openai-responses") {
      if (transformed.reasoning && typeof transformed.reasoning === "object" && transformed.reasoning.effort !== undefined) {
        transformed.reasoning = {
          ...transformed.reasoning,
          effort: normalizeOpenAIReasoningLevel(transformed.reasoning.effort),
        };
      }
    } else if (fmt === "claude") {
      if (transformed.output_config && typeof transformed.output_config === "object" && transformed.output_config.effort !== undefined) {
        transformed.output_config = {
          ...transformed.output_config,
          effort: normalizeOpenAIReasoningLevel(transformed.output_config.effort),
        };
      }
    }

    return transformed;
  }
}

export default AIStudio2APIExecutor;
