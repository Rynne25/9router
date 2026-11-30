const { err } = require("../logger");
const { fetchRouterWithFailSafe, tryFailSafePassthrough, tryHttpFailSafePassthrough, pipeSSE } = require("./base");

// Map Copilot endpoint → 9Router path
const URL_MAP = {
  "/chat/completions": "/v1/chat/completions",
  "/v1/messages":      "/v1/messages",
  "/responses":        "/v1/responses",
};

function resolveRouterPath(reqUrl) {
  for (const [pattern, routerPath] of Object.entries(URL_MAP)) {
    if (reqUrl.includes(pattern)) return routerPath;
  }
  return "/v1/chat/completions";
}

/**
 * Intercept Copilot request — replace model and forward to matching 9Router endpoint
 */
async function intercept(req, res, bodyBuffer, mappedModel, passthrough) {
  let originalModel = null;
  try {
    const body = JSON.parse(bodyBuffer.toString());
    originalModel = body.model || null;
    body.model = mappedModel;
    const routerPath = resolveRouterPath(req.url);
    const routerRes = await fetchRouterWithFailSafe(body, routerPath, req.headers, res);
    if (await tryHttpFailSafePassthrough("copilot", routerRes, req, res, bodyBuffer, passthrough, {
      model: originalModel,
      mappedModel,
    })) {
      return;
    }
    await pipeSSE(routerRes, res);
  } catch (error) {
    if (await tryFailSafePassthrough("copilot", error, req, res, bodyBuffer, passthrough, {
      model: originalModel,
      mappedModel,
    })) {
      return;
    }
    if ((error.name === "AbortError" && !error.__mitmRouterDown) || res.destroyed) {
      return;
    }
    err(`[copilot] ${error.message}`);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    if (!res.writableEnded) res.end(JSON.stringify({ error: { message: error.message, type: "mitm_error" } }));
  }
}

module.exports = { intercept };
