const fs = require("fs");
const path = require("path");
const tls = require("tls");
const { exec } = require("child_process");
const { MITM_DIR } = require("./paths");
const { isCertExpired } = require("./cert/rootCA");
const { generateCert } = require("./cert/generate");
const { checkCertInstalled } = require("./cert/install");
const { checkAllDNSStatus, isSudoAvailable, isSudoPasswordRequired } = require("./dns/dnsConfig");
const { resolveTargetIP, REJECT_UNAUTHORIZED } = require("./network/dnsResolver");
const { isAdmin } = require("./winElevated.js");
const {
  getMitmStatus,
  fetchMitmHealth,
  cleanOrphanedHosts,
  trustCert,
  startServer,
  ensureHostsGuardianRunning,
  isNodeExtraCaConfigured,
  getCachedPassword,
  loadEncryptedPassword,
} = require("./manager");
const {
  getSettingsHook,
  loadFailSafeSetting,
  syncRuntimeConfigFile,
  readRuntimeConfigFile,
} = require("./credentialStore");

const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const UPSTREAM_CHECK_HOST = "cloudcode-pa.googleapis.com";
const UPSTREAM_HANDSHAKE_TIMEOUT_MS = 3000;

function probeUpstreamDirectTls(hostname = UPSTREAM_CHECK_HOST, timeoutMs = UPSTREAM_HANDSHAKE_TIMEOUT_MS) {
  return new Promise(async (resolve) => {
    const start = Date.now();
    let ip = null;
    try {
      ip = await resolveTargetIP(hostname);
    } catch (e) {
      resolve({ ok: false, ip: null, latencyMs: Date.now() - start, error: e?.message || "DNS resolution failed" });
      return;
    }

    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const socket = tls.connect(
      {
        host: ip,
        port: 443,
        servername: hostname,
        ALPNProtocols: ["h2", "http/1.1"],
        rejectUnauthorized: REJECT_UNAUTHORIZED,
      },
      () => {
        const alpn = socket.alpnProtocol || "http/1.1";
        const latencyMs = Date.now() - start;
        try { socket.end(); } catch { /* ignore */ }
        finish({ ok: true, ip, alpn, latencyMs });
      }
    );

    socket.setTimeout(timeoutMs, () => {
      try { socket.destroy(); } catch { /* ignore */ }
      finish({ ok: false, ip, latencyMs: Date.now() - start, error: `TLS handshake timeout (${timeoutMs}ms)` });
    });

    socket.once("error", (e) => {
      finish({ ok: false, ip, latencyMs: Date.now() - start, error: e?.message || "TLS handshake error" });
    });
  });
}

async function ensureNodeExtraCaEnv(rootCACertPath) {
  if (!fs.existsSync(rootCACertPath)) return false;
  process.env.NODE_EXTRA_CA_CERTS = rootCACertPath;
  if (IS_WIN) {
    await new Promise((resolve) => {
      exec(`setx NODE_EXTRA_CA_CERTS "${rootCACertPath}"`, { windowsHide: true }, () => resolve());
    });
    return true;
  }
  if (IS_MAC) {
    await new Promise((resolve) => {
      exec(`launchctl setenv NODE_EXTRA_CA_CERTS "${rootCACertPath}"`, { windowsHide: true }, () => resolve());
    });
    return true;
  }
  return false;
}

async function diagnoseMitmBridge() {
  const rootCACertPath = path.join(MITM_DIR, "rootCA.crt");
  const rootCAKeyPath = path.join(MITM_DIR, "rootCA.key");
  const certFilesExist = fs.existsSync(rootCACertPath) && fs.existsSync(rootCAKeyPath);
  const certValid = certFilesExist && !isCertExpired(rootCACertPath);

  const [status, health, certTrusted, upstream] = await Promise.all([
    getMitmStatus(),
    fetchMitmHealth(1500, 443),
    certFilesExist ? checkCertInstalled(rootCACertPath).catch(() => false) : Promise.resolve(false),
    probeUpstreamDirectTls(UPSTREAM_CHECK_HOST, UPSTREAM_HANDSHAKE_TIMEOUT_MS),
  ]);

  const rawDns = checkAllDNSStatus();
  const activeTools = Object.entries(rawDns).filter(([, active]) => active).map(([t]) => t);
  const extraCaOk = isNodeExtraCaConfigured(rootCACertPath);
  const canAutoTrust = IS_WIN || IS_MAC || isSudoAvailable();

  let settings = null;
  try {
    const getSettings = getSettingsHook();
    if (getSettings) settings = await getSettings();
  } catch { /* ignore */ }

  const checks = [];

  // 1. rootCa
  checks.push({
    id: "rootCa",
    label: "Root CA Certificate",
    status: certValid ? "ok" : "error",
    detail: !certFilesExist
      ? `Missing rootCA.crt / rootCA.key in ${MITM_DIR}`
      : !certValid
        ? "Root CA expired or expiring within 30 days"
        : `Valid Root CA at ${rootCACertPath}`,
    autoFixable: true,
  });

  // 2. certTrust
  checks.push({
    id: "certTrust",
    label: "System CA Trust",
    status: certTrusted ? "ok" : (canAutoTrust ? "error" : "warn"),
    detail: certTrusted
      ? "Root CA is trusted in OS certificate store"
      : !certFilesExist
        ? "Cannot trust until Root CA is generated"
        : canAutoTrust
          ? "Root CA is not yet trusted in system store"
          : `No sudo available — manually trust ${rootCACertPath}`,
    autoFixable: canAutoTrust,
  });

  // 3. nodeExtraCa
  checks.push({
    id: "nodeExtraCa",
    label: "NODE_EXTRA_CA_CERTS",
    status: extraCaOk ? "ok" : "warn",
    detail: extraCaOk
      ? `Configured (${rootCACertPath})`
      : `NODE_EXTRA_CA_CERTS not set to ${rootCACertPath} (needed for Node/Electron IDEs)`,
    autoFixable: IS_WIN || IS_MAC,
  });

  // 4. hostsConsistency
  const isRunning = Boolean(status.running || health?.ok);
  const hasAnyToolHost = activeTools.length > 0;
  let hostsStatus = "ok";
  let hostsDetail = "Hosts file clean (MITM off)";
  let hostsFixable = false;
  if (!isRunning && hasAnyToolHost) {
    hostsStatus = "error";
    hostsDetail = `Orphaned hosts entries while :443 is down (${activeTools.join(", ")})`;
    hostsFixable = true;
  } else if (isRunning && hasAnyToolHost) {
    hostsStatus = "ok";
    hostsDetail = `Active hosts routing for: ${activeTools.join(", ")}`;
  } else if (isRunning && !hasAnyToolHost) {
    hostsStatus = "warn";
    hostsDetail = "MITM listener is up but no tool hosts entries are active";
  }
  checks.push({
    id: "hostsConsistency",
    label: "Hosts File Consistency",
    status: hostsStatus,
    detail: hostsDetail,
    autoFixable: hostsFixable,
  });

  // 5. mitmListener
  let listenerStatus = "ok";
  let listenerDetail = "";
  let listenerFixable = false;
  if (!health?.ok) {
    const expectedOn = Boolean(settings?.mitmEnabled || hasAnyToolHost);
    listenerStatus = expectedOn ? "error" : "warn";
    listenerDetail = expectedOn
      ? "Port :443 MITM listener is not responding"
      : "MITM listener is stopped (mode=off)";
    listenerFixable = true;
  } else if (health.h2 !== true) {
    listenerStatus = "warn";
    listenerDetail = `Listener active (PID ${health.pid}) without HTTP/2 ALPN — restart to upgrade`;
    listenerFixable = true;
  } else if (health.routerHealthy === false) {
    listenerStatus = "warn";
    listenerDetail = `H2 listener active (PID ${health.pid}, mode=${health.mode || "intercept"}), router unhealthy (fail-safe passthrough)`;
    listenerFixable = false;
  } else {
    listenerStatus = "ok";
    listenerDetail = `H2 listener healthy (PID ${health.pid}, mode=${health.mode || "intercept"}, routerHealthy=true)`;
  }
  checks.push({
    id: "mitmListener",
    label: "MITM :443 H2 Listener",
    status: listenerStatus,
    detail: listenerDetail,
    autoFixable: listenerFixable,
  });

  // 6. upstreamDirect
  checks.push({
    id: "upstreamDirect",
    label: "Direct Upstream TLS",
    status: upstream.ok ? "ok" : "error",
    detail: upstream.ok
      ? `${UPSTREAM_CHECK_HOST} → ${upstream.ip} (${upstream.alpn}, ${upstream.latencyMs}ms)`
      : `Direct TLS handshake to ${UPSTREAM_CHECK_HOST} failed: ${upstream.error}`,
    autoFixable: false,
  });

  const summary = {
    ok: checks.filter((c) => c.status === "ok").length,
    warn: checks.filter((c) => c.status === "warn").length,
    error: checks.filter((c) => c.status === "error").length,
  };

  return {
    ok: summary.error === 0,
    checkedAt: new Date().toISOString(),
    checks,
    summary,
    status,
  };
}

async function repairMitmBridge(options = {}) {
  const { sudoPassword = null, autoStart = false } = options || {};
  const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword() || "";
  const actions = [];

  const rootCACertPath = path.join(MITM_DIR, "rootCA.crt");
  const rootCAKeyPath = path.join(MITM_DIR, "rootCA.key");

  // 1. Clean orphaned hosts if :443 is down
  const initialStatus = await getMitmStatus();
  if (!initialStatus.running && initialStatus.orphanedHosts) {
    try {
      await cleanOrphanedHosts(password);
      actions.push("cleaned-orphaned-hosts");
    } catch (e) {
      actions.push(`clean-orphaned-hosts-failed:${e.message}`);
    }
  }

  // 2. Regenerate Root CA if missing or expired
  const certExists = fs.existsSync(rootCACertPath) && fs.existsSync(rootCAKeyPath);
  if (!certExists || isCertExpired(rootCACertPath)) {
    try {
      await generateCert();
      actions.push("generated-root-ca");
    } catch (e) {
      actions.push(`generate-root-ca-failed:${e.message}`);
    }
  }

  // 3. Trust Root CA when privileged
  const canTrust = IS_WIN ? isAdmin() : (isAdmin() || !isSudoPasswordRequired() || Boolean(password));
  if (fs.existsSync(rootCACertPath) && canTrust) {
    try {
      const alreadyTrusted = await checkCertInstalled(rootCACertPath).catch(() => false);
      if (!alreadyTrusted) {
        await trustCert(password);
        actions.push("trusted-root-ca");
      }
    } catch (e) {
      actions.push(`trust-root-ca-failed:${e.message}`);
    }
  }

  // 4. Ensure NODE_EXTRA_CA_CERTS
  if (fs.existsSync(rootCACertPath) && !isNodeExtraCaConfigured(rootCACertPath)) {
    try {
      const updated = await ensureNodeExtraCaEnv(rootCACertPath);
      if (updated) actions.push("configured-node-extra-ca");
    } catch { /* best effort */ }
  }

  // 5. Sync aliases.json, runtime-config.json, failsafe-config.json
  try {
    const aliasMod = await import("../lib/mitmAliasCache.js");
    if (typeof aliasMod?.syncToJson === "function") {
      await aliasMod.syncToJson();
      actions.push("synced-aliases-json");
    }
  } catch { /* best effort */ }

  try {
    await loadFailSafeSetting();
    const existingRuntime = readRuntimeConfigFile();
    syncRuntimeConfigFile(existingRuntime);
    actions.push("synced-runtime-and-failsafe-config");
  } catch { /* best effort */ }

  // 6. Auto-start or ensure guardian if MITM active
  const midStatus = await getMitmStatus();
  if (midStatus.running) {
    const rawDns = checkAllDNSStatus();
    if (Object.values(rawDns).some(Boolean)) {
      ensureHostsGuardianRunning();
      actions.push("ensured-hosts-guardian");
    }
  } else if (autoStart) {
    try {
      const existingRuntime = readRuntimeConfigFile();
      const apiKey = existingRuntime?.routerApiKey || "sk_9router";
      await startServer(apiKey, password, false);
      actions.push("started-mitm-server");
    } catch (e) {
      actions.push(`start-mitm-failed:${e.message}`);
    }
  }

  const report = await diagnoseMitmBridge();
  return {
    ...report,
    actions,
  };
}

module.exports = {
  diagnoseMitmBridge,
  repairMitmBridge,
  probeUpstreamDirectTls,
};
