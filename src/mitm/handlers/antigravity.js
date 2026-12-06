const { err, createResponseDumper } = require("../logger");
const { IS_DEV } = require("../config");
const { getCustomModelTarget } = require("../dbReader");
const { fetchRouterWithFailSafe, tryFailSafePassthrough, tryHttpFailSafePassthrough, pipeSSE } = require("./base");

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
    const tl = body.request?.generationConfig?.thinkingConfig?.thinkingLevel;
    if (tl && !isExternalProvider) {
      const lower = String(tl).toLowerCase().trim();
      const modelLower = String(body.model || mappedModel || "").toLowerCase();
      const isNeon = modelLower.includes("neon");
      const isXhigh = lower === "xhigh" || lower === "max" || lower === "100" || tl === 100;
      if (lower === "minimal" || lower === "1" || tl === 1) {
        body.request.generationConfig.thinkingConfig.thinkingLevel = "LOW";
      } else if (isXhigh && !isNeon) {
        body.request.generationConfig.thinkingConfig.thinkingLevel = "HIGH";
      }
    }

    const routerRes = await fetchRouterWithFailSafe(body, "/v1/chat/completions", req.headers, res);
    if (!isExternalProvider && await tryHttpFailSafePassthrough("antigravity", routerRes, req, res, bodyBuffer, passthrough, {
      model: originalModel,
      mappedModel,
    })) {
      if (dumper) dumper.end();
      return;
    }
    await pipeSSE(routerRes, res, dumper);
  } catch (error) {
    if (!isExternalProvider && await tryFailSafePassthrough("antigravity", error, req, res, bodyBuffer, passthrough, {
      model: originalModel,
      mappedModel,
    })) {
      if (dumper) dumper.end();
      return;
    }
    if ((error.name === "AbortError" && !error.__mitmRouterDown) || res.destroyed) {
      if (dumper) dumper.end();
      return;
    }
    err(`[antigravity] ${error.message}`);
    if (dumper) { dumper.writeChunk(`\n[ERROR] ${error.message}\n`); dumper.end(); }
    if (!res.destroyed && !res.writableEnded) {
      if (isStream) {
        if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.end(`data: ${JSON.stringify({ error: { message: error.message } })}\r\n\r\n`);
      } else {
        if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: error.message, type: "mitm_error" } }));
      }
    }
  }
}

module.exports = { intercept };
