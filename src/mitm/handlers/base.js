const { log } = require("../logger");
const {
  isAutoFailSafeEnabled,
  isFallbackOn429Enabled,
  getDynamicRouterApiKey,
  getDynamicRouterBaseUrl,
  appendBridgeEvent,
} = require("../dbReader");
const { isRouterTransportError } = require("../routerMonitor");

const DEFAULT_LOCAL_ROUTER = "http://127.0.0.1:20128";
const ROUTER_BASE = String(process.env.MITM_ROUTER_BASE || DEFAULT_LOCAL_ROUTER)
  .trim()
  .replace(/\/+$/, "") || DEFAULT_LOCAL_ROUTER;
const API_KEY = process.env.ROUTER_API_KEY;

let activeRouterMonitor = null;
let routerBaseOverride = null;

function setRouterMonitor(monitor) {
  activeRouterMonitor = monitor || null;
}

function getRouterMonitor() {
  return activeRouterMonitor;
}

function setRouterBaseOverride(nextBaseUrl) {
  if (!nextBaseUrl || typeof nextBaseUrl !== "string") {
    routerBaseOverride = null;
    return null;
  }
  const normalized = nextBaseUrl.trim().replace(/\/+$/, "");
  routerBaseOverride = normalized || null;
  return routerBaseOverride;
}

function getEffectiveRouterBaseUrl() {
  return routerBaseOverride || getDynamicRouterBaseUrl() || ROUTER_BASE;
}

// Headers that must not be forwarded to 9Router
const STRIP_HEADERS = new Set([
  "host", "content-length", "content-encoding", "connection", "keep-alive",
  "transfer-encoding", "upgrade", "proxy-connection", "te", "content-type", "authorization"
]);

const HTTP1_HOP_BY_HOP_HEADERS = new Set([
  "connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection"
]);

function buildClientResponseHeaders(baseHeaders, res) {
  if (!res?.stream) return baseHeaders;
  const out = {};
  for (const [k, v] of Object.entries(baseHeaders)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Send body to 9Router at the given path and return the fetch Response object.
 * Optionally forwards client headers (stripped of hop-by-hop / overridden keys).
 */
async function fetchRouter(openaiBody, path = "/v1/chat/completions", clientHeaders = {}, signal = undefined) {
  const forwarded = {};
  for (const [k, v] of Object.entries(clientHeaders || {})) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || STRIP_HEADERS.has(lk)) continue;
    forwarded[k] = v;
  }

  const baseUrl = getEffectiveRouterBaseUrl();
  const apiKey = getDynamicRouterApiKey() || API_KEY;

  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      ...forwarded,
      "Content-Type": "application/json",
      ...(apiKey && { "Authorization": `Bearer ${apiKey}` })
    },
    body: JSON.stringify(openaiBody),
    ...(signal ? { signal } : {})
  });

  // Forward response as-is (status + body). pipeSSE will propagate status.
  return response;
}

function sleepHold(ms, signal) {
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
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchRouterWithFailSafe(
  openaiBody,
  path = "/v1/chat/completions",
  clientHeaders = {},
  res = null,
  options = {}
) {
  const {
    holdOnDisconnect = false,
    holdMaxMs = 60000,
    holdPollMs = 500,
  } = options || {};

  const controller = new AbortController();
  let clientAborted = false;
  let routerDownReason = null;

  const onClose = () => {
    if (!res || !res.writableEnded) {
      clientAborted = true;
      controller.abort();
    }
  };

  if (res && typeof res.once === "function") {
    res.once("close", onClose);
  }

  const unregister = activeRouterMonitor
    ? activeRouterMonitor.registerInFlight({
        controller,
        canFallback: () =>
          !holdOnDisconnect &&
          !clientAborted &&
          (!res || (!res.headersSent && !res.destroyed && !res.writableEnded)),
        markRouterDown: (reason) => {
          routerDownReason = reason;
        },
      })
    : () => {};

  const startedAt = Date.now();
  let loggedHold = false;

  try {
    while (true) {
      try {
        return await fetchRouter(openaiBody, path, clientHeaders, controller.signal);
      } catch (error) {
        if (routerDownReason) {
          const e = new Error(`9Router unavailable (${routerDownReason})`);
          e.__mitmRouterDown = true;
          throw e;
        }
        const elapsed = Date.now() - startedAt;
        if (
          holdOnDisconnect &&
          !clientAborted &&
          !controller.signal.aborted &&
          isRouterTransportError(error) &&
          elapsed < holdMaxMs
        ) {
          if (!loggedHold) {
            loggedHold = true;
            log(`⏳ [MITM Hold] 9Router restarting/unreachable (${error.message}) — holding request up to ${Math.round(holdMaxMs / 1000)}s...`);
          }
          const waitMs = Math.min(holdPollMs, holdMaxMs - elapsed);
          const ok = await sleepHold(waitMs, controller.signal);
          if (!ok || clientAborted) {
            throw error;
          }
          continue;
        }
        throw error;
      }
    }
  } finally {
    unregister();
    if (res && typeof res.removeListener === "function") {
      res.removeListener("close", onClose);
    }
  }
}

const HTTP_FAILSAFE_STATUSES = new Set([401, 403, 404, 408, 500, 502, 503, 504, 529]);
const HTTP_400_FAILSAFE_RE = /model.*not found|combo|no active|provider.*not found|unsupported model|invalid api key/i;

function shouldTriggerHttpFailSafe(status, bodyText = "", fallbackOn429 = false) {
  if (HTTP_FAILSAFE_STATUSES.has(status)) return true;
  if (status === 400) return HTTP_400_FAILSAFE_RE.test(String(bodyText || ""));
  if (status === 429) return fallbackOn429 === true;
  return false;
}

async function tryFailSafePassthrough(toolName, error, req, res, bodyBuffer, passthrough, meta = {}) {
  if (
    !isAutoFailSafeEnabled() ||
    typeof passthrough !== "function" ||
    !res ||
    res.headersSent ||
    res.destroyed ||
    res.writableEnded ||
    !isRouterTransportError(error)
  ) {
    return false;
  }

  log(`⚡ [Fail-Safe] [${toolName}] 9Router unreachable (${error.message}) → direct passthrough`);
  appendBridgeEvent({
    type: "failsafe-transport",
    tool: toolName,
    status: null,
    model: meta?.model || null,
    mappedModel: meta?.mappedModel || null,
    reason: error?.message || error?.code || "transport-error",
  });
  const passthroughPromise = passthrough(req, res, bodyBuffer);
  if (activeRouterMonitor && typeof activeRouterMonitor.reportTransportFailure === "function") {
    activeRouterMonitor.reportTransportFailure(error.message || error.code || "transport-error");
  }
  await passthroughPromise;
  return true;
}

async function tryHttpFailSafePassthrough(toolName, routerRes, req, res, bodyBuffer, passthrough, meta = {}) {
  if (
    !isAutoFailSafeEnabled() ||
    typeof passthrough !== "function" ||
    !routerRes ||
    routerRes.ok ||
    !res ||
    res.headersSent ||
    res.destroyed ||
    res.writableEnded
  ) {
    return false;
  }

  let errText = "";
  try {
    if (typeof routerRes.clone === "function") {
      errText = await routerRes.clone().text().catch(() => "");
    } else if (typeof routerRes.text === "function") {
      errText = await routerRes.text().catch(() => "");
      routerRes.__cachedErrorText = errText;
    }
  } catch {
    errText = "";
  }

  if (!shouldTriggerHttpFailSafe(routerRes.status, errText, isFallbackOn429Enabled())) {
    return false;
  }

  try {
    await routerRes.body?.cancel?.();
  } catch { /* ignore */ }

  log(`⚡ [Fail-Safe] [${toolName}] 9Router HTTP ${routerRes.status} → direct passthrough`);
  appendBridgeEvent({
    type: "failsafe-http",
    tool: toolName,
    status: routerRes.status,
    model: meta?.model || null,
    mappedModel: meta?.mappedModel || null,
    reason: errText ? errText.slice(0, 200) : `HTTP ${routerRes.status}`,
  });

  await passthrough(req, res, bodyBuffer);
  return true;
}

/**
 * Pipe SSE stream from router directly to client response.
 * Optional dumper tees the stream into a debug file.
 */
async function pipeSSE(routerRes, res, dumper) {
  const ct = routerRes.headers.get("content-type") || "application/json";
  const status = routerRes.status || 200;
  const rawHeaders = { "Content-Type": ct, "Cache-Control": "no-cache", "Connection": "keep-alive" };
  if (ct.includes("text/event-stream")) rawHeaders["X-Accel-Buffering"] = "no";
  const headersAlreadySent = Boolean(res.headersSent);
  if (!headersAlreadySent) {
    const resHeaders = buildClientResponseHeaders(rawHeaders, res);
    res.writeHead(status, resHeaders);
  }
  if (dumper) dumper.writeHeader(routerRes.status, Object.fromEntries(routerRes.headers));

  // Disable Nagle's algorithm to immediately flush tokens to IDE
  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (
    routerRes.__cachedErrorText !== undefined ||
    !routerRes.body ||
    (headersAlreadySent && (!routerRes.ok || !ct.includes("text/event-stream")))
  ) {
    const text = routerRes.__cachedErrorText !== undefined
      ? routerRes.__cachedErrorText
      : await routerRes.text().catch(() => "");
    if (dumper) { dumper.writeChunk(text); dumper.end(); }
    if (headersAlreadySent && !ct.includes("text/event-stream")) {
      let errMsg = text;
      try {
        const parsed = JSON.parse(text);
        errMsg = parsed?.error?.message || parsed?.message || text;
      } catch {}
      const code = status >= 400 ? status : 500;
      const cleanMsg = String(errMsg || "Upstream error");
      const fallbackCandidate = JSON.stringify({
        response: {
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: `[9Router Error ${code}]: ${cleanMsg}` }],
              },
              finishReason: "STOP",
              index: 0,
            },
          ],
        },
      });
      const ssePayload = JSON.stringify({
        error: {
          code,
          message: cleanMsg,
          status: "INTERNAL",
        },
      });
      res.end(`data: ${fallbackCandidate}\r\n\r\ndata: ${ssePayload}\r\n\r\n`);
      return;
    }
    res.end(text);
    return;
  }

  const reader = routerRes.body.getReader();
  const onClose = () => { try { reader.cancel().catch(() => {}); } catch {} };
  if (typeof res.once === "function") res.once("close", onClose);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) { if (dumper) dumper.end(); if (!res.destroyed && !res.writableEnded) res.end(); break; }
      if (res.destroyed || res.writableEnded) break;
      if (dumper) dumper.writeChunk(value);
      // Zero-copy: write raw Uint8Array directly, avoiding TextDecoder string conversion & re-encoding
      res.write(value);
    }
  } catch (err) {
    if (dumper) { dumper.writeChunk(`\n[STREAM_END] ${err.message}\n`); dumper.end(); }
    if (!res.destroyed && !res.writableEnded) res.end();
  } finally {
    if (typeof res.removeListener === "function") res.removeListener("close", onClose);
  }
}

/**
 * Pipe SSE stream from router, transforming each chunk through a user function.
 * Reads SSE data: lines, parses JSON, calls transformFn(parsed, state),
 * and writes returned SSE strings to the client response.
 *
 * @param {Response} routerRes - Fetch Response from 9Router
 * @param {http.ServerResponse} res - Client response
 * @param {Function} transformFn - (parsedChunk, state) => string|string[]|null
 * @param {object} state - Mutable state object shared across chunks and flush
 */
async function pipeTransformedSSE(routerRes, res, transformFn, state) {
  const ct = routerRes.headers.get("content-type") || "application/json";
  const rawHeaders = { "Content-Type": ct, "Cache-Control": "no-cache", "Connection": "keep-alive" };
  if (ct.includes("text/event-stream")) rawHeaders["X-Accel-Buffering"] = "no";
  const resHeaders = buildClientResponseHeaders(rawHeaders, res);
  res.writeHead(200, resHeaders);

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (routerRes.__cachedErrorText !== undefined || !routerRes.body) {
    const text = routerRes.__cachedErrorText !== undefined
      ? routerRes.__cachedErrorText
      : await routerRes.text().catch(() => "");
    res.end(text);
    return;
  }

  const reader = routerRes.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith("data:")) continue;

      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;

      if (process.env.DEBUG_MITM) {
        log(`[SSE in] ${data.slice(0, 200)}`);
      }

      try {
        const parsed = JSON.parse(data);
        const result = transformFn(parsed, state);
        if (result != null) {
          const outputs = Array.isArray(result) ? result : [result];
          for (const output of outputs) {
            if (process.env.DEBUG_MITM) {
              const len = output.length || output.byteLength || 0;
              log(`[write binary frame] (${len}B) first 20B: ${Array.from(output.slice(0, 20)).join(',')}`);
            }
            res.write(Buffer.from(output));
          }
        }
      } catch {
        // Skip unparseable lines
      }
    }
  }

  // Flush: pass null to signal stream end
  try {
    const flushed = transformFn(null, state);
    if (flushed != null) {
      const outputs = Array.isArray(flushed) ? flushed : [flushed];
      for (const output of outputs) {
        res.write(output);
      }
    }
  } catch { /* ignore flush errors */ }

  res.end();
}

/**
 * Pipe SSE stream from router, transforming each chunk through a user function,
 * and writing binary EventStream frames to the client.
 *
 * Reads SSE data: lines, parses JSON, calls transformFn(parsed, state),
 * and writes returned Uint8Array frames to the client response.
 *
 * @param {Response} routerRes - Fetch Response from 9Router
 * @param {http.ServerResponse} res - Client response
 * @param {Function} transformFn - (parsedChunk, state) => Uint8Array|Uint8Array[]|null
 * @param {object} state - Mutable state object shared across chunks and flush
 */
async function pipeTransformedEventStream(routerRes, res, transformFn, state) {
  const rawHeaders = {
    "Content-Type": "application/vnd.amazon.eventstream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  };
  const resHeaders = buildClientResponseHeaders(rawHeaders, res);
  res.writeHead(200, resHeaders);

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (routerRes.__cachedErrorText !== undefined || !routerRes.body) {
    const text = routerRes.__cachedErrorText !== undefined
      ? routerRes.__cachedErrorText
      : await routerRes.text().catch(() => "");
    res.end(text);
    return;
  }

  const reader = routerRes.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith("data:")) continue;

      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;

      if (process.env.DEBUG_MITM) {
        log(`[SSE in] ${data.slice(0, 200)}`);
      }

      try {
        const parsed = JSON.parse(data);
        const result = transformFn(parsed, state);
        if (result != null) {
          const outputs = Array.isArray(result) ? result : [result];
          for (const output of outputs) {
            if (process.env.DEBUG_MITM) {
              const len = output.length || output.byteLength || 0;
              log(`[write binary frame] (${len}B) first 20B: ${Array.from(output.slice(0, 20)).join(',')}`);
            }
            res.write(Buffer.from(output));
          }
        }
      } catch {
        // Skip unparseable lines
      }
    }
  }

  // Flush: pass null to signal stream end
  try {
    const flushed = transformFn(null, state);
    if (flushed != null) {
      const outputs = Array.isArray(flushed) ? flushed : [flushed];
      for (const output of outputs) {
        res.write(output);
      }
    }
  } catch { /* ignore flush errors */ }

  res.end();
}

module.exports = {
  buildClientResponseHeaders,
  fetchRouter,
  fetchRouterWithFailSafe,
  shouldTriggerHttpFailSafe,
  tryFailSafePassthrough,
  tryHttpFailSafePassthrough,
  setRouterMonitor,
  getRouterMonitor,
  setRouterBaseOverride,
  getEffectiveRouterBaseUrl,
  pipeSSE,
  pipeTransformedSSE,
  pipeTransformedEventStream,
};