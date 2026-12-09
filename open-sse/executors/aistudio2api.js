import { BaseExecutor } from "./base.js";
import { DefaultExecutor } from "./default.js";
import { resolveAIStudio2ApiBaseUrl } from "../config/providers.js";
import { ANTHROPIC_API_VERSION } from "../providers/shared.js";
import { getCapabilitiesForModel } from "../providers/capabilities.js";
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

const MAX_PARSED_RESET_MS = 24 * 60 * 60 * 1000;

export function parseAIStudio2ApiResetAtMs(response, bodyText, now = Date.now()) {
  const candidates = [];

  const retryAfter = response?.headers?.get?.("retry-after");
  if (retryAfter) {
    const secs = Number(retryAfter);
    if (Number.isFinite(secs) && secs > 0) {
      candidates.push(now + secs * 1000);
    } else {
      const parsedDate = Date.parse(retryAfter);
      if (Number.isFinite(parsedDate) && parsedDate > now) {
        candidates.push(parsedDate);
      }
    }
  }

  if (typeof bodyText === "string" && bodyText.length > 0) {
    const isoMatch = bodyText.match(
      /(?:earliest available at|最早恢复时间)\s*[:：]?\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))/i
    );
    if (isoMatch) {
      const ts = Date.parse(isoMatch[1]);
      if (Number.isFinite(ts) && ts > now) {
        candidates.push(ts);
      }
    }

    const relMatch = bodyText.match(/resets?\s+in\s+([^)\n.;"']+)/i);
    if (relMatch) {
      const seg = relMatch[1];
      let deltaMs = 0;
      const d = seg.match(/(\d+)\s*(?:days?|d)\b/i);
      const h = seg.match(/(\d+)\s*(?:hours?|hrs?|h)\b/i);
      const m = seg.match(/(\d+)\s*(?:minutes?|mins?|m)\b/i);
      const s = seg.match(/(\d+)\s*(?:seconds?|secs?|s)\b/i);
      if (d) deltaMs += Number(d[1]) * 24 * 60 * 60 * 1000;
      if (h) deltaMs += Number(h[1]) * 60 * 60 * 1000;
      if (m) deltaMs += Number(m[1]) * 60 * 1000;
      if (s) deltaMs += Number(s[1]) * 1000;
      if (deltaMs > 0) {
        candidates.push(now + deltaMs);
      }
    }
  }

  if (candidates.length === 0) return null;
  const maxReset = Math.max(...candidates);
  return Math.min(maxReset, now + MAX_PARSED_RESET_MS);
}

export class AIStudio2APIExecutor extends DefaultExecutor {
  constructor() {
    super("aistudio2api");
    // Local gateway auth uses optional API key + X-AIStudio-Account, never OAuth token refresh
    this.noAuth = true;
  }

  parseError(response, bodyText) {
    const base = super.parseError(response, bodyText);
    if (response?.status === 429 || response?.status === 503) {
      const resetsAtMs = parseAIStudio2ApiResetAtMs(response, bodyText);
      if (resetsAtMs) {
        return { ...base, resetsAtMs };
      }
    }
    return base;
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
      const cleanModel = stripThinkingSuffix(model).replace(/^models\//, "");
      const caps = getCapabilitiesForModel(this.provider || "aistudio2api", cleanModel);
      const supportsReasoning = Boolean(caps?.reasoning);

      if (transformed.generationConfig && typeof transformed.generationConfig === "object") {
        transformed.generationConfig = { ...transformed.generationConfig };
        if (transformed.generationConfig.thinkingConfig && typeof transformed.generationConfig.thinkingConfig === "object") {
          const tc = { ...transformed.generationConfig.thinkingConfig };
          if (tc.thinkingLevel !== undefined) {
            tc.thinkingLevel = normalizeGeminiThinkingLevel(tc.thinkingLevel);
          }
          if (
            supportsReasoning &&
            tc.includeThoughts === undefined &&
            tc.thinkingBudget !== 0 &&
            tc.thinkingLevel !== "MINIMAL"
          ) {
            tc.includeThoughts = true;
          }
          transformed.generationConfig.thinkingConfig = tc;
        } else if (supportsReasoning) {
          transformed.generationConfig.thinkingConfig = { includeThoughts: true };
        }
      } else if (supportsReasoning) {
        transformed.generationConfig = {
          thinkingConfig: { includeThoughts: true },
        };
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
