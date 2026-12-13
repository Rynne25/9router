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

// Kept for backwards compatibility with any external imports; we intentionally
// do NOT emit a synthetic candidates[0] thought frame before upstream responds
// HTTP 200, because committing HTTP 200 + a zero-width thought part before
// upstream succeeds causes Antigravity IDE to misclassify subsequent 429/503
// errors as completed empty model turns ("..." stall / empty output error).
const EARLY_THINKING_FRAME_DELAY_MS = 2800;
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

    const routerRes = await fetchRouterWithFailSafe(body, "/v1/chat/completions", req.headers, res, {
      holdOnDisconnect: isExternalProvider,
      holdMaxMs: 60000,
    });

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
      if (!res.headersSent) {
        const resHeaders = buildClientResponseHeaders({ "Content-Type": "application/json" }, res);
        res.writeHead(502, resHeaders);
        res.end(JSON.stringify({
          error: {
            code: 502,
            message: error.message,
            status: "UNAVAILABLE",
          },
        }));
      } else if (isStream) {
        res.end(`data: ${JSON.stringify({ error: { code: 502, message: error.message, status: "UNAVAILABLE" } })}\r\n\r\n`);
      } else {
        res.end(JSON.stringify({ error: { message: error.message, type: "mitm_error" } }));
      }
    }
  }
}

module.exports = { intercept, INITIAL_ANTIGRAVITY_THOUGHT_SSE, EARLY_THINKING_FRAME_DELAY_MS };
