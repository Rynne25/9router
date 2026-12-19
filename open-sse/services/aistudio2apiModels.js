import { resolveAIStudio2ApiBaseUrl } from "../config/providers.js";

const REQUEST_TIMEOUT_MS = 8000;
const BUILD_MODEL_RE = /-build(?:-search)?(?:\([^)]*\))?$/i;
const REST_METHODS = new Set([
  "generateContent",
  "countTokens",
  "createDecision",
  "embedContent",
  "batchEmbedContents",
  "predict",
  "predictLongRunning",
]);

function normalizeThinkingLevelToken(raw) {
  const lower = String(raw || "").trim().toLowerCase();
  if (!lower) return null;
  if (lower === "extra_high" || lower === "extra-high" || lower === "extra high" || lower === "xhigh") {
    return "extra";
  }
  if (["none", "minimal", "low", "medium", "high", "extra", "max"].includes(lower)) {
    return lower;
  }
  return null;
}

export function isBuildChannelModelId(modelId) {
  return BUILD_MODEL_RE.test(String(modelId || "").trim());
}

function deriveKind(rawId, rawModel) {
  const caps = rawModel?.capabilities || {};
  const methods = Array.isArray(rawModel?.supportedGenerationMethods)
    ? rawModel.supportedGenerationMethods
    : Array.isArray(rawModel?.supported_generation_methods)
      ? rawModel.supported_generation_methods
      : [];
  const idLower = String(rawId || "").toLowerCase();

  if (methods.includes("createDecision") || idLower.includes("decision")) return "systemone";
  if (caps.speech_route || idLower.endsWith("-tts") || idLower.includes("-tts-")) return "tts";
  if (caps.transcription_output || idLower.includes("transcribe")) return "stt";
  if (caps.image_route || (idLower.includes("image") && !idLower.includes("search")) || idLower.includes("nano-banana")) {
    return "image";
  }
  if (caps.video_route || methods.includes("predictLongRunning") || idLower.includes("omni")) return "video";
  if (caps.music_route || idLower.startsWith("lyria-")) return "music";
  if (methods.includes("embedContent") || idLower.includes("embed")) return "embedding";
  return "llm";
}

function isLiveOnlyModel(rawModel, kind) {
  const caps = rawModel?.capabilities || {};
  const methods = Array.isArray(rawModel?.supportedGenerationMethods)
    ? rawModel.supportedGenerationMethods
    : Array.isArray(rawModel?.supported_generation_methods)
      ? rawModel.supported_generation_methods
      : [];
  if (methods.length === 0 && caps.live_route) return true;
  if (methods.length > 0 && !methods.some((m) => REST_METHODS.has(m))) return true;
  return kind === "music";
}

export function normalizeAIStudio2ApiModel(rawModel) {
  if (!rawModel || typeof rawModel !== "object") return null;
  const rawName = rawModel.baseModelId || rawModel.id || rawModel.name || "";
  const id = String(rawName).replace(/^models\//, "").trim();
  if (!id) return null;

  const kind = deriveKind(id, rawModel);
  if (isLiveOnlyModel(rawModel, kind)) return null;

  const caps = rawModel.capabilities || {};
  const rawLevels = Array.isArray(rawModel.thinkingLevels)
    ? rawModel.thinkingLevels
    : Array.isArray(rawModel.thinking_levels)
      ? rawModel.thinking_levels
      : [];
  const thinkingLevels = Array.from(
    new Set(rawLevels.map(normalizeThinkingLevelToken).filter(Boolean))
  );

  const contextLength = rawModel.inputTokenLimit ?? rawModel.input_token_limit ?? undefined;
  const maxOutputTokens = rawModel.outputTokenLimit ?? rawModel.output_token_limit ?? undefined;
  const hasThinking = Boolean(rawModel.thinking || caps.thinking || caps.thinking_level || thinkingLevels.length > 0);
  const canReason = kind === "llm" && hasThinking;

  return {
    id,
    name: rawModel.displayName || rawModel.name || id,
    description: rawModel.description || undefined,
    kind,
    ...(Number.isFinite(contextLength) ? { contextLength } : {}),
    ...(Number.isFinite(maxOutputTokens) ? { maxOutputTokens } : {}),
    ...(thinkingLevels.length > 0 ? { thinkingLevels } : {}),
    capabilities: {
      vision: kind === "llm" || kind === "image",
      pdf: kind === "llm" && !id.startsWith("gemma-"),
      audioInput: kind === "llm" || kind === "stt",
      videoInput: kind === "llm" || kind === "video",
      imageOutput: kind === "image",
      audioOutput: kind === "tts",
      search: Boolean(caps.google_search || id.endsWith("-search")),
      tools: kind === "llm" ? caps.function_declarations !== false : false,
      reasoning: canReason,
      ...(canReason ? { thinkingFormat: "gemini-level" } : {}),
    },
  };
}

export async function resolveAIStudio2ApiModels(connection, { includeBuildModels = false, signal = null } = {}) {
  const origin = resolveAIStudio2ApiBaseUrl(connection);
  const token = String(connection?.apiKey || connection?.accessToken || "").trim();
  const account = String(connection?.providerSpecificData?.aistudioAccount || "").trim();

  const baseHeaders = {
    Accept: "application/json",
    ...(account ? { "X-AIStudio-Account": account } : {}),
  };

  const fetchJson = async (url, extraHeaders = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const mergedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { ...baseHeaders, ...extraHeaders },
        cache: "no-store",
        signal: mergedSignal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(text || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  let rawList = [];
  let lastError = null;

  try {
    const geminiPayload = await fetchJson(
      `${origin}/v1beta/models?pageSize=1000`,
      token ? { "x-goog-api-key": token } : {}
    );
    rawList = Array.isArray(geminiPayload?.models) ? geminiPayload.models : [];
  } catch (err) {
    lastError = err;
  }

  if (rawList.length === 0) {
    try {
      const openaiPayload = await fetchJson(
        `${origin}/v1/models`,
        token ? { Authorization: `Bearer ${token}` } : {}
      );
      rawList = Array.isArray(openaiPayload?.data) ? openaiPayload.data : [];
      lastError = null;
    } catch (err) {
      lastError = lastError || err;
    }
  }

  if (rawList.length === 0 && lastError) {
    throw lastError;
  }

  const seen = new Set();
  const models = [];
  for (const item of rawList) {
    const normalized = normalizeAIStudio2ApiModel(item);
    if (!normalized) continue;
    if (!includeBuildModels && isBuildChannelModelId(normalized.id)) continue;
    if (seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    models.push(normalized);
  }

  return { models };
}
