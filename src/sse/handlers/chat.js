import { recordErrorEvent, accountRefOf } from "@/lib/db/repos/errorEventsRepo.js";
import "open-sse/index.js";

import {
  getProviderCredentials,
  markAccountUnavailable,
  clearAccountError,
  extractApiKey,
  isValidApiKey,
} from "../services/auth.js";
import {
  handleAntigravityQuotaError,
  clearAntigravityStrikes,
  getAntigravityAvailableModelsCache,
  refreshAntigravityQuota,
} from "../services/antigravityQuota.js";
import { isModelUnsupportedError } from "open-sse/services/accountFallback.js";
import { getSettings } from "@/lib/localDb";
import { getModelInfo, getComboModels } from "../services/model.js";
import { handleChatCore } from "open-sse/handlers/chatCore.js";
import { DEFAULT_HEADROOM_URL } from "@/lib/headroom/detect";
import { getTransform as getPxpipeTransform } from "@/lib/pxpipe/loader.js";
import { appendPxpipeEvent } from "@/lib/pxpipe/events.js";
import { appendTokenSaverEvent, updateTokenSaverEventUsage } from "@/lib/tokenSaver/events.js";
import { errorResponse, unavailableResponse } from "open-sse/utils/error.js";
import { upstreamResponseHeaders } from "open-sse/utils/upstreamHeaders.js";
import { handleComboChat, handleFusionChat, detectRequiredCapabilities } from "open-sse/services/combo.js";
import { augmentModelsWithCapacityAdapter, withCapacityAdapterStripping, getActiveAdapterStrategy } from "open-sse/services/capacityAdapter.js";
import { handleBypassRequest } from "open-sse/utils/bypassHandler.js";
import { HTTP_STATUS } from "open-sse/config/runtimeConfig.js";
import { detectFormatByEndpoint } from "open-sse/translator/formats.js";
import { resolveSessionIdentity } from "open-sse/utils/sessionManager.js";
import * as log from "../utils/logger.js";
import { updateProviderCredentials, checkAndRefreshToken } from "../services/tokenRefresh.js";
import { getProjectIdForConnection } from "open-sse/services/projectId.js";
import { stripModelContextMarker } from "open-sse/utils/modelMarkers.js";
import { getKeyAccessContext, enforceKeyAccess, filterAdapterModels } from "../services/keyAccess.js";
import { resolveSmartChoice } from "../services/systemoneRouter.js";
import { recordAccountLatency, unpinConnection, unpinConnectionById } from "../services/cacheAffinity.js";
import { beginActiveStream, trackStreamingResponse } from "@/lib/activeStreams.js";

// Cap consecutive 404/unsupported-model fallbacks per request so a globally
// deprecated model ID never cascades through and locks an entire 20+ account pool.
const MAX_MODEL_UNSUPPORTED_FALLBACKS = 3;

// Cap consecutive 503/529 upstream overload fallbacks for non-AIStudio2API providers.
const MAX_CONSECUTIVE_OVERLOAD_FALLBACKS = 2;

// Multi-tier backoff-retry budget for AIStudio2API transient 503/529 high-demand spikes
// while strictly preserving the exact selected model (never switching models).
const AISTUDIO_OVERLOAD_MAX_BUDGET_MS = 55 * 1000;
const AISTUDIO_OVERLOAD_MAX_ROUNDS = 8;
const AISTUDIO_OVERLOAD_BACKOFF_STEPS_MS = [1500, 3000, 5000, 7500, 10000];

const ANTIGRAVITY_EARLY_THINKING_DELAY_MS = 1800;
const ANTIGRAVITY_EARLY_THINKING_KEEPALIVE_MS = 3000;
const ANTIGRAVITY_FIRST_CHUNK_TIMEOUT_MS = 90 * 1000;
const ANTIGRAVITY_INITIAL_THOUGHT_SSE =
  'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"\\u200b"}]}}]}}\n\n';

function mapHttpStatusToGrpcStatus(status) {
  switch (Number(status)) {
    case 400:
      return "INVALID_ARGUMENT";
    case 401:
      return "UNAUTHENTICATED";
    case 403:
      return "PERMISSION_DENIED";
    case 404:
      return "NOT_FOUND";
    case 429:
      return "RESOURCE_EXHAUSTED";
    case 503:
    case 529:
      return "UNAVAILABLE";
    case 504:
      return "DEADLINE_EXCEEDED";
    default:
      return "INTERNAL";
  }
}

function computeOverloadBackoffMs(retryIndex, remainingBudgetMs) {
  const base = AISTUDIO_OVERLOAD_BACKOFF_STEPS_MS[
    Math.min(Math.max(0, retryIndex), AISTUDIO_OVERLOAD_BACKOFF_STEPS_MS.length - 1)
  ];
  const jitter = Math.floor(Math.random() * Math.round(base * 0.25));
  return Math.max(250, Math.min(base + jitter, remainingBudgetMs));
}

function sleepAbortable(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve(!signal?.aborted);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let onAbort = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal && onAbort) {
        try { signal.removeEventListener("abort", onAbort); } catch {}
      }
      resolve(ok);
    };
    onAbort = () => finish(false);
    timer = setTimeout(() => finish(true), ms);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function isTransientAIStudioOverload(provider, status, markResult) {
  if (provider !== "aistudio2api") return false;
  const code = Number(status);
  if (code !== 503 && code !== 529) return false;
  if (markResult?.accountMissing || markResult?.modelUnsupported) return false;
  return true;
}

async function withAntigravityEarlyThinkingFrame(body, responsePromise) {
  const isAntigravityStream =
    body &&
    typeof body === "object" &&
    body.userAgent === "antigravity" &&
    Array.isArray(body.request?.contents) &&
    body.stream !== false;
  if (!isAntigravityStream) {
    return responsePromise;
  }

  let settled = false;
  let fastResponse = null;
  let fastError = null;

  const tracked = Promise.resolve(responsePromise).then(
    (res) => {
      settled = true;
      fastResponse = res;
      return res;
    },
    (err) => {
      settled = true;
      fastError = err;
      throw err;
    }
  );

  await Promise.race([
    tracked.catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, ANTIGRAVITY_EARLY_THINKING_DELAY_MS)),
  ]);

  if (settled) {
    if (fastError) throw fastError;
    return trackStreamingResponse(fastResponse);
  }

  const encoder = new TextEncoder();
  const releaseActiveStream = beginActiveStream();
  let keepAliveTimer = null;
  let upstreamReader = null;

  const clearKeepAlive = () => {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(ANTIGRAVITY_INITIAL_THOUGHT_SSE));
      keepAliveTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          clearKeepAlive();
        }
      }, ANTIGRAVITY_EARLY_THINKING_KEEPALIVE_MS);

      try {
        const res = await tracked;
        if (!res) {
          clearKeepAlive();
          releaseActiveStream();
          controller.close();
          return;
        }
        const ct = res.headers?.get("content-type") || "";
        if (!res.ok || !res.body || !ct.includes("text/event-stream")) {
          clearKeepAlive();
          const errText = await res.text().catch(() => "");
          let errMsg = errText;
          let errStatus = null;
          try {
            const parsed = JSON.parse(errText);
            errMsg = parsed?.error?.message || parsed?.message || errText;
            errStatus = parsed?.error?.status || null;
          } catch {}
          const status = res.status || 500;
          const cleanErr = String(errMsg || `HTTP ${status}`);
          const sseErr = JSON.stringify({
            error: {
              code: status,
              message: cleanErr,
              status: errStatus || mapHttpStatusToGrpcStatus(status),
            },
          });
          controller.enqueue(encoder.encode(`data: ${sseErr}\n\n`));
          releaseActiveStream();
          controller.close();
          return;
        }

        upstreamReader = res.body.getReader();
        let firstChunkReceived = false;

        while (true) {
          let readPromise = upstreamReader.read();
          if (!firstChunkReceived) {
            let timeoutId;
            const timeoutPromise = new Promise((_, reject) => {
              timeoutId = setTimeout(
                () => reject(new Error("Upstream model timeout (90s) waiting for response. Please retry or re-compact context.")),
                ANTIGRAVITY_FIRST_CHUNK_TIMEOUT_MS
              );
            });
            try {
              const { done, value } = await Promise.race([readPromise, timeoutPromise]);
              clearTimeout(timeoutId);
              firstChunkReceived = true;
              clearKeepAlive();
              if (done) break;
              if (value) controller.enqueue(value);
            } catch (timeoutErr) {
              clearTimeout(timeoutId);
              clearKeepAlive();
              try { upstreamReader.cancel().catch(() => {}); } catch {}
              throw timeoutErr;
            }
          } else {
            const { done, value } = await readPromise;
            if (done) break;
            if (value) controller.enqueue(value);
          }
        }
        releaseActiveStream();
        controller.close();
      } catch (err) {
        clearKeepAlive();
        releaseActiveStream();
        try {
          const sseErr = JSON.stringify({
            error: {
              code: 500,
              message: String(err?.message || "Stream error"),
              status: "INTERNAL",
            },
          });
          controller.enqueue(encoder.encode(`data: ${sseErr}\n\n`));
          controller.close();
        } catch {}
      }
    },
    cancel() {
      clearKeepAlive();
      releaseActiveStream();
      if (upstreamReader) {
        try {
          upstreamReader.cancel().catch(() => {});
        } catch {}
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Handle chat completion request
 * Supports: OpenAI, Claude, Gemini, OpenAI Responses API formats
 * Format detection and translation handled by translator
 */
export async function handleChat(request, clientRawRequest = null) {
  let body;
  try {
    body = await request.json();
  } catch {
    log.warn("CHAT", "Invalid JSON body");
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid JSON body");
  }

  // Build clientRawRequest for logging (if not provided)
  if (!clientRawRequest) {
    const url = new URL(request.url);
    clientRawRequest = {
      endpoint: url.pathname,
      body,
      headers: Object.fromEntries(request.headers.entries())
    };
  }
  // Claude Code marks a 1M-context request as `<model>[1m]`; the marker matches
  // no combo, alias or provider/model pair, so it must not reach resolution.
  // The capability travels in the anthropic-beta header, forwarded as-is.
  const { model: modelStr, contextMarker } = stripModelContextMarker(body.model);
  if (contextMarker) body.model = modelStr;

  const session = resolveSessionIdentity({ headers: clientRawRequest?.headers, body });
  const sessionId = session?.sessionId || null;

  // Request summary is emitted as the unified "▶" line in chatCore (has fmt/thinking/account)

  // Log API key (masked)
  const authHeader = request.headers.get("Authorization");
  const apiKey = extractApiKey(request);
  if (authHeader && apiKey) {
    const masked = log.maskKey(apiKey);
    log.debug("AUTH", `API Key: ${masked}`);
  } else {
    log.debug("AUTH", "No API key provided (local mode)");
  }

  // Enforce API key if enabled in settings
  const settings = await getSettings();
  if (settings.requireApiKey) {
    if (!apiKey) {
      log.warn("AUTH", "Missing API key (requireApiKey=true)");
      return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Missing API key");
    }
    const valid = await isValidApiKey(apiKey);
    if (!valid) {
      log.warn("AUTH", "Invalid API key (requireApiKey=true)");
      return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Invalid API key");
    }
  }

  if (!modelStr) {
    log.warn("CHAT", "Missing model");
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Missing model");
  }

  // Per-key access control: a restricted key may call only its listed combos and
  // models. Checked once on the requested target, before bypass, combo expansion
  // and any credential lookup; an allowed combo grants the members it routes to.
  const keyAccess = await getKeyAccessContext(request);
  const keyAccessDenied = await enforceKeyAccess(keyAccess, modelStr);
  if (keyAccessDenied) return keyAccessDenied;

  // Bypass naming/warmup requests before combo rotation to avoid wasting rotation slots
  const userAgent = request?.headers?.get("user-agent") || "";
  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);
  if (bypassResponse) return bypassResponse.response || bypassResponse;

  const requiredCapabilities = detectRequiredCapabilities(body);

  // Check if model is a combo (has multiple models with fallback)
  const comboModels = await getComboModels(modelStr);
  if (comboModels) {
    // Check for combo-specific strategy first, fallback to global
    const comboStrategies = settings.comboStrategies || {};
    const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
    const comboStrategy = comboSpecificStrategy || settings.comboStrategy || "fallback";
    const augmentedModels = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, settings), comboModels);
    const adapterAdded = augmentedModels.filter((m) => !comboModels.includes(m));

    if (comboStrategy === "fusion") {
      log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
      return handleFusionChat({
        body,
        models: comboModels,
        handleSingleModel: (b, m, isPanel) => {
          let cleanRawReq = clientRawRequest;
          if (isPanel && clientRawRequest) {
            const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
            cleanRawReq = { ...clientRawRequest, body: cleanBody };
          }
          return handleSingleModelChat(b, m, cleanRawReq, request, apiKey);
        },
        log,
        comboName: modelStr,
        judgeModel: comboStrategies[modelStr]?.judgeModel,
        tuning: comboStrategies[modelStr]?.fusionTuning,
      });
    }

    const comboStickyLimit = settings.comboStickyRoundRobinLimit;
    const comboCfg = comboStrategies[modelStr] || {};
    log.info("CHAT", `Combo "${modelStr}" with ${augmentedModels.length} models (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
    return withAntigravityEarlyThinkingFrame(
      body,
      handleComboChat({
        body,
        models: augmentedModels,
        handleSingleModel: withCapacityAdapterStripping(
          (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey),
          adapterAdded
        ),
        log,
        comboName: modelStr,
        comboStrategy,
        comboStickyLimit,
        sessionId,
        smartPolicy: comboCfg.smartPolicy || "smart",
        sessionSticky: comboCfg.sessionSticky !== false,
        confidenceThreshold: typeof comboCfg.confidenceThreshold === "number" ? comboCfg.confidenceThreshold : 0.8,
        resolveSmartChoice: comboStrategy === "smart"
          ? (b, m) => resolveSmartChoice({
              body: b,
              models: m,
              routerModel: comboCfg.routerModel,
              log,
            })
          : null,
      })
    );
  }

  // Single model request — may still switch to a capacity-adapter model if the
  // target lacks a capability the request needs (e.g. no vision, request has an image).
  const soloAugmented = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter([modelStr], requiredCapabilities, settings), [modelStr]);
  if (soloAugmented.length > 1) {
    const adapterAdded = soloAugmented.filter((m) => m !== modelStr);
    log.info("CHAT", `Capacity adapter for [${[...requiredCapabilities].join(",")}] on "${modelStr}" → trying ${soloAugmented.join(", ")}`);
    return withAntigravityEarlyThinkingFrame(
      body,
      handleComboChat({
        body,
        models: soloAugmented,
        handleSingleModel: withCapacityAdapterStripping(
          (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey),
          adapterAdded
        ),
        log,
        comboName: modelStr,
        comboStrategy: getActiveAdapterStrategy(requiredCapabilities, settings)
      })
    );
  }

  return withAntigravityEarlyThinkingFrame(
    body,
    handleSingleModelChat(body, modelStr, clientRawRequest, request, apiKey, contextMarker ? `${modelStr.slice(modelStr.indexOf("/") + 1)}[${contextMarker}]` : null)
  );
}

/**
 * Handle single model chat request
 */
async function handleSingleModelChat(body, modelStr, clientRawRequest = null, request = null, apiKey = null, requestedModel = null) {
  const modelInfo = await getModelInfo(modelStr);

  // If provider is null, this might be a combo name - check and handle
  if (!modelInfo.provider) {
    const comboModels = await getComboModels(modelStr);
    if (comboModels) {
      const chatSettings = await getSettings();
      // Check for combo-specific strategy first, fallback to global
      const comboStrategies = chatSettings.comboStrategies || {};
      const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
      const comboStrategy = comboSpecificStrategy || chatSettings.comboStrategy || "fallback";
      const requiredCapabilities = detectRequiredCapabilities(body);
      // Nested combo (a combo member that is itself a combo): the access decision
      // was made on the outer target; only drop adapter models the key may not call.
      const keyAccess = await getKeyAccessContext(request);
      const augmentedModels = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, chatSettings), comboModels);
      const adapterAdded = augmentedModels.filter((m) => !comboModels.includes(m));

      if (comboStrategy === "fusion") {
        log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
        return handleFusionChat({
          body,
          models: comboModels,
          handleSingleModel: (b, m, isPanel) => {
            let cleanRawReq = clientRawRequest;
            if (isPanel && clientRawRequest) {
              const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
              cleanRawReq = { ...clientRawRequest, body: cleanBody };
            }
            return handleSingleModelChat(b, m, cleanRawReq, request, apiKey);
          },
          log,
          comboName: modelStr,
          judgeModel: comboStrategies[modelStr]?.judgeModel,
          tuning: comboStrategies[modelStr]?.fusionTuning,
        });
      }

      const comboStickyLimit = chatSettings.comboStickyRoundRobinLimit;
      const comboCfg = comboStrategies[modelStr] || {};
      const nestedSession = resolveSessionIdentity({ headers: clientRawRequest?.headers, body });
      const nestedSessionId = nestedSession?.sessionId || null;
      log.info("CHAT", `Combo "${modelStr}" with ${augmentedModels.length} models (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
      return handleComboChat({
        body,
        models: augmentedModels,
        handleSingleModel: withCapacityAdapterStripping(
          (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey),
          adapterAdded
        ),
        log,
        comboName: modelStr,
        comboStrategy,
        comboStickyLimit,
        sessionId: nestedSessionId,
        smartPolicy: comboCfg.smartPolicy || "smart",
        sessionSticky: comboCfg.sessionSticky !== false,
        confidenceThreshold: typeof comboCfg.confidenceThreshold === "number" ? comboCfg.confidenceThreshold : 0.8,
        resolveSmartChoice: comboStrategy === "smart"
          ? (b, m) => resolveSmartChoice({
              body: b,
              models: m,
              routerModel: comboCfg.routerModel,
              log,
            })
          : null,
      });
    }
    log.warn("CHAT", "Invalid model format", { model: modelStr });
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid model format");
  }

  const { provider, model } = modelInfo;

  // Routing shown in the unified "▶" line (client model → provider/model)

  // Extract userAgent from request
  const userAgent = request?.headers?.get("user-agent") || "";
  const sessionId = resolveSessionIdentity({ headers: clientRawRequest?.headers, body })?.sessionId || null;

  // Try with available accounts (fallback on errors)
  const excludeConnectionIds = new Set();
  let consecutiveModelUnsupportedCount = 0;
  let consecutiveOverloadCount = 0;
  let overloadStartedAt = null;
  let overloadRetryCount = 0;
  let lastTransientOverload = false;
  let lastError = null;
  let lastStatus = null;
  let lastHeaders = null;

  while (true) {
    const credentials = await getProviderCredentials(provider, excludeConnectionIds, model, {
      requestedModel: requestedModel || model,
      sessionId,
    });

    // All accounts unavailable
    if (!credentials || credentials.allRateLimited) {
      if (
        provider === "aistudio2api" &&
        lastTransientOverload &&
        overloadStartedAt !== null &&
        overloadRetryCount < AISTUDIO_OVERLOAD_MAX_ROUNDS &&
        !request?.signal?.aborted
      ) {
        const remainingMs = AISTUDIO_OVERLOAD_MAX_BUDGET_MS - (Date.now() - overloadStartedAt);
        if (remainingMs > 300) {
          const waitMs = Math.max(
            credentials?.allRateLimited ? 2600 : 0,
            computeOverloadBackoffMs(overloadRetryCount, remainingMs)
          );
          const boundedWaitMs = Math.min(waitMs, remainingMs);
          overloadRetryCount += 1;
          log.warn(
            "FALLBACK",
            `⏳ [${provider}/${model}] transient 503 overload — backoff ${Math.round(boundedWaitMs)}ms before retry ${overloadRetryCount}/${AISTUDIO_OVERLOAD_MAX_ROUNDS}`
          );
          const canContinue = await sleepAbortable(boundedWaitMs, request?.signal);
          if (canContinue) {
            excludeConnectionIds.clear();
            continue;
          }
          return errorResponse(lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE, lastError || "Request aborted during overload backoff", lastHeaders);
        }
      }
      if (credentials?.allRateLimited) {
        const errorMsg = lastError || credentials.lastError || "Unavailable";
        // P1 (#5491 + #5806): preserve HTTP 429 and earliest Retry-After when all accounts are rate-limited
        const status = lastTransientOverload ? (lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE) : HTTP_STATUS.RATE_LIMITED;
        log.warn("CHAT", `[${provider}/${model}] ${errorMsg} (${credentials.retryAfterHuman})`);
        return unavailableResponse(status, `[${provider}/${model}] ${errorMsg}`, credentials.retryAfter, credentials.retryAfterHuman, lastHeaders);
      }
      if (excludeConnectionIds.size === 0) {
        log.warn("AUTH", `No active credentials for provider: ${provider}`);
        return errorResponse(HTTP_STATUS.NOT_FOUND, `No active credentials for provider: ${provider}`);
      }
      log.warn("CHAT", "No more accounts available", { provider });
      return errorResponse(lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE, lastError || "All accounts unavailable", lastHeaders);
    }

    // Account selection shown in the unified "▶" line (acc:...)
    const refreshedCredentials = await checkAndRefreshToken(provider, credentials);

    // Ensure real project ID is available for providers that need it (P0 fix: cold miss)
    if ((provider === "antigravity" || provider === "gemini-cli") && !refreshedCredentials.projectId) {
      const pid = await getProjectIdForConnection(credentials.connectionId, refreshedCredentials.accessToken, provider);
      if (pid) {
        refreshedCredentials.projectId = pid;
        // Persist to DB in background so subsequent requests have it immediately
        updateProviderCredentials(credentials.connectionId, { projectId: pid }).catch(() => { });
      }
    }

    // Use shared chatCore
    const chatSettings = await getSettings();
    if (provider === "antigravity" && chatSettings.antigravityTlsImpersonation === true) {
      refreshedCredentials.providerSpecificData = {
        ...(refreshedCredentials.providerSpecificData || {}),
        antigravityTlsImpersonation: true,
      };
    }
    const attemptStart = Date.now();
    const providerThinking = (chatSettings.providerThinking || {})[provider] || null;
    const result = await handleChatCore({
      body: { ...body, model: `${provider}/${model}` },
      modelInfo: { provider, model },
      credentials: refreshedCredentials,
      requestSignal: request?.signal || null,
      log,
      clientRawRequest,
      connectionId: credentials.connectionId,
      userAgent,
      apiKey,
      ccFilterNaming: !!chatSettings.ccFilterNaming,
      rtkEnabled: !!chatSettings.rtkEnabled,
      jsonPruneEnabled: chatSettings.jsonPruneEnabled !== false,
      toolSchemaCompactEnabled: chatSettings.toolSchemaCompactEnabled !== false,
      compactEnabled: chatSettings.compactEnabled !== false,
      toonEnabled: chatSettings.toonEnabled !== false,
      toolDedupEnabled: chatSettings.toolDedupEnabled !== false,
      toolDedupMode: chatSettings.toolDedupMode || "cache-safe",
      headroomEnabled: !!chatSettings.headroomEnabled,
      headroomSmartGate: chatSettings.headroomSmartGate !== false,
      headroomUrl: chatSettings.headroomUrl || DEFAULT_HEADROOM_URL,
      headroomCompressUserMessages: !!chatSettings.headroomCompressUserMessages,
      headroomTimeoutMs: chatSettings.headroomTimeoutMs,
      shortCallSkipEnabled: chatSettings.shortCallSkipEnabled !== false,
      shortCallMinChars: chatSettings.shortCallMinChars ?? 1500,
      cavemanEnabled: !!chatSettings.cavemanEnabled,
      cavemanLevel: chatSettings.cavemanLevel || "full",
      ponytailEnabled: !!chatSettings.ponytailEnabled,
      ponytailLevel: chatSettings.ponytailLevel || "full",
      customPromptEnabled: !!chatSettings.customPromptEnabled,
      customPrompt: chatSettings.customPrompt || "",
      pxpipeEnabled: !!chatSettings.pxpipeEnabled,
      pxpipeMinChars: chatSettings.pxpipeMinChars,
      pxpipeTimeoutMs: chatSettings.pxpipeTimeoutMs,
      // Lazily warms the in-process module on first use; null when not installed (fail-open)
      pxpipeTransform: chatSettings.pxpipeEnabled ? await getPxpipeTransform() : null,
      onPxpipeEvent: appendPxpipeEvent,
      onTokenSaverEvent: appendTokenSaverEvent,
      onTokenSaverUsage: updateTokenSaverEventUsage,
      providerThinking,
      // Anthropic prompt-cache TTL for conversation breakpoints ("5m" | "1h")
      claudeCacheTtl: chatSettings.claudeCacheTtl || "1h",
      // Per-provider user overrides (custom headers / connect timeout) from settings
      providerOverrides: (chatSettings.providerOverrides || {})[provider] || null,
      // Detect source format by endpoint + body
      sourceFormatOverride: request?.url ? detectFormatByEndpoint(new URL(request.url).pathname, body) : null,
      onCredentialsRefreshed: async (newCreds) => {
        await updateProviderCredentials(credentials.connectionId, {
          ...newCreds,
          existingProviderSpecificData: credentials.providerSpecificData,
          testStatus: "active"
        });
      },
      onRequestSuccess: async () => {
        recordAccountLatency(credentials.connectionId, Date.now() - attemptStart);
        await clearAccountError(credentials.connectionId, credentials, model);
        // "Consecutive" strikes: a success clears the breaker for this pair.
        clearAntigravityStrikes(credentials.connectionId, model);
      }
    });

    if (result.success) return result.response;

    // Client already disconnected/aborted — never lock a healthy account or cascade to next account
    if (request?.signal?.aborted || result.status === 499) {
      return result.response;
    }

    if (result.status === 429 || result.status === 409 || result.status === 401 || result.status === 403) {
      if (sessionId) unpinConnection(sessionId);
      unpinConnectionById(credentials.connectionId);
    }

    // Antigravity 409/429: refresh live quota to get exact resetAt before locking
    let quotaResetMs = null;
    let resetsAtMs = result.resetsAtMs;
    // Detail-free 429/409 (no ErrorInfo.metadata / RetryInfo) means request-shape
    // bucketing, not exhausted quota. Never let it burn an account cooldown.
    const noQuotaMetadata = result.noQuotaMetadata === true;
    if (provider === "antigravity" && (result.status === 409 || result.status === 429) && !noQuotaMetadata) {
      quotaResetMs = await handleAntigravityQuotaError(
        credentials.connectionId, result.status, model,
        refreshedCredentials.accessToken, credentials.providerSpecificData
      );
      if (quotaResetMs) resetsAtMs = quotaResetMs;
    } else if (
      provider === "antigravity" &&
      isModelUnsupportedError(result.status, result.error) &&
      refreshedCredentials?.accessToken &&
      !getAntigravityAvailableModelsCache().has(credentials.connectionId)
    ) {
      // Cold-start capability learning: populate availableModels/quotas in background
      // without delaying fallback to the next eligible account.
      refreshAntigravityQuota(
        credentials.connectionId,
        refreshedCredentials.accessToken,
        credentials.providerSpecificData
      ).catch(() => {});
    }

    // Exhausted Antigravity model is blocked only in RAM cache until upstream resetAt.
    // Do not persist a modelLock_* for this path.
    const markResult = provider === "antigravity" && quotaResetMs
      ? { shouldFallback: true, modelUnsupported: false }
      : await markAccountUnavailable(credentials.connectionId, result.status, result.error, provider, model, resetsAtMs, { noQuotaMetadata });

    let shouldFallback = markResult.shouldFallback;
    if (markResult.modelUnsupported) {
      consecutiveModelUnsupportedCount += 1;
      if (consecutiveModelUnsupportedCount >= MAX_MODEL_UNSUPPORTED_FALLBACKS) {
        shouldFallback = false;
        log.warn("FALLBACK", `⛔ ${provider}/${model} unsupported/404 on ${consecutiveModelUnsupportedCount} accounts — stopping cascade`);
      }
    } else {
      consecutiveModelUnsupportedCount = 0;
    }

    const transientAIStudioOverload = isTransientAIStudioOverload(provider, result.status, markResult);
    if (shouldFallback && transientAIStudioOverload) {
      lastTransientOverload = true;
      if (overloadStartedAt === null) {
        overloadStartedAt = Date.now();
      }
      const remainingMs = AISTUDIO_OVERLOAD_MAX_BUDGET_MS - (Date.now() - overloadStartedAt);
      if (overloadRetryCount >= AISTUDIO_OVERLOAD_MAX_ROUNDS || remainingMs <= 300) {
        shouldFallback = false;
        log.warn(
          "FALLBACK",
          `⛔ ${provider}/${model} still overloaded (${result.status}) after ${overloadRetryCount} retries (${Math.round((Date.now() - overloadStartedAt) / 1000)}s) — stopping`
        );
      } else {
        const delayMs = computeOverloadBackoffMs(overloadRetryCount, remainingMs);
        overloadRetryCount += 1;
        log.warn(
          "FALLBACK",
          `⏳ ${provider}/${model} overloaded (${result.status}) — waiting ${Math.round(delayMs)}ms before retry ${overloadRetryCount}/${AISTUDIO_OVERLOAD_MAX_ROUNDS}`
        );
        const canContinue = await sleepAbortable(delayMs, request?.signal);
        if (!canContinue) {
          return result.response;
        }
      }
    } else if (shouldFallback && (Number(result.status) === 503 || Number(result.status) === 529)) {
      lastTransientOverload = false;
      consecutiveOverloadCount += 1;
      if (consecutiveOverloadCount >= MAX_CONSECUTIVE_OVERLOAD_FALLBACKS) {
        shouldFallback = false;
        log.warn("FALLBACK", `⛔ ${provider}/${model} overloaded (${result.status}) on ${consecutiveOverloadCount} accounts — stopping cascade`);
      }
    } else {
      lastTransientOverload = false;
      consecutiveOverloadCount = 0;
    }

    // Persist the failure with its quota metadata. Without this a 429 leaves no
    // trace (usageHistory only records successes) and triage has to guess
    // between real exhaustion and request-shape bucketing.
    if (result.status >= 400) {
      const qm = result.quotaMeta || {};
      recordErrorEvent({
        provider,
        model,
        connectionId: credentials.connectionId,
        accountRef: accountRefOf(credentials.connectionName || credentials.connectionId),
        status: result.status,
        upstreamStatus: result.upstreamStatus || null,
        reason: qm.reason || (noQuotaMetadata ? "DETAIL_FREE" : null),
        quotaResetDelay: qm.quotaResetDelay || null,
        quotaResetTimeStamp: qm.quotaResetTimeStamp || null,
        retryDelay: qm.quotaResetTimeStamp ? null : (qm.quotaResetDelay || null),
        hasMetadata: !noQuotaMetadata && Boolean(resetsAtMs),
        classifiedAs: quotaResetMs
          ? "metadataCooldown"
          : noQuotaMetadata
            ? "detailFreeQuota"
            : markResult.modelUnsupported
              ? "modelUnsupported"
              : shouldFallback
                ? "accountCooldown"
                : "requestScoped",
        cooldownMs: quotaResetMs ? Math.max(0, quotaResetMs - Date.now()) : (markResult.cooldownMs || 0),
        message: typeof result.error === "string" ? result.error : String(result.error ?? ""),
      });
    }

    if (shouldFallback) {
      if (sessionId) unpinConnection(sessionId);
      unpinConnectionById(credentials.connectionId);
      log.warn("FALLBACK", `⇄ ACC:${credentials.connectionName} UNAVAILABLE (${result.status}) → NEXT ACCOUNT`);
      excludeConnectionIds.add(credentials.connectionId);
      lastError = result.error;
      lastStatus = result.status;
      lastHeaders = upstreamResponseHeaders(result.response?.headers);
      continue;
    }

    return result.response;
  }
}
