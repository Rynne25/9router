const { exec, spawn, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const https = require("https");
const crypto = require("crypto");
const { addDNSEntry, removeDNSEntry, removeAllDNSEntries, removeAllDNSEntriesSync, checkAllDNSStatus, TOOL_HOSTS, isSudoAvailable, isSudoPasswordRequired } = require("./dns/dnsConfig");
const { isAdmin } = require("./winElevated.js");

const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const { generateCert } = require("./cert/generate");
const { installCert, uninstallCert } = require("./cert/install");
const { isCertExpired } = require("./cert/rootCA");
const { DATA_DIR, MITM_DIR } = require("./paths");
const { log, err } = require("./logger");
const { LSOF_BIN } = require("./config");

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";

let _getSettings = null;
let _updateSettings = null;

function shellQuoteSingle(str) {
  if (str == null || str === "") return "''";
  return `'${String(str).replace(/'/g, "'\\''")}'`;
}

async function resolveMitmRouterBaseUrl() {
  if (!_getSettings) return DEFAULT_MITM_ROUTER_BASE;
  try {
    const s = await _getSettings();
    const raw = s && s.mitmRouterBaseUrl != null ? String(s.mitmRouterBaseUrl).trim() : "";
    if (!raw) return DEFAULT_MITM_ROUTER_BASE;
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return DEFAULT_MITM_ROUTER_BASE;
    return raw.replace(/\/+$/, "");
  } catch {
    return DEFAULT_MITM_ROUTER_BASE;
  }
}

const MITM_PORT = 443;
const MITM_WIN_NODE_PORT = 8443;
const PID_FILE = path.join(MITM_DIR, ".mitm.pid");
const GUARDIAN_PID_FILE = path.join(MITM_DIR, ".guardian.pid");
const LOCK_FILE = path.join(MITM_DIR, ".mitm.lock");
const TOKEN_FILE = path.join(MITM_DIR, ".mitm.token");
const RESTARTING_FILE = path.join(MITM_DIR, ".mitm.restarting");

const MITM_MAX_RESTARTS = 5;
const MITM_RESTART_DELAYS_MS = [1000, 3000, 8000, 15000, 30000];
const MITM_RESTART_RESET_MS = 60000;

function markMitmRestarting() {
  try {
    fs.mkdirSync(MITM_DIR, { recursive: true });
    fs.writeFileSync(RESTARTING_FILE, String(Date.now()), "utf8");
  } catch { /* best effort */ }
}

function clearMitmRestarting() {
  try { fs.unlinkSync(RESTARTING_FILE); } catch { /* ignore */ }
}

let mitmRestartCount = 0;
let mitmLastStartTime = 0;
let mitmIsRestarting = false;

function sha256File(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  } catch {
    return null;
  }
}

function resolveBundledPath(entryName = "server.js") {
  if (entryName === "server.js" && process.env.MITM_SERVER_PATH) {
    return process.env.MITM_SERVER_PATH;
  }
  if (entryName === "hostsGuardian.js" && process.env.MITM_GUARDIAN_PATH) {
    return process.env.MITM_GUARDIAN_PATH;
  }
  const sibling = path.join(__dirname, entryName);
  if (fs.existsSync(sibling)) return sibling;
  const fromCwd = path.join(process.cwd(), "src", "mitm", entryName);
  if (fs.existsSync(fromCwd)) return fromCwd;
  const fromNext = path.join(process.cwd(), "..", "src", "mitm", entryName);
  if (fs.existsSync(fromNext)) return fromNext;
  return fromCwd;
}

function isRuntimeBundleFresh(entryName = "server.js") {
  try {
    const bundledPath = resolveBundledPath(entryName);
    if (!bundledPath || !fs.existsSync(/* turbopackIgnore: true */ bundledPath)) return false;
    if (!bundledPath.includes(`${path.sep}node_modules${path.sep}`)) return true;
    const runtimeFile = path.join(DATA_DIR, "runtime", "mitm", entryName);
    if (!fs.existsSync(runtimeFile)) return false;
    const bundledHash = sha256File(bundledPath);
    const runtimeHash = sha256File(runtimeFile);
    return Boolean(bundledHash && runtimeHash && bundledHash === runtimeHash);
  } catch {
    return false;
  }
}

// Copy bundled MITM entry into DATA_DIR so MITM doesn't lock node_modules
// (prevents EBUSY on `npm i -g 9router@latest` while MITM is running).
function ensureRuntimeBundle(entryName = "server.js", explicitBundledPath = null) {
  const bundledPath = explicitBundledPath || resolveBundledPath(entryName);
  try {
    if (!bundledPath || !fs.existsSync(/* turbopackIgnore: true */ bundledPath)) return bundledPath;

    // Dev mode: source file has relative requires (./logger, ./config...),
    // only the bundled file inside node_modules is self-contained + safe to copy.
    if (!bundledPath.includes(`${path.sep}node_modules${path.sep}`)) {
      return bundledPath;
    }

    const runtimeDir = path.join(DATA_DIR, "runtime", "mitm");
    const runtimeFile = path.join(runtimeDir, entryName);

    const bundledHash = sha256File(bundledPath);
    const runtimeHash = sha256File(runtimeFile);
    if (bundledHash && runtimeHash && bundledHash === runtimeHash) {
      return runtimeFile;
    }

    fs.mkdirSync(runtimeDir, { recursive: true });
    const tmp = `${runtimeFile}.tmp`;
    fs.copyFileSync(bundledPath, tmp);
    fs.renameSync(tmp, runtimeFile);
    return runtimeFile;
  } catch (e) {
    try { log(`[MITM] runtime copy failed (${entryName}): ${e.message}`); } catch { /* ignore */ }
    return bundledPath;
  }
}

function resolveBundledServerPath() {
  return resolveBundledPath("server.js");
}

function ensureRuntimeServer(bundledPath) {
  return ensureRuntimeBundle("server.js", bundledPath);
}

const SERVER_PATH = ensureRuntimeBundle("server.js");
let serverProcess = null;
let serverPid = null;
const {
  getCachedPassword,
  setCachedPassword,
  deriveKey,
  encryptPassword,
  decryptPassword,
  initDbHooks: initCredentialHooks,
  saveMitmSettings,
  clearEncryptedPassword,
  loadEncryptedPassword,
  saveDnsToolState,
  loadDnsToolState,
  hasDnsPrivilege,
  loadFailSafeSetting,
  syncRuntimeConfigFile,
  saveMitmModeSetting,
} = require("./credentialStore");

const {
  isProcessAlive,
  killProcess,
  getProcessUsingPort443,
  checkPort443Free,
  getPort443Owner,
  killPort443Owner,
} = require("./portManager");

const {
  pollMitmHealth,
  startMitmWatchdog: startWatchdogImpl,
  stopMitmWatchdog,
} = require("./watchdog");

const { probeRouterHealth } = require("./routerMonitor");

let currentShutdownToken = null;

function readShutdownToken() {
  if (currentShutdownToken) return currentShutdownToken;
  try {
    if (fs.existsSync(TOKEN_FILE)) {
      return fs.readFileSync(TOKEN_FILE, "utf8").trim() || null;
    }
  } catch { /* ignore */ }
  return null;
}

function fetchMitmHealth(timeoutMs = 1200, port = MITM_PORT) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const req = https.request(
      { hostname: "127.0.0.1", port, path: "/_mitm_health", method: "GET", rejectUnauthorized: false, timeout: timeoutMs },
      (res) => {
        let body = "";
        res.on("data", (d) => { body += d; });
        res.on("end", () => {
          try {
            const json = JSON.parse(body);
            finish(json && json.ok === true ? json : null);
          } catch {
            finish(null);
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      finish(null);
    });
    req.on("error", () => finish(null));
    req.end();
  });
}

function readGuardianPid() {
  try {
    if (!fs.existsSync(GUARDIAN_PID_FILE)) return null;
    const pid = parseInt(fs.readFileSync(GUARDIAN_PID_FILE, "utf8").trim(), 10);
    if (pid && isProcessAlive(pid)) return pid;
    try { fs.unlinkSync(GUARDIAN_PID_FILE); } catch { /* ignore */ }
  } catch { /* ignore */ }
  return null;
}

function isGuardianRunning() {
  return Boolean(readGuardianPid());
}

function ensureHostsGuardianRunning() {
  const existingPid = readGuardianPid();
  if (existingPid) return { running: true, pid: existingPid };
  try {
    const guardianPath = ensureRuntimeBundle("hostsGuardian.js");
    if (!guardianPath || !fs.existsSync(/* turbopackIgnore: true */ guardianPath)) {
      return { running: false, pid: null };
    }
    const child = spawn(process.execPath, [/* turbopackIgnore: true */ guardianPath], {
      detached: true,
      windowsHide: true,
      cwd: os.tmpdir(),
      stdio: "ignore",
      env: {
        ...process.env,
        MITM_PORT: String(MITM_PORT),
        DATA_DIR,
      },
    });
    if (typeof child.unref === "function") child.unref();
    return { running: true, pid: child.pid || null };
  } catch (e) {
    log(`[HostsGuardian] Spawn failed: ${e.message}`);
    return { running: false, pid: null };
  }
}

function stopHostsGuardian() {
  const pid = readGuardianPid();
  if (pid && isProcessAlive(pid)) {
    try {
      if (IS_WIN) {
        execSync(`taskkill /F /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 2000 });
      } else {
        process.kill(pid, "SIGTERM");
      }
    } catch { /* ignore */ }
  }
  try { fs.unlinkSync(GUARDIAN_PID_FILE); } catch { /* ignore */ }
}

function requestGracefulMitmShutdown(timeoutMs = 1000, { keepHosts = false } = {}) {
  return new Promise((resolve) => {
    const token = readShutdownToken();
    if (!token) {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const headers = {
      "x-mitm-shutdown-token": token,
      "content-length": "0",
    };
    if (keepHosts) {
      headers["x-mitm-keep-hosts"] = "1";
    }
    const req = https.request(
      {
        hostname: "127.0.0.1",
        port: MITM_PORT,
        path: "/_mitm_shutdown",
        method: "POST",
        rejectUnauthorized: false,
        timeout: timeoutMs,
        headers,
      },
      (res) => {
        res.resume();
        finish(res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      finish(false);
    });
    req.on("error", () => finish(false));
    req.end();
  });
}

function initDbHooks(getSettingsFn, updateSettingsFn) {
  _getSettings = getSettingsFn;
  _updateSettings = updateSettingsFn;
  initCredentialHooks(getSettingsFn, updateSettingsFn);
}

async function restoreToolDNS(sudoPassword) {
  const status = await getMitmStatus();
  if (!status?.running) return;
  const state = await loadDnsToolState();
  const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword();
  for (const [tool, enabled] of Object.entries(state)) {
    if (!enabled || !TOOL_HOSTS[tool]) continue;
    try {
      await addDNSEntry(tool, password);
    } catch (e) {
      err(`DNS ${tool}: restore failed — ${e.message}`);
    }
  }
}

async function killLeftoverMitm(sudoPassword) {
  if (serverProcess && !serverProcess.killed) {
    try { serverProcess.kill("SIGKILL"); } catch { /* ignore */ }
    serverProcess = null;
    serverPid = null;
  }
  try {
    if (fs.existsSync(PID_FILE)) {
      const savedPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
      if (savedPid && isProcessAlive(savedPid)) {
        killProcess(savedPid, true, sudoPassword);
        await new Promise(r => setTimeout(r, 500));
      }
      fs.unlinkSync(PID_FILE);
    }
  } catch { /* ignore */ }
  if (!IS_WIN && SERVER_PATH) {
    try {
      const escaped = SERVER_PATH.replace(/'/g, "'\\''");
      if (sudoPassword || isSudoAvailable()) {
        const { execWithPassword } = require("./dns/dnsConfig");
        await execWithPassword(`pkill -SIGKILL -f "${escaped}" 2>/dev/null || true`, sudoPassword || "").catch(() => { });
      } else {
        exec(`pkill -SIGKILL -f "${escaped}" 2>/dev/null || true`, { windowsHide: true }, () => { });
      }
      await new Promise(r => setTimeout(r, 500));
    } catch { /* ignore */ }
  }
}

function isNodeExtraCaConfigured(rootCACertPath) {
  if (!rootCACertPath) return false;
  const targetNorm = path.resolve(rootCACertPath);
  const matchesTarget = (val) => {
    if (!val || typeof val !== "string") return false;
    const cleaned = val.trim().replace(/^["']|["']$/g, "");
    if (!cleaned) return false;
    const resolved = path.resolve(cleaned);
    return IS_WIN ? resolved.toLowerCase() === targetNorm.toLowerCase() : resolved === targetNorm;
  };

  if (matchesTarget(process.env.NODE_EXTRA_CA_CERTS)) return true;

  if (IS_WIN) {
    for (const regKey of [
      "HKCU\\Environment",
      "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment",
    ]) {
      try {
        const out = execSync(`reg query "${regKey}" /v NODE_EXTRA_CA_CERTS`, {
          encoding: "utf8",
          windowsHide: true,
          stdio: ["ignore", "pipe", "ignore"],
          timeout: 1000,
        });
        const m = out.match(/NODE_EXTRA_CA_CERTS\s+REG_\w+\s+(.+)/i);
        if (m && matchesTarget(m[1])) return true;
      } catch { /* key not set */ }
    }
  }
  return false;
}

async function getMitmStatus() {
  let running = serverProcess !== null && !serverProcess.killed;
  let pid = serverPid;

  if (!running) {
    try {
      if (fs.existsSync(PID_FILE)) {
        const savedPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
        if (savedPid && isProcessAlive(savedPid)) {
          running = true;
          pid = savedPid;
        } else {
          fs.unlinkSync(PID_FILE);
        }
      }
    } catch { /* ignore */ }
  }

  // Always probe /_mitm_health when running OR when PID_FILE is missing so an already-running
  // detached MITM server (e.g. PID 8860 surviving restarts) self-heals its PID_FILE and status.
  const health = await fetchMitmHealth(700, MITM_PORT);
  if (!running && health?.ok) {
    running = true;
    pid = health.pid || pid || null;
    serverPid = pid;
    if (pid) {
      try {
        fs.mkdirSync(MITM_DIR, { recursive: true });
        fs.writeFileSync(PID_FILE, String(pid));
      } catch { /* best effort */ }
    }
  } else if (running && !pid && health?.pid) {
    pid = health.pid;
    serverPid = pid;
  }
  const rawDns = checkAllDNSStatus();
  const toolRouting = await loadDnsToolState();
  const dnsStatus = {};
  for (const [tool, inHosts] of Object.entries(rawDns)) {
    dnsStatus[tool] = inHosts && (toolRouting[tool] !== false);
  }
  const rootCACertPath = path.join(MITM_DIR, "rootCA.crt");
  const certExists = fs.existsSync(rootCACertPath);
  const { checkCertInstalled } = require("./cert/install");
  const certTrusted = certExists ? await checkCertInstalled(rootCACertPath) : false;

  const bypass = Boolean(running && (health?.bypass || health?.mode === "bypass"));
  const mode = !running ? "off" : (bypass ? "bypass" : "intercept");
  const h2 = Boolean(health?.h2);
  const routerHealthy = running ? (health?.routerHealthy !== false) : true;
  const guardianAlive = isGuardianRunning();
  const orphanedHosts = !running && Object.values(rawDns).some(Boolean);
  const nodeExtraCaConfigured = isNodeExtraCaConfigured(rootCACertPath);

  return {
    running,
    pid,
    mode,
    bypass,
    h2,
    routerHealthy,
    guardianAlive,
    orphanedHosts,
    nodeExtraCaConfigured,
    certExists,
    certTrusted,
    dnsStatus,
  };
}

async function scheduleMitmRestart(apiKey) {
  if (mitmIsRestarting) return;
  // Set guard synchronously before any await to prevent concurrent calls
  // from passing the check above.
  mitmIsRestarting = true;

  const aliveMs = Date.now() - mitmLastStartTime;
  if (aliveMs >= MITM_RESTART_RESET_MS) mitmRestartCount = 0;

  if (mitmRestartCount >= MITM_MAX_RESTARTS) {
    err("Max restart attempts reached. Giving up.");
    clearMitmRestarting();
    mitmIsRestarting = false;
    return;
  }

  const attempt = mitmRestartCount;
  const delay = MITM_RESTART_DELAYS_MS[Math.min(attempt, MITM_RESTART_DELAYS_MS.length - 1)];
  mitmRestartCount++;

  // Signal hostsGuardian not to strip hosts while controlled restart is underway.
  markMitmRestarting();
  log(`Restarting in ${delay / 1000}s... (${mitmRestartCount}/${MITM_MAX_RESTARTS})`);
  await new Promise((r) => setTimeout(r, delay));

  try {
    const settings = _getSettings ? await _getSettings() : null;
    if (settings && !settings.mitmEnabled) {
      log("MITM disabled, skipping restart");
      clearMitmRestarting();
      mitmIsRestarting = false;
      return;
    }
    const password = getCachedPassword() || await loadEncryptedPassword();
    if (!password && !IS_WIN) {
      err("No cached password, cannot auto-restart");
      clearMitmRestarting();
      mitmIsRestarting = false;
      return;
    }
    await startServer(apiKey, password, true);
    await restoreToolDNS(password).catch((e) => err(`DNS restore failed: ${e.message}`));
    clearMitmRestarting();
    log("🔄 Restarted successfully");
    mitmRestartCount = 0;
    mitmIsRestarting = false;
  } catch (e) {
    err(`Restart attempt ${mitmRestartCount}/${MITM_MAX_RESTARTS} failed: ${e.message}`);
    clearMitmRestarting();
    mitmIsRestarting = false;
    // Schedule next retry
    scheduleMitmRestart(apiKey);
  }
}

function startMitmWatchdog(apiKey) {
  startWatchdogImpl(
    apiKey,
    () => mitmIsRestarting,
    _getSettings,
    (key) => scheduleMitmRestart(key),
    async () => {
      const baseUrl = await resolveMitmRouterBaseUrl();
      const probe = await probeRouterHealth(baseUrl, 1500);
      return probe.ok;
    }
  );
}

async function startServer(apiKey, sudoPassword, forceKillPort443 = false) {
  await loadFailSafeSetting();
  const mitmRouterBase = await resolveMitmRouterBaseUrl();
  syncRuntimeConfigFile({
    mode: "intercept",
    bypass: false,
    routerApiKey: apiKey,
    routerBaseUrl: mitmRouterBase,
  });

  let replacedOldParent = false;
  let orphanedMitmPid = null;
  if (!serverProcess || serverProcess.killed) {
    try {
      let savedPid = null;
      if (fs.existsSync(PID_FILE)) {
        const parsed = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
        if (parsed && isProcessAlive(parsed)) {
          savedPid = parsed;
        } else {
          try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
        }
      }

      const [pollRes, fullHealth] = await Promise.all([
        pollMitmHealth(1000, MITM_PORT),
        fetchMitmHealth(1000, MITM_PORT),
      ]);
      const existingHealth = fullHealth || pollRes;
      const activePid = existingHealth?.pid || savedPid;

      if (existingHealth?.ok && activePid) {
        const bundleFresh = isRuntimeBundleFresh("server.js");
        if (existingHealth.h2 === true && bundleFresh) {
          serverPid = activePid;
          try {
            fs.mkdirSync(MITM_DIR, { recursive: true });
            fs.writeFileSync(PID_FILE, String(activePid));
          } catch { /* best effort */ }
          log(`♻️ Reusing existing H2 process (PID: ${activePid})`);
          await saveMitmSettings(true, sudoPassword);
          await saveMitmModeSetting("intercept");
          if (sudoPassword) setCachedPassword(sudoPassword);
          await restoreToolDNS(sudoPassword).catch((e) => err(`DNS upgrade failed: ${e.message}`));
          ensureHostsGuardianRunning();
          startMitmWatchdog(apiKey);
          return { running: true, pid: activePid };
        }
        log(`♻️ Existing MITM process (PID: ${activePid}) needs upgrade/restart (h2=${Boolean(existingHealth?.h2)}, fresh=${bundleFresh}) → restarting`);
        markMitmRestarting();
        replacedOldParent = true;
        orphanedMitmPid = activePid;
        await requestGracefulMitmShutdown(800, { keepHosts: true });
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch { /* ignore */ }
  }

  if (serverProcess && !serverProcess.killed) {
    throw new Error("MITM server is already running");
  }

  // Atomically claim lock to prevent concurrent startServer across processes.
  // O_EXCL (flag: "wx") fails with EEXIST if the file already exists.
  try {
    fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: "wx" });
  } catch (e) {
    if (e.code === "EEXIST") {
      let stale = false;
      try {
        const pid = parseInt(fs.readFileSync(LOCK_FILE, "utf-8").trim(), 10);
        stale = !pid || !isProcessAlive(pid);
      } catch { stale = true; } // unreadable lock → treat as stale
      if (!stale) throw new Error("MITM server is already starting (lock contention)");
      try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
      fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: "wx" });
    } else throw e;
  }

  try {
    await killLeftoverMitm(sudoPassword);

  if (!IS_WIN) {
    const portStatus = await checkPort443Free();
    if (portStatus === "in-use" || portStatus === "no-permission") {
      const owner = await getPort443Owner(sudoPassword);
      if (owner) {
        const shortName = owner.name.includes("/")
          ? owner.name.split("/").filter(Boolean).pop()
          : owner.name;
        if (forceKillPort443) {
          log(`Killing process on port 443 (PID ${owner.pid}, name=${shortName})...`);
          await killPort443Owner(owner, sudoPassword);
        } else {
          const e = new Error(`Port 443 is already in use by "${shortName}" (PID ${owner.pid}).`);
          e.code = "PORT_443_BUSY";
          e.portOwner = { pid: owner.pid, name: shortName };
          throw e;
        }
      }
    }
  }

  // Step 1: Generate Root CA if missing or expired
  const rootCACertPath = path.join(MITM_DIR, "rootCA.crt");
  const rootCAKeyPath = path.join(MITM_DIR, "rootCA.key");
  const certExists = fs.existsSync(rootCACertPath) && fs.existsSync(rootCAKeyPath);

  if (!certExists || isCertExpired(rootCACertPath)) {
    if (certExists) {
      // Uninstall expired cert from system store before regenerating
      log("🔐 Cert expired — uninstalling old cert...");
      const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword();
      try { await uninstallCert(password, rootCACertPath); } catch { /* best effort */ }
    }
    log("🔐 Generating Root CA...");
    await generateCert();
  }

  // Step 1.5: Auto-install Root CA if not trusted yet
  const { checkCertInstalled } = require("./cert/install");
  const rootCATrusted = await checkCertInstalled(rootCACertPath);
  const linuxNoSystemTrust = !IS_WIN && !IS_MAC && !isSudoAvailable();
  if (!rootCATrusted) {
    log("🔐 Cert: not trusted → installing...");
    const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword();
    if (linuxNoSystemTrust) {
      log(`🔐 Cert: skipping system trust (no sudo). Install ${rootCACertPath} as a trusted CA on machines that use this proxy.`);
    } else {
      if (!password && isSudoPasswordRequired()) {
        throw new Error("Sudo password required to install Root CA certificate");
      }
      try {
        await installCert(password, rootCACertPath);
        log("🔐 Cert: ✅ trusted");
      } catch (e) {
        throw new Error(`Failed to trust certificate: ${e.message}`);
      }
    }
  } else {
    log("🔐 Cert: already trusted ✅");
  }

  // Step 2: Spawn server (Root CA already installed in Step 1.5)
  // Always ensure runtime server.js & hostsGuardian.js match latest bundle SHA-256
  let effectiveServerPath = ensureRuntimeBundle("server.js");
  if (!effectiveServerPath || !fs.existsSync(/* turbopackIgnore: true */ effectiveServerPath)) {
    throw new Error(`MITM server.js not found at ${effectiveServerPath}. Reinstall 9router.`);
  }
  const shutdownToken = crypto.randomBytes(16).toString("hex");
  currentShutdownToken = shutdownToken;
  try {
    fs.mkdirSync(MITM_DIR, { recursive: true });
    fs.writeFileSync(TOKEN_FILE, shutdownToken, { mode: 0o600 });
  } catch { /* best effort */ }

  log(`🚀 Starting server... (router: ${mitmRouterBase})`);
  if (IS_WIN) {
    // Check port 443 — auto-reclaim if owned by our own outdated MITM PID, else ask user before killing
    const winOwner = await getPort443Owner(sudoPassword);
    if (winOwner) {
      if (forceKillPort443 || (orphanedMitmPid && winOwner.pid === orphanedMitmPid)) {
        log(`Killing process on port 443 (PID ${winOwner.pid}, name=${winOwner.name})...`);
        await killPort443Owner(winOwner, sudoPassword);
      } else {
        const e = new Error(`Port 443 is already in use by "${winOwner.name}" (PID ${winOwner.pid}).`);
        e.code = "PORT_443_BUSY";
        e.portOwner = { pid: winOwner.pid, name: winOwner.name };
        throw e;
      }
    }

    // Spawn detached & unref'd on Windows so :20128 restarts never drop :443 sockets
    // cwd=tmpdir so process doesn't lock the install dir on Windows (EBUSY on update)
    serverProcess = spawn(
      process.execPath,
      [effectiveServerPath],
      {
        detached: true,
        windowsHide: true,
        cwd: os.tmpdir(),
        stdio: "ignore",
        env: {
          ...process.env,
          ROUTER_API_KEY: apiKey,
          NODE_ENV: "production",
          MITM_ROUTER_BASE: mitmRouterBase,
          MITM_PARENT_PID: String(process.pid),
          MITM_SHUTDOWN_TOKEN: shutdownToken,
          MITM_LOG_TO_FILE: "1",
        },
      }
    );
    if (serverProcess && typeof serverProcess.unref === "function") {
      serverProcess.unref();
    }

    if (_updateSettings) await _updateSettings({ mitmCertInstalled: true }).catch(() => { });
  } else if (isSudoAvailable()) {
    // Pass HOME explicitly so os.homedir() resolves to the unprivileged user's home
    // instead of /root when sudo resets the environment.
    const inlineCmd = [
      `HOME=${shellQuoteSingle(os.homedir())}`,
      `ROUTER_API_KEY=${shellQuoteSingle(apiKey)}`,
      `MITM_ROUTER_BASE=${shellQuoteSingle(mitmRouterBase)}`,
      `MITM_PARENT_PID=${shellQuoteSingle(String(process.pid))}`,
      `MITM_SHUTDOWN_TOKEN=${shellQuoteSingle(shutdownToken)}`,
      "NODE_ENV=production",
      shellQuoteSingle(process.execPath),
      shellQuoteSingle(effectiveServerPath),
    ].join(" ");
    serverProcess = spawn(
      "sudo", ["-S", "-E", "sh", "-c", inlineCmd],
      { detached: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }
    );
    serverProcess.stdin.write(`${sudoPassword}\n`);
    serverProcess.stdin.end();
  } else {
    // Docker/minimal images: no sudo — same as Windows-style direct spawn
    serverProcess = spawn(process.execPath, [effectiveServerPath], {
      detached: false,
      windowsHide: true,
      cwd: os.tmpdir(),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        ROUTER_API_KEY: apiKey,
        NODE_ENV: "production",
        MITM_ROUTER_BASE: mitmRouterBase,
        MITM_PARENT_PID: String(process.pid),
        MITM_SHUTDOWN_TOKEN: shutdownToken,
      },
    });
  }

  if (serverProcess) {
    serverPid = serverProcess.pid;
    fs.writeFileSync(PID_FILE, String(serverPid));
    mitmLastStartTime = Date.now();
  }

  // Set NODE_EXTRA_CA_CERTS so Node-based GUI apps (Electron/AG language_server) trust MITM cert
  if (IS_MAC) {
    const rootCAPath = path.join(MITM_DIR, "rootCA.crt");
    if (fs.existsSync(rootCAPath)) {
      exec(`launchctl setenv NODE_EXTRA_CA_CERTS "${rootCAPath}"`, { windowsHide: true }, (e) => {
        if (e) log(`[launchctl] Failed to set NODE_EXTRA_CA_CERTS: ${e.message}`);
        else log(`[launchctl] NODE_EXTRA_CA_CERTS set to ${rootCAPath}`);
      });
    }
  } else if (IS_WIN) {
    const rootCAPath = path.join(MITM_DIR, "rootCA.crt");
    if (fs.existsSync(rootCAPath)) {
      exec(`setx NODE_EXTRA_CA_CERTS "${rootCAPath}"`, { windowsHide: true }, (e) => {
        if (e) log(`[setx] Failed to set NODE_EXTRA_CA_CERTS: ${e.message}`);
        else log(`[setx] NODE_EXTRA_CA_CERTS set for current user`);
      });
    }
  }

  let startError = null;
  if (serverProcess) {
    if (serverProcess.stdout) {
      serverProcess.stdout.on("data", (data) => {
        // server.js already formats its own logs — print as-is
        process.stdout.write(data);
      });
    }
    if (serverProcess.stderr) {
      serverProcess.stderr.on("data", (data) => {
        const msg = data.toString().trim();
        // Mac/Linux: filter sudo password prompt noise
        if (msg && (IS_WIN || (!msg.includes("Password:") && !msg.includes("password for")))) {
          err(msg);
          startError = msg;
        }
        // Detect wrong/missing password — clear cache and stop retry loop
        if (!IS_WIN && (msg.includes("incorrect password") || msg.includes("no password was provided"))) {
          setCachedPassword(null);
          clearEncryptedPassword();
          mitmIsRestarting = true; // prevent scheduleMitmRestart from firing
        }
      });
    }
    serverProcess.on("exit", (code) => {
      log(`Server exited (code: ${code})`);
      serverProcess = null;
      serverPid = null;
      try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
      try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
      // Auto-restart on unexpected exit
      if (code !== 0 && !mitmIsRestarting) scheduleMitmRestart(apiKey);
    });
  }

  const health = await pollMitmHealth(8000, MITM_PORT);
  if (!health) {
    if (serverProcess && !serverProcess.killed) { try { serverProcess.kill(); } catch { /* ignore */ } serverProcess = null; }
    const processUsing443 = getProcessUsingPort443();
    const portInfo = processUsing443 ? ` Port 443 already in use by ${processUsing443}.` : "";
    const reason = startError || `Check sudo password or port 443 access.${portInfo}`;
    throw new Error(`MITM server failed to start. ${reason}`);
  }

  if (_updateSettings) await _updateSettings({ mitmCertInstalled: true }).catch(() => { });

  log(`✅ Server healthy (PID: ${serverPid || health.pid})`);

  // Log DNS status per tool
  const dnsStatus = checkAllDNSStatus();
  for (const [tool, active] of Object.entries(dnsStatus)) {
    log(`🌐 DNS ${tool}: ${active ? "✅ active" : "❌ inactive"}`);
  }

  await saveMitmSettings(true, sudoPassword);
  await saveMitmModeSetting("intercept");
  if (sudoPassword) setCachedPassword(sudoPassword);
  await restoreToolDNS(sudoPassword).catch((e) => err(`DNS restore failed: ${e.message}`));

  // Server is healthy — remove lock and restarting markers (PID file persists as the marker)
  try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
  clearMitmRestarting();
  ensureHostsGuardianRunning();
  startMitmWatchdog(apiKey);

  return { running: true, pid: serverPid };
  } catch (e) {
    // Clean up lock on any failure
    try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
    clearMitmRestarting();
    throw e;
  }
}

async function cleanOrphanedHosts(sudoPassword) {
  if (IS_WIN) {
    const hostsFile = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts");
    const allHosts = Object.values(TOOL_HOSTS).flat();
    try {
      const { isAdmin: isWinAdmin, runElevatedPowerShell, quotePs } = require("./winElevated.js");
      if (isWinAdmin()) {
        // Direct fs write — bypass PowerShell to avoid parser pitfalls
        const content = fs.readFileSync(hostsFile, "utf8");
        const filtered = content.split(/\r?\n/).filter(l => !allHosts.some(h => l.includes(h))).join("\r\n");
        const next = filtered.replace(/[\r\n\s]+$/g, "") + "\r\n";
        if (next !== content) fs.writeFileSync(hostsFile, next, "utf8");
        try { require("child_process").execSync("ipconfig /flushdns", { windowsHide: true, stdio: "ignore" }); } catch { /* ignore */ }
        log("🌐 DNS: ✅ all tool hosts removed");
      } else {
        const hostsList = allHosts.map(quotePs).join(",");
        const script = `
          $hosts = @(${hostsList})
          $lines = Get-Content -LiteralPath ${quotePs(hostsFile)}
          $filtered = $lines | Where-Object {
            $line = $_
            -not ($hosts | Where-Object { $line -match [regex]::Escape($_) })
          }
          Set-Content -LiteralPath ${quotePs(hostsFile)} -Value $filtered
          ipconfig /flushdns | Out-Null
        `;
        await runElevatedPowerShell(script);
      }
    } catch (e) { err(`Failed to clean hosts: ${e.message}`); }
  } else {
    await removeAllDNSEntries(sudoPassword);
  }
  return getMitmStatus();
}

/**
 * Hot-Bypass 0ms switch between intercept and bypass mode without restarting :443.
 */
async function setBypassMode(bypass) {
  const nextBypass = Boolean(bypass);
  const nextMode = nextBypass ? "bypass" : "intercept";

  let isRunning = serverProcess !== null && !serverProcess.killed;
  if (!isRunning) {
    try {
      if (fs.existsSync(PID_FILE)) {
        const savedPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
        if (savedPid && isProcessAlive(savedPid)) isRunning = true;
      }
    } catch { /* ignore */ }
  }
  if (!isRunning) {
    const health = await fetchMitmHealth(600, MITM_PORT);
    if (health?.ok) isRunning = true;
  }

  if (!nextBypass && !isRunning) {
    const e = new Error("MITM_NOT_RUNNING");
    e.code = "MITM_NOT_RUNNING";
    throw e;
  }

  syncRuntimeConfigFile({ mode: nextMode, bypass: nextBypass });
  await saveMitmModeSetting(nextMode);
  log(`🔀 Mode switched to ${nextMode} (0ms hot-config)`);
  return { success: true, mode: nextMode, bypass: nextBypass };
}

/**
 * Stop MITM server — stops guardian, kills server, removes ALL tool DNS entries, sets mode "off"
 */
async function stopServer(sudoPassword) {
  // Prevent auto-restart from triggering on intentional stop
  stopMitmWatchdog();
  stopHostsGuardian();
  mitmIsRestarting = true;
  mitmRestartCount = 0;
  log("⏹ Stopping server...");

  // Kill server process (try graceful /_mitm_shutdown first so hosts cleanup runs cleanly)
  const proc = serverProcess;
  let pidToKill = proc && !proc.killed
    ? proc.pid
    : (() => { try { return parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10); } catch { return null; } })();
  if (!pidToKill) {
    const liveHealth = await fetchMitmHealth(600, MITM_PORT);
    if (liveHealth?.pid) pidToKill = liveHealth.pid;
  }

  const gracefulAck = await requestGracefulMitmShutdown(1000);
  if (gracefulAck && pidToKill && isProcessAlive(pidToKill)) {
    const deadline = Date.now() + 1200;
    while (Date.now() < deadline && isProcessAlive(pidToKill)) {
      await new Promise(r => setTimeout(r, 100));
    }
  }

  if (pidToKill && isProcessAlive(pidToKill)) {
    log(`Killing server (PID: ${pidToKill})...`);
    killProcess(pidToKill, false, sudoPassword);
    await new Promise(r => setTimeout(r, 1000));
    if (isProcessAlive(pidToKill)) killProcess(pidToKill, true, sudoPassword);
  }
  serverProcess = null;
  serverPid = null;
  currentShutdownToken = null;

  await cleanOrphanedHosts(sudoPassword);

  // Keep NODE_EXTRA_CA_CERTS persistent so applications like Antigravity
  // do not require restart across MITM stop/start cycles.

  try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
  try { fs.unlinkSync(TOKEN_FILE); } catch { /* ignore */ }
  try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
  await saveMitmSettings(false, null);
  await saveMitmModeSetting("off");
  mitmIsRestarting = false;

  return { running: false, pid: null };
}

function isServerRunningFast() {
  if (serverProcess !== null && !serverProcess.killed) return true;
  try {
    if (fs.existsSync(PID_FILE)) {
      const savedPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
      if (savedPid && isProcessAlive(savedPid)) return true;
    }
  } catch { /* ignore */ }
  return false;
}

async function getFastDnsStatus() {
  const rawDns = checkAllDNSStatus();
  const toolRouting = await loadDnsToolState();
  const dnsStatus = {};
  for (const [tool, inHosts] of Object.entries(rawDns)) {
    dnsStatus[tool] = inHosts && (toolRouting[tool] !== false);
  }
  return dnsStatus;
}

/**
 * Enable DNS for a specific tool (requires server running)
 */
async function enableToolDNS(tool, sudoPassword) {
  if (!isServerRunningFast()) throw new Error("MITM server is not running. Start the server first.");

  const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword();
  await addDNSEntry(tool, password);
  await saveDnsToolState(tool, true);
  return { success: true };
}

/**
 * Disable DNS for a specific tool
 */
async function disableToolDNS(tool, sudoPassword) {
  // Smart Passthrough: keep hosts & TCP socket intact, pass through cleanly
  await saveDnsToolState(tool, false);
  return { success: true };
}

/**
 * Install Root CA to system trust store (standalone, no server start)
 */
async function trustCert(sudoPassword) {
  const rootCACertPath = path.join(MITM_DIR, "rootCA.crt");
  if (!fs.existsSync(rootCACertPath)) throw new Error("Root CA not found. Start server first to generate it.");
  const { installCert } = require("./cert/install");
  if (!IS_WIN && !IS_MAC && !isSudoAvailable()) {
    log(`🔐 Cert: system trust unavailable (no sudo). Use file: ${rootCACertPath}`);
    return;
  }
  const password = sudoPassword || getCachedPassword() || await loadEncryptedPassword();
  if (!password && isSudoPasswordRequired()) throw new Error("Sudo password required to trust certificate");
  await installCert(password, rootCACertPath);
  if (password) setCachedPassword(password);
}

function shouldKeepMitmOnExit() {
  if (process.env.NINEROUTER_CLEAN_SHUTDOWN === "1") return false;
  return Boolean(globalThis.__keepMitmAliveOnExit);
}

function shutdownMitmOnExitSync(force = false) {
  stopMitmWatchdog();
  if (!force && shouldKeepMitmOnExit()) {
    return;
  }
  stopHostsGuardian();
  mitmIsRestarting = true;
  const proc = serverProcess;
  const pidToKill = proc && !proc.killed
    ? proc.pid
    : serverPid || (() => { try { return parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10); } catch { return null; } })();
  if (pidToKill && isProcessAlive(pidToKill)) {
    try {
      if (IS_WIN) {
        execSync(`taskkill /F /T /PID ${pidToKill}`, { stdio: "ignore", windowsHide: true, timeout: 2000 });
      } else {
        process.kill(pidToKill, "SIGTERM");
      }
    } catch { /* ignore */ }
  }
  serverProcess = null;
  serverPid = null;
  currentShutdownToken = null;
  try { fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
  try { fs.unlinkSync(TOKEN_FILE); } catch { /* ignore */ }
  removeAllDNSEntriesSync();
}

// Legacy aliases for backward compatibility
const startMitm = startServer;
const stopMitm = stopServer;

module.exports = {
  getMitmStatus,
  getFastDnsStatus,
  startServer,
  stopServer,
  enableToolDNS,
  disableToolDNS,
  trustCert,
  setBypassMode,
  cleanOrphanedHosts,
  ensureHostsGuardianRunning,
  stopHostsGuardian,
  isGuardianRunning,
  ensureRuntimeBundle,
  isRuntimeBundleFresh,
  fetchMitmHealth,
  isNodeExtraCaConfigured,
  shouldKeepMitmOnExit,
  // Legacy
  startMitm,
  stopMitm,
  getCachedPassword,
  setCachedPassword,
  loadEncryptedPassword,
  clearEncryptedPassword,
  isSudoPasswordRequired,
  initDbHooks,
  restoreToolDNS,
  hasDnsPrivilege,
  removeAllDNSEntriesSync,
  stopMitmWatchdog,
  shutdownMitmOnExitSync,
};
