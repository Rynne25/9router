const { err, createResponseDumper } = require("../logger");
const { IS_DEV } = require("../config");
const { getCustomModelTarget } = require("../dbReader");
const {
  buildClientResponseHeaders,
  fetchRouterWithFailSafe,
  tryFailSafePassthrough,
  tryHttpFailSafePassthrough,
  pipeSSE,
} = require("./base");

// Instant zero-width thinking frame (0.15s threshold) so Antigravity IDE immediately
// transitions from "Working..." to the "Thinking..." indicator while upstream providers
// (especially AIStudio2API / Google AI Studio Playground) prefill 50k–120k token contexts.
const EARLY_THINKING_FRAME_DELAY_MS = 2800;
const EARLY_THINKING_KEEPALIVE_MS = 3000;
const INITIAL_ANTIGRAVITY_THOUGHT_SSE =
  'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"\\u200b"}]}}]}}\r\n\r\n';

/**
 * Intercept Antigravity request — forward Gemini body as-is to /v1/chat/completions.
 * Router auto-detects format via body.userAgent==="antigravity" + body.request.contents,
 * runs antigravity→openai→provider→openai→antigravity translators internally.
 */
async function intercept(req, res, bodyBuffer, mappedModel, passthrough) {
  const dumper = IS_DEV ? createResponseDumper(req, "intercept-antigravity") : null;
  const isStream = req.url.includes(":streamGenerateContent");
  let originalModel = null;
  const mappedStr = mappedModel ? String(mappedModel) : "";
  const slashIdx = mappedStr.indexOf("/");
  const providerPrefix = slashIdx > 0 ? mappedStr.slice(0, slashIdx).toLowerCase() : "";
  let isExternalProvider = Boolean(providerPrefix && providerPrefix !== "ag" && providerPrefix !== "antigravity");
  let earlyTimer = null;
  let keepAliveTimer = null;

  const clearEarlyTimers = () => {
    if (earlyTimer) {
      clearTimeout(earlyTimer);
      earlyTimer = null;
    }
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  try {
    const body = JSON.parse(bodyBuffer.toString());
    originalModel = body.model || null;
    if (originalModel && getCustomModelTarget("antigravity", originalModel)) {
      isExternalProvider = true;
    }
    body.model = mappedModel;
    if (!body.userAgent) body.userAgent = "antigravity";

    const tl = body.request?.generationConfig?.thinkingConfig?.thinkingLevel;
    if (tl && !isExternalProvider) {
      body.request.generationConfig.thinkingConfig.thinkingLevel = String(tl).toLowerCase();
    }

    const shouldEmitEarlyThinkingFrame =
      isStream &&
      (isExternalProvider ||
        Boolean(mappedModel) ||
        mappedStr.startsWith("aistudio2api/") ||
        mappedStr.startsWith("as2a/") ||
        mappedStr.startsWith("aistudio/") ||
        String(originalModel || "").startsWith("9r-"));

    if (shouldEmitEarlyThinkingFrame) {
      earlyTimer = setTimeout(() => {
        earlyTimer = null;
        if (res.headersSent || res.destroyed || res.writableEnded) return;
        const rawHeaders = {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        };
        const resHeaders = buildClientResponseHeaders(rawHeaders, res);
        res.writeHead(200, resHeaders);
        if (res.socket && typeof res.socket.setNoDelay === "function") {
          res.socket.setNoDelay(true);
        }
        if (dumper) dumper.writeChunk(INITIAL_ANTIGRAVITY_THOUGHT_SSE);
        res.write(INITIAL_ANTIGRAVITY_THOUGHT_SSE);

        keepAliveTimer = setInterval(() => {
          if (res.destroyed || res.writableEnded) {
            clearEarlyTimers();
            return;
          }
          res.write(": keep-alive\r\n\r\n");
        }, EARLY_THINKING_KEEPALIVE_MS);
      }, EARLY_THINKING_FRAME_DELAY_MS);
    }

    const routerRes = await fetchRouterWithFailSafe(body, "/v1/chat/completions", req.headers, res, {
      holdOnDisconnect: isExternalProvider,
      holdMaxMs: 60000,
    });
    clearEarlyTimers();

    if (
      !isExternalProvider &&
      await tryHttpFailSafePassthrough("antigravity", routerRes, req, res, bodyBuffer, passthrough, {
        model: originalModel,
        mappedModel,
      })
    ) {
      if (dumper) dumper.end();
      return;
    }
    await pipeSSE(routerRes, res, dumper);
  } catch (error) {
    clearEarlyTimers();
    if (
      !isExternalProvider &&
      await tryFailSafePassthrough("antigravity", error, req, res, bodyBuffer, passthrough, {
        model: originalModel,
        mappedModel,
      })
    ) {
      if (dumper) dumper.end();
      return;
    }
    if ((error.name === "AbortError" && !error.__mitmRouterDown) || res.destroyed) {
      if (dumper) dumper.end();
      return;
    }
    err(`[antigravity] ${error.message}`);
    if (dumper) {
      dumper.writeChunk(`\n[ERROR] ${error.message}\n`);
      dumper.end();
    }
    if (!res.destroyed && !res.writableEnded) {
      if (isStream) {
        if (!res.headersSent) {
          const resHeaders = buildClientResponseHeaders({ "Content-Type": "text/event-stream" }, res);
          res.writeHead(200, resHeaders);
        }
        res.end(`data: ${JSON.stringify({ error: { message: error.message } })}\r\n\r\n`);
      } else {
        if (!res.headersSent) {
          const resHeaders = buildClientResponseHeaders({ "Content-Type": "application/json" }, res);
          res.writeHead(500, resHeaders);
        }
        res.end(JSON.stringify({ error: { message: error.message, type: "mitm_error" } }));
      }
    }
  }
}

module.exports = { intercept, INITIAL_ANTIGRAVITY_THOUGHT_SSE, EARLY_THINKING_FRAME_DELAY_MS };
