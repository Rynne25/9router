const http = require("http");
const https = require("https");

const DEFAULT_CHECK_INTERVAL_MS = 3000;
const DEFAULT_PROBE_TIMEOUT_MS = 4500;
const DEFAULT_FAILURE_THRESHOLD = 3;

function isTransientTimeoutReason(reason) {
  return reason === "timeout" || reason === "ETIMEDOUT";
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);

const TRANSPORT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EHOSTUNREACH",
  "ECONNABORTED",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_HEADERS_TIMEOUT",
  "ERR_SOCKET_CLOSED",
]);

function isLocalRouterBase(routerBase) {
  try {
    const parsed = new URL(String(routerBase || ""));
    return LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isRouterTransportError(error) {
  if (!error) return false;
  if (error.__mitmRouterDown === true) return true;
  if (error.name === "AbortError") return false;

  const code = error.code || error.cause?.code;
  if (code && TRANSPORT_ERROR_CODES.has(code)) {
    return true;
  }

  if (error.name === "TypeError" && /fetch failed/i.test(String(error.message || ""))) {
    return true;
  }

  return false;
}

function probeRouterHealth(routerBase, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let url;
    try {
      const base = String(routerBase || "http://localhost:20128").trim().replace(/\/+$/, "");
      url = new URL(`${base}/api/settings/require-login`);
    } catch (e) {
      finish({ ok: false, reason: `invalid-url:${e.message}` });
      return;
    }

    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        timeout: timeoutMs,
        ...(url.protocol === "https:" ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        res.resume();
        if (typeof res.statusCode === "number" && res.statusCode < 500) {
          finish({ ok: true, status: res.statusCode });
        } else {
          finish({ ok: false, reason: `http-${res.statusCode || "unknown"}` });
        }
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
      finish({ ok: false, reason: "timeout" });
    });

    req.on("error", (e) => {
      finish({ ok: false, reason: e?.code || e?.message || "request-error" });
    });

    req.end();
  });
}

function createRouterMonitor({
  routerBase,
  parentPid = null,
  isEnabledFn = () => true,
  isProcessAliveFn,
  probeFn = probeRouterHealth,
  onTeardown = () => {},
  onHealthyRecover = null,
  onUnhealthy = null,
  teardownOnUnhealthy = true,
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  probeTimeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
  failureThreshold = DEFAULT_FAILURE_THRESHOLD,
  logFn = () => {},
  errFn = () => {},
} = {}) {
  const resolveRouterBase = () => (typeof routerBase === "function" ? routerBase() : routerBase);
  const normalizedParentPid =
    Number.isInteger(parentPid) && parentPid > 0 ? parentPid : null;

  let routerHealthy = true;
  let consecutiveFailures = 0;
  let teardownTriggered = false;
  let parentExitHandled = false;
  let timer = null;
  let checking = false;
  const inFlight = new Set();

  function registerInFlight(entry) {
    if (!entry) return () => {};
    inFlight.add(entry);
    return () => {
      inFlight.delete(entry);
    };
  }

  function abortPreHeaderInFlight(reason) {
    let abortedCount = 0;
    for (const entry of Array.from(inFlight)) {
      try {
        if (typeof entry.canFallback === "function" && entry.canFallback()) {
          if (typeof entry.markRouterDown === "function") {
            entry.markRouterDown(reason);
          }
          entry.controller?.abort();
          abortedCount += 1;
        }
      } catch { /* ignore */ }
    }
    return abortedCount;
  }

  function triggerTeardown(reason) {
    if (!teardownOnUnhealthy || teardownTriggered) return;
    teardownTriggered = true;
    stop();
    try {
      onTeardown(reason);
    } catch (e) {
      errFn(`[Fail-Safe] Teardown callback failed: ${e?.message || e}`);
    }
  }

  function notifyUnhealthy(wasHealthy, reason) {
    if (!wasHealthy) return;
    if (typeof onUnhealthy === "function") {
      try { onUnhealthy(reason); } catch { /* ignore */ }
    }
  }

  function reportTransportFailure(reason = "transport-error") {
    if (!isEnabledFn() || teardownTriggered) return;
    const wasHealthy = routerHealthy;
    routerHealthy = false;
    abortPreHeaderInFlight(reason);
    if (!teardownOnUnhealthy && wasHealthy) {
      logFn(`⚡ [Fail-Safe] 9Router transport failure (${reason}) — passthrough active until recovery`);
      notifyUnhealthy(wasHealthy, reason);
    }
    if (!checking) {
      tick().catch(() => {});
    }
  }

  async function tick() {
    if (teardownTriggered || checking) return;
    checking = true;
    try {
      if (!isEnabledFn()) {
        routerHealthy = true;
        consecutiveFailures = 0;
        return;
      }

      const currentRouterBase = resolveRouterBase();

      if (
        normalizedParentPid &&
        typeof isProcessAliveFn === "function" &&
        isLocalRouterBase(currentRouterBase) &&
        !isProcessAliveFn(normalizedParentPid)
      ) {
        if (teardownOnUnhealthy) {
          const wasHealthy = routerHealthy;
          routerHealthy = false;
          const aborted = abortPreHeaderInFlight("parent-process-exited");
          logFn(`⚡ [Fail-Safe] 9Router parent process (PID ${normalizedParentPid}) exited — tearing down MITM${aborted > 0 ? ` (${aborted} pre-header fallback)` : ""}`);
          notifyUnhealthy(wasHealthy, "parent-process-exited");
          triggerTeardown("parent-process-exited");
          return;
        }
        if (!parentExitHandled) {
          parentExitHandled = true;
          const wasHealthy = routerHealthy;
          routerHealthy = false;
          const aborted = abortPreHeaderInFlight("parent-process-exited");
          if (wasHealthy) {
            logFn(`⚡ [Fail-Safe] 9Router parent process (PID ${normalizedParentPid}) exited — keeping :443 alive in passthrough while polling for restart${aborted > 0 ? ` (${aborted} pre-header fallback)` : ""}`);
            notifyUnhealthy(wasHealthy, "parent-process-exited");
          }
        }
      } else {
        parentExitHandled = false;
      }

      const probe = await probeFn(currentRouterBase, probeTimeoutMs);
      if (probe && probe.ok) {
        if (!routerHealthy) {
          logFn("✅ [Fail-Safe] 9Router health restored");
          if (typeof onHealthyRecover === "function") {
            try { onHealthyRecover(); } catch { /* ignore */ }
          }
        }
        routerHealthy = true;
        consecutiveFailures = 0;
        return;
      }

      const reason = probe?.reason || "router-unreachable";
      const wasHealthy = routerHealthy;
      consecutiveFailures += 1;

      // Transient probe timeouts while 9Router is under heavy load must not
      // immediately abort in-flight requests into direct passthrough (which
      // drains the IDE's main account). Require failureThreshold consecutive
      // timeouts before declaring the router unhealthy.
      if (isTransientTimeoutReason(reason) && consecutiveFailures < failureThreshold) {
        logFn(
          `⏳ [Fail-Safe] 9Router health probe timed out (${consecutiveFailures}/${failureThreshold}) — keeping routing active`
        );
        return;
      }

      routerHealthy = false;
      abortPreHeaderInFlight(reason);

      if (teardownOnUnhealthy) {
        logFn(
          `⚠️ [Fail-Safe] 9Router health probe failed (${consecutiveFailures}/${failureThreshold}: ${reason})`
        );
        if (wasHealthy) notifyUnhealthy(wasHealthy, reason);
        if (consecutiveFailures >= failureThreshold) {
          triggerTeardown(`router-unresponsive:${reason}`);
        }
      } else if (wasHealthy) {
        logFn(`⚠️ [Fail-Safe] 9Router unreachable (${reason}) — passthrough active until recovery`);
        notifyUnhealthy(wasHealthy, reason);
      }
    } catch (e) {
      errFn(`[Fail-Safe] Monitor tick error: ${e?.message || e}`);
    } finally {
      checking = false;
    }
  }

  function start() {
    if (timer || teardownTriggered) return;
    timer = setInterval(() => {
      tick().catch(() => {});
    }, checkIntervalMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function markHealthyNow() {
    consecutiveFailures = 0;
    routerHealthy = true;
  }

  function isRouterHealthy() {
    return !isEnabledFn() || routerHealthy;
  }

  function getState() {
    return {
      routerHealthy: isRouterHealthy(),
      consecutiveFailures,
      autoFailSafe: Boolean(isEnabledFn()),
      parentPid: normalizedParentPid,
      teardownTriggered,
    };
  }

  return {
    registerInFlight,
    abortPreHeaderInFlight,
    reportTransportFailure,
    markHealthyNow,
    tick,
    start,
    stop,
    isRouterHealthy,
    getState,
  };
}

module.exports = {
  DEFAULT_CHECK_INTERVAL_MS,
  DEFAULT_PROBE_TIMEOUT_MS,
  DEFAULT_FAILURE_THRESHOLD,
  isLocalRouterBase,
  isRouterTransportError,
  probeRouterHealth,
  createRouterMonitor,
};
