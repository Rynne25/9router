if (process.stdout?.on) process.stdout.on("error", () => {});
if (process.stderr?.on) process.stderr.on("error", () => {});

const https = require("https");
const http2 = require("http2");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const { execSync } = require("child_process");
const { log, err, dumpRequest, createResponseDumper, clearDumpDir } = require("./logger");
const { IS_DEV, LSOF_BIN, TARGET_HOSTS, MODEL_SYNONYMS, MODEL_PATTERNS, MODEL_NO_MAP, getToolForHost, isChatRequest, extractModel } = require("./config");
const { MITM_DIR } = require("./paths");
const { generateCert, getCertForDomain } = require("./cert/generate");
const {
  getMitmAlias,
  getMitmCustomModels,
  getMitmHiddenModels,
  getCustomModelTarget,
  isToolRoutingEnabled,
  isAutoFailSafeEnabled,
  isFallbackOn429Enabled,
  isGlobalBypassEnabled,
  appendBridgeEvent,
} = require("./dbReader");
const { applyAntigravityIdeVersionOverride } = require("./antigravityIdeVersion");
const {
  isFetchAvailableModelsRequest,
  isCountTokensRequest,
  injectCustomModelsIntoCatalog,
  decompressResponseBody,
  rewriteCountTokensBodyForCustomModel,
} = require("./antigravityCatalog");
const { isProcessAlive } = require("./portManager");
const { createRouterMonitor } = require("./routerMonitor");
const { setRouterMonitor, setRouterBaseOverride, getEffectiveRouterBaseUrl } = require("./handlers/base");
const LOCAL_PORT = parseInt(process.env.MITM_PORT || "443", 10) || 443;
const IS_WIN = process.platform === "win32";
const ENABLE_FILE_LOG = IS_DEV;
const DEFAULT_LOCAL_ROUTER = "http://localhost:20128";
const ROUTER_BASE = String(process.env.MITM_ROUTER_BASE || DEFAULT_LOCAL_ROUTER).trim().replace(/\/+$/, "") || DEFAULT_LOCAL_ROUTER;
const PARENT_PID = parseInt(process.env.MITM_PARENT_PID || "0", 10) || null;
const SHUTDOWN_TOKEN = process.env.MITM_SHUTDOWN_TOKEN || "";
const PID_FILE = path.join(MITM_DIR, ".mitm.pid");
const TOKEN_FILE = path.join(MITM_DIR, ".mitm.token");
const DRAIN_TIMEOUT_MS = 15000;

// Clear stale dump files on every MITM start (prevents unbounded disk usage)
clearDumpDir();
const INTERNAL_REQUEST_HEADER = { name: "x-request-source", value: "local" };

// Host rewrite for upstream forward: PROD cloudcode-pa is rate-limited (429),
// daily-cloudcode-pa (dev endpoint) accepts same body+token. Same trick as open-sse.
const HOST_REWRITE = {
  "cloudcode-pa.googleapis.com": "daily-cloudcode-pa.googleapis.com",
};

const handlers = {
  antigravity: require("./handlers/antigravity"),
  copilot: require("./handlers/copilot"),
  kiro: require("./handlers/kiro"),
  cursor: require("./handlers/cursor"),
};

// ── SSL / SNI ─────────────────────────────────────────────────

const certCache = new Map();
let rootCAPem;

function sniCallback(servername, cb) {
  try {
    if (certCache.has(servername)) return cb(null, certCache.get(servername));
    const certData = getCertForDomain(servername);
    if (!certData) return cb(new Error(`Failed to generate cert for ${servername}`));
    const ctx = require("tls").createSecureContext({
      key: certData.key,
      cert: `${certData.cert}\n${rootCAPem}`
    });
    certCache.set(servername, ctx);
    cb(null, ctx);
  } catch (e) {
    err(`SNI error for ${servername}: ${e.message}`);
    cb(e);
  }
}

let sslOptions;
try {
  if (!fs.existsSync(path.join(MITM_DIR, "rootCA.key")) || !fs.existsSync(path.join(MITM_DIR, "rootCA.crt"))) {
    log("Root CA missing, generating...");
    generateCert();
  }

  const rootKey = fs.readFileSync(path.join(MITM_DIR, "rootCA.key"));
  const rootCert = fs.readFileSync(path.join(MITM_DIR, "rootCA.crt"));
  rootCAPem = rootCert.toString("utf8");
  sslOptions = { key: rootKey, cert: rootCert, SNICallback: sniCallback };
} catch (e) {
  err(`Root CA not found: ${e.message}`);
  process.exit(1);
}

// ── Helpers ──

const { resolveTargetIP, negotiateAlpn, REJECT_UNAUTHORIZED } = require("./network/dnsResolver");
const { h2Pool } = require("./network/h2Pool");

const HTTP1_HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "proxy-connection",
]);

function isH2Client(req, res) {
  return (req?.httpVersionMajor ?? 0) >= 2 || Boolean(res?.stream);
}

function sanitizeClientResponseHeaders(headers, req, res) {
  const out = {};
  if (!headers || typeof headers !== "object") return out;
  const h2Client = isH2Client(req, res);
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":")) continue;
    if (h2Client && HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    out[k] = v;
  }
  return out;
}

function sanitizeTrailers(trailers) {
  const out = {};
  if (!trailers || typeof trailers !== "object") return out;
  for (const [k, v] of Object.entries(trailers)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    out[k] = v;
  }
  return out;
}

const MAX_BODY_BYTES = 64 * 1024 * 1024;
const MAX_DECOMPRESS_BYTES = 64 * 1024 * 1024;

function isBinaryBuffer(buffer) {
  if (!buffer || buffer.length === 0) return false;
  const len = Math.min(256, buffer.length);
  let nonPrintable = 0;
  for (let i = 0; i < len; i++) {
    const byte = buffer[i];
    // Only count ASCII control characters (and DEL 0x7F); allow UTF-8 multibyte bytes (>= 0x80)
    if ((byte < 0x20 && byte !== 0x09 && byte !== 0x0A && byte !== 0x0D) || byte === 0x7F) {
      nonPrintable++;
    }
  }
  return (nonPrintable / len) > 0.3;
}

function collectBodyRaw(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on("data", (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        const limitErr = Object.assign(
          new Error(`Request body exceeds ${Math.round(maxBytes / (1024 * 1024))}MB limit`),
          { statusCode: 413 }
        );
        try { req.pause(); } catch {}
        fail(limitErr);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", fail);
  });
}

const MAX_RECENT_REQUESTS = 20;
const recentRequests = [];
const PLACEHOLDER_MAP_FILE = path.join(MITM_DIR, "placeholder-map.json");
const antigravityPlaceholderMap = new Map();

function hydratePlaceholderMap() {
  try {
    if (!fs.existsSync(PLACEHOLDER_MAP_FILE)) return;
    const raw = fs.readFileSync(PLACEHOLDER_MAP_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [ph, id] of Object.entries(parsed)) {
        if (typeof ph === "string" && typeof id === "string" && ph && id) {
          antigravityPlaceholderMap.set(ph, id);
        }
      }
    }
  } catch { /* fail-open on corrupt cache */ }
}

function persistPlaceholderMap() {
  try {
    fs.mkdirSync(MITM_DIR, { recursive: true });
    const tmpFile = `${PLACEHOLDER_MAP_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(Object.fromEntries(antigravityPlaceholderMap)), "utf8");
    fs.renameSync(tmpFile, PLACEHOLDER_MAP_FILE);
  } catch { /* best effort */ }
}

hydratePlaceholderMap();

function recordRecentRequest(entry) {
  recentRequests.unshift({
    ts: new Date().toISOString(),
    ...entry,
  });
  if (recentRequests.length > MAX_RECENT_REQUESTS) {
    recentRequests.length = MAX_RECENT_REQUESTS;
  }
}

function decodeIncomingBody(buffer, contentEncoding) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { buffer, decoded: false, encoding: "" };
  }
  const enc = String(contentEncoding || "").trim().toLowerCase();
  const looksGzip = buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
  if (!enc && !looksGzip) {
    return { buffer, decoded: false, encoding: "" };
  }
  try {
    if (enc.includes("gzip") || (!enc && looksGzip)) {
      return { buffer: zlib.gunzipSync(buffer, { maxOutputLength: MAX_DECOMPRESS_BYTES }), decoded: true, encoding: enc || "gzip" };
    }
    if (enc.includes("br")) {
      return { buffer: zlib.brotliDecompressSync(buffer, { maxOutputLength: MAX_DECOMPRESS_BYTES }), decoded: true, encoding: enc };
    }
    if (enc.includes("zstd") && typeof zlib.zstdDecompressSync === "function") {
      return { buffer: zlib.zstdDecompressSync(buffer, { maxOutputLength: MAX_DECOMPRESS_BYTES }), decoded: true, encoding: enc };
    }
    if (enc.includes("deflate")) {
      return { buffer: zlib.inflateSync(buffer, { maxOutputLength: MAX_DECOMPRESS_BYTES }), decoded: true, encoding: enc };
    }
  } catch (decodeErr) {
    err(`[mitm] Request decode (${enc || "gzip-sniff"}) failed: ${decodeErr.message}`);
  }
  return { buffer, decoded: false, encoding: enc };
}

function stripContentEncodingHeaders(headers, bodyBuffer) {
  if (!headers || typeof headers !== "object") return;
  delete headers["content-encoding"];
  delete headers["Content-Encoding"];
  if (Buffer.isBuffer(bodyBuffer)) {
    headers["content-length"] = String(bodyBuffer.length);
    delete headers["Content-Length"];
  }
}

function getMappedModel(tool, model) {
  if (!model) return null;
  try {
    const rawNormalized = String(model).replace(/^models\//, "");
    const normalizedModel =
      tool === "antigravity" && antigravityPlaceholderMap.has(rawNormalized)
        ? antigravityPlaceholderMap.get(rawNormalized)
        : rawNormalized;
    // Direct match for user-injected custom catalog models (works even when built-in aliases are empty)
    const customTarget = getCustomModelTarget(tool, normalizedModel);
    if (customTarget) return customTarget;

    const aliases = getMitmAlias(tool);
    if (!aliases) return null;
    // Normalize via synonym map (e.g., public AG names -> backend model ids)
    const lookup = MODEL_SYNONYMS?.[tool]?.[normalizedModel] || normalizedModel;
    if (aliases[lookup]) return aliases[lookup];
    if (lookup.endsWith("-xhigh")) {
      const extraKey = lookup.replace(/-xhigh$/, "-extra");
      if (aliases[extraKey]) return aliases[extraKey];
    } else if (lookup.endsWith("-extra")) {
      const xhighKey = lookup.replace(/-extra$/, "-xhigh");
      if (aliases[xhighKey]) return aliases[xhighKey];
    }
    // Prefix match fallback (longest key first so tiered aliases win over base model)
    const prefixKey = Object.keys(aliases)
      .sort((a, b) => b.length - a.length)
      .find(k => k && aliases[k] && (lookup.startsWith(k) || k.startsWith(lookup)));
    if (prefixKey) return aliases[prefixKey];
    // Pattern fallback: catches AG renamed variants (e.g. deprecated pro IDs → gemini-pro-agent)
    const patterns = MODEL_PATTERNS?.[tool] || [];
    for (const { match, alias } of patterns) {
      if (match.test(lookup) && aliases[alias]) return aliases[alias];
    }
    return null;
  } catch { return null; }
}

/**
 * Forward request to real upstream.
 * Optional onResponse(rawBuffer) callback — if provided, tees the response
 * so it's both forwarded to client AND passed to the callback for inspection.
 * Also tees full stream into a dump file when ENABLE_FILE_LOG is on.
 */
let activePassthroughCount = 0;
let pendingDrainFinish = null;

function maybeFinishDrain() {
  if (pendingDrainFinish && activePassthroughCount <= 0) {
    const fn = pendingDrainFinish;
    pendingDrainFinish = null;
    fn();
  }
}

async function passthrough(req, res, bodyBuffer, onResponse) {
  activePassthroughCount += 1;
  try {
    const originalHost = (req.headers.host || req.headers[":authority"] || TARGET_HOSTS[0]).split(":")[0];
    // Only rewrite host for chat endpoints — daily-cloudcode-pa rejects auth/login requests
    const isChatEndpoint = req.url.includes(":generateContent") || req.url.includes(":streamGenerateContent");
    const targetHost = isChatEndpoint ? (HOST_REWRITE[originalHost] || originalHost) : originalHost;
    const dumper = ENABLE_FILE_LOG ? createResponseDumper(req, "passthrough") : null;

    const tool = getToolForHost(req.headers.host);
    const shouldRewriteAgChat =
      tool === "antigravity" &&
      isChatEndpoint &&
      !isBinaryBuffer(bodyBuffer);

    const versionOverride = shouldRewriteAgChat
      ? applyAntigravityIdeVersionOverride(bodyBuffer, req.headers, req.url)
      : { bodyBuffer, headers: req.headers };
    let bodyForForwarding = versionOverride.bodyBuffer;
    if (shouldRewriteAgChat && bodyForForwarding && bodyForForwarding.length > 0 && !isBinaryBuffer(bodyForForwarding)) {
      try {
        let s = bodyForForwarding.toString();
        let changed = false;
        if (s.includes('"MINIMAL"')) {
          s = s.replace(/"MINIMAL"/g, '"LOW"');
          changed = true;
        }
        const model = extractModel(req.url, bodyBuffer);
        const isNeon = Boolean(model && String(model).toLowerCase().includes("neon"));
        if (!isNeon) {
          if (s.includes('"XHIGH"')) {
            s = s.replace(/"XHIGH"/g, '"HIGH"');
            changed = true;
          }
          if (s.includes('"xhigh"')) {
            s = s.replace(/"xhigh"/g, '"high"');
            changed = true;
          }
          if (/"thinkingLevel"\s*:\s*100\b/.test(s)) {
            s = s.replace(/"thinkingLevel"\s*:\s*100\b/g, '"thinkingLevel":"HIGH"');
            changed = true;
          }
        }
        if (changed) {
          bodyForForwarding = Buffer.from(s);
        }
      } catch {}
    }
    const headersForForwarding = { ...versionOverride.headers, host: targetHost };
    if (bodyForForwarding !== bodyBuffer) {
      headersForForwarding["content-length"] = String(bodyForForwarding.length);
    }

    // ALPN negotiate: try HTTP/2 first (like browsers/mitmweb), fallback HTTP/1.1
    try {
      const proto = await negotiateAlpn(targetHost);
      if (proto === "h2") {
        return await passthroughHttp2(req, res, bodyForForwarding, headersForForwarding, targetHost, onResponse, dumper);
      }
    } catch (e) {
      err(`[mitm] ALPN negotiate failed: ${e.message}, fallback to HTTP/1.1`);
    }

    return await passthroughHttps(req, res, bodyForForwarding, headersForForwarding, targetHost, onResponse, dumper);
  } finally {
    activePassthroughCount = Math.max(0, activePassthroughCount - 1);
    maybeFinishDrain();
  }
}

// HTTP/2 passthrough with Session Reuse & Auto-Retry
async function passthroughHttp2(req, res, bodyBuffer, headers, targetHost, onResponse, dumper, isRetry = false) {
  const startTime = Date.now();
  const targetIP = await resolveTargetIP(targetHost);
  const h2Headers = {};
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || lk === "host" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    if (lk === "te" && String(v).toLowerCase() !== "trailers") continue;
    h2Headers[lk] = v;
  }
  h2Headers[":method"] = req.method;
  h2Headers[":path"] = req.url;
  h2Headers[":scheme"] = "https";
  h2Headers[":authority"] = targetHost;

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  let client;
  try {
    client = await h2Pool.getSession(targetHost, targetIP);
  } catch (e) {
    err(`[mitm] HTTP/2 connect failed (${e.message}), fallback to HTTPS 1.1`);
    return passthroughHttps(req, res, bodyBuffer, headers, targetHost, onResponse, dumper);
  }

  return new Promise((resolve) => {
    let stream;
    try {
      stream = client.request(h2Headers, { endStream: bodyBuffer.length === 0 });
    } catch (reqErr) {
      h2Pool.evict(targetHost);
      if (!isRetry) {
        log(`[mitm] HTTP/2 request failed (${reqErr.message}), retrying on fresh session...`);
        return resolve(passthroughHttp2(req, res, bodyBuffer, headers, targetHost, onResponse, dumper, true));
      }
      return resolve(passthroughHttps(req, res, bodyBuffer, headers, targetHost, onResponse, dumper));
    }

    if (bodyBuffer.length > 0) stream.end(bodyBuffer);

    let responseReceived = false;
    let streamEnded = false;
    let pendingTrailers = null;
    const onResClose = () => {
      if (!streamEnded && !stream.destroyed && !stream.closed) {
        try { stream.close(http2.constants.NGHTTP2_CANCEL); } catch {}
      }
    };
    res.once("close", onResClose);

    stream.setTimeout(30000, () => {
      if (!responseReceived) stream.close(http2.constants.NGHTTP2_CANCEL);
    });

    stream.on("trailers", (trailers) => {
      const clean = sanitizeTrailers(trailers);
      if (Object.keys(clean).length > 0) {
        pendingTrailers = clean;
      }
    });

    stream.once("response", (responseHeaders) => {
      responseReceived = true;
      const status = responseHeaders[":status"];
      log(`${req.method} ${req.url} ${status} in ${Date.now() - startTime}ms proto=h2 host=${targetHost}`);
      const outHeaders = sanitizeClientResponseHeaders(responseHeaders, req, res);
      res.writeHead(status, outHeaders);
      if (dumper) dumper.writeHeader(status, outHeaders);

      const chunks = [];
      stream.on("data", chunk => {
        if (dumper) dumper.writeChunk(chunk);
        if (onResponse) chunks.push(chunk);
        if (!res.destroyed && !res.writableEnded) res.write(chunk);
      });
      stream.on("end", () => {
        streamEnded = true;
        res.removeListener("close", onResClose);
        if (dumper) dumper.end();
        if (pendingTrailers && isH2Client(req, res) && !res.destroyed && !res.writableEnded) {
          try { res.addTrailers(pendingTrailers); } catch {}
        }
        if (!res.writableEnded && !res.destroyed) res.end();
        if (onResponse) try { onResponse(Buffer.concat(chunks), outHeaders); } catch {}
        // Keep client connection open in h2Pool for next request
        resolve();
      });
    });

    stream.once("error", (e) => {
      streamEnded = true;
      res.removeListener("close", onResClose);
      err(`[mitm] http2 stream error: ${e.message}`);
      if (dumper) { dumper.writeChunk(`\n[ERROR h2-stream] ${e.message}\n`); dumper.end(); }
      if (!res.headersSent && !isRetry) {
        h2Pool.evict(targetHost);
        return resolve(passthroughHttp2(req, res, bodyBuffer, headers, targetHost, onResponse, dumper, true));
      }
      if (!res.headersSent) res.writeHead(502);
      if (!res.writableEnded && !res.destroyed) res.end();
      resolve();
    });
  });
}

// ── Persistent HTTPS Keep-Alive Agent for HTTP/1.1 ──
const httpsKeepAliveAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 60000,
  maxSockets: 50,
  maxFreeSockets: 10,
  timeout: 30000,
});

// Fallback: raw https.request HTTP/1.1 with custom DNS & Keep-Alive socket pooling
async function passthroughHttps(req, res, bodyBuffer, headers, targetHost, onResponse, dumper) {
  const startTime = Date.now();
  const targetIP = await resolveTargetIP(targetHost);
  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  const forwardHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || lk === "te" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    forwardHeaders[k] = v;
  }
  forwardHeaders.host = targetHost;
  forwardHeaders.connection = "keep-alive";

  return new Promise((resolve) => {
    let settled = false;
    let forwardReq = null;
    let onClientClose = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (onClientClose && typeof res.removeListener === "function") {
        res.removeListener("close", onClientClose);
      }
      resolve();
    };
    onClientClose = () => {
      if (forwardReq && !forwardReq.destroyed) {
        try { forwardReq.destroy(); } catch {}
      }
      finish();
    };
    if (typeof res.once === "function") res.once("close", onClientClose);

    forwardReq = https.request({
      hostname: targetIP,
      port: 443,
      path: req.url,
      method: req.method,
      headers: forwardHeaders,
      servername: targetHost,
      rejectUnauthorized: REJECT_UNAUTHORIZED,
      agent: httpsKeepAliveAgent,
    }, (forwardRes) => {
      log(`${req.method} ${req.url} ${forwardRes.statusCode} in ${Date.now() - startTime}ms proto=http/1.1 host=${targetHost}`);
      const outHeaders = sanitizeClientResponseHeaders(forwardRes.headers, req, res);
      if (!res.headersSent) res.writeHead(forwardRes.statusCode, outHeaders);
      if (dumper) dumper.writeHeader(forwardRes.statusCode, outHeaders);

      if (!onResponse && !dumper) {
        forwardRes.pipe(res);
        forwardRes.once("end", finish);
        forwardRes.once("close", finish);
        forwardRes.once("error", finish);
        return;
      }

      const chunks = [];
      forwardRes.on("data", chunk => {
        if (dumper) dumper.writeChunk(chunk);
        if (onResponse) chunks.push(chunk);
        if (!res.destroyed && !res.writableEnded) res.write(chunk);
      });
      forwardRes.on("end", () => {
        if (dumper) dumper.end();
        if (!res.destroyed && !res.writableEnded) res.end();
        if (onResponse) try { onResponse(Buffer.concat(chunks), outHeaders); } catch { /* ignore */ }
        finish();
      });
      forwardRes.once("close", finish);
      forwardRes.once("error", finish);
    });

    forwardReq.on("error", (e) => {
      err(`Passthrough error: ${e.message}`);
      if (dumper) { dumper.writeChunk(`\n[ERROR] ${e.message}\n`); dumper.end(); }
      if (!res.headersSent) res.writeHead(502);
      if (!res.destroyed && !res.writableEnded) res.end("Bad Gateway");
      finish();
    });

    if (bodyBuffer.length > 0) forwardReq.write(bodyBuffer);
    forwardReq.end();
  });
}

function fetchUpstreamBufferedHttp2(req, bodyBuffer, headers, targetHost, targetIP, isRetry = false) {
  return new Promise(async (resolve, reject) => {
    let client;
    try {
      client = await h2Pool.getSession(targetHost, targetIP);
    } catch (e) {
      return reject(e);
    }

    const h2Headers = {};
    for (const [k, v] of Object.entries(headers || {})) {
      const lk = k.toLowerCase();
      if (lk.startsWith(":") || lk === "host" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
      if (lk === "te" && String(v).toLowerCase() !== "trailers") continue;
      h2Headers[lk] = v;
    }
    h2Headers[":method"] = req.method;
    h2Headers[":path"] = req.url;
    h2Headers[":scheme"] = "https";
    h2Headers[":authority"] = targetHost;

    let stream;
    try {
      stream = client.request(h2Headers, { endStream: bodyBuffer.length === 0 });
    } catch (reqErr) {
      h2Pool.evict(targetHost);
      if (!isRetry) {
        return fetchUpstreamBufferedHttp2(req, bodyBuffer, headers, targetHost, targetIP, true).then(resolve, reject);
      }
      return reject(reqErr);
    }

    if (bodyBuffer.length > 0) stream.end(bodyBuffer);

    let status = 502;
    let responseHeaders = {};
    const chunks = [];
    let settled = false;
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      fn(val);
    };

    stream.setTimeout(30000, () => {
      try { stream.close(http2.constants.NGHTTP2_CANCEL); } catch {}
      done(reject, new Error("Catalog upstream HTTP/2 timeout"));
    });

    stream.once("response", (hdrs) => {
      status = hdrs[":status"] || 200;
      responseHeaders = hdrs;
    });
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => done(resolve, { status, headers: responseHeaders, body: Buffer.concat(chunks), proto: "h2" }));
    stream.once("error", (e) => {
      if (!isRetry && chunks.length === 0) {
        h2Pool.evict(targetHost);
        settled = true;
        fetchUpstreamBufferedHttp2(req, bodyBuffer, headers, targetHost, targetIP, true).then(resolve, reject);
        return;
      }
      done(reject, e);
    });
  });
}

function fetchUpstreamBufferedHttps(req, bodyBuffer, headers, targetHost, targetIP) {
  return new Promise((resolve, reject) => {
    const forwardHeaders = {};
    for (const [k, v] of Object.entries(headers || {})) {
      const lk = k.toLowerCase();
      if (lk.startsWith(":") || lk === "te" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
      forwardHeaders[k] = v;
    }
    forwardHeaders.host = targetHost;
    forwardHeaders.connection = "keep-alive";

    const forwardReq = https.request({
      host: targetIP,
      port: 443,
      servername: targetHost,
      path: req.url,
      method: req.method,
      headers: forwardHeaders,
      rejectUnauthorized: REJECT_UNAUTHORIZED,
      agent: httpsKeepAliveAgent,
    }, (forwardRes) => {
      const chunks = [];
      forwardRes.on("data", (chunk) => chunks.push(chunk));
      forwardRes.on("end", () => resolve({
        status: forwardRes.statusCode || 200,
        headers: forwardRes.headers || {},
        body: Buffer.concat(chunks),
        proto: "http/1.1",
      }));
      forwardRes.once("error", reject);
    });

    forwardReq.setTimeout(30000, () => {
      forwardReq.destroy(new Error("Catalog upstream HTTPS timeout"));
    });
    forwardReq.once("error", reject);
    if (bodyBuffer.length > 0) forwardReq.write(bodyBuffer);
    forwardReq.end();
  });
}

async function interceptAntigravityCatalog(req, res, customModels, hiddenModels = []) {
  activePassthroughCount++;
  const startTime = Date.now();
  try {
    const bodyBuffer = await collectBodyRaw(req);
    const targetHost = (req.headers.host || "").split(":")[0] || TARGET_HOSTS[0];
    const targetIP = await resolveTargetIP(targetHost);
    const forwardHeaders = { ...req.headers, host: targetHost };
    delete forwardHeaders["if-none-match"];
    delete forwardHeaders["If-None-Match"];
    delete forwardHeaders["if-modified-since"];
    delete forwardHeaders["If-Modified-Since"];
    delete forwardHeaders["Accept-Encoding"];
    forwardHeaders["accept-encoding"] = "gzip, br";

    let upstream = null;
    try {
      const proto = await negotiateAlpn(targetHost);
      if (proto === "h2") {
        upstream = await fetchUpstreamBufferedHttp2(req, bodyBuffer, forwardHeaders, targetHost, targetIP);
      }
    } catch (e) {
      err(`[mitm] Catalog HTTP/2 fetch failed (${e.message}), fallback to HTTP/1.1`);
    }

    if (!upstream) {
      upstream = await fetchUpstreamBufferedHttps(req, bodyBuffer, forwardHeaders, targetHost, targetIP);
    }

    const outHeaders = sanitizeClientResponseHeaders(upstream.headers, req, res);
    let responseBuf = upstream.body;
    let injectedIds = [];

    if (upstream.status === 200 && upstream.body.length > 0) {
      try {
        const encodingHeader = upstream.headers["content-encoding"] || upstream.headers["Content-Encoding"] || "";
        const plainBuf = decompressResponseBody(upstream.body, encodingHeader);
        const parsed = JSON.parse(plainBuf.toString("utf8"));
        const result = injectCustomModelsIntoCatalog(parsed, customModels, { hiddenModels });
        if (result.placeholderToModelId && typeof result.placeholderToModelId === "object") {
          let mapChanged = false;
          for (const [ph, id] of Object.entries(result.placeholderToModelId)) {
            if (antigravityPlaceholderMap.get(ph) !== id) {
              antigravityPlaceholderMap.set(ph, id);
              mapChanged = true;
            }
          }
          if (mapChanged) persistPlaceholderMap();
        }
        if (result.modified) {
          responseBuf = Buffer.from(JSON.stringify(result.catalog), "utf8");
          injectedIds = result.injectedIds;
          for (const key of Object.keys(outHeaders)) {
            const lk = key.toLowerCase();
            if (lk === "content-encoding" || lk === "content-length" || lk === "transfer-encoding") {
              delete outHeaders[key];
            }
          }
          outHeaders["content-type"] = "application/json; charset=utf-8";
          outHeaders["content-length"] = String(responseBuf.length);
        }
      } catch (injectErr) {
        // Strict fail-open: return unmodified upstream payload if decode/parse fails
        err(`[mitm] Catalog injection skipped (fail-open): ${injectErr.message}`);
      }
    }

    log(
      `${req.method} ${req.url} ${upstream.status} in ${Date.now() - startTime}ms proto=${upstream.proto} host=${targetHost}` +
      (injectedIds.length > 0 ? ` injected=[${injectedIds.join(",")}]` : "")
    );
    if (!res.headersSent) res.writeHead(upstream.status, outHeaders);
    if (!res.destroyed && !res.writableEnded) res.end(responseBuf);
  } catch (e) {
    err(`[mitm] Catalog intercept error: ${e.message}`);
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    if (!res.destroyed && !res.writableEnded) res.end("Bad Gateway");
  } finally {
    activePassthroughCount = Math.max(0, activePassthroughCount - 1);
    maybeFinishDrain();
  }
}

// Zero-buffering streaming passthrough (no collectBodyRaw, no HOST_REWRITE, no body edits)
async function passthroughStream(req, res) {
  if (typeof req.pause === "function") req.pause();
  activePassthroughCount += 1;
  try {
    const originalHost = (req.headers.host || req.headers[":authority"] || TARGET_HOSTS[0]).split(":")[0];
    const targetHost = originalHost;

    try {
      const proto = await negotiateAlpn(targetHost);
      if (proto === "h2") {
        return await passthroughStreamHttp2(req, res, targetHost);
      }
    } catch (e) {
      err(`[mitm] ALPN negotiate failed (stream): ${e.message}, fallback to HTTP/1.1`);
    }

    return await passthroughStreamHttps(req, res, targetHost);
  } finally {
    activePassthroughCount = Math.max(0, activePassthroughCount - 1);
    maybeFinishDrain();
  }
}

async function passthroughStreamHttp2(req, res, targetHost, isRetry = false) {
  const startTime = Date.now();
  const targetIP = await resolveTargetIP(targetHost);
  const h2Headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || lk === "host" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    if (lk === "te" && String(v).toLowerCase() !== "trailers") continue;
    h2Headers[lk] = v;
  }
  h2Headers[":method"] = req.method;
  h2Headers[":path"] = req.url;
  h2Headers[":scheme"] = "https";
  h2Headers[":authority"] = targetHost;

  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  let client;
  try {
    client = await h2Pool.getSession(targetHost, targetIP);
  } catch (e) {
    err(`[mitm] HTTP/2 stream connect failed (${e.message}), fallback to HTTPS 1.1`);
    return passthroughStreamHttps(req, res, targetHost);
  }

  const endStreamImmediately = Boolean(req.readableEnded && (req.readableLength ?? 0) === 0);

  return new Promise((resolve) => {
    let stream;
    try {
      stream = client.request(h2Headers, { endStream: endStreamImmediately });
    } catch (reqErr) {
      h2Pool.evict(targetHost);
      if (!isRetry) {
        return resolve(passthroughStreamHttp2(req, res, targetHost, true));
      }
      return resolve(passthroughStreamHttps(req, res, targetHost));
    }

    let responseReceived = false;
    let streamEnded = false;
    let pendingTrailers = null;

    const onReqError = () => {
      if (!streamEnded && !stream.destroyed && !stream.closed) {
        try { stream.close(http2.constants.NGHTTP2_CANCEL); } catch {}
      }
    };
    const onResClose = () => {
      if (!streamEnded && !stream.destroyed && !stream.closed) {
        try { stream.close(http2.constants.NGHTTP2_CANCEL); } catch {}
      }
    };
    if (typeof req.once === "function") req.once("error", onReqError);
    if (typeof res.once === "function") res.once("close", onResClose);

    if (!endStreamImmediately) {
      req.pipe(stream);
    }

    stream.setTimeout(30000, () => {
      if (!responseReceived) stream.close(http2.constants.NGHTTP2_CANCEL);
    });

    stream.on("trailers", (trailers) => {
      const clean = sanitizeTrailers(trailers);
      if (Object.keys(clean).length > 0) {
        pendingTrailers = clean;
      }
    });

    stream.once("response", (responseHeaders) => {
      responseReceived = true;
      const status = responseHeaders[":status"];
      log(`${req.method} ${req.url} ${status} in ${Date.now() - startTime}ms proto=h2-stream host=${targetHost}`);
      const outHeaders = sanitizeClientResponseHeaders(responseHeaders, req, res);
      if (!res.headersSent) res.writeHead(status, outHeaders);

      stream.on("data", (chunk) => {
        if (!res.destroyed && !res.writableEnded) res.write(chunk);
      });
      stream.on("end", () => {
        streamEnded = true;
        if (typeof req.removeListener === "function") req.removeListener("error", onReqError);
        if (typeof res.removeListener === "function") res.removeListener("close", onResClose);
        if (pendingTrailers && isH2Client(req, res) && !res.destroyed && !res.writableEnded) {
          try { res.addTrailers(pendingTrailers); } catch {}
        }
        if (!res.writableEnded && !res.destroyed) res.end();
        resolve();
      });
    });

    stream.once("error", (e) => {
      streamEnded = true;
      if (typeof req.removeListener === "function") req.removeListener("error", onReqError);
      if (typeof res.removeListener === "function") res.removeListener("close", onResClose);
      err(`[mitm] http2 passthrough stream error: ${e.message}`);
      if (!res.headersSent && !isRetry && endStreamImmediately) {
        h2Pool.evict(targetHost);
        return resolve(passthroughStreamHttp2(req, res, targetHost, true));
      }
      if (!res.headersSent) res.writeHead(502);
      if (!res.writableEnded && !res.destroyed) res.end();
      resolve();
    });
  });
}

async function passthroughStreamHttps(req, res, targetHost) {
  const startTime = Date.now();
  const targetIP = await resolveTargetIP(targetHost);
  if (res.socket && typeof res.socket.setNoDelay === "function") {
    res.socket.setNoDelay(true);
  }

  const forwardHeaders = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    const lk = k.toLowerCase();
    if (lk.startsWith(":") || lk === "te" || HTTP1_HOP_BY_HOP_HEADERS.has(lk)) continue;
    forwardHeaders[k] = v;
  }
  forwardHeaders.host = targetHost;
  forwardHeaders.connection = "keep-alive";

  return new Promise((resolve) => {
    let settled = false;
    let forwardReq = null;
    let onClientClose = null;
    let onReqError = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (onClientClose && typeof res.removeListener === "function") {
        res.removeListener("close", onClientClose);
      }
      if (onReqError && typeof req.removeListener === "function") {
        req.removeListener("error", onReqError);
      }
      resolve();
    };
    onClientClose = () => {
      if (forwardReq && !forwardReq.destroyed) {
        try { forwardReq.destroy(); } catch {}
      }
      finish();
    };
    onReqError = () => {
      if (forwardReq && !forwardReq.destroyed) {
        try { forwardReq.destroy(); } catch {}
      }
      finish();
    };
    if (typeof res.once === "function") res.once("close", onClientClose);
    if (typeof req.once === "function") req.once("error", onReqError);

    forwardReq = https.request({
      hostname: targetIP,
      port: 443,
      path: req.url,
      method: req.method,
      headers: forwardHeaders,
      servername: targetHost,
      rejectUnauthorized: REJECT_UNAUTHORIZED,
      agent: httpsKeepAliveAgent,
    }, (forwardRes) => {
      log(`${req.method} ${req.url} ${forwardRes.statusCode} in ${Date.now() - startTime}ms proto=http/1.1-stream host=${targetHost}`);
      const outHeaders = sanitizeClientResponseHeaders(forwardRes.headers, req, res);
      if (!res.headersSent) res.writeHead(forwardRes.statusCode, outHeaders);
      forwardRes.pipe(res);
      forwardRes.once("end", finish);
      forwardRes.once("close", finish);
      forwardRes.once("error", finish);
    });

    forwardReq.on("error", (e) => {
      err(`Passthrough stream error: ${e.message}`);
      if (!res.headersSent) res.writeHead(502);
      if (!res.destroyed && !res.writableEnded) res.end("Bad Gateway");
      finish();
    });

    if (req.readableEnded && (req.readableLength ?? 0) === 0) {
      forwardReq.end();
    } else {
      req.pipe(forwardReq);
    }
  });
}

// ── Request handler ───────────────────────────────────────────

let routerMonitor = null;
let shutdown = null;

function isLoopbackAddr(addr) {
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function isValidShutdownToken(headerValue) {
  if (!SHUTDOWN_TOKEN || typeof headerValue !== "string") return false;
  const expected = Buffer.from(SHUTDOWN_TOKEN, "utf8");
  const actual = Buffer.from(headerValue, "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function isExternalMappedModel(tool, originalModel, mappedModel) {
  if (originalModel && getCustomModelTarget(tool, originalModel)) {
    return true;
  }
  const mappedStr = mappedModel ? String(mappedModel).trim() : "";
  const slashIdx = mappedStr.indexOf("/");
  if (slashIdx > 0) {
    const prefix = mappedStr.slice(0, slashIdx).toLowerCase();
    if (prefix !== "ag" && prefix !== "antigravity") {
      return true;
    }
  }
  return String(originalModel || "").startsWith("9r-");
}

function isValidLoopbackRouterBase(urlStr) {
  if (!urlStr) return true; // empty resets override
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

const handleMitmRequest = async (req, res) => {
  try {
    if (!req.headers.host && req.headers[":authority"]) {
      req.headers.host = req.headers[":authority"];
    }

    if (req.url === "/_mitm_health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        pid: process.pid,
        parentPid: PARENT_PID,
        h2: true,
        routerBase: getEffectiveRouterBaseUrl(),
        mode: isGlobalBypassEnabled() ? "bypass" : "intercept",
        bypass: isGlobalBypassEnabled(),
        fallbackOn429: isFallbackOn429Enabled(),
        recentRequests,
        ...(routerMonitor ? routerMonitor.getState() : { routerHealthy: true, autoFailSafe: isAutoFailSafeEnabled() }),
      }));
      return;
    }

    if (req.url === "/_mitm_switch_router" && req.method === "POST") {
      const remoteAddr = req.socket?.remoteAddress || "";
      const tokenHeader = req.headers["x-mitm-shutdown-token"];
      if (!isLoopbackAddr(remoteAddr) || !isValidShutdownToken(tokenHeader)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Forbidden" }));
        return;
      }
      const rawBody = await collectBodyRaw(req);
      let nextBase = "";
      try {
        const parsed = JSON.parse(rawBody.toString("utf8") || "{}");
        nextBase = typeof parsed?.routerBase === "string" ? parsed.routerBase.trim() : "";
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Invalid JSON body" }));
        return;
      }
      if (!isValidLoopbackRouterBase(nextBase)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "routerBase must be a loopback HTTP(S) URL" }));
        return;
      }
      setRouterBaseOverride(nextBase || null);
      if (routerMonitor && typeof routerMonitor.markHealthyNow === "function") {
        routerMonitor.markHealthyNow();
      }
      const effective = getEffectiveRouterBaseUrl();
      log(`🔀 [Blue/Green] MITM router target switched → ${effective}`);
      appendBridgeEvent({ type: "router-switched", reason: `Switched to ${effective}` });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, routerBase: effective }));
      return;
    }

    if (req.url === "/_mitm_shutdown" && req.method === "POST") {
      const remoteAddr = req.socket?.remoteAddress || "";
      const tokenHeader = req.headers["x-mitm-shutdown-token"];
      if (!isLoopbackAddr(remoteAddr) || !isValidShutdownToken(tokenHeader)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Forbidden" }));
        return;
      }
      const keepHosts = req.headers["x-mitm-keep-hosts"] === "1";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, keepHosts }));
      setImmediate(() => {
        if (shutdown) shutdown("explicit-shutdown", { drainPassthrough: true, keepHosts });
      });
      return;
    }

    // Anti-loop: skip requests from 9Router
    if (req.headers[INTERNAL_REQUEST_HEADER.name] === INTERNAL_REQUEST_HEADER.value) {
      return passthroughStream(req, res);
    }

    // Hot-Bypass 0ms mode
    if (isGlobalBypassEnabled()) {
      return passthroughStream(req, res);
    }

    const tool = getToolForHost(req.headers.host);
    if (!tool) return passthroughStream(req, res);

    // Smart Passthrough: if user toggled this tool off on the dashboard,
    // forward directly to real upstream with zero buffering or interception.
    if (!isToolRoutingEnabled(tool)) {
      return passthroughStream(req, res);
    }

    // Inject user-configured custom models and hide eye-disabled models in Antigravity 2.0's :fetchAvailableModels catalog
    // Runs BEFORE the 9Router health Fail-Safe check because catalog injection reads local custom-models.json
    // and talks directly to Google upstream without requiring 9Router :20128.
    if (isFetchAvailableModelsRequest(tool, req)) {
      const customModels = getMitmCustomModels(tool).filter((m) => m && m.enabled !== false);
      const hiddenModels = getMitmHiddenModels(tool);
      if (customModels.length > 0 || hiddenModels.length > 0) {
        return interceptAntigravityCatalog(req, res, customModels, hiddenModels);
      }
      return passthroughStream(req, res);
    }

    // Rewrite :countTokens model ID if it targets an injected custom model so upstream doesn't 400
    if (isCountTokensRequest(tool, req)) {
      const customModels = getMitmCustomModels(tool).filter((m) => m && m.enabled !== false);
      if (customModels.length > 0) {
        const rawBodyBuffer = await collectBodyRaw(req);
        const { buffer: decodedBody, decoded } = decodeIncomingBody(
          rawBodyBuffer,
          req.headers["content-encoding"] || req.headers["Content-Encoding"]
        );
        const rewritten = rewriteCountTokensBodyForCustomModel(
          decodedBody,
          (id) => {
            const resolvedId = antigravityPlaceholderMap.get(id) || id;
            return getCustomModelTarget(tool, resolvedId);
          }
        );
        if (rewritten) {
          if (decoded) stripContentEncodingHeaders(req.headers, rewritten);
          return passthrough(req, res, rewritten);
        }
        return passthrough(req, res, rawBodyBuffer);
      }
      return passthroughStream(req, res);
    }

    // Protects 100% of Antigravity Login/Auth/loadCodeAssist/onboardUser/gRPC calls
    if (!isChatRequest(tool, req)) return passthroughStream(req, res);

    const rawBodyBuffer = await collectBodyRaw(req);
    const reqEncoding = req.headers["content-encoding"] || req.headers["Content-Encoding"] || "";
    const { buffer: bodyBuffer, decoded: bodyDecoded } =
      tool === "cursor"
        ? { buffer: rawBodyBuffer, decoded: false }
        : decodeIncomingBody(rawBodyBuffer, reqEncoding);
    if (ENABLE_FILE_LOG) dumpRequest(req, bodyBuffer, "raw");

    // Cursor uses binary proto — model extraction not possible at this layer.
    // Delegate directly to handler which decodes proto internally.
    if (tool === "cursor") {
      if (isAutoFailSafeEnabled() && routerMonitor && !routerMonitor.isRouterHealthy()) {
        log(`⚡ [Fail-Safe] 9Router unhealthy — instant passthrough (${tool} ${req.url})`);
        return passthrough(req, res, rawBodyBuffer);
      }
      return handlers[tool].intercept(req, res, rawBodyBuffer, null, passthrough);
    }

    const model = extractModel(req.url, bodyBuffer);

    // Intentional passthrough: some models must never be re-routed (e.g. Antigravity
    // tab-autocomplete) so latency-critical inline completion stays native. Silent — this
    // is by design, not a leak, and fires per keystroke. See MODEL_NO_MAP in config.js.
    if (model && (MODEL_NO_MAP[tool] || []).some((re) => re.test(model))) {
      return passthrough(req, res, rawBodyBuffer);
    }

    const mappedModel = getMappedModel(tool, model);
    recordRecentRequest({
      tool,
      method: req.method,
      url: req.url,
      enc: reqEncoding || (bodyDecoded ? "gzip-sniff" : ""),
      model: model || null,
      mappedModel: mappedModel || null,
    });
    if (!mappedModel) {
      return passthrough(req, res, rawBodyBuffer);
    }

    if (bodyDecoded) {
      stripContentEncodingHeaders(req.headers, bodyBuffer);
    }

    // Only Fail-Safe passthrough native upstream models when 9Router is unhealthy.
    // External / injected custom models (e.g. aistudio2api/...) cannot be served by Google
    // upstream directly — route them into intercept() so MITM Hold-and-Retry waits cleanly
    // for 9Router to recover or complete its Blue/Green port swap.
    if (
      isAutoFailSafeEnabled() &&
      routerMonitor &&
      !routerMonitor.isRouterHealthy() &&
      !isExternalMappedModel(tool, model, mappedModel)
    ) {
      log(`⚡ [Fail-Safe] 9Router unhealthy — instant passthrough (${tool} ${req.url})`);
      return passthrough(req, res, bodyBuffer);
    }

    log(`intercepted tool=${tool} model=${mappedModel} originalModel=${model || "auto"} ${req.method} ${req.url}`);
    return handlers[tool].intercept(req, res, bodyBuffer, mappedModel, passthrough);
  } catch (e) {
    const statusCode = Number(e?.statusCode) || 500;
    err(`Unhandled error: ${e.message}`);
    if (!res.headersSent) res.writeHead(statusCode, { "Content-Type": "application/json" });
    if (!res.writableEnded && !res.destroyed) {
      res.end(JSON.stringify({ error: { message: e.message, type: statusCode === 413 ? "payload_too_large" : "mitm_error" } }));
    }
  }
};

const server = http2.createSecureServer({ ...sslOptions, allowHTTP1: true }, handleMitmRequest);
const serverV6 = http2.createSecureServer({ ...sslOptions, allowHTTP1: true }, handleMitmRequest);

// Kill only processes LISTENING on LOCAL_PORT (not outbound connections)
function killPort(port) {
  try {
    let pidList = [];
    if (IS_WIN) {
      const psCmd = `powershell -NonInteractive -WindowStyle Hidden -Command ` +
        `"Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`;
      const out = execSync(psCmd, { encoding: "utf-8", windowsHide: true }).trim();
      if (!out) return;
      pidList = out.split(/\r?\n/).map(s => s.trim()).filter(p => p && Number(p) !== process.pid && Number(p) > 4);
    } else {
      const out = execSync(`${LSOF_BIN} -nP -iTCP:${port} -sTCP:LISTEN -t`, { encoding: "utf-8", windowsHide: true }).trim();
      if (!out) return;
      pidList = out.split("\n").filter(p => p && Number(p) !== process.pid);
    }
    if (pidList.length === 0) return;
    pidList.forEach(pid => {
      try {
        if (IS_WIN) execSync(`taskkill /F /PID ${pid}`, { windowsHide: true });
        else process.kill(Number(pid), "SIGKILL");
      } catch (e) {
        err(`Failed to kill PID ${pid}: ${e.message}`);
      }
    });
    log(`Killed ${pidList.length} process(es) on port ${port}`);
  } catch (e) {
    if (e.status !== 1) throw e;
  }
}

if (process.env.MITM_DISABLE_KILL_PORT !== "1") {
  try {
    killPort(LOCAL_PORT);
  } catch (e) {
    err(`Cannot kill process on port ${LOCAL_PORT}: ${e.message}`);
    process.exit(1);
  }
}

function handleSocketOrTlsError(e, socket) {
  const msg = String(e?.message || "");
  const isIgnorable =
    e?.code === "ECONNRESET" ||
    e?.code === "EPIPE" ||
    msg.includes("alert unknown ca") ||
    msg.includes("alert number 48") ||
    msg.includes("ssl alert") ||
    msg.includes("handshake");
  if (!isIgnorable) {
    err(`Client socket error: ${msg || e}`);
  }
  if (socket && !socket.destroyed) {
    try { socket.destroy(); } catch {}
  }
}

const activeClientSessions = new Set();
function attachServerListeners(srv) {
  srv.on("session", (session) => {
    activeClientSessions.add(session);
    session.once("close", () => activeClientSessions.delete(session));
  });
  srv.on("clientError", handleSocketOrTlsError);
  srv.on("tlsClientError", handleSocketOrTlsError);
  srv.on("sessionError", (e) => {
    const msg = String(e?.message || "");
    if (e?.code === "ECONNRESET" || e?.code === "EPIPE") return;
    err(`HTTP/2 session error: ${msg || e}`);
  });
}
attachServerListeners(server);
attachServerListeners(serverV6);

process.on("uncaughtException", (e) => {
  err(`Uncaught exception (kept alive): ${e?.stack || e?.message || e}`);
});

process.on("unhandledRejection", (reason) => {
  err(`Unhandled rejection (kept alive): ${reason?.stack || reason?.message || reason}`);
});

const { removeAllDNSEntriesSync } = require("./dns/dnsConfig");

routerMonitor = createRouterMonitor({
  routerBase: () => getEffectiveRouterBaseUrl(),
  parentPid: PARENT_PID,
  isEnabledFn: isAutoFailSafeEnabled,
  isProcessAliveFn: isProcessAlive,
  teardownOnUnhealthy: false,
  onUnhealthy: (reason) => {
    appendBridgeEvent({ type: "router-unhealthy", reason });
  },
  onHealthyRecover: () => {
    appendBridgeEvent({ type: "router-recovered", reason: "9Router health restored" });
  },
  logFn: log,
  errFn: err,
});
setRouterMonitor(routerMonitor);

server.listen(LOCAL_PORT, "127.0.0.1", () => {
  log(`🚀 Server ready on 127.0.0.1:${LOCAL_PORT}`);
  routerMonitor.start();
});

serverV6.on("error", (e) => {
  if (["EAFNOSUPPORT", "EADDRNOTAVAIL", "EADDRINUSE", "EACCES", "ENETUNREACH"].includes(e?.code)) {
    log(`ℹ️ IPv6 loopback [::1]:${LOCAL_PORT} skipped (${e.code})`);
    return;
  }
  err(`IPv6 loopback error: ${e.message}`);
});
try {
  serverV6.listen({ port: LOCAL_PORT, host: "::1", ipv6Only: true }, () => {
    log(`🚀 IPv6 loopback ready on [::1]:${LOCAL_PORT}`);
  });
} catch (e) {
  log(`ℹ️ IPv6 loopback [::1]:${LOCAL_PORT} skipped (${e.message})`);
}

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") err(`Port ${LOCAL_PORT} already in use`);
  else if (e.code === "EACCES") err(`Permission denied for port ${LOCAL_PORT}`);
  else err(e.message);
  process.exit(1);
});

let isShuttingDown = false;
shutdown = (reason = "signal", { drainPassthrough = false, keepHosts = false } = {}) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  if (routerMonitor) routerMonitor.stop();
  log(`⏹ MITM shutting down (${reason})...`);
  // Strip tool hosts from hosts file IMMEDIATELY unless x-mitm-keep-hosts: 1 was explicitly requested
  if (!keepHosts) {
    removeAllDNSEntriesSync();
  }
  try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
  try { fs.unlinkSync(TOKEN_FILE); } catch { /* ignore */ }

  const closeClientSessionsGracefully = () => {
    for (const session of activeClientSessions) {
      try {
        if (!session.destroyed) {
          session.goaway(http2.constants.NGHTTP2_NO_ERROR);
          session.close();
        }
      } catch {}
    }
    activeClientSessions.clear();
  };

  const finalizeExit = () => {
    closeClientSessionsGracefully();
    try { h2Pool.closeAll(); } catch {}
    process.exit(0);
  };

  const closeListeningServers = (cb) => {
    let remaining = 2;
    const done = () => {
      remaining--;
      if (remaining === 0 && typeof cb === "function") cb();
    };
    try {
      server.close(done);
    } catch {
      done();
    }
    try {
      if (serverV6.listening) serverV6.close(done);
      else done();
    } catch {
      done();
    }
  };

  const beginShutdownDrain = () => {
    closeClientSessionsGracefully();
    if (drainPassthrough && activePassthroughCount > 0) {
      log(`⏳ [Fail-Safe] Draining ${activePassthroughCount} active passthrough stream(s) (max ${DRAIN_TIMEOUT_MS / 1000}s)...`);
      const drainCap = setTimeout(finalizeExit, DRAIN_TIMEOUT_MS);
      pendingDrainFinish = () => {
        clearTimeout(drainCap);
        finalizeExit();
      };
      closeListeningServers(() => {
        maybeFinishDrain();
      });
      return;
    }

    try { h2Pool.closeAll(); } catch {}
    const forceExit = setTimeout(finalizeExit, 1500);
    closeListeningServers(() => { clearTimeout(forceExit); finalizeExit(); });
  };

  // Allow aborted pre-header handlers one short turn to enter passthrough() before checking activePassthroughCount.
  if (drainPassthrough) {
    setTimeout(beginShutdownDrain, 50);
    return;
  }
  beginShutdownDrain();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
if (process.platform === "win32") process.on("SIGBREAK", () => shutdown("SIGBREAK"));
