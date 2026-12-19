import { detectFormat, getTargetFormat, resolveTransport } from "../services/provider.js";
import { translateRequest } from "../translator/index.js";
import { applyThinking, extractThinking, stripThinkingSuffix } from "../translator/concerns/thinkingUnified.js";
import { FORMATS } from "../translator/formats.js";
import { normalizeClaudePassthrough, anchorClaudeCache } from "../translator/formats/claude.js";
import { createStreamController } from "../utils/streamHandler.js";
import { refreshWithRetry } from "../services/tokenRefresh.js";
import { createRequestLogger } from "../utils/requestLogger.js";
import { getModelTargetFormat, getModelSupportedFormats, getModelStrip, getModelUpstreamId, getModelType, PROVIDER_ID_TO_ALIAS } from "../config/providerModels.js";
import { PROVIDERS } from "../config/providers.js";
import { createErrorResult, parseUpstreamError, formatProviderError } from "../utils/error.js";
import { upstreamResponseHeaders, applyRouterResponseHeaders } from "../utils/upstreamHeaders.js";
import { HTTP_STATUS, TOKEN_SAVER_HEADER } from "../config/runtimeConfig.js";
import { handleBypassRequest } from "../utils/bypassHandler.js";
import { trackPendingRequest, appendRequestLog, saveRequestDetail } from "@/lib/usageDb.js";
import { getExecutor } from "../executors/index.js";
import { supportsGrokCliReasoningEffort } from "../config/grokCli.js";
import { buildRequestDetail, extractRequestConfig } from "./chatCore/requestDetail.js";
import { handleForcedSSEToJson } from "./chatCore/sseToJsonHandler.js";
import { handleNonStreamingResponse } from "./chatCore/nonStreamingHandler.js";
import { handleStreamingResponse, buildOnStreamComplete } from "./chatCore/streamingHandler.js";
import { detectClientTool, isNativePassthrough } from "../utils/clientDetector.js";
import { dedupeTools } from "../utils/toolDeduper.js";
import { takeRenamedToolNames } from "../utils/opencodeFingerprint.js";
import { injectCaveman } from "../rtk/caveman.js";
import { injectPonytail } from "../rtk/ponytail.js";
import { injectCustomPrompt } from "../rtk/customPrompt.js";
import { compressMessages, formatRtkLog } from "../rtk/index.js";
import { compressToonInMessages, formatToonLog } from "../rtk/toon.js";
import { dedupeToolResultsInMessages, formatToolDedupLog } from "../rtk/toolDedup.js";
import { compactResponsesInputForTurnLimit } from "../rtk/turnCompactor.js";
import { pruneJsonInMessages, formatJsonPruneLog } from "../rtk/jsonPrune.js";
import { compactToolSchemas, UTCP_CODEMODE_HINT } from "../rtk/toolSchemaCompactor.js";
import { injectSystemPrompt } from "../rtk/systemInject.js";
import { compactHybridContext, formatCompactContextLog } from "../rtk/contextCompactor.js";
import { compressWithHeadroom, formatHeadroomLog, formatHeadroomSizeLog, isHeadroomPhantomSavings } from "../rtk/headroom.js";
import { compressWithPxpipe } from "../rtk/pxpipe.js";
import { getCapabilitiesForModel } from "../providers/capabilities.js";
import { stripUnsupportedModalities, hasMediaBlocks } from "../translator/concerns/modality.js";
import { prefetchRemoteImages } from "../translator/concerns/prefetch.js";
import { defaultClaudeToolType, shouldDefaultClaudeToolType } from "../translator/concerns/toolCall.js";
import { resolveSessionId } from "../utils/sessionManager.js";

/**
 * Core chat handler - shared between SSE and Worker
 * @param {object} options.body - Request body
 * @param {object} options.modelInfo - { provider, model }
 * @param {object} options.credentials - Provider credentials
 * @param {string} options.sourceFormatOverride - Override detected source format (e.g. "openai-responses")
 */
/**
 * Remove translator-internal continuity fields from the outbound upstream
 * body. The Responses→Chat request translator stashes reasoning
 * `encrypted_content` on assistant messages so a later openai→responses
 * round-trip can restore the store=false continuity blob; that stash must
 * never reach an upstream provider. Chat-native proxies reject the unknown
 * assistant-message field and answer every turn with a literal "400" body
 * (observed with multi-turn Codex sessions via OpenAI-compatible nodes).
 */
export function stripContinuityFields(body) {
  if (!body || !Array.isArray(body.messages)) return body;
  for (const msg of body.messages) {
    if (msg && typeof msg === "object") {
      delete msg.encrypted_content;
      delete msg.reasoning_encrypted_content;
    }
  }
  return body;
}

const CLASSIFIER_TITLE_RE = /\b(title|headline|classify|classifier|categorize|isNewTopic|summarize|summary|intent|sentiment|warmup)\b/i;

const ANTIGRAVITY_COMPACT_RE = /(Write a continuation summary|Wrap your response in <summary><\/summary> tags|<summary><\/summary>)/i;

export function isAntigravityCompactRequest(sourceFormat, body) {
  if (sourceFormat !== FORMATS.ANTIGRAVITY && body?.userAgent !== "antigravity") return false;
  const contents = body?.request?.contents || body?.contents;
  if (Array.isArray(contents) && contents.length > 0) {
    for (let i = contents.length - 1; i >= 0; i--) {
      const turn = contents[i];
      if (turn?.role !== "user") continue;
      const parts = Array.isArray(turn.parts) ? turn.parts : [];
      const text = parts.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n");
      return ANTIGRAVITY_COMPACT_RE.test(text);
    }
  }
  if (Array.isArray(body?.messages) && body.messages.length > 0) {
    for (let i = body.messages.length - 1; i >= 0; i--) {
      const msg = body.messages[i];
      if (msg?.role !== "user") continue;
      const text = typeof msg.content === "string"
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n")
          : "";
      return ANTIGRAVITY_COMPACT_RE.test(text);
    }
  }
  return false;
}

export function downgradeThinkingForCompact(translatedBody) {
  if (!translatedBody || typeof translatedBody !== "object") return;
  if (typeof translatedBody.reasoning_effort === "string") {
    const cur = translatedBody.reasoning_effort.toLowerCase();
    if (cur === "high" || cur === "xhigh" || cur === "max" || cur === "medium") {
      translatedBody.reasoning_effort = "low";
    }
  }
  if (translatedBody.reasoning && typeof translatedBody.reasoning === "object" && !Array.isArray(translatedBody.reasoning)) {
    const cur = String(translatedBody.reasoning.effort || "").toLowerCase();
    if (cur === "high" || cur === "xhigh" || cur === "max" || cur === "medium") {
      translatedBody.reasoning = { ...translatedBody.reasoning, effort: "low" };
    }
  }
  const gc = translatedBody.request?.generationConfig || translatedBody.generationConfig;
  if (gc?.thinkingConfig && typeof gc.thinkingConfig === "object") {
    const tl = String(gc.thinkingConfig.thinkingLevel || "").toLowerCase();
    if (tl === "high" || tl === "xhigh" || tl === "max" || tl === "medium") {
      gc.thinkingConfig.thinkingLevel = gc.thinkingConfig.thinkingLevel === gc.thinkingConfig.thinkingLevel.toUpperCase() ? "LOW" : "low";
    }
    if (typeof gc.thinkingConfig.thinkingBudget === "number" && gc.thinkingConfig.thinkingBudget > 1024) {
      gc.thinkingConfig.thinkingBudget = 1024;
    }
  }
  if (translatedBody.thinking && typeof translatedBody.thinking === "object") {
    if (typeof translatedBody.thinking.budget_tokens === "number" && translatedBody.thinking.budget_tokens > 1024) {
      translatedBody.thinking = { ...translatedBody.thinking, budget_tokens: 1024 };
    }
  }
}

function getConversationContainer(body) {
  if (!body || typeof body !== "object") return null;
  if (Array.isArray(body.messages)) return body.messages;
  if (Array.isArray(body.input)) return body.input;
  if (Array.isArray(body.request?.contents)) return body.request.contents;
  if (Array.isArray(body.contents)) return body.contents;
  if (Array.isArray(body.params?.messages)) return body.params.messages;
  if (body.conversationState && typeof body.conversationState === "object") return body.conversationState;
  return null;
}

function hasConversationToolHistory(body) {
  const items = getConversationContainer(body);
  if (!items) return false;
  if (!Array.isArray(items)) {
    const cs = items;
    const hist = Array.isArray(cs.history) ? cs.history : [];
    const turns = cs.currentMessage ? [...hist, cs.currentMessage] : hist;
    return turns.some((t) =>
      (t?.userInputMessage?.userInputMessageContext?.toolResults?.length || 0) > 0
      || (t?.assistantResponseMessage?.toolUses?.length || 0) > 0
    );
  }
  return items.some((m) =>
    m?.role === "tool"
    || m?.role === "function"
    || (Array.isArray(m?.tool_calls) && m.tool_calls.length > 0)
    || m?.type === "function_call"
    || m?.type === "function_call_output"
    || m?.type === "custom_tool_call"
    || m?.type === "custom_tool_call_output"
    || (Array.isArray(m?.parts) && m.parts.some((p) => p?.functionResponse || p?.functionCall))
    || (Array.isArray(m?.content) && m.content.some((p) =>
      p?.type === "tool_use" || p?.type === "tool_result" || p?.type === "tool_call" || p?.type === "tool-call" || p?.type === "tool-result"
    ))
  );
}

function estimateConversationChars(body) {
  const target = getConversationContainer(body);
  if (!target) return 0;
  let total = 0;
  const LIMIT = 16384;
  const walk = (val, depth = 0) => {
    if (total >= LIMIT || depth > 10 || val == null) return;
    if (typeof val === "string") {
      total += val.length;
    } else if (Array.isArray(val)) {
      for (let i = 0; i < val.length && total < LIMIT; i++) walk(val[i], depth + 1);
    } else if (typeof val === "object") {
      for (const k of Object.keys(val)) {
        if (total >= LIMIT) break;
        walk(val[k], depth + 1);
      }
    }
  };
  walk(target);
  return total;
}

function collectSampleText(body) {
  const chunks = [];
  const pushStr = (v) => { if (typeof v === "string" && chunks.length < 20) chunks.push(v); };
  if (typeof body?.system === "string") pushStr(body.system);
  if (typeof body?.instructions === "string") pushStr(body.instructions);
  const items = getConversationContainer(body);
  if (Array.isArray(items)) {
    for (const m of items.slice(-4)) {
      if (typeof m?.content === "string") pushStr(m.content);
      else if (Array.isArray(m?.content)) {
        for (const p of m.content) pushStr(p?.text);
      } else if (Array.isArray(m?.parts)) {
        for (const p of m.parts) pushStr(p?.text);
      }
    }
  }
  return chunks.join(" ").slice(0, 2000);
}

/**
 * Detect background/utility/ultra-short requests (flash-lite, <1500 chars without tools,
 * or non-streaming classifier/title calls) where Caveman, Ponytail, and Headroom add
 * latency or distort structured micro-outputs without meaningful savings.
 */
export function isBackgroundOrShortCall({ model, upstreamModel, body, translatedBody, stream, shortCallSkipEnabled = true, shortCallMinChars = 1500 } = {}) {
  if (shortCallSkipEnabled === false) return null;
  const modelName = `${model || ""} ${upstreamModel || ""}`.toLowerCase();
  if (modelName.includes("flash-lite")) return "flash-lite";

  const hasTools = hasConversationToolHistory(body) || hasConversationToolHistory(translatedBody);
  if (hasTools) return null;

  const threshold = Number.isFinite(Number(shortCallMinChars)) && Number(shortCallMinChars) > 0
    ? Number(shortCallMinChars)
    : 1500;
  const convChars = Math.max(estimateConversationChars(body), estimateConversationChars(translatedBody));
  if (convChars < threshold) return "short-no-tools";

  if (stream === false) {
    const maxTokens = body?.max_tokens ?? body?.max_completion_tokens ?? body?.generationConfig?.maxOutputTokens;
    if (typeof maxTokens === "number" && maxTokens > 0 && maxTokens <= 256 && convChars < 8000) {
      return "classifier-title";
    }
    if (convChars < 4000 && CLASSIFIER_TITLE_RE.test(collectSampleText(body))) {
      return "classifier-title";
    }
  }

  return null;
}

export async function handleChatCore({ body, modelInfo, credentials, log, onCredentialsRefreshed, onRequestSuccess, onDisconnect, clientRawRequest, connectionId, userAgent, apiKey, ccFilterNaming, rtkEnabled, jsonPruneEnabled = false, toolSchemaCompactEnabled, compactEnabled = false, toonEnabled = false, toolDedupEnabled = false, toolDedupMode = "cache-safe", headroomEnabled, headroomSmartGate = false, headroomUrl, headroomCompressUserMessages, headroomTimeoutMs, shortCallSkipEnabled = true, shortCallMinChars = 1500, cavemanEnabled, cavemanLevel, ponytailEnabled, ponytailLevel, customPromptEnabled, customPrompt, pxpipeEnabled, pxpipeMinChars, pxpipeTimeoutMs, pxpipeTransform, onPxpipeEvent, onTokenSaverEvent = null, onTokenSaverUsage = null, sourceFormatOverride, providerThinking, providerOverrides, claudeCacheTtl, requestSignal = null }) {
  const { provider, model } = modelInfo;
  const requestStartTime = Date.now();
  // Stable per-session color so all lines of one CLI conversation share a tag
  const sessionSeed = (() => {
    try {
      return resolveSessionId({ headers: clientRawRequest?.headers, body, connectionId, scope: provider });
    } catch {
      return connectionId || "";
    }
  })();
  const reqTag = log?.tagForSession ? log.tagForSession(sessionSeed) : (log?.nextTag ? log.nextTag() : "");

  const sourceFormat = sourceFormatOverride || detectFormat(body);

  // Check for bypass patterns (warmup, skip, cc naming)
  const bypassResponse = handleBypassRequest(body, model, userAgent, ccFilterNaming);
  if (bypassResponse) return bypassResponse;

  const alias = PROVIDER_ID_TO_ALIAS[provider] || provider;
  const modelTargetFormat = getModelTargetFormat(alias, model);
  // Multi-endpoint providers: pick transport matching sourceFormat → zero translation.
  // Per-model guard: only use the transport when the model declares support for that
  // sourceFormat — opencode-go models differ in endpoint support (kimi/glm only do
  // /chat/completions), so without this guard a claude-format request would wrongly
  // route kimi to /messages.
  const modelSupportedFormats = getModelSupportedFormats(alias, model);
  const runtimeTransport = resolveTransport(provider, sourceFormat);
  // Per-model guard: when a model declares supportedFormats, only use the
  // sourceFormat-matched transport if that format is declared (opencode-go models
  // differ — kimi/glm only do /chat/completions). Undeclared models keep the
  // upstream default (use the transport), preserving behavior for glm/deepseek/...
  // When the client's wire format is NOT among the model's supportedFormats, fall
  // back to the transport for the model's declared targetFormat so the URL always
  // matches the translated body. Without this, a Responses-only model (e.g. Muse
  // Spark: supportedFormats ["openai-responses"]) requested by an OpenAI client is
  // translated to the Responses body (`input`) yet POSTed to the default Chat
  // Completions URL, and upstream rejects it: "unknown parameter `input`".
  const modelTargetTransport = modelTargetFormat ? resolveTransport(provider, modelTargetFormat) : null;
  const useTransport = (!modelSupportedFormats || modelSupportedFormats.includes(sourceFormat))
    ? runtimeTransport
    : modelTargetTransport;
  // A source-format-matched endpoint keeps the request lossless. Prefer it
  // over a model-level targetFormat, which is only the fallback for clients
  // whose wire format has no supported transport (for example MiniMax-M3:
  // OpenAI clients should stay on /chat/completions; other clients can fall
  // back to its declared Claude target).
  const targetFormat = useTransport?.format || modelTargetFormat || getTargetFormat(provider, credentials);
  if (credentials) credentials.runtimeTransport = useTransport || null;
  const stripList = getModelStrip(alias, model);

  // Inject provider-level thinking config override (only if client hasn't set)
  // on/off → extended type (body.thinking), none/low/medium/high → effort type (body.reasoning_effort)
  if (providerThinking?.mode && providerThinking.mode !== "auto") {
    const mode = providerThinking.mode;
    if (mode === "on" && !body.thinking) {
      console.log("Injecting provider-level thinking config override: on");
      body = { ...body, thinking: { type: "enabled", budget_tokens: 10000 } };
    } else if (mode === "off" && !body.thinking) {
      body = { ...body, thinking: { type: "disabled" } };
    } else if (!body.reasoning_effort) {
      body = { ...body, reasoning_effort: mode };
    }
  }

  const upstreamModel = getModelUpstreamId(alias, model, body);

  // Per-request opt-out: client can bypass all token savers via header
  const tokenSaverEnabled = clientRawRequest?.headers?.[TOKEN_SAVER_HEADER]?.toLowerCase() !== "off";

  // Cursor's translator rewrites tool_result into user text, so RTK must run on
  // the source body before translation. Every other pair translates the tool
  // shapes 1:1 — keep the post-translate pass there so those providers are
  // untouched (and a retry never re-compresses an already-compressed body).
  const preTranslateStart = Date.now();
  const preTranslateCompact = (provider === "cursor" && tokenSaverEnabled && compactEnabled)
    ? compactHybridContext(body, { enabled: true })
    : null;
  const preTranslateCompactLine = formatCompactContextLog(preTranslateCompact);
  if (preTranslateCompactLine) console.log(preTranslateCompactLine);

  const preTranslateRtk = provider === "cursor"
    ? compressMessages(body, tokenSaverEnabled && rtkEnabled)
    : null;
  const preTranslateRtkLine = formatRtkLog(preTranslateRtk);
  if (preTranslateRtkLine) console.log(preTranslateRtkLine);

  const preTranslateJson = (provider === "cursor" && tokenSaverEnabled && jsonPruneEnabled)
    ? pruneJsonInMessages(body, { enabled: true })
    : null;
  const preTranslateJsonLine = formatJsonPruneLog(preTranslateJson);
  if (preTranslateJsonLine) console.log(preTranslateJsonLine);

  const preTranslateToon = provider === "cursor"
    ? compressToonInMessages(body, { enabled: tokenSaverEnabled && toonEnabled })
    : null;
  const preTranslateToonLine = formatToonLog(preTranslateToon);
  if (preTranslateToonLine) console.log(preTranslateToonLine);

  const preTranslateDedup = provider === "cursor"
    ? dedupeToolResultsInMessages(body, { enabled: tokenSaverEnabled && toolDedupEnabled, mode: toolDedupMode })
    : null;
  const preTranslateDedupLine = formatToolDedupLog(preTranslateDedup);
  if (preTranslateDedupLine) console.log(preTranslateDedupLine);
  const preTranslateCompressMs = Date.now() - preTranslateStart;

  const clientRequestedStreaming = body.stream === true || sourceFormat === FORMATS.ANTIGRAVITY || sourceFormat === FORMATS.GEMINI || sourceFormat === FORMATS.GEMINI_CLI;
  const providerRequiresStreaming = PROVIDERS[provider]?.forceStream === true;
  let stream = providerRequiresStreaming ? true : (body.stream !== false);

  // Image generation models require non-streaming (Google v1internal:generateContent)
  const modelType = getModelType(alias, model);
  const isImageGenModel = modelType === "imageGen" || /image|imagen|image-generation/i.test(model);
  if (isImageGenModel && (provider === "antigravity" || provider === "gemini-cli")) {
    stream = false;
  }

  // DeepSeek-TUI: interactive TUI panel sends stream:true and needs SSE.
  // Non-interactive mode (-p flag) sends without stream and can't parse SSE.
  // Only force non-streaming when client didn't explicitly request it.
  const detectedTool = detectClientTool(clientRawRequest?.headers || {}, body);
  if (detectedTool === "deepseek-tui" && body.stream !== true) stream = false;

  // Check client Accept header preference for non-streaming requests
  // This fixes AI SDK compatibility where clients send Accept: application/json
  const acceptHeader = clientRawRequest?.headers?.accept || "";
  const clientPrefersJson = acceptHeader.includes("application/json");
  const clientPrefersSSE = acceptHeader.includes("text/event-stream");
  if (clientPrefersJson && !clientPrefersSSE && body.stream !== true && !providerRequiresStreaming) {
    stream = false;
  }

  const reqLogger = await createRequestLogger(sourceFormat, targetFormat, model);
  if (clientRawRequest) reqLogger.logClientRawRequest(clientRawRequest.endpoint, clientRawRequest.body, clientRawRequest.headers);
  reqLogger.logRawRequest(body);
  log?.debug?.("FORMAT", `${sourceFormat} → ${targetFormat} | stream=${stream}`);

  // Native passthrough: CLI tool and provider are the same ecosystem
  // Skip all translation/normalization — only model and Bearer are swapped
  const clientTool = detectClientTool(clientRawRequest?.headers || {}, body);
  const passthrough = isNativePassthrough(clientTool, provider);

  // Expose raw client headers to translators/executors for session-id resolution
  if (credentials) credentials.rawHeaders = clientRawRequest?.headers || {};

  // Auto-strip media blocks the model can't read (vision/audio/pdf) before translation.
  if (!passthrough) {
    const caps = getCapabilitiesForModel(provider, model);
    if (stripUnsupportedModalities(body, sourceFormat, caps)) {
      log?.debug?.("MODALITY", `stripped unsupported media for ${provider}/${model}`);
    }
    // Convert remote image URLs to base64 for targets that can't fetch URLs.
    try {
      const n = await prefetchRemoteImages(body, sourceFormat, targetFormat, { signal: undefined });
      if (n > 0) log?.debug?.("MODALITY", `prefetched ${n} remote image(s) for ${targetFormat}`);
    } catch (e) { log?.warn?.("MODALITY", `image prefetch failed: ${e.message}`); }
  }

  let translatedBody;
  let toolNameMap;
  let customToolNames;
  if (passthrough) {
    log?.debug?.("PASSTHROUGH", `${clientTool} → ${provider} | native lossless`);
    translatedBody = { ...body, model: stripThinkingSuffix(upstreamModel) };
    if (provider === "codex" || provider === "xingchiapi") {
      const suffixThinking = {};
      applyThinking(sourceFormat, upstreamModel, suffixThinking, provider);
      if (suffixThinking.reasoning_effort) {
        const reasoning = translatedBody.reasoning;
        translatedBody.reasoning = {
          ...(reasoning && typeof reasoning === "object" && !Array.isArray(reasoning) ? reasoning : {}),
          effort: suffixThinking.reasoning_effort,
        };
        delete translatedBody.reasoning_effort;
      }
    }
    // Normalize newer Cowork/CC beta shapes (adaptive thinking, mid-conversation system) the API rejects
    if (clientTool === "claude") normalizeClaudePassthrough(translatedBody, translatedBody.model);
  } else {
    translatedBody = translateRequest(sourceFormat, targetFormat, upstreamModel, body, stream, credentials, provider, reqLogger, stripList, connectionId, clientTool, { claudeCacheTtl });
    if (!translatedBody) {
      trackPendingRequest(model, provider, connectionId, false, true);
      return createErrorResult(HTTP_STATUS.BAD_REQUEST, `Failed to translate request for ${sourceFormat} → ${targetFormat}`);
    }
    toolNameMap = translatedBody._toolNameMap;
    delete translatedBody._toolNameMap;
    customToolNames = translatedBody._customToolNames;
    delete translatedBody._customToolNames;
    translatedBody.model = stripThinkingSuffix(upstreamModel);
    stripContinuityFields(translatedBody);
  }

  // Tool normalization: MCP-equivalent built-in dedup (Claude clients) + same-name
  // dedup for DeepSeek models (upstream rejects duplicate tool names on all endpoints).
  if (Array.isArray(translatedBody.tools)) {
    const { tools: deduped, stripped } = dedupeTools(translatedBody.tools, { clientTool, model, messages: translatedBody.messages });
    if (stripped.length > 0) {
      translatedBody.tools = deduped;
      log?.debug?.("TOOLDEDUP", `stripped ${stripped.length}: ${stripped.slice(0, 3).join(", ")}${stripped.length > 3 ? "..." : ""}`);
    }
  }

  // Token savers: applied at the final body just before dispatch
  // Covers both passthrough (source shape) and translated (target shape) flows
  const finalFormat = passthrough ? sourceFormat : targetFormat;

  // Request line: one correlated summary (fmt + thinking + counts + account)
  if (log?.line) {
    const clientModel = clientRawRequest?.body?.model || `${provider}/${model}`;
    const msgN = translatedBody.messages?.length
      || translatedBody.input?.length
      || translatedBody.contents?.length
      || translatedBody.request?.contents?.length
      || body.messages?.length
      || body.input?.length
      || body.contents?.length
      || body.request?.contents?.length
      || 0;
    const toolN = translatedBody.tools?.length || body.tools?.length || 0;
    const fmtStr = passthrough ? `FMT: ${sourceFormat} (passthrough)` : `FMT: ${sourceFormat}→${targetFormat}`;
    const showThinking = provider !== "grok-cli" || supportsGrokCliReasoningEffort(model);
    const think = showThinking ? log.fmtThink?.(extractThinking(translatedBody)) : null;
    const acc = credentials?.connectionName || credentials?.connectionId?.slice(0, 8) || "-";
    const parts = [
      `POST ${clientModel} → ${provider}/${model}`,
      fmtStr,
      stream ? "STREAM" : "JSON",
      `${msgN} MSG`,
    ];
    if (toolN) parts.push(`${toolN} TOOL`);
    if (think) parts.push(`THINK:${think}`);
    parts.push(`ACC:${acc}`);
    log.line(reqTag, "▶", parts.join(" · "));
  }

  // TTS models don't support tool messages/function calling
  if (getModelType(alias, model) === "tts" && translatedBody.messages) {
    translatedBody.messages = translatedBody.messages.filter(msg => msg.role !== "tool");
    delete translatedBody.tools;
  }

  // Claude tool schema requires `type` to be explicitly set; strict gateways (e.g., MiniMax)
  // reject legacy payloads that omit it with HTTP 400. Default to "custom" when missing.
  // Provider-scoped via quirks (shouldDefaultClaudeToolType): only gateways that declare
  // requireClaudeToolType get the explicit type. Applying it unconditionally breaks
  // Claude-format endpoints that only accept the legacy typeless tool shape — DeepSeek's
  // Anthropic-compatible endpoint 400s with "unknown variant `custom`" (#3905).
  if (shouldDefaultClaudeToolType(provider, finalFormat, translatedBody.tools, PROVIDERS)) {
    translatedBody.tools = defaultClaudeToolType(translatedBody.tools);
  }

  const saverStart = Date.now();
  const shortSkipReason = isBackgroundOrShortCall({ model, upstreamModel, body, translatedBody, stream, shortCallSkipEnabled, shortCallMinChars });
  const isAntigravityCompact = isAntigravityCompactRequest(sourceFormat, body);
  const saverActive = tokenSaverEnabled && (!shortSkipReason || isAntigravityCompact);

  // Antigravity IDE /compact summarization: cap high thinking effort so summary
  // generation finishes in a few seconds instead of stalling on 20s+ thinking prefill.
  if (isAntigravityCompact) {
    downgradeThinkingForCompact(translatedBody);
  }

  // Epoch Compactor: fold stale tool outputs, prune old thought text (> 120K tokens,
  // or > 40K during /compact), and prune old inline media (> 5.5 MiB or during /compact).
  const compactStats = preTranslateCompact || (saverActive && (compactEnabled || isAntigravityCompact)
    ? compactHybridContext(translatedBody, {
      enabled: true,
      strategy: "hybrid",
      epochThresholdTokens: isAntigravityCompact ? 40_000 : 120_000,
      thoughtPruneEnabled: true,
      staleFoldEnabled: true,
      mediaCompactEnabled: true,
      forceMediaCompact: isAntigravityCompact,
    })
    : null);

  // RTK: compress tool_result content. Skipped when already done pre-translate.
  const rtkStats = preTranslateRtk || compressMessages(translatedBody, tokenSaverEnabled && rtkEnabled);

  // JSON Prune & Minify: strip nulls/boilerplate and minify tool response JSON
  const jsonPruneStats = preTranslateJson || (saverActive && jsonPruneEnabled
    ? pruneJsonInMessages(translatedBody, { enabled: true })
    : null);

  // Tool Schema Compactor: deterministically compact verbose tool descriptions & schema boilerplate
  const toolSchemaStats = tokenSaverEnabled && Boolean(toolSchemaCompactEnabled ?? jsonPruneEnabled)
    ? compactToolSchemas(translatedBody, { enabled: true })
    : null;

  // TOON: compact uniform JSON arrays in tool results into tabular notation.
  const toonStats = preTranslateToon || compressToonInMessages(translatedBody, { enabled: tokenSaverEnabled && toonEnabled });

  // ToolDedup: collapse identical repeated tool results across turns & superseded file reads.
  // Only mutate earlier file reads when an actual compaction epoch triggered (preserve prompt cache prefix).
  const dedupStats = preTranslateDedup || dedupeToolResultsInMessages(translatedBody, {
    enabled: tokenSaverEnabled && toolDedupEnabled,
    mode: toolDedupMode,
    fileDedupEnabled: compactEnabled || toolDedupEnabled,
    epochActive: Boolean(compactStats?.triggered),
  });

  // Headroom: optional external proxy compression with smart gate for heavy payloads
  const headroomDiagnostics = {};
  const headroomStats = saverActive && headroomEnabled
    ? await compressWithHeadroom(translatedBody, {
      enabled: true,
      url: headroomUrl,
      model: upstreamModel,
      format: finalFormat,
      compressUserMessages: headroomCompressUserMessages,
      timeoutMs: headroomTimeoutMs,
      minToolHistoryBytes: headroomSmartGate ? 1500 : 1024,
      minMessageBytes: 2048,
      smartGate: Boolean(headroomSmartGate),
      minEligibleBytes: 1500,
      diagnostics: headroomDiagnostics,
    })
    : null;
  if (shortSkipReason && tokenSaverEnabled && headroomEnabled) {
    headroomDiagnostics.reason = `skipped: ${shortSkipReason}`;
  }
  const headroomLine = formatHeadroomLog(headroomStats);
  const headroomSizeLine = formatHeadroomSizeLog(headroomDiagnostics);
  if (headroomLine) {
    log?.info?.("HEADROOM", `${headroomLine}${headroomSizeLine ? ` | ${headroomSizeLine}` : ""}`);
    if (isHeadroomPhantomSavings(headroomStats, headroomDiagnostics)) {
      log?.warn?.("HEADROOM", `reported token delta, but messages and outbound JSON shrank <5% | ${formatHeadroomSizeLog(headroomDiagnostics)}`);
    }
  } else if (saverActive && headroomEnabled) {
    const skipMsg = `skipped: ${headroomDiagnostics.reason || "compression unavailable"}${headroomDiagnostics.endpoint ? ` (${headroomDiagnostics.endpoint})` : ""}`;
    if (headroomDiagnostics.circuitOpen) log?.debug?.("HEADROOM", skipMsg);
    else log?.warn?.("HEADROOM", skipMsg);
  }

  // Token-saver flags accumulator for the single "⚙" log line below.
  const xf = [];

  if (compactStats?.tokensSaved > 0) xf.push(`COMPACT:${compactStats.tokensSaved}t`);
  if (rtkStats?.hits?.length) xf.push(`RTK:${rtkStats.hits.length}`);
  if (jsonPruneStats?.hits) xf.push(`JSON_MIN:${jsonPruneStats.hits}`);
  if (toolSchemaStats?.saved > 0) xf.push(`TOOL_SCHEMA:${toolSchemaStats.compactedTools}`);
  if (toonStats?.hits) xf.push(`TOON:${toonStats.hits}`);
  if (dedupStats?.hits) {
    const fileTag = dedupStats.fileDedupHits > 0 ? `+file:${dedupStats.fileDedupHits}` : "";
    xf.push(`DEDUP:${dedupStats.hits}(${toolDedupMode}${fileTag})`);
  }

  if (shortSkipReason && tokenSaverEnabled && (cavemanEnabled || ponytailEnabled || headroomEnabled)) {
    xf.push("SKIP_SHORT");
  }

  if (isAntigravityCompact) {
    xf.push("AG_COMPACT");
  }

  // Caveman: inject terse-style system prompt (skip during /compact so summary stays lossless)
  const cavemanActive = Boolean(saverActive && !isAntigravityCompact && cavemanEnabled && cavemanLevel);
  if (cavemanActive) {
    injectCaveman(translatedBody, finalFormat, cavemanLevel);
    xf.push(`CAVEMAN:${cavemanLevel}`);
  }

  // Ponytail: inject lazy-senior-dev system prompt
  // Skip when media blocks are present: style prompts measurably degrade
  // multimodal grounding on susceptible models (deepseek-v4.1-flash probed
  // live — hallucinated colors on solid images with the prompt, correct
  // without). Text-only requests keep the saver behavior.
  const ponytailActive = Boolean(saverActive && !isAntigravityCompact && ponytailEnabled && ponytailLevel && !hasMediaBlocks(translatedBody));
  if (ponytailActive) {
    injectPonytail(translatedBody, finalFormat, ponytailLevel);
    xf.push(`PONYTAIL:${ponytailLevel}`);
  }

  // Custom prompt: user-authored instruction, independent of the savers above
  if (customPromptEnabled && injectCustomPrompt(translatedBody, finalFormat, customPrompt)) {
    xf.push(`CUSTOMPROMPT:${customPrompt.trim().length}c`);
  }

  // UTCP Code Mode guard hint: nudge agent to search_tools(limit=5) -> call_tool_chain
  if (toolSchemaStats?.hasUtcpCodemode && shortSkipReason !== "flash-lite" && shortSkipReason !== "classifier-title") {
    injectSystemPrompt(translatedBody, finalFormat, UTCP_CODEMODE_HINT);
    xf.push("CODEMODE_HINT");
  }

  // PXPIPE: image bulky context (Claude-format bodies only), last saver before dispatch
  let pxpipeSummary = null;
  if (tokenSaverEnabled && pxpipeEnabled) {
    const pxpipeResult = await compressWithPxpipe(translatedBody, {
      enabled: true, format: finalFormat, model: upstreamModel,
      minChars: pxpipeMinChars, timeoutMs: pxpipeTimeoutMs, transform: pxpipeTransform,
    });
    pxpipeSummary = pxpipeResult.summary;
    if (pxpipeResult.body) translatedBody = pxpipeResult.body;
    if (pxpipeSummary?.applied) xf.push(`PXPIPE:${pxpipeSummary.imageCount}img`);
    try { onPxpipeEvent?.({ provider, model, ...pxpipeSummary }); } catch { /* stats must not break requests */ }
  }
  const compressMs = preTranslateCompressMs + (Date.now() - saverStart);

  if (typeof onTokenSaverEvent === "function") {
    try {
      const rtkBytesSaved = Math.max(0, (rtkStats?.bytesBefore || 0) - (rtkStats?.bytesAfter || 0));
      const rtkTokensSaved = Math.round(rtkBytesSaved / 4);
      const jsonBytesSaved = Math.max(0, jsonPruneStats?.saved || 0);
      const jsonTokensSaved = Math.round(jsonBytesSaved / 4);
      const toolSchemaBytesSaved = Math.max(0, toolSchemaStats?.saved || 0);
      const toolSchemaTokensSaved = Math.round(toolSchemaBytesSaved / 4);
      const compactTokensSaved = Math.max(0, compactStats?.tokensSaved || 0);
      const compactBytesSaved = Math.max(0, compactStats?.bytesSaved || 0);
      const toonBytesSaved = Math.max(0, toonStats?.saved ?? ((toonStats?.bytesBefore || 0) - (toonStats?.bytesAfter || 0)));
      const toonTokensSaved = Math.round(toonBytesSaved / 4);
      const dedupBytesSaved = Math.max(0, dedupStats?.saved ?? ((dedupStats?.bytesBefore || 0) - (dedupStats?.bytesAfter || 0)));
      const dedupTokensSaved = Math.round(dedupBytesSaved / 4);
      const headroomPhantom = Boolean(headroomStats && isHeadroomPhantomSavings(headroomStats, headroomDiagnostics));
      const headroomBytesSaved = (!headroomPhantom && headroomDiagnostics?.before?.bodyBytes && headroomDiagnostics?.after?.bodyBytes)
        ? Math.max(0, headroomDiagnostics.before.bodyBytes - headroomDiagnostics.after.bodyBytes)
        : 0;
      const headroomTokensSaved = (!headroomPhantom && headroomStats?.tokens_saved > 0)
        ? Math.round(headroomStats.tokens_saved)
        : Math.round(headroomBytesSaved / 4);
      const pxpipeTokensSaved = pxpipeSummary?.applied ? Math.max(0, pxpipeSummary.tokensSavedEst || 0) : 0;

      const estimateJsonBytesFast = (val, depth = 0) => {
        if (val == null) return 4;
        const t = typeof val;
        if (t === "string") return val.length + 2;
        if (t === "number") return 8;
        if (t === "boolean") return 5;
        if (depth > 12) return 32;
        if (Array.isArray(val)) {
          let sum = 2;
          for (let i = 0; i < val.length; i++) sum += estimateJsonBytesFast(val[i], depth + 1) + 1;
          return sum;
        }
        if (t === "object") {
          let sum = 2;
          for (const k of Object.keys(val)) sum += k.length + 4 + estimateJsonBytesFast(val[k], depth + 1);
          return sum;
        }
        return 0;
      };
      const rawBodyBytesAfter =
        headroomDiagnostics?.after?.bodyBytes ||
        estimateJsonBytesFast(translatedBody);
      const bytesAfter = pxpipeSummary?.applied
        ? (pxpipeSummary.originalChars || rawBodyBytesAfter)
        : (headroomDiagnostics?.after?.bodyBytes || rawBodyBytesAfter);
      const bytesSaved = rtkBytesSaved + jsonBytesSaved + toolSchemaBytesSaved + compactBytesSaved + toonBytesSaved + dedupBytesSaved + headroomBytesSaved;
      const layerBytesMax = Math.max(
        rtkStats?.bytesBefore || 0,
        toolSchemaStats?.bytesBefore || 0,
        toonStats?.bytesBefore || 0,
        dedupStats?.bytesBefore || 0,
        headroomDiagnostics?.before?.bodyBytes || 0
      );
      const bytesBefore = Math.max(bytesAfter + bytesSaved, layerBytesMax);
      const tokensSaved = rtkTokensSaved + jsonTokensSaved + toolSchemaTokensSaved + compactTokensSaved + toonTokensSaved + dedupTokensSaved + headroomTokensSaved + pxpipeTokensSaved;
      const baseTokensAfter = pxpipeSummary?.applied && typeof pxpipeSummary.tokensAfterEst === "number"
        ? pxpipeSummary.tokensAfterEst
        : Math.round(bytesAfter / 4);
      const tokensBeforeEst = Math.max(tokensSaved + baseTokensAfter, Math.round(bytesBefore / 4));
      const tokensAfterEst = Math.max(0, tokensBeforeEst - tokensSaved);
      const savedPct = tokensBeforeEst > 0 ? +((tokensSaved / tokensBeforeEst) * 100).toFixed(1) : 0;

      const layers = [];
      if (compactTokensSaved > 0) layers.push("COMPACT");
      if ((rtkStats?.hits?.length || 0) > 0 || rtkTokensSaved > 0) layers.push("RTK");
      if (jsonTokensSaved > 0 || (jsonPruneStats?.hits || 0) > 0) layers.push("JSON_MIN");
      if (toolSchemaTokensSaved > 0 || (toolSchemaStats?.hits || 0) > 0) layers.push("TOOL_SCHEMA");
      if ((toonStats?.hits || 0) > 0 || toonTokensSaved > 0) layers.push("TOON");
      if ((dedupStats?.hits || 0) > 0 || dedupTokensSaved > 0) layers.push("DEDUP");
      if (!headroomPhantom && (headroomTokensSaved > 0 || headroomBytesSaved > 0)) layers.push("HEADROOM");
      if (pxpipeSummary?.applied) layers.push("PXPIPE");
      if (cavemanActive) layers.push("CAVEMAN");
      if (ponytailActive) layers.push("PONYTAIL");

      const tokenSaverEventId = `ts_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      var emittedTokenSaverEventId = tokenSaverEventId;
      onTokenSaverEvent({
        eventId: tokenSaverEventId,
        provider,
        model,
        format: finalFormat,
        shortSkipReason: shortSkipReason || null,
        tokensBeforeEst,
        tokensAfterEst,
        tokensSaved,
        bytesBefore,
        bytesAfter,
        bytesSaved,
        savedPct,
        compressMs,
        layers,
        compact: {
          hits: (compactStats?.thoughtPruned || 0) + (compactStats?.foldedTurns || 0) + (compactStats?.prunedMedia || 0),
          thoughtPruned: compactStats?.thoughtPruned || 0,
          foldedTurns: compactStats?.foldedTurns || 0,
          prunedMedia: compactStats?.prunedMedia || 0,
          tokensSaved: compactTokensSaved,
          bytesSaved: compactBytesSaved,
        },
        rtk: {
          hits: rtkStats?.hits?.length || 0,
          tokensSaved: rtkTokensSaved,
          bytesSaved: rtkBytesSaved,
        },
        jsonMin: {
          hits: jsonPruneStats?.hits || 0,
          tokensSaved: jsonTokensSaved,
          bytesSaved: jsonBytesSaved,
        },
        toolSchema: {
          hits: toolSchemaStats?.hits || 0,
          tokensSaved: toolSchemaTokensSaved,
          bytesSaved: toolSchemaBytesSaved,
          hasUtcpCodemode: Boolean(toolSchemaStats?.hasUtcpCodemode),
        },
        toon: {
          hits: toonStats?.hits || 0,
          tokensSaved: toonTokensSaved,
          bytesSaved: toonBytesSaved,
        },
        dedup: {
          hits: dedupStats?.hits || 0,
          simhashHits: dedupStats?.simhashHits || 0,
          fileDedupHits: dedupStats?.fileDedupHits || 0,
          mode: toolDedupMode,
          tokensSaved: dedupTokensSaved,
          bytesSaved: dedupBytesSaved,
        },
        headroom: {
          hits: (!headroomPhantom && (headroomTokensSaved > 0 || headroomBytesSaved > 0)) ? 1 : 0,
          tokensSaved: headroomTokensSaved,
          bytesSaved: headroomBytesSaved,
          phantom: headroomPhantom,
          smartSkipped: Boolean(headroomDiagnostics?.smartSkipped),
        },
        pxpipe: {
          applied: Boolean(pxpipeSummary?.applied),
          imageCount: pxpipeSummary?.imageCount || 0,
          tokensSaved: pxpipeTokensSaved,
        },
        caveman: {
          active: cavemanActive,
          level: cavemanActive ? cavemanLevel : null,
        },
        ponytail: {
          active: ponytailActive,
          level: ponytailActive ? ponytailLevel : null,
        },
      });
    } catch { /* telemetry must never break requests */ }
  }

  if (xf.length && log?.line) log.line(reqTag, "⚙", xf.join(" · "));

  // Pin cache breakpoints to the final body — every saver above can reshape
  // system/tools/messages, and a stale anchor costs a full prefix rewrite.
  if (passthrough && clientTool === "claude") anchorClaudeCache(translatedBody, { messageCacheTtl: claudeCacheTtl });

  if (provider === "xingchiapi" && Array.isArray(translatedBody.input)) {
    const turnCompact = compactResponsesInputForTurnLimit(translatedBody.input);
    if (turnCompact.compacted) {
      translatedBody.input = turnCompact.input;
      log?.info?.("TURN_COMPACT", `${provider.toUpperCase()} | ${model} | turns=${turnCompact.beforeAssistantTurns}->${turnCompact.afterAssistantTurns}`);
    }
  }

  const executor = getExecutor(provider);
  trackPendingRequest(model, provider, connectionId, true);
  appendRequestLog({ model, provider, connectionId, status: "PENDING" }).catch(() => { });

  const msgCount = translatedBody.messages?.length || translatedBody.input?.length || translatedBody.contents?.length || translatedBody.request?.contents?.length || 0;
  log?.debug?.("REQUEST", `${provider.toUpperCase()} | ${model} | ${msgCount} msgs`);

  const streamController = createStreamController({
    onDisconnect: (reason) => {
      trackPendingRequest(model, provider, connectionId, false);
      if (onDisconnect) onDisconnect(reason);
    },
    onError: () => trackPendingRequest(model, provider, connectionId, false),
    log, provider, model, reqTag
  });

  if (requestSignal?.aborted) {
    streamController.handleDisconnect("client_aborted");
    streamController.abort();
  } else if (requestSignal?.addEventListener) {
    requestSignal.addEventListener("abort", () => {
      streamController.handleDisconnect("client_aborted");
      streamController.abort();
    }, { once: true });
  }

  const proxyOptions = {
    connectionProxyEnabled: credentials?.providerSpecificData?.connectionProxyEnabled === true,
    connectionProxyUrl: credentials?.providerSpecificData?.connectionProxyUrl || "",
    connectionNoProxy: credentials?.providerSpecificData?.connectionNoProxy || "",
    vercelRelayUrl: credentials?.providerSpecificData?.vercelRelayUrl || "",
    // Strict pools must never silently fall back to a direct connection —
    // honored on the Cursor AgentService h2 path and in proxyFetch (#4333).
    proxyPoolId: credentials?.providerSpecificData?.connectionProxyPoolId || null,
    strictProxy: credentials?.providerSpecificData?.strictProxy === true,
  };

  if (proxyOptions.vercelRelayUrl) {
    const connectionName = credentials?.connectionName || credentials?.connectionId || "unknown";
    const poolId = credentials?.providerSpecificData?.connectionProxyPoolId || "none";
    log?.info?.("PROXY", `${provider.toUpperCase()} | ${model} | conn=${connectionName} | pool=${poolId} | vercel-relay=${proxyOptions.vercelRelayUrl}`);
  } else if (proxyOptions.connectionProxyEnabled && proxyOptions.connectionProxyUrl) {
    let maskedProxyUrl = proxyOptions.connectionProxyUrl;
    try {
      const parsed = new URL(proxyOptions.connectionProxyUrl);
      const host = parsed.hostname || "";
      const port = parsed.port ? `:${parsed.port}` : "";
      const protocol = parsed.protocol || "http:";
      maskedProxyUrl = `${protocol}//${host}${port}`;
    } catch {
      // Keep raw if URL parsing fails
    }

    const poolId = credentials?.providerSpecificData?.connectionProxyPoolId || "none";
    const connectionName = credentials?.connectionName || credentials?.connectionId || "unknown";
    log?.info?.("PROXY", `${provider.toUpperCase()} | ${model} | conn=${connectionName} | pool=${poolId} | url=${maskedProxyUrl}`);
  }

  if (proxyOptions.connectionProxyEnabled && proxyOptions.connectionNoProxy) {
    const connectionName = credentials?.connectionName || credentials?.connectionId || "unknown";
    log?.debug?.("PROXY", `${provider.toUpperCase()} | ${model} | conn=${connectionName} | no_proxy=${proxyOptions.connectionNoProxy}`);
  }

  const routerMeta = {
    provider,
    resolvedModel: translatedBody?.model || stripThinkingSuffix(upstreamModel) || model,
    contextWindow: getCapabilitiesForModel(provider, model)?.contextWindow,
  };

  // Execute request
  let providerResponse, providerUrl, providerHeaders, finalBody;
  // Most executors return their registry format. Cursor AgentService is an
  // exception: it is decoded by the executor into OpenAI-compatible output.
  let providerResponseFormat = targetFormat;
  let authMs = 0;
  let connectMs = 0;
  const connectStartTime = Date.now();
  try {
    const result = await executor.execute({
      model,
      body: translatedBody,
      stream,
      credentials,
      providerSessionId: sessionSeed,
      clientTool,
      signal: streamController.signal,
      log,
      proxyOptions,
      providerOverrides,
    });
    connectMs = Date.now() - connectStartTime;
    providerResponse = result.response;
    providerUrl = result.url;
    providerHeaders = result.headers;
    finalBody = result.transformedBody;
    providerResponseFormat = result.responseFormat || targetFormat;
    const renamedToolNames = takeRenamedToolNames(translatedBody);
    if (renamedToolNames?.size) {
      toolNameMap = new Map([...(toolNameMap || []), ...renamedToolNames]);
    }
    reqLogger.logTargetRequest(providerUrl, providerHeaders, finalBody);
  } catch (error) {
    connectMs = Date.now() - connectStartTime;
    const errorSpans = { compressMs, authMs, connectMs, ttftMs: 0, streamMs: 0 };
    trackPendingRequest(model, provider, connectionId, false, true);
    appendRequestLog({ model, provider, connectionId, status: `FAILED ${error.name === "AbortError" ? 499 : HTTP_STATUS.BAD_GATEWAY}` }).catch(() => { });
    saveRequestDetail(buildRequestDetail({
      provider, model, connectionId,
      latency: { ttft: 0, total: Date.now() - requestStartTime },
      tokens: { prompt_tokens: 0, completion_tokens: 0 },
      request: extractRequestConfig(body, stream),
      providerRequest: translatedBody || null,
      response: { error: error.message || String(error), status: error.name === "AbortError" ? 499 : 502, thinking: null },
      pxpipe: pxpipeSummary,
      status: "error"
    }, { spans: errorSpans })).catch(() => { });

    if (error.name === "AbortError") {
      streamController.handleError(error);
      return createErrorResult(499, "Request aborted");
    }
    const errMsg = formatProviderError(error, provider, model, HTTP_STATUS.BAD_GATEWAY);
    if (log?.errorLine) {
      log.errorLine(reqTag, "✗", `ERROR 502 · ${provider}/${model} · ${Date.now() - requestStartTime}ms\n    ${errMsg}${error.stack ? `\n    ${error.stack}` : ""}`);
    }
    return createErrorResult(HTTP_STATUS.BAD_GATEWAY, errMsg);
  }

  // Handle 401/403 - try token refresh (skip for noAuth providers)
  if (!executor.noAuth && (providerResponse.status === HTTP_STATUS.UNAUTHORIZED || providerResponse.status === HTTP_STATUS.FORBIDDEN)) {
    const authStartTime = Date.now();
    try {
      // Mutate credentials after each successful refresh: rotating refresh_token
      // providers (xAI/grok-cli) issue a new RT on every refresh; without this,
      // refreshWithRetry's 2nd/3rd attempt reuses the already-consumed RT →
      // invalid_grant → auth_failed retryable=false.
      const newCredentials = await refreshWithRetry(async () => {
        const result = await executor.refreshCredentials(credentials, log);
        if (result?.refreshToken && result.refreshToken !== credentials.refreshToken) {
          if (result.accessToken) credentials.accessToken = result.accessToken;
          credentials.refreshToken = result.refreshToken;
        }
        return result;
      }, 3, log);
      authMs = Date.now() - authStartTime;
      if (newCredentials?.accessToken || newCredentials?.copilotToken) {
        if (log?.line) log.line(reqTag, "🔑", `TOKEN REFRESHED · ${provider}/${model}`);
        Object.assign(credentials, newCredentials);
        if (onCredentialsRefreshed) {
          try { await onCredentialsRefreshed(newCredentials); } catch (e) { log?.warn?.("TOKEN", `onCredentialsRefreshed failed: ${e.message}`); }
        }
        try {
          const retryConnectStart = Date.now();
          const retryResult = await executor.execute({
            model,
            body: translatedBody,
            stream,
            credentials,
            providerSessionId: sessionSeed,
            clientTool,
            signal: streamController.signal,
            log,
            proxyOptions,
            providerOverrides,
          });
          connectMs = Date.now() - retryConnectStart;
          if (retryResult?.response) {
            // Update all upstream response metadata even when retry returns non-2xx (#5793)
            providerResponse = retryResult.response;
            providerUrl = retryResult.url;
            providerHeaders = retryResult.headers;
            finalBody = retryResult.transformedBody;
            providerResponseFormat = retryResult.responseFormat || targetFormat;
          }
        } catch { log?.warn?.("TOKEN", `${provider.toUpperCase()} | retry after refresh failed`); }
      } else {
        log?.warn?.("TOKEN", `${provider.toUpperCase()} | refresh failed`);
      }
    } catch (e) {
      authMs = Date.now() - authStartTime;
      log?.warn?.("TOKEN", `${provider.toUpperCase()} | refresh threw: ${e.message}`);
    }
  }

  const spans = { compressMs, authMs, connectMs, ttftMs: 0, streamMs: 0 };

  // Provider returned error
  if (!providerResponse.ok) {
    trackPendingRequest(model, provider, connectionId, false, true);
    const { statusCode, message, resetsAtMs, quotaMeta, upstreamStatus, reason, noQuotaMetadata } = await parseUpstreamError(providerResponse, executor);
    appendRequestLog({ model, provider, connectionId, status: `FAILED ${statusCode}` }).catch(() => { });
    saveRequestDetail(buildRequestDetail({
      provider, model, connectionId,
      latency: { ttft: 0, total: Date.now() - requestStartTime },
      tokens: { prompt_tokens: 0, completion_tokens: 0 },
      request: extractRequestConfig(body, stream),
      providerRequest: finalBody || translatedBody || null,
      response: { error: message, status: statusCode, thinking: null },
      pxpipe: pxpipeSummary,
      status: "error"
    }, { spans })).catch(() => { });

    const errMsg = formatProviderError(new Error(message), provider, model, statusCode);
    if (log?.errorLine) {
      const urlStr = providerUrl ? `\n    URL: ${providerUrl}` : "";
      log.errorLine(reqTag, "✗", `ERROR ${statusCode} · ${provider}/${model} · ${Date.now() - requestStartTime}ms${urlStr}\n    ${errMsg}`);
    }
    reqLogger.logError(new Error(message), finalBody || translatedBody);
    return createErrorResult(
      statusCode,
      errMsg,
      resetsAtMs,
      upstreamResponseHeaders(providerResponse.headers, routerMeta),
      { quotaMeta, upstreamStatus, reason, noQuotaMetadata }
    );
  }

  const recordTokenSaverUsage = (usage) => {
    if (typeof onTokenSaverUsage !== "function" || !emittedTokenSaverEventId || !usage) return;
    try {
      const completionTokens = Math.max(0, Number(usage.completion_tokens ?? usage.output_tokens ?? 0));
      if (!completionTokens) return;
      const cavemanRatio = !cavemanActive ? 0
        : cavemanLevel === "ultra" || cavemanLevel === "wenyan-ultra" ? 0.60
        : cavemanLevel === "lite" || cavemanLevel === "wenyan-lite" ? 0.25
        : 0.45;
      const ponytailRatio = ponytailActive ? 0.20 : 0;
      const combinedRatio = Math.min(0.62, cavemanRatio + (cavemanActive ? ponytailRatio * 0.4 : ponytailRatio));
      const outputTokensSaved = combinedRatio > 0
        ? Math.round(completionTokens * (combinedRatio / (1 - combinedRatio)))
        : 0;
      const cavemanOutputSaved = cavemanActive && combinedRatio > 0
        ? Math.round(outputTokensSaved * (cavemanRatio / Math.max(0.01, cavemanRatio + (cavemanActive ? ponytailRatio * 0.4 : ponytailRatio))))
        : 0;
      const ponytailOutputSaved = Math.max(0, outputTokensSaved - cavemanOutputSaved);
      onTokenSaverUsage({
        eventId: emittedTokenSaverEventId,
        completionTokens,
        outputTokensSaved,
        cavemanOutputSaved,
        ponytailOutputSaved,
      });
    } catch { /* telemetry must never break responses */ }
  };

  const sharedCtx = { provider, model, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, onTokenSaverUsage: recordTokenSaverUsage, pxpipe: pxpipeSummary, reqTag, log, spans, routerMeta, requestSignal };
  const appendLog = (extra) => appendRequestLog({ model, provider, connectionId, ...extra }).catch(() => { });
  const trackDone = () => trackPendingRequest(model, provider, connectionId, false);

  // Provider forced streaming but client wants JSON. The Responses wire always
  // streams upstream (openaiToOpenAIResponsesRequest pins stream:true), so a
  // non-stream OpenAI/native client behind a Responses upstream must also take
  // this path — handleForcedSSEToJson returns null when the body is not SSE.
  if (!clientRequestedStreaming && (providerRequiresStreaming || providerResponseFormat === FORMATS.OPENAI_RESPONSES)) {
    const result = await handleForcedSSEToJson({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, customToolNames, toolNameMap, trackDone, appendLog });
    if (result) {
      streamController.handleComplete();
      if (result.response) result.response = applyRouterResponseHeaders(result.response, routerMeta);
      return result;
    }
  }

  // True non-streaming response
  if (!stream) {
    const result = await handleNonStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, reqLogger, toolNameMap, customToolNames, trackDone, appendLog });
    streamController.handleComplete();
    if (result?.response) result.response = applyRouterResponseHeaders(result.response, routerMeta);
    return result;
  }

  // Streaming response
  const { onStreamComplete, streamDetailId } = buildOnStreamComplete({ ...sharedCtx });
  return handleStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, userAgent, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, streamDetailId, credentials });
}

export function isTokenExpiringSoon(expiresAt, bufferMs = 5 * 60 * 1000) {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() - Date.now() < bufferMs;
}
