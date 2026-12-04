import { Readable } from "stream";
import {
  MEMORY_CONFIG,
  FRESH_RETRY_KEEPALIVE_TIMEOUT_MS,
  STALE_SOCKET_ERROR_CODES,
  NON_STALE_SOCKET_ERROR_CODES,
  STALE_SOCKET_ERROR_SUBSTRINGS,
  resolveKeepAliveTimeouts,
  isFreshSocketReplayEnabled,
} from "../config/runtimeConfig.js";
import { dbg } from "./debugLog.js";
import { ensureClaudeCliVersion, applyClaudeCliVersion } from "./claudeCliVersion.js";

const CLAUDE_UA_PROBE = /claude-cli\/\d/;
function hasClaudeCliHeader(headers) {
  if (!headers) return false;
  const values = headers instanceof Headers ? [...headers.values()] : Array.isArray(headers) ? headers.map((h) => h[1]) : Object.values(headers);
  return values.some((v) => typeof v === "string" && CLAUDE_UA_PROBE.test(v));
}

const proxyDispatchers = new Map();
const directDispatchers = new Map();

let proxyUsageListener = null;

export function setProxyUsageListener(listener) {
  proxyUsageListener = typeof listener === "function" ? listener : null;
}

function estimateBodyBytes(body) {
  if (!body) return 0;
  if (typeof body === "string") return Buffer.byteLength(body, "utf8");
  if (typeof body?.byteLength === "number") return body.byteLength;
  return 0;
}

function trackProxiedResponse(res, options, proxyPoolId, proxyUrl) {
  if (!proxyUsageListener || !res) return res;
  const txBytes = estimateBodyBytes(options?.body) + 512;
  let rxBytes = 0;
  let reported = false;
  const report = () => {
    if (reported) return;
    reported = true;
    try {
      proxyUsageListener?.({
        proxyPoolId: proxyPoolId || null,
        proxyUrl: proxyUrl || "",
        txBytes,
        rxBytes,
        status: res.status,
      });
    } catch {
      // Never break response flow for usage telemetry
    }
  };

  if (!res.body || typeof res.body.pipeThrough !== "function" || typeof TransformStream === "undefined") {
    const contentLen = Number(res.headers?.get?.("content-length"));
    if (Number.isFinite(contentLen) && contentLen > 0) rxBytes = contentLen;
    report();
    return res;
  }

  try {
    const counter = new TransformStream({
      transform(chunk, controller) {
        rxBytes += chunk?.byteLength || 0;
        controller.enqueue(chunk);
      },
      flush() {
        report();
      },
      cancel() {
        report();
      },
    });
    const trackedBody = res.body.pipeThrough(counter);
    return new Response(trackedBody, {
      status: res.status,
      statusText: res.statusText || "",
      headers: res.headers,
    });
  } catch {
    report();
    return res;
  }
}

export function resetDirectDispatchersForTests() {
  directDispatchers.clear();
  proxyDispatchers.clear();
}

export function isStaleSocketError(error) {
  if (!error || error.name === "AbortError" || isTlsCertError(error)) return false;
  const code = error?.cause?.code || error?.code || "";
  if (NON_STALE_SOCKET_ERROR_CODES.has(code)) return false;
  if (STALE_SOCKET_ERROR_CODES.has(code)) return true;
  const msg = `${error?.message || ""} ${error?.cause?.message || ""}`.toLowerCase();
  return STALE_SOCKET_ERROR_SUBSTRINGS.some((sub) => msg.includes(sub));
}

// Always fetch through the package's own undici instance so fetch and the
// Agents below come from the same copy — dispatcher options are only guaranteed
// to match within one undici version.
let undiciFetch = null;
async function rawFetch(url, options) {
  undiciFetch ??= (await import("undici")).fetch;
  return undiciFetch(url, options);
}

// ─── TLS fingerprinting via got-scraping (browser-like JA3) ───────────────
// Disabled: not in use. Kept commented for future re-enable.
// Restore the original block to re-enable per-host JA3 spoofing.
/*
let _gotScraping = null;
let _gotScrapingChecked = false;
const _gotScrapingLoggedHosts = new Set();

async function getGotScraping() {
  if (_gotScrapingChecked) return _gotScraping;
  _gotScrapingChecked = true;
  try {
    const mod = await import("got-scraping");
    _gotScraping = typeof mod.gotScraping === "function" ? mod.gotScraping : null;
    if (_gotScraping) dbg("TLS", "got-scraping loaded (browser-like JA3 enabled)");
  } catch (e) {
    console.warn(`[ProxyFetch] got-scraping unavailable, falling back to native fetch: ${e.message}`);
    _gotScraping = null;
  }
  return _gotScraping;
}

async function gotScrapingFetch(url, options) {
  const gs = await getGotScraping();
  if (!gs) return null;

  const method = (options.method || "GET").toUpperCase();
  const headersInit = options.headers || {};
  const headers = headersInit instanceof Headers
    ? Object.fromEntries(headersInit.entries())
    : { ...headersInit };

  return new Promise((resolve, reject) => {
    let settled = false;
    const stream = gs.stream({
      url,
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : options.body,
      throwHttpErrors: false,
      retry: { limit: 0 },
      timeout: { request: undefined },
      followRedirect: false,
      decompress: true,
    });

    if (options.signal) {
      const onAbort = () => { try { stream.destroy(new Error("aborted")); } catch { } };
      if (options.signal.aborted) onAbort();
      else options.signal.addEventListener("abort", onAbort, { once: true });
    }

    stream.once("response", (res) => {
      if (settled) return;
      settled = true;
      const resHeaders = new Headers();
      for (const [k, v] of Object.entries(res.headers || {})) {
        if (Array.isArray(v)) v.forEach((x) => resHeaders.append(k, String(x)));
        else if (v != null) resHeaders.set(k, String(v));
      }
      const body = Readable.toWeb(stream);
      resolve(new Response(body, { status: res.statusCode, statusText: res.statusMessage || "", headers: resHeaders }));
    });

    stream.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function tryGotScrapingFetch(url, options) {
  try {
    const res = await gotScrapingFetch(url, options);
    if (res) {
      try {
        const host = new URL(typeof url === "string" ? url : url.toString()).hostname;
        if (!_gotScrapingLoggedHosts.has(host)) {
          _gotScrapingLoggedHosts.add(host);
          dbg("TLS", `using got-scraping for ${host}`);
        }
      } catch { }
    }
    return res;
  } catch (e) {
    console.warn(`[ProxyFetch] got-scraping request failed, fallback to native fetch: ${e.message}`);
    return null;
  }
}
*/

// DNS cache — use Map to avoid prototype pollution via malformed hostnames
const DNS_CACHE = new Map();
const HOSTS_SPOOF_CACHE = new Map();
const HOSTS_SPOOF_TTL_MS = 60000;
const bypassAgents = new Map();
const bypassH2Sessions = new Map();
const H2_PING_INTERVAL_MS = 30000;
const H2_PING_TIMEOUT_MS = 5000;
const wreqCloudCodeSessions = new Map();
const WREQ_SESSIONS_MAX = 8;
const GOOGLE_ANYCAST_IPS = [
  "172.217.114.4",
  "142.250.190.10",
  "142.251.46.234",
  "142.250.72.106",
  "172.217.168.202"
];

export function resetDnsCacheForTests() {
  DNS_CACHE.clear();
  HOSTS_SPOOF_CACHE.clear();
  for (const agent of bypassAgents.values()) {
    try { agent.destroy?.(); } catch {}
  }
  bypassAgents.clear();
  for (const key of [...bypassH2Sessions.keys()]) {
    evictBypassH2Session(key);
  }
  bypassH2Sessions.clear();
  for (const promise of wreqCloudCodeSessions.values()) {
    promise?.then?.((session) => session?.close?.()).catch(() => {});
  }
  wreqCloudCodeSessions.clear();
}
const TLS_CERT_ERRORS = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

function isTlsCertError(err) {
  const code = err?.cause?.code || err?.code;
  return TLS_CERT_ERRORS.has(code);
}
const MITM_BYPASS_HOSTS = [
  "cloudcode-pa.googleapis.com",
  "daily-cloudcode-pa.googleapis.com",
  "api.individual.githubcopilot.com",
  "q.us-east-1.amazonaws.com",
  "codewhisperer.us-east-1.amazonaws.com",
  "api2.cursor.sh",
];
const GOOGLE_DNS_SERVERS = ["8.8.8.8", "8.8.4.4"];
const HTTPS_PORT = 443;
const HTTP_SUCCESS_MIN = 200;
const HTTP_SUCCESS_MAX = 300;

function normalizeString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

/** scheme://host:port only — never credentials. */
function safeProxyHost(proxyUrl) {
  try {
    const parsed = new URL(String(proxyUrl));
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    return "unparseable-proxy-url";
  }
}

/** Destination host only, never the full URL (which may carry a query/path). */
function safeTargetHost(url) {
  try {
    return new URL(typeof url === "string" ? url : url.toString()).host;
  } catch {
    return "unparseable-url";
  }
}

const DNS_RESOLVE_TIMEOUT_MS = 1500;
const DOH_RESOLVE_TIMEOUT_MS = 2000;

function isLoopbackIp(ip) {
  return typeof ip === "string" && (ip.startsWith("127.") || ip === "::1" || ip === "0.0.0.0");
}

/**
 * Check if OS lookup resolves hostname to loopback (i.e. /etc/hosts MITM active).
 * When OS DNS already returns a real public IP, skip DNS-bypass & 8.8.8.8 queries.
 */
export async function isHostsSpoofed(hostname) {
  const cached = HOSTS_SPOOF_CACHE.get(hostname);
  if (cached && Date.now() < cached.expiry) return cached.spoofed;

  try {
    const dns = await import("dns");
    const { promisify } = await import("util");
    const lookup = promisify(dns.lookup);
    const res = await Promise.race([
      lookup(hostname),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("OS dns.lookup timeout")), DNS_RESOLVE_TIMEOUT_MS)
      ),
    ]);
    const spoofed = isLoopbackIp(res?.address);
    HOSTS_SPOOF_CACHE.set(hostname, { spoofed, expiry: Date.now() + HOSTS_SPOOF_TTL_MS });
    return spoofed;
  } catch {
    HOSTS_SPOOF_CACHE.set(hostname, { spoofed: true, expiry: Date.now() + HOSTS_SPOOF_TTL_MS });
    return true;
  }
}

async function resolveViaDnsServer(dns, promisify, hostname, servers) {
  const resolver = new dns.Resolver();
  resolver.setServers(servers);
  const resolve4 = promisify(resolver.resolve4.bind(resolver));
  let timer;
  try {
    const addresses = await Promise.race([
      resolve4(hostname),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          try {
            resolver.cancel();
          } catch {}
          reject(new Error("DNS resolve timeout"));
        }, DNS_RESOLVE_TIMEOUT_MS);
      }),
    ]);
    return Array.isArray(addresses) && addresses.length > 0 ? addresses[0] : null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveViaDoH(hostname) {
  try {
    const res = await rawFetch(
      `https://dns.google/resolve?name=${encodeURIComponent(hostname)}&type=A`,
      {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(DOH_RESOLVE_TIMEOUT_MS),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const record = (data?.Answer || []).find((a) => a.type === 1 && a.data && !isLoopbackIp(a.data));
    return record?.data || null;
  } catch {
    return null;
  }
}

/**
 * Resolve real IP when /etc/hosts MITM is active:
 * 1. Non-loopback system DNS servers (works on campus/corporate LANs that block 8.8.8.8)
 * 2. Google Public DNS with strict 1500ms timeout
 * 3. DNS-over-HTTPS fallback (port 443)
 */
async function resolveRealIP(hostname) {
  const cached = DNS_CACHE.get(hostname);
  if (cached && Date.now() < cached.expiry) return cached.ip;

  try {
    const dns = await import("dns");
    const { promisify } = await import("util");
    const sysServers = (dns.getServers?.() || []).filter((s) => s && !isLoopbackIp(s));
    const candidateGroups = [];
    if (sysServers.length > 0) candidateGroups.push(sysServers);
    candidateGroups.push(GOOGLE_DNS_SERVERS);

    for (const servers of candidateGroups) {
      try {
        const ip = await resolveViaDnsServer(dns, promisify, hostname, servers);
        if (ip && !isLoopbackIp(ip)) {
          DNS_CACHE.set(hostname, { ip, expiry: Date.now() + MEMORY_CONFIG.dnsCacheTtlMs });
          return ip;
        }
      } catch {
        // Try next DNS group
      }
    }

    const dohIp = await resolveViaDoH(hostname);
    if (dohIp) {
      DNS_CACHE.set(hostname, { ip: dohIp, expiry: Date.now() + MEMORY_CONFIG.dnsCacheTtlMs });
      return dohIp;
    }

    if (hostname.includes("googleapis.com")) {
      DNS_CACHE.set(hostname, { ip: "172.217.114.4", expiry: Date.now() + MEMORY_CONFIG.dnsCacheTtlMs });
      return "172.217.114.4";
    }

    return null;
  } catch (error) {
    if (hostname.includes("googleapis.com")) {
      DNS_CACHE.set(hostname, { ip: "172.217.114.4", expiry: Date.now() + MEMORY_CONFIG.dnsCacheTtlMs });
      return "172.217.114.4";
    }
    console.warn(`[ProxyFetch] DNS resolve failed for ${hostname}:`, error.message);
    return null;
  }
}

/**
 * Check if request should bypass MITM DNS redirect
 */
function shouldBypassMitmDns(url) {
  try {
    const hostname = new URL(url).hostname;
    return MITM_BYPASS_HOSTS.some(host => hostname.includes(host));
  } catch { return false; }
}

function shouldBypassByNoProxy(targetUrl, noProxyValue) {
  const noProxy = normalizeString(noProxyValue);
  if (!noProxy) return false;

  let hostname;
  try { hostname = new URL(targetUrl).hostname.toLowerCase(); } catch { return false; }
  const patterns = noProxy.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);

  return patterns.some((pattern) => {
    if (pattern === "*") return true;
    if (pattern.startsWith(".")) return hostname.endsWith(pattern) || hostname === pattern.slice(1);
    return hostname === pattern || hostname.endsWith(`.${pattern}`);
  });
}

/**
 * Get proxy URL from environment
 */
function getEnvProxyUrl(targetUrl) {
  const noProxy = process.env.NO_PROXY || process.env.no_proxy;
  if (shouldBypassByNoProxy(targetUrl, noProxy)) return null;

  let protocol;
  try { protocol = new URL(targetUrl).protocol; } catch { return null; }

  if (protocol === "https:") {
    return process.env.HTTPS_PROXY || process.env.https_proxy ||
      process.env.ALL_PROXY || process.env.all_proxy;
  }

  return process.env.HTTP_PROXY || process.env.http_proxy ||
    process.env.ALL_PROXY || process.env.all_proxy;
}

/**
 * Normalize proxy URL (allow host:port)
 */
function normalizeProxyUrl(proxyUrl) {
  const normalizedInput = normalizeString(proxyUrl);
  if (!normalizedInput) return null;

  try {

    new URL(normalizedInput);
    return normalizedInput;
  } catch {
    // Allow "127.0.0.1:7890" style values
    return `http://${normalizedInput}`;
  }
}

function resolveConnectionProxyUrl(targetUrl, proxyOptions) {
  const enabled = proxyOptions?.enabled === true || proxyOptions?.connectionProxyEnabled === true;
  if (!enabled) return null;

  const proxyUrlRaw = normalizeString(proxyOptions?.url ?? proxyOptions?.connectionProxyUrl);
  if (!proxyUrlRaw) return null;

  const noProxy = normalizeString(proxyOptions?.noProxy ?? proxyOptions?.connectionNoProxy);
  if (noProxy && shouldBypassByNoProxy(targetUrl, noProxy)) return null;

  return normalizeProxyUrl(proxyUrlRaw);
}

// ISP DPI (VN → api.anthropic.com) RSTs Node's default TLS ClientHello curve
// list; restricting to standard curves avoids DPI RSTs while keeping
// prime256v1/secp384r1 for AWS OIDC (Kiro OAuth) which rejects X25519-only.
const TLS_ECDH_CURVE = process.env.NINEROUTER_TLS_ECDH_CURVE || "X25519:prime256v1:secp384r1";

// autoSelectFamilyAttemptTimeout = happy eyeballs (RFC 8305): race both address
// families, fall over in 500ms (#5767) — replaces the old global ipv4first flag, which fixed
// one broken-family network by breaking the other (see claude-code#20240).
// requestTls must stay TLS-options-only (connect-level options belong in `connect`).
const EYEBALLS_CONNECT = { autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 500 };
function buildConnectOptions(insecure) {
  return { ...EYEBALLS_CONNECT, ecdhCurve: TLS_ECDH_CURVE, ...(insecure ? { rejectUnauthorized: false } : {}) };
}

function evictOldest(cacheMap) {
  if (cacheMap.size >= MEMORY_CONFIG.proxyDispatchersMaxSize) {
    cacheMap.delete(cacheMap.keys().next().value);
  }
}

async function getOrCreateDirectAgent(key, insecure, keepAliveTimeout, keepAliveMaxTimeout) {
  const cached = directDispatchers.get(key);
  if (cached) return cached;
  const { Agent } = await import("undici");
  evictOldest(directDispatchers);
  const agent = new Agent({
    connect: buildConnectOptions(insecure),
    keepAliveTimeout,
    keepAliveMaxTimeout,
  });
  directDispatchers.set(key, agent);
  return agent;
}

/**
 * Shared direct dispatcher with capped keep-alive TTL. Prevents undici from
 * reusing idle sockets that upstream edges (NVIDIA NIM, Cloudflare) silently
 * dropped without sending a TCP RST.
 */
export function getDirectDispatcher(insecure = false, targetUrl = "") {
  const { keepAliveTimeout, keepAliveMaxTimeout } = resolveKeepAliveTimeouts(targetUrl);
  const key = `direct::${insecure ? "insecure" : "secure"}::${keepAliveTimeout}::${keepAliveMaxTimeout}`;
  return getOrCreateDirectAgent(key, insecure, keepAliveTimeout, keepAliveMaxTimeout);
}

/**
 * No-keep-alive retry dispatcher (`keepAliveTimeout: 1ms`) — guarantees a fresh
 * TCP/TLS connection after a poisoned pooled socket or a connect timeout.
 */
export function getFreshRetryDispatcher(insecure = false) {
  const key = `fresh::${insecure ? "insecure" : "secure"}`;
  return getOrCreateDirectAgent(
    key,
    insecure,
    FRESH_RETRY_KEEPALIVE_TIMEOUT_MS,
    FRESH_RETRY_KEEPALIVE_TIMEOUT_MS
  );
}

/**
 * Create proxy or direct dispatcher lazily (undici-compatible).
 * Always returns a dispatcher — the direct path needs the custom Agent too,
 * otherwise the default global agent's ClientHello gets RST-ed by DPI.
 */
async function getDispatcher(proxyUrl, insecure = false, forceFreshSocket = false, targetUrl = "") {
  const normalized = normalizeProxyUrl(proxyUrl);
  if (!normalized) {
    return forceFreshSocket ? getFreshRetryDispatcher(insecure) : getDirectDispatcher(insecure, targetUrl);
  }

  const key = `${normalized}::${insecure ? "insecure" : "secure"}`;
  if (!proxyDispatchers.has(key)) {
    // Evict oldest entry if max size reached
    if (proxyDispatchers.size >= MEMORY_CONFIG.proxyDispatchersMaxSize) {
      proxyDispatchers.delete(proxyDispatchers.keys().next().value);
    }
    const { ProxyAgent } = await import("undici");
    const dispatcher = new ProxyAgent({
      uri: normalized,
      connect: EYEBALLS_CONNECT,
      requestTls: { ecdhCurve: TLS_ECDH_CURVE, ...(insecure ? { rejectUnauthorized: false } : {}) },
    });
    proxyDispatchers.set(key, dispatcher);
  }

  return proxyDispatchers.get(key);
}

function isBodyReplaySafe(body) {
  return !(body && typeof body.getReader === "function" && body.locked);
}

async function fetchWithTlsFallback(url, options, proxyUrl, forceFreshSocket = false) {
  try {
    // Protocol adapters may need Node's HTTP/1 transport on the direct path.
    // Keep proxy/no-proxy resolution and strict-proxy enforcement here.
    if (!proxyUrl && options.directFetch) return await options.directFetch(url, options);
    const dispatcher = await getDispatcher(proxyUrl, false, forceFreshSocket, url);
    return await rawFetch(url, { ...options, dispatcher });
  } catch (err) {
    const isStrictSsl = options.strictTls === true || process.env.STRICT_SSL === "true" || process.env.STRICT_SSL === "1";
    // #5095: insecure TLS fallback is strictly opt-in via ALLOW_INSECURE_TLS_FALLBACK=true
    const allowInsecureTls = process.env.ALLOW_INSECURE_TLS_FALLBACK === "true" || process.env.ALLOW_INSECURE_TLS_FALLBACK === "1";
    if (!isStrictSsl && allowInsecureTls && isTlsCertError(err)) {
      if (!isBodyReplaySafe(options.body)) {
        throw err;
      }
      // ponytail: in-memory insecure agent fallback for self-signed MITM corporate/antivirus certs
      console.warn(`[ProxyFetch] TLS cert verification failed (${err.cause?.code || err.code}), retrying with insecure TLS: ${url}`);
      const insecureDispatcher = await getDispatcher(proxyUrl, true, forceFreshSocket, url);
      return await rawFetch(url, { ...options, dispatcher: insecureDispatcher });
    }

    // Stale keep-alive recovery: a pooled socket died before returning headers. Replay
    // once on the fresh-socket dispatcher instead of waiting out the connect timeout.
    if (
      !proxyUrl
      && !forceFreshSocket
      && !options.directFetch
      && !options.signal?.aborted
      && isBodyReplaySafe(options.body)
      && isFreshSocketReplayEnabled()
      && isStaleSocketError(err)
    ) {
      dbg("FETCH", `stale keep-alive socket (${err.cause?.code || err.code || err.message}), retrying on fresh socket: ${url}`);
      return await fetchWithTlsFallback(url, options, proxyUrl, true);
    }
    throw err;
  }
}

function getBypassAgent(https, realIP, hostname) {
  const key = `${realIP}::${hostname}`;
  if (!bypassAgents.has(key)) {
    const agent = new https.Agent({
      keepAlive: true,
      keepAliveMsecs: 60000,
      maxSockets: 32,
      maxFreeSockets: 10,
      timeout: 120000,
    });
    bypassAgents.set(key, agent);
  }
  return bypassAgents.get(key);
}

function evictBypassAgent(realIP, hostname) {
  const key = `${realIP}::${hostname}`;
  const agent = bypassAgents.get(key);
  if (agent) {
    try { agent.destroy?.(); } catch {}
    bypassAgents.delete(key);
  }
  evictBypassH2Session(`${realIP}:${HTTPS_PORT}:${hostname}`);
}

const H2_FORBIDDEN_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "upgrade",
  "host",
]);

function normalizeHeadersForH2(headersInit) {
  const out = {};
  if (!headersInit) return out;
  const entries = headersInit instanceof Headers
    ? [...headersInit.entries()]
    : Array.isArray(headersInit)
      ? headersInit
      : Object.entries(headersInit);
  for (const [k, v] of entries) {
    if (v === undefined || v === null) continue;
    const lower = String(k).toLowerCase();
    if (lower.startsWith(":") || H2_FORBIDDEN_HEADERS.has(lower)) continue;
    out[lower] = Array.isArray(v) ? v.map(String) : String(v);
  }
  return out;
}

function evictBypassH2Session(poolKey) {
  const entry = bypassH2Sessions.get(poolKey);
  if (!entry) return;
  if (entry.pingTimer) {
    clearInterval(entry.pingTimer);
    entry.pingTimer = null;
  }
  if (bypassH2Sessions.get(poolKey) === entry) {
    bypassH2Sessions.delete(poolKey);
  }
  try {
    if (entry.client && !entry.client.destroyed) {
      entry.client.destroy();
    }
  } catch {}
}

export function getBypassH2PoolSizeForTests() {
  return bypassH2Sessions.size;
}

async function getBypassH2Session(http2, tls, realIP, port, servername) {
  const poolKey = `${realIP}:${port}:${servername}`;
  const existing = bypassH2Sessions.get(poolKey);
  if (existing) {
    if (existing.client && !existing.client.destroyed && !existing.client.closed) {
      existing.lastUsed = Date.now();
      return existing.client;
    }
    if (existing.connectingPromise) {
      return existing.connectingPromise;
    }
    evictBypassH2Session(poolKey);
  }

  let resolveSession, rejectSession;
  const connectingPromise = new Promise((resolve, reject) => {
    resolveSession = resolve;
    rejectSession = reject;
  });

  const entry = {
    client: null,
    connectingPromise,
    lastUsed: Date.now(),
    pingTimer: null,
  };
  bypassH2Sessions.set(poolKey, entry);

  let settled = false;
  const settleError = (err) => {
    evictBypassH2Session(poolKey);
    if (!settled) {
      settled = true;
      rejectSession(err);
    }
  };

  try {
    const client = http2.connect(`https://${servername}`, {
      createConnection: () => tls.connect({
        host: realIP,
        port,
        servername,
        ALPNProtocols: ["h2"],
        rejectUnauthorized: true,
      }),
    });

    client.once("connect", () => {
      if (bypassH2Sessions.get(poolKey) !== entry) {
        try { client.destroy(); } catch {}
        return;
      }
      entry.client = client;
      entry.connectingPromise = null;
      entry.pingTimer = setInterval(() => {
        if (client.destroyed || client.closed) {
          evictBypassH2Session(poolKey);
          return;
        }
        try {
          let pong = false;
          const pingTimeout = setTimeout(() => {
            if (!pong) {
              evictBypassH2Session(poolKey);
            }
          }, H2_PING_TIMEOUT_MS);
          if (pingTimeout.unref) pingTimeout.unref();
          client.ping((pingErr) => {
            pong = true;
            clearTimeout(pingTimeout);
            if (pingErr) {
              evictBypassH2Session(poolKey);
            }
          });
        } catch {
          evictBypassH2Session(poolKey);
        }
      }, H2_PING_INTERVAL_MS);
      if (entry.pingTimer.unref) entry.pingTimer.unref();

      if (!settled) {
        settled = true;
        resolveSession(client);
      }
    });

    client.once("goaway", () => {
      settleError(new Error(`HTTP/2 GOAWAY from ${servername}`));
    });
    client.once("error", (err) => {
      settleError(err);
    });
    client.once("close", () => {
      settleError(new Error(`HTTP/2 session closed for ${servername}`));
    });
  } catch (err) {
    settleError(err);
  }

  return connectingPromise;
}

async function createBypassHttp2Request(parsedUrl, realIP, options) {
  const [http2Module, tlsModule] = await Promise.all([import("node:http2"), import("node:tls")]);
  const http2 = http2Module.default ?? http2Module;
  const tls = tlsModule.default ?? tlsModule;
  const port = parsedUrl.port ? Number(parsedUrl.port) : HTTPS_PORT;
  const poolKey = `${realIP}:${port}:${parsedUrl.hostname}`;

  if (options.signal?.aborted) {
    throw options.signal.reason || new DOMException("Aborted", "AbortError");
  }

  const client = await getBypassH2Session(http2, tls, realIP, port, parsedUrl.hostname);

  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(options.signal.reason || new DOMException("Aborted", "AbortError"));
      return;
    }

    let reqStream = null;
    let settled = false;
    const onAbort = () => {
      try { reqStream?.close?.(http2.constants?.NGHTTP2_CANCEL || 0x8); } catch {}
      try { reqStream?.destroy?.(); } catch {}
      if (!settled) {
        settled = true;
        reject(options.signal?.reason || new DOMException("Aborted", "AbortError"));
      }
    };
    options.signal?.addEventListener?.("abort", onAbort, { once: true });

    const cleanup = () => {
      options.signal?.removeEventListener?.("abort", onAbort);
    };

    try {
      const h2Headers = {
        ":method": (options.method || "POST").toUpperCase(),
        ":path": parsedUrl.pathname + parsedUrl.search,
        ":authority": parsedUrl.hostname,
        ":scheme": "https",
        ...normalizeHeadersForH2(options.headers),
      };
      reqStream = client.request(h2Headers);

      reqStream.once("response", (headers) => {
        if (settled) return;
        settled = true;
        cleanup();
        const status = Number(headers[":status"] || 200);
        const resHeaders = new Headers();
        for (const [k, v] of Object.entries(headers || {})) {
          if (k.startsWith(":")) continue;
          if (k === "connection" || k === "keep-alive" || k === "transfer-encoding") continue;
          if (Array.isArray(v)) v.forEach((x) => resHeaders.append(k, String(x)));
          else if (v != null) resHeaders.set(k, String(v));
        }
        resolve(
          new Response(Readable.toWeb(reqStream), {
            status,
            headers: resHeaders,
          })
        );
      });

      reqStream.once("error", (err) => {
        cleanup();
        evictBypassH2Session(poolKey);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      if (options.body) {
        reqStream.write(typeof options.body === "string" ? options.body : JSON.stringify(options.body));
      }
      reqStream.end();
    } catch (err) {
      cleanup();
      evictBypassH2Session(poolKey);
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
}

async function shouldPreferHttp1BypassForMockedTests() {
  try {
    const [httpsMod, h2Mod] = await Promise.all([
      import("https"),
      import("node:http2"),
    ]);
    const h1 = httpsMod.default ?? httpsMod;
    const h2 = h2Mod.default ?? h2Mod;
    const httpsMocked = typeof h1?.request === "function" && (typeof h1?.get !== "function" || typeof h1?.createServer !== "function");
    const h2Mocked = typeof h2?.connect === "function" && typeof h2?.getDefaultSettings !== "function";
    return httpsMocked && !h2Mocked;
  } catch {
    return false;
  }
}

/**
 * Create HTTPS request with HTTP/1.1 socket connection pooling (bypass DNS fallback)
 */
async function createBypassHttp1Request(parsedUrl, realIP, options) {
  const httpsModule = await import("https");
  // CJS modules expose exports via .default in ESM dynamic import context
  const https = httpsModule.default ?? httpsModule;

  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(options.signal.reason || new DOMException("Aborted", "AbortError"));
      return;
    }

    let req = null;
    const onAbort = () => {
      try { req?.destroy(); } catch {}
      reject(options.signal?.reason || new DOMException("Aborted", "AbortError"));
    };
    options.signal?.addEventListener?.("abort", onAbort, { once: true });

    const cleanup = () => {
      options.signal?.removeEventListener?.("abort", onAbort);
    };

    const agent = typeof https.Agent === "function" ? getBypassAgent(https, realIP, parsedUrl.hostname) : undefined;
    const reqOptions = {
      host: realIP,
      port: HTTPS_PORT,
      servername: parsedUrl.hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: options.method || "POST",
      headers: {
        ...options.headers,
        Host: parsedUrl.hostname,
        Connection: "keep-alive",
      },
      agent,
      rejectUnauthorized: true,
    };

    try {
      req = https.request(reqOptions, (res) => {
        cleanup();
        if (res.socket && typeof res.socket.setNoDelay === "function") {
          res.socket.setNoDelay(true);
        }
        const resHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers || {})) {
          if (Array.isArray(v)) v.forEach((x) => resHeaders.append(k, String(x)));
          else if (v != null) resHeaders.set(k, String(v));
        }
        resolve(
          new Response(Readable.toWeb(res), {
            status: res.statusCode,
            statusText: res.statusMessage || "",
            headers: resHeaders,
          })
        );
      });

      req.on("error", (err) => {
        cleanup();
        reject(err);
      });

      if (options.body) {
        req.write(typeof options.body === "string" ? options.body : JSON.stringify(options.body));
      }
      req.end();
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

/**
 * Create HTTPS request with multiplexed HTTP/2 pool and automatic HTTP/1.1 fallback (bypass DNS)
 */
async function createBypassRequest(parsedUrl, realIP, options) {
  if (process.env.PROXY_FETCH_BYPASS_H2 === "false" || (await shouldPreferHttp1BypassForMockedTests())) {
    return createBypassHttp1Request(parsedUrl, realIP, options);
  }
  try {
    return await createBypassHttp2Request(parsedUrl, realIP, options);
  } catch (h2Err) {
    if (options.signal?.aborted || h2Err?.name === "AbortError") {
      throw h2Err;
    }
    dbg("FETCH", `H2 bypass failed (${h2Err?.message || h2Err}), falling back to HTTP/1.1: ${parsedUrl.hostname}`);
    return createBypassHttp1Request(parsedUrl, realIP, options);
  }
}

const CLOUDCODE_HOSTS = new Set([
  "cloudcode-pa.googleapis.com",
  "daily-cloudcode-pa.googleapis.com",
]);

function isCloudCodeHost(targetUrl) {
  try {
    const hostname = new URL(targetUrl).hostname.toLowerCase();
    return CLOUDCODE_HOSTS.has(hostname) || hostname.endsWith(".cloudcode-pa.googleapis.com");
  } catch {
    return false;
  }
}

export function isAntigravityTlsImpersonationEnabled(options = {}, proxyOptions = null) {
  return (
    process.env.ANTIGRAVITY_TLS_IMPERSONATION === "true" ||
    process.env.ANTIGRAVITY_TLS_IMPERSONATION === "1" ||
    options?.antigravityTlsImpersonation === true ||
    proxyOptions?.antigravityTlsImpersonation === true
  );
}

async function getCloudCodeWreqSession(proxyUrl = "") {
  const key = proxyUrl ? safeProxyHost(proxyUrl) : "";
  if (!wreqCloudCodeSessions.has(key)) {
    if (wreqCloudCodeSessions.size >= WREQ_SESSIONS_MAX) {
      const oldestKey = wreqCloudCodeSessions.keys().next().value;
      const oldest = wreqCloudCodeSessions.get(oldestKey);
      wreqCloudCodeSessions.delete(oldestKey);
      oldest?.then?.((s) => s?.close?.()).catch(() => {});
    }
    const promise = (async () => {
      const { loadRuntimeDep } = await import("../services/lazyRuntime.js");
      const wreq = await loadRuntimeDep("wreq-js");
      if (typeof wreq?.createSession !== "function") {
        throw new Error("wreq-js runtime is missing createSession");
      }
      return await wreq.createSession({
        ...(proxyUrl ? { proxy: proxyUrl } : {}),
      });
    })().catch((err) => {
      wreqCloudCodeSessions.delete(key);
      throw err;
    });
    wreqCloudCodeSessions.set(key, promise);
  }
  return wreqCloudCodeSessions.get(key);
}

async function tryCloudCodeWreqFetch(targetUrl, options, proxyUrl) {
  try {
    const session = await getCloudCodeWreqSession(proxyUrl);
    const headersInit = options.headers || {};
    const headers = headersInit instanceof Headers
      ? Object.fromEntries(headersInit.entries())
      : { ...headersInit };
    const wreqOpts = {
      method: options.method || "POST",
      headers,
      redirect: "follow",
      ...(options.body !== undefined ? { body: options.body } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    };
    const res = await session.fetch(targetUrl, wreqOpts);
    const resHeaders = new Headers();
    res.headers?.forEach?.((value, key) => resHeaders.set(key, value));
    if (proxyUrl) resHeaders.set("x-9r-proxy-via", safeProxyHost(proxyUrl));
    return new Response(res.body, { status: res.status, statusText: res.statusText || "", headers: resHeaders });
  } catch (err) {
    dbg("TLS", `CloudCode wreq-js TLS impersonation fallback (${err?.message || err})`);
    return null;
  }
}

export async function proxyAwareFetch(url, options = {}, proxyOptions = null) {
  // Keep the spoofed Claude Code version current (new models require a minimum CLI version).
  // Refresh in the background: the request uses the version already known, so an
  // unreachable npm registry can never add latency to the chat path.
  if (hasClaudeCliHeader(options?.headers)) {
    void ensureClaudeCliVersion(rawFetch);
    options = { ...options, headers: applyClaudeCliVersion(options.headers) };
  }
  const targetUrl = typeof url === "string" ? url : url.toString();

  // Vercel relay: forward request via relay headers
  const vercelRelayUrl = normalizeString(proxyOptions?.vercelRelayUrl);
  if (vercelRelayUrl) {
    const parsed = new URL(targetUrl);
    const baseHeaders = options.headers instanceof Headers
      ? Object.fromEntries(options.headers.entries())
      : { ...(options.headers || {}) };
    const relayHeaders = {
      ...baseHeaders,
      "x-relay-target": `${parsed.protocol}//${parsed.host}`,
      "x-relay-path": `${parsed.pathname}${parsed.search}`,
    };
    try {
      const res = await rawFetch(vercelRelayUrl, { ...options, headers: relayHeaders });
      if (!res.ok && (res.status === 502 || res.status === 504) && proxyOptions?.strictProxy !== true) {
        console.warn(`[ProxyFetch] Relay returned ${res.status} (gateway/timeout), falling back to direct fetch`);
      } else {
        return trackProxiedResponse(res, options, proxyOptions?.proxyPoolId, vercelRelayUrl);
      }
    } catch (relayErr) {
      if (proxyOptions?.strictProxy === true) {
        throw new Error(`[ProxyFetch] Relay required but failed (strictProxy=true): ${relayErr.message}`);
      }
      console.warn(`[ProxyFetch] Relay network error, falling back to direct: ${relayErr.message}`);
    }
  }

  const connectionProxyUrl = resolveConnectionProxyUrl(targetUrl, proxyOptions);
  const envProxyUrl = connectionProxyUrl ? null : normalizeProxyUrl(getEnvProxyUrl(targetUrl));
  const proxyUrl = connectionProxyUrl || envProxyUrl;
  const forceFreshSocket = proxyOptions?.forceFreshSocket === true || options?.forceFreshSocket === true;

  // Opt-in wreq-js TLS fingerprint impersonation for CloudCode (disabled by default)
  if (isCloudCodeHost(targetUrl) && isAntigravityTlsImpersonationEnabled(options, proxyOptions)) {
    const wreqRes = await tryCloudCodeWreqFetch(targetUrl, options, proxyUrl);
    if (wreqRes) {
      return proxyUrl ? trackProxiedResponse(wreqRes, options, proxyOptions?.proxyPoolId, proxyUrl) : wreqRes;
    }
  }

  // Protocol adapters that own their transport (wreq-js TLS impersonation)
  // cannot use an undici dispatcher: they must drive the proxy themselves.
  // Only adapters that declare `proxyCapable` opt in — any other adapter
  // ignores the proxy URL and would leave over the direct interface, so they
  // keep the undici path below.
  if (proxyUrl && options?.directFetch?.proxyCapable === true) {
    try {
      const res = await options.directFetch(url, { ...options, proxyUrl }, proxyUrl);
      // Reported only after the adapter that holds the tunnel returned.
      const via = res?.headers?.get?.("x-9r-proxy-via");
      dbg("PROXY", `PROXY ROUTING VERIFIED | ${safeTargetHost(targetUrl)} | transport=adapter | proxy=${via || safeProxyHost(proxyUrl)} | status=${res?.status}`);
      return trackProxiedResponse(res, options, proxyOptions?.proxyPoolId, proxyUrl);
    } catch (err) {
      if (proxyOptions?.strictProxy === true) {
        throw new Error(`[ProxyFetch] Proxy required but failed (strictProxy=true): ${err.message}`);
      }
      throw err;
    }
  }

  // MITM DNS bypass: for known MITM-intercepted hosts, resolve real IP to avoid DNS spoof
  if (shouldBypassMitmDns(targetUrl)) {
    if (proxyUrl) {
      // Proxy resolves DNS externally (not affected by /etc/hosts) — use proxy directly
      try {
        const res = await fetchWithTlsFallback(url, options, proxyUrl, forceFreshSocket);
        return trackProxiedResponse(res, options, proxyOptions?.proxyPoolId, proxyUrl);
      } catch (proxyError) {
        if (proxyOptions?.strictProxy === true) {
          throw new Error(`[ProxyFetch] Proxy required but failed (strictProxy=true): ${proxyError.message}`);
        }
        console.warn(`[ProxyFetch] Proxy failed, falling back to direct bypass: ${proxyError.message}`);
      }
    }
    // No proxy — only bypass DNS when OS lookup is actually spoofed to loopback (/etc/hosts MITM)
    try {
      const parsedUrl = new URL(targetUrl);
      if (await isHostsSpoofed(parsedUrl.hostname)) {
        const realIP = await resolveRealIP(parsedUrl.hostname);
        if (realIP) {
          try {
            return await createBypassRequest(parsedUrl, realIP, options);
          } catch (bypassErr) {
            if (!options.signal?.aborted && isBodyReplaySafe(options.body) && isStaleSocketError(bypassErr)) {
              evictBypassAgent(realIP, parsedUrl.hostname);
              return await createBypassRequest(parsedUrl, realIP, options);
            }
            throw bypassErr;
          }
        }
      }
    } catch (error) {
      console.warn(`[ProxyFetch] MITM bypass failed: ${error.message}`);
    }
  }

  if (proxyUrl) {
    try {
      const res = await fetchWithTlsFallback(url, options, proxyUrl, forceFreshSocket);
      return trackProxiedResponse(res, options, proxyOptions?.proxyPoolId, proxyUrl);
    } catch (proxyError) {
      // If strictProxy is enabled, fail hard instead of falling back to direct
      if (proxyOptions?.strictProxy === true) {
        throw new Error(`[ProxyFetch] Proxy required but failed (strictProxy=true): ${proxyError.message}`);
      }
      console.warn(`[ProxyFetch] Proxy failed, falling back to direct: ${proxyError.message}`);
      return fetchWithTlsFallback(url, options, null, forceFreshSocket);
    }
  }

  // Strict mode means "never leave over the direct IP". Reaching here with a
  // proxy configured but unresolved is exactly that case — an inactive or
  // empty pool, or every proxy removed — so refuse instead of silently
  // exposing the real address (#4333). The catch blocks above only cover a
  // proxy that was actually tried.
  //
  // Gate on a proxy being *intended*: callers like the Qoder executor set
  // strictProxy to mean "do not replay this request directly if the proxy
  // fails" (a replayed COSY signature returns 403), not "a proxy is required".
  // With nothing configured they must keep working.
  const proxyIntended = proxyOptions?.proxyPoolId
    || proxyOptions?.enabled === true
    || proxyOptions?.connectionProxyEnabled === true
    || !!normalizeString(proxyOptions?.url ?? proxyOptions?.connectionProxyUrl);
  if (proxyOptions?.strictProxy === true && proxyIntended) {
    throw new Error("[ProxyFetch] Proxy required but none resolved (strictProxy=true)");
  }

  // got-scraping disabled — use native fetch directly
  // (Re-enable per-host by wrapping with tryGotScrapingFetch when needed)
  return fetchWithTlsFallback(url, options, null, forceFreshSocket);
}

/**
 * Patched global fetch with env-proxy support and MITM DNS bypass
 */
async function patchedFetch(url, options = {}) {
  return proxyAwareFetch(url, options, null);
}

// Idempotency guard — only patch once to avoid wrapping multiple times
if (globalThis.fetch !== patchedFetch) {
  globalThis.fetch = patchedFetch;
}

export default patchedFetch;
