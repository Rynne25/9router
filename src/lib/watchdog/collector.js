import { getConsoleLogEntries, getConsoleLogs, initConsoleLogCapture } from "@/lib/consoleLogBuffer";
import { getRecentLogs, getUsageHistory } from "@/lib/usageDb";
import { getErrorEvents, getErrorSummary } from "@/lib/db/repos/errorEventsRepo.js";
import { getProviderConnections, getSettings } from "@/lib/localDb";
import { getAIStudio2ApiConfig } from "@/lib/aistudio2apiClient";
import { getAIStudio2ApiManagerStatus } from "@/lib/aistudio2apiManager";
import { DEFAULT_HEADROOM_URL, getHeadroomStatus } from "@/lib/headroom/detect";
import { getPxpipeStatus } from "@/lib/pxpipe/service.js";
import { getTunnelStatus, getTailscaleStatus } from "@/lib/tunnel";

const WINDOW_MS = 15 * 60 * 1000;
const SLOW_REQUEST_MS = 15000;

/**
 * Strip tokens, API keys, cookies, and passwords before persisting or sending to any LLM.
 */
export function redactSecrets(input) {
  if (input == null) return "";
  return String(input)
    .replace(/(Bearer\s+)[A-Za-z0-9._\-~+/]+=*/gi, "$1[REDACTED]")
    .replace(/\b(sk-[A-Za-z0-9_\-]{12,}|AIza[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z\-]{12,})\b/g, "[REDACTED_KEY]")
    .replace(/("(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|cookie|authorization|secret)"\s*:\s*")([^"]+)(")/gi, "$1[REDACTED]$3")
    .replace(/((?:api[_-]?key|token|password|secret)=)([^&\s]+)/gi, "$1[REDACTED]");
}

function truncateText(text, maxLen = 280) {
  const clean = redactSecrets(text).replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

function parseTimestampMs(value) {
  if (!value) return 0;
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeConsoleEntry(rawEntry, nowMs = Date.now()) {
  if (!rawEntry) return null;
  if (typeof rawEntry === "object") {
    const message = String(rawEntry.message || "").trim();
    if (!message) return null;
    return {
      timestamp: rawEntry.timestamp || new Date(nowMs).toISOString(),
      level: String(rawEntry.level || "log").toLowerCase(),
      message,
    };
  }
  if (typeof rawEntry === "string") {
    const text = rawEntry.trim();
    if (!text) return null;
    let level = "log";
    if (/\[ERROR\]|❌|\bERROR:/i.test(text)) level = "error";
    else if (/\[WARN(?:ING)?\]|⚠️|\bWARN:/i.test(text)) level = "warn";
    return {
      timestamp: new Date(nowMs).toISOString(),
      level,
      message: text,
    };
  }
  return null;
}

export function normalizeRequestLogEntry(rawEntry) {
  if (!rawEntry) return null;
  if (typeof rawEntry === "object") {
    const rawStatus = String(rawEntry.status ?? rawEntry.statusCode ?? "200")
      .trim()
      .toLowerCase();
    const numericStatus = Number(rawStatus);
    const status = Number.isFinite(numericStatus)
      ? numericStatus
      : rawStatus === "error" || rawStatus === "failed"
        ? 500
        : 200;
    return {
      timestamp: rawEntry.timestamp || rawEntry.createdAt || null,
      provider: String(rawEntry.provider || "unknown").toLowerCase(),
      model: rawEntry.model || "unknown",
      status,
      duration: Number(rawEntry.duration ?? rawEntry.durationMs ?? rawEntry.latency ?? 0) || 0,
      error: rawEntry.error || rawEntry.errorMessage || "",
    };
  }
  if (typeof rawEntry === "string") {
    // Format from usageRepo.getRecentLogs: "DD-MM-YYYY HH:mm:ss | model | PROVIDER | account | sent | received | status"
    const parts = rawEntry.split("|").map((s) => s.trim());
    if (parts.length < 7) return null;
    const [datePart, modelPart, providerPart, , , , statusPart] = parts;
    const m = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(datePart);
    let isoTs = null;
    if (m) {
      const [, dd, mm, yyyy, hh, min, ss] = m;
      const dt = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(min),
        Number(ss)
      );
      if (!Number.isNaN(dt.getTime())) isoTs = dt.toISOString();
    }
    const rawStatus = String(statusPart || "200").toLowerCase();
    const numericStatus = Number(rawStatus);
    const status = Number.isFinite(numericStatus)
      ? numericStatus
      : rawStatus === "error" || rawStatus === "failed"
        ? 500
        : 200;
    return {
      timestamp: isoTs,
      provider: String(providerPart || "unknown").toLowerCase(),
      model: modelPart || "unknown",
      status,
      duration: 0,
      error: "",
    };
  }
  return null;
}

const BENIGN_RECOVERED_FAILOVER_PATTERNS = [
  /\[(RETRY|FAILOVER|FALLBACK)\].*(succeed|recover|next account|switching|rotat)/i,
  /\b(trying next account|switching to next account|fallback succeeded|failover recovered|rotat(?:ed|ing) to next account)\b/i,
  /\b(request aborted by client|client disconnected cleanly|ERR_STREAM_PREMATURE_CLOSE)\b/i,
];

export function isBenignRecoveredFailoverLog(message) {
  if (!message || typeof message !== "string") return false;
  return BENIGN_RECOVERED_FAILOVER_PATTERNS.some((re) => re.test(message));
}

function collectConsoleLayer(nowMs) {
  initConsoleLogCapture();
  const structuredEntries =
    typeof getConsoleLogEntries === "function" ? getConsoleLogEntries() : [];
  const rawList =
    Array.isArray(structuredEntries) && structuredEntries.length > 0
      ? structuredEntries
      : getConsoleLogs() || [];
  const sinceMs = nowMs - WINDOW_MS;
  const recentErrors = [];
  const recentWarns = [];
  const repeatedMap = new Map();

  for (const rawEntry of rawList) {
    const entry = normalizeConsoleEntry(rawEntry, nowMs);
    if (!entry) continue;
    const msg = String(entry.message || "");
    // Never inspect Watchdog's own log lines to eliminate self-triggering feedback loops.
    if (msg.includes("[Watchdog]")) continue;
    // Ignore benign recovered failover / client-abort notices so normal rotation doesn't spike CONSOLE_ERROR_SPIKE.
    if (isBenignRecoveredFailoverLog(msg)) continue;
    const ts = parseTimestampMs(entry.timestamp);
    if (ts && ts < sinceMs) continue;

    const level = String(entry.level || "").toLowerCase();
    if (level === "error" || level === "warn") {
      const normalized = truncateText(msg, 260);
      const item = {
        timestamp: entry.timestamp || new Date(nowMs).toISOString(),
        level,
        message: normalized,
      };
      if (level === "error") recentErrors.push(item);
      else recentWarns.push(item);

      const sigKey = `${level}:${normalized.slice(0, 90)}`;
      repeatedMap.set(sigKey, (repeatedMap.get(sigKey) || 0) + 1);
    }
  }

  const repeatedPatterns = [...repeatedMap.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([pattern, count]) => ({ pattern, count }));

  return {
    enabled: true,
    windowMinutes: 15,
    errorCount: recentErrors.length,
    warnCount: recentWarns.length,
    recentErrors: recentErrors.slice(-20),
    recentWarns: recentWarns.slice(-12),
    repeatedPatterns,
  };
}

async function collectRequestLayer(nowMs) {
  const sinceMs = nowMs - WINDOW_MS;
  const sinceIso = new Date(sinceMs).toISOString();
  const [usageRows, recentLogs, errorSummary, recentErrorEvents] = await Promise.all([
    typeof getUsageHistory === "function"
      ? getUsageHistory({ startDate: sinceIso }).catch(() => [])
      : Promise.resolve([]),
    getRecentLogs(150).catch(() => []),
    getErrorSummary(WINDOW_MS).catch(() => []),
    getErrorEvents({ since: sinceMs, sinceMs: WINDOW_MS, limit: 30 }).catch(() => []),
  ]);

  const rawRequestSource =
    Array.isArray(usageRows) && usageRows.length > 0
      ? usageRows
      : Array.isArray(recentLogs)
        ? recentLogs
        : [];

  const windowLogs = rawRequestSource
    .map((raw) => normalizeRequestLogEntry(raw))
    .filter((entry) => {
      if (!entry) return false;
      const ts = parseTimestampMs(entry.timestamp);
      return Boolean(ts && ts >= sinceMs);
    });

  let totalRequests = windowLogs.length;
  let count4xx = 0;
  let count5xx = 0;
  let count429 = 0;
  let slowCount = 0;
  const latencies = [];
  const failedSamples = [];
  const byProvider = {};

  for (const log of windowLogs) {
    const status = Number(log?.status || log?.statusCode || 200);
    const duration = Number(log?.duration || log?.durationMs || 0);
    const provider = log?.provider || "unknown";
    const model = log?.model || "unknown";

    if (!byProvider[provider]) {
      byProvider[provider] = { total: 0, errors: 0, rateLimits: 0 };
    }
    byProvider[provider].total += 1;

    if (duration > 0) {
      latencies.push(duration);
      if (duration >= SLOW_REQUEST_MS) slowCount += 1;
    }

    if (status === 429) {
      count429 += 1;
      count4xx += 1;
      byProvider[provider].errors += 1;
      byProvider[provider].rateLimits += 1;
    } else if (status >= 500) {
      count5xx += 1;
      byProvider[provider].errors += 1;
    } else if (status >= 400) {
      count4xx += 1;
      byProvider[provider].errors += 1;
    }

    if (status >= 400 && failedSamples.length < 15) {
      failedSamples.push({
        timestamp: log.timestamp || log.createdAt || null,
        provider,
        model,
        status,
        durationMs: duration,
        error: truncateText(log.error || log.errorMessage || "", 200),
      });
    }
  }

  latencies.sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((sum, n) => sum + n, 0) / latencies.length)
      : 0;
  const p95LatencyMs =
    latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;

  const safeErrorEvents = (Array.isArray(recentErrorEvents) ? recentErrorEvents : []).slice(0, 20).map((ev) => ({
    timestamp: ev.timestamp,
    provider: ev.provider || "unknown",
    model: ev.model || "unknown",
    status: Number(ev.status || 0),
    reason: ev.reason || ev.classifiedAs || "unknown",
    message: truncateText(ev.message || "", 220),
  }));

  const safeErrorSummary = (Array.isArray(errorSummary) ? errorSummary : []).slice(0, 12).map((row) => ({
    provider: row.provider || "unknown",
    model: row.model || "unknown",
    reason: row.reason || row.classifiedAs || "unknown",
    count: Number(row.n || 0),
  }));

  const upstreamEventTotal = safeErrorSummary.reduce((sum, row) => sum + row.count, 0);
  const upstream429Count = safeErrorEvents.filter(
    (ev) => ev.status === 429 || String(ev.reason || "").toUpperCase().includes("RATE_LIMIT") || String(ev.reason || "").toUpperCase().includes("QUOTA")
  ).length;
  const upstream5xxCount = safeErrorEvents.filter((ev) => ev.status >= 500).length;

  const totalFailed = count4xx + count5xx;
  const errorRatePct = totalRequests > 0 ? Math.round((totalFailed / totalRequests) * 1000) / 10 : 0;

  return {
    enabled: true,
    windowMinutes: 15,
    totalRequests,
    count4xx,
    count5xx,
    count429,
    slowCount,
    avgLatencyMs,
    p95LatencyMs,
    errorRatePct,
    upstreamEventTotal,
    upstream429Count,
    upstream5xxCount,
    byProvider,
    failedSamples,
    errorSummary: safeErrorSummary,
    recentErrorEvents: safeErrorEvents,
  };
}

async function collectProvidersLayer(nowMs) {
  const connections = await getProviderConnections().catch(() => []);
  const byProvider = {};
  const brokenAccounts = [];
  const rateLimitedAccounts = [];
  const expiredTokens = [];

  for (const conn of connections || []) {
    const provider = conn.provider || "unknown";
    if (!byProvider[provider]) {
      byProvider[provider] = { total: 0, active: 0, healthy: 0, errored: 0, rateLimited: 0 };
    }
    const stats = byProvider[provider];
    stats.total += 1;

    if (conn.isActive === false) continue;
    stats.active += 1;

    const rateLimitedUntilMs = parseTimestampMs(conn.rateLimitedUntil);
    const activeModelLocks = Object.entries(conn).filter(
      ([k, v]) => k.startsWith("modelLock_") && parseTimestampMs(v) > nowMs
    );
    const hasModelScopedLockOnly =
      activeModelLocks.length > 0 &&
      !activeModelLocks.some(([k]) => k === "modelLock___all") &&
      (Number(conn.errorCode) === 429 || Number(conn.errorCode) === 403);
    const isRateLimited = rateLimitedUntilMs > nowMs || hasModelScopedLockOnly;
    const expiresAtMs = parseTimestampMs(conn.expiresAt);
    const isExpired =
      conn.authType === "oauth" &&
      expiresAtMs > 0 &&
      expiresAtMs <= nowMs &&
      !conn.refreshToken;
    const hasError =
      !hasModelScopedLockOnly &&
      (conn.testStatus === "unavailable" ||
        conn.testStatus === "error" ||
        Number(conn.consecutiveErrors || 0) >= 3 ||
        (Boolean(conn.lastError) && conn.testStatus !== "active"));

    if (isRateLimited) {
      stats.rateLimited += 1;
      rateLimitedAccounts.push({
        provider,
        name: conn.name || conn.email || conn.id,
        rateLimitedUntil: conn.rateLimitedUntil,
        errorCode: conn.errorCode || null,
      });
    }
    if (isExpired) {
      expiredTokens.push({
        provider,
        name: conn.name || conn.email || conn.id,
        expiresAt: conn.expiresAt,
      });
    }
    if (hasError) {
      stats.errored += 1;
      brokenAccounts.push({
        provider,
        name: conn.name || conn.email || conn.id,
        testStatus: conn.testStatus || "error",
        errorCode: conn.errorCode || null,
        lastError: truncateText(conn.lastError || "", 180),
      });
    }
    if (!isRateLimited && !hasError && !isExpired) {
      stats.healthy += 1;
    }
  }

  const fullyDownProviders = Object.entries(byProvider)
    .filter(([, s]) => s.active > 0 && s.healthy === 0)
    .map(([provider, s]) => ({
      provider,
      active: s.active,
      errored: s.errored,
      rateLimited: s.rateLimited,
    }));

  return {
    enabled: true,
    totalConnections: (connections || []).length,
    providerCount: Object.keys(byProvider).length,
    byProvider,
    fullyDownProviders,
    brokenAccounts: brokenAccounts.slice(0, 15),
    rateLimitedAccounts: rateLimitedAccounts.slice(0, 15),
    expiredTokens: expiredTokens.slice(0, 15),
  };
}

async function probeMitmSafe() {
  try {
    const mitm = await import("@/mitm/manager");
    const status = await mitm.getMitmStatus();
    return {
      running: Boolean(status?.running),
      dnsActive: Boolean(status?.dnsActive || status?.dnsConfigured),
      certExists: Boolean(status?.certExists),
      pid: status?.pid || null,
      error: null,
    };
  } catch (error) {
    return {
      running: false,
      dnsActive: false,
      certExists: false,
      pid: null,
      error: truncateText(error?.message || "MITM probe failed", 140),
    };
  }
}

async function collectSidecarsLayer(settings) {
  const headroomUrl = settings?.headroomUrl || DEFAULT_HEADROOM_URL;
  const headroomEnabled = Boolean(settings?.headroomEnabled);
  const [mitm, headroom, tunnel, tailscale, as2aCfg] = await Promise.all([
    probeMitmSafe(),
    headroomEnabled
      ? getHeadroomStatus(headroomUrl).catch((e) => ({ running: false, error: truncateText(e?.message, 120) }))
      : Promise.resolve({ enabled: false, running: false, installed: null }),
    settings?.tunnelEnabled
      ? getTunnelStatus().catch((e) => ({ running: false, error: truncateText(e?.message, 120) }))
      : Promise.resolve({ enabled: false, running: false }),
    settings?.tailscaleEnabled
      ? getTailscaleStatus().catch((e) => ({ running: false, error: truncateText(e?.message, 120) }))
      : Promise.resolve({ enabled: false, running: false }),
    getAIStudio2ApiConfig().catch(() => ({ origin: "http://127.0.0.1:2048", apiKey: "" })),
  ]);

  let aistudio2api = { running: false, origin: as2aCfg.origin };
  try {
    const mgr = await getAIStudio2ApiManagerStatus(as2aCfg.origin);
    aistudio2api = {
      running: Boolean(mgr?.running || mgr?.healthy || mgr?.reachable),
      installed: Boolean(mgr?.installed),
      origin: as2aCfg.origin,
      version: mgr?.version || null,
    };
  } catch {
    // Fallback lightweight ping
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${as2aCfg.origin.replace(/\/+$/, "")}/v1/models`, {
        signal: controller.signal,
        cache: "no-store",
      }).finally(() => clearTimeout(t));
      aistudio2api = { running: res.ok, origin: as2aCfg.origin, status: res.status };
    } catch (err) {
      aistudio2api = { running: false, origin: as2aCfg.origin, error: truncateText(err?.message, 120) };
    }
  }

  let pxpipe = { enabled: Boolean(settings?.pxpipeEnabled), running: false };
  try {
    const px = getPxpipeStatus();
    pxpipe = {
      enabled: Boolean(settings?.pxpipeEnabled),
      running: Boolean(px?.running || px?.healthy),
      installed: Boolean(px?.installed),
    };
  } catch {
    // ignore
  }

  const mem = process.memoryUsage();
  const runtime = {
    uptimeSec: Math.round(process.uptime()),
    heapUsedMB: Math.round(mem.heapUsed / (1024 * 1024)),
    heapTotalMB: Math.round(mem.heapTotal / (1024 * 1024)),
    rssMB: Math.round(mem.rss / (1024 * 1024)),
    nodeVersion: process.version,
    platform: process.platform,
  };

  return {
    enabled: true,
    mitm,
    headroom: {
      configured: Boolean(settings?.headroomEnabled),
      running: Boolean(headroom?.running || headroom?.available || headroom?.healthy),
      url: headroomUrl,
      error: headroom?.error || null,
    },
    pxpipe,
    tunnel: {
      configured: Boolean(settings?.tunnelEnabled),
      running: Boolean(tunnel?.running || tunnel?.connected),
      error: tunnel?.error || null,
    },
    tailscale: {
      configured: Boolean(settings?.tailscaleEnabled),
      running: Boolean(tailscale?.running || tailscale?.connected),
      error: tailscale?.error || null,
    },
    aistudio2api,
    runtime,
  };
}

/**
 * Collect 4-layer bounded telemetry snapshot from 9Router with zero LLM cost.
 */
export async function collectSystemTelemetry(config = {}) {
  const nowMs = Date.now();
  const sources = {
    consoleLogs: config?.sources?.consoleLogs !== false,
    requestErrors: config?.sources?.requestErrors !== false,
    providers: config?.sources?.providers !== false,
    sidecars: config?.sources?.sidecars !== false,
  };

  const settings = await getSettings().catch(() => ({}));

  const [requests, providers, sidecars] = await Promise.all([
    sources.requestErrors ? collectRequestLayer(nowMs) : Promise.resolve({ enabled: false }),
    sources.providers ? collectProvidersLayer(nowMs) : Promise.resolve({ enabled: false }),
    sources.sidecars ? collectSidecarsLayer(settings) : Promise.resolve({ enabled: false }),
  ]);

  const consoleLayer = sources.consoleLogs ? collectConsoleLayer(nowMs) : { enabled: false };

  return {
    collectedAt: new Date(nowMs).toISOString(),
    sources,
    console: consoleLayer,
    requests,
    providers,
    sidecars,
  };
}
