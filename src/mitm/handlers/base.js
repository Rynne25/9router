const { log, err } = require("../logger");
const { isAutoFailSafeEnabled } = require("../dbReader");
const { isRouterTransportError } = require("../routerMonitor");

const DEFAULT_LOCAL_ROUTER = "http://127.0.0.1:20128";
const ROUTER_BASE = String(process.env.MITM_ROUTER_BASE || DEFAULT_LOCAL_ROUTER)
  .trim()
  .replace(/\/+$/, "") || DEFAULT_LOCAL_ROUTER;
const API_KEY = process.env.ROUTER_API_KEY;

let activeRouterMonitor = null;

function setRouterMonitor(monitor) {
  activeRouterMonitor = monitor || null;
}

function getRouterMonitor() {
  return activeRouterMonitor;
}

// Headers that must not be forwarded to 9Router
const STRIP_HEADERS = new Set([
  "host", "content-length", "connection", "transfer-encoding",
  "content-type", "authorization"
]);

/**
 * Send body to 9Router at the given path and return the fetch Response object.
 * Optionally forwards client headers (stripped of hop-by-hop / overridden keys).
 */
async function fetchRouter(openaiBody, path = "/v1/chat/completions", clientHeaders = {}, signal = undefined) {
  const forwarded = {};
  for (const [k, v] of Object.entries(clientHeaders)) {
    if (!STRIP_HEADERS.has(k.toLowerCase())) forwarded[k] = v;
  }

  const response = await fetch(`${ROUTER_BASE}${path}`, {
    method: "POST",
    headers: {
      ...forwarded,
      "Content-Type": "application/json",
      ...(API_KEY && { "Authorization": `Bearer ${API_KEY}` })
    },
    body: JSON.stringify(openaiBody),
    ...(signal ? { signal } : {})
  });

  // Forward response as-is (status + body). pipeSSE will propagate status.
  return response;
}

async function fetchRouterWithFailSafe(openaiBody, path = "/v1/chat/completions", clientHeaders = {}, res = null) {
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
          !clientAborted && (!res || (!res.headersSent && !res.destroyed && !res.writableEnded)),
        markRouterDown: (reason) => {
          routerDownReason = reason;
        },
      })
    : () => {};

  try {
    return await fetchRouter(openaiBody, path, clientHeaders, controller.signal);
  } catch (error) {
    if (routerDownReason) {
      const e = new Error(`9Router unavailable (${routerDownReason})`);
      e.__mitmRouterDown = true;
      throw e;
    }
    throw error;
  } finally {
    unregister();
    if (res && typeof res.removeListener === "function") {
      res.removeListener("close", onClose);
    }
  }
}

async function tryFailSafePassthrough(toolName, error, req, res, bodyBuffer, passthrough) {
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
  const passthroughPromise = passthrough(req, res, bodyBuffer);
  if (activeRouterMonitor && typeof activeRouterMonitor.reportTransportFailure === "function") {
    activeRouterMonitor.reportTransportFailure(error.message || error.code || "transport-error");
  }
  await passthroughPromise;
  return true;
}

/**
 * Pipe SSE stream from router directly to client response.
 * Optional dumper tees the stream into a debug file.
 */
async function pipeSSE(routerRes, res, dumper) {
  const ct = routerRes.headers.get("content-type") || "application/json";
  const status = routerRes.status || 200;
  const resHeaders = { "Content-Type": ct, "Cache-Control": "no-cache", "Connection": "keep-alive" };
  if (ct.includes("text/event-stream")) resHeaders["X-Accel-Buffering"] = "no";
  res.writeHead(status, resHeaders);
  if (dumper) dumper.writeHeader(routerRes.status, Object.fromEntries(routerRes.headers));

  // Disable Nagle's algorithm to immediately flush tokens to IDE
  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (!routerRes.body) {
    const text = await routerRes.text().catch(() => "");
    if (dumper) { dumper.writeChunk(text); dumper.end(); }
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
  const resHeaders = { "Content-Type": ct, "Cache-Control": "no-cache", "Connection": "keep-alive" };
  if (ct.includes("text/event-stream")) resHeaders["X-Accel-Buffering"] = "no";
  res.writeHead(200, resHeaders);

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (!routerRes.body) {
    res.end(await routerRes.text().catch(() => ""));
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
  const resHeaders = {
    "Content-Type": "application/vnd.amazon.eventstream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  };
  res.writeHead(200, resHeaders);

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  if (!routerRes.body) {
    res.end(await routerRes.text().catch(() => ""));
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
  fetchRouter,
  fetchRouterWithFailSafe,
  tryFailSafePassthrough,
  setRouterMonitor,
  getRouterMonitor,
  pipeSSE,
  pipeTransformedSSE,
  pipeTransformedEventStream,
};