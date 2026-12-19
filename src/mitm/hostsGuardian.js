const fs = require("fs");
const net = require("net");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");
const { isAdmin, runElevatedPowerShell, quotePs } = require("./winElevated.js");
const { TOOL_HOSTS } = require("./dns/dnsConfig");
const { log, err } = require("./logger");
const { DATA_DIR, MITM_DIR } = require("./paths");
const { isProcessAlive } = require("./portManager");

const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const DEFAULT_HOSTS_FILE = IS_WIN
  ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts")
  : "/etc/hosts";
const DEFAULT_PORT = parseInt(process.env.MITM_PORT || "443", 10) || 443;
const DEFAULT_LOCK_FILE = path.join(MITM_DIR, ".mitm.lock");
const DEFAULT_PID_FILE = path.join(MITM_DIR, ".mitm.pid");
const DEFAULT_GUARDIAN_PID_FILE = path.join(MITM_DIR, ".guardian.pid");
const DEFAULT_RESTARTING_FILE = path.join(MITM_DIR, ".mitm.restarting");
const DEFAULT_BRIDGE_EVENTS_FILE = path.join(MITM_DIR, "bridge-events.json");
const ALL_TOOL_HOSTS = Object.values(TOOL_HOSTS).flat();
const GUARDIAN_INTERVAL_MS = 1500;
const PORT_PROBE_TIMEOUT_MS = 800;
const MAX_DEAD_TICKS = 2;
const RESTARTING_GRACE_MS = 15000;
const MAX_BRIDGE_EVENTS = 50;

function isRestartingMarkerFresh(restartingFile, now = Date.now()) {
  try {
    if (!restartingFile || !fs.existsSync(restartingFile)) return false;
    const raw = fs.readFileSync(restartingFile, "utf8").trim();
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    const age = now - ts;
    return age >= -5000 && age < RESTARTING_GRACE_MS;
  } catch {
    return false;
  }
}

function readPidFile(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const pid = parseInt(fs.readFileSync(filePath, "utf8").trim(), 10);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function hostsHasToolEntries(hostsFile) {
  try {
    if (!hostsFile || !fs.existsSync(hostsFile)) return false;
    const content = fs.readFileSync(hostsFile, "utf8");
    return content.split(/\r?\n/).some((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return false;
      return ALL_TOOL_HOSTS.some((host) => trimmed.includes(host));
    });
  } catch {
    return false;
  }
}

function probeLocalPort(port = DEFAULT_PORT, timeoutMs = PORT_PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const finish = (alive) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(alive);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function flushSystemDns() {
  try {
    if (IS_WIN) {
      execSync("ipconfig /flushdns", { windowsHide: true, stdio: "ignore", timeout: 3000 });
    } else if (IS_MAC) {
      execSync("dscacheutil -flushcache && killall -HUP mDNSResponder", { stdio: "ignore", timeout: 3000 });
    } else {
      execSync("resolvectl flush-caches 2>/dev/null || true", { stdio: "ignore", timeout: 3000 });
    }
  } catch { /* best effort */ }
}

async function stripToolHostsAtomic(hostsFile = DEFAULT_HOSTS_FILE) {
  if (!hostsFile || !fs.existsSync(hostsFile)) return false;
  const current = fs.readFileSync(hostsFile, "utf8");
  const eol = IS_WIN ? "\r\n" : "\n";
  const filtered = current
    .split(/\r?\n/)
    .filter((line) => !ALL_TOOL_HOSTS.some((host) => line.includes(host)))
    .join(eol);
  const next = filtered.replace(/[\r\n\s]+$/g, "") + eol;
  if (next === current) return false;

  const isRealSystemHosts = path.resolve(hostsFile).toLowerCase() === path.resolve(DEFAULT_HOSTS_FILE).toLowerCase();

  try {
    const tmpNew = `${hostsFile}.9router.new`;
    const tmpBak = `${hostsFile}.9router.bak`;
    fs.writeFileSync(tmpNew, next, "utf8");
    try { fs.unlinkSync(tmpBak); } catch { /* ignore */ }
    fs.renameSync(hostsFile, tmpBak);
    try {
      fs.renameSync(tmpNew, hostsFile);
    } catch (renameErr) {
      try { fs.renameSync(tmpBak, hostsFile); } catch { fs.writeFileSync(hostsFile, current, "utf8"); }
      throw renameErr;
    }
    try { fs.unlinkSync(tmpBak); } catch { /* ignore */ }
  } catch (writeErr) {
    if (IS_WIN && isRealSystemHosts && !isAdmin()) {
      const hostsList = ALL_TOOL_HOSTS.map(quotePs).join(",");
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
      return true;
    }
    throw writeErr;
  }

  if (isRealSystemHosts) {
    flushSystemDns();
  }
  return true;
}

function appendBridgeEventAtomic(bridgeEventsFile, evt) {
  if (!bridgeEventsFile) return;
  try {
    const dir = path.dirname(bridgeEventsFile);
    fs.mkdirSync(dir, { recursive: true });
    let list = [];
    if (fs.existsSync(bridgeEventsFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(bridgeEventsFile, "utf8"));
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    const entry = {
      id: evt.id || (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : crypto.randomBytes(8).toString("hex")),
      ts: evt.ts || new Date().toISOString(),
      ...evt,
    };
    const next = [entry, ...list].slice(0, MAX_BRIDGE_EVENTS);
    const tmp = `${bridgeEventsFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(tmp, bridgeEventsFile);
  } catch { /* best effort */ }
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try { fs.unlinkSync(filePath); } catch { /* ignore */ }
}

/**
 * Execute one guardian check tick. Dependency-injected for deterministic unit testing.
 */
async function runGuardianTick({
  hostsFile = DEFAULT_HOSTS_FILE,
  port = DEFAULT_PORT,
  lockFile = DEFAULT_LOCK_FILE,
  pidFile = DEFAULT_PID_FILE,
  guardianPidFile = DEFAULT_GUARDIAN_PID_FILE,
  restartingFile = DEFAULT_RESTARTING_FILE,
  bridgeEventsFile = DEFAULT_BRIDGE_EVENTS_FILE,
  consecutiveDeadCount = 0,
  now = Date.now(),
  probePortFn = probeLocalPort,
  isPidAliveFn = isProcessAlive,
  removeHostsFn = stripToolHostsAtomic,
} = {}) {
  const hasHosts = hostsHasToolEntries(hostsFile);
  const mitmPid = readPidFile(pidFile);
  const mitmPidAlive = Boolean(mitmPid && isPidAliveFn(mitmPid));

  if (!hasHosts && !mitmPidAlive) {
    safeUnlink(guardianPidFile);
    return { action: "exit", consecutiveDeadCount: 0, cleaned: false, reason: "no-hosts-and-mitm-stopped" };
  }

  const portAlive = await probePortFn(port, PORT_PROBE_TIMEOUT_MS);
  if (portAlive) {
    return { action: "ok", consecutiveDeadCount: 0, cleaned: false };
  }

  const lockPid = readPidFile(lockFile);
  const lockHeld = Boolean(lockPid && isPidAliveFn(lockPid));
  if (lockHeld) {
    return { action: "locked", consecutiveDeadCount: 0, cleaned: false };
  }

  if (isRestartingMarkerFresh(restartingFile, now)) {
    return { action: "restarting", consecutiveDeadCount: 0, cleaned: false };
  }

  const nextDeadCount = (Number(consecutiveDeadCount) || 0) + 1;
  if (nextDeadCount >= MAX_DEAD_TICKS) {
    let cleaned = false;
    if (hasHosts) {
      await removeHostsFn(hostsFile);
      cleaned = true;
      appendBridgeEventAtomic(bridgeEventsFile, {
        type: "guardian-hosts-cleaned",
        tool: "all",
        reason: "port-443-dead",
      });
      log("🛡️ [HostsGuardian] Port 443 dead (~3s) — stripped tool hosts and flushed DNS");
    }
    safeUnlink(pidFile);
    safeUnlink(guardianPidFile);
    return { action: "cleaned-and-exit", consecutiveDeadCount: nextDeadCount, cleaned, reason: "port-443-dead" };
  }

  return { action: "dead-wait", consecutiveDeadCount: nextDeadCount, cleaned: false };
}

function startStandaloneGuardian() {
  if (process.stdout?.on) process.stdout.on("error", () => {});
  if (process.stderr?.on) process.stderr.on("error", () => {});

  try {
    fs.mkdirSync(path.dirname(DEFAULT_GUARDIAN_PID_FILE), { recursive: true });
    fs.writeFileSync(DEFAULT_GUARDIAN_PID_FILE, String(process.pid), "utf8");
  } catch (e) {
    err(`[HostsGuardian] Failed to write .guardian.pid: ${e.message}`);
  }

  let consecutiveDeadCount = 0;
  let ticking = false;
  let timer = null;

  const stopAndExit = (code = 0) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    safeUnlink(DEFAULT_GUARDIAN_PID_FILE);
    process.exit(code);
  };

  process.on("SIGINT", () => stopAndExit(0));
  process.on("SIGTERM", () => stopAndExit(0));

  const executeTick = async () => {
    if (ticking) return;
    ticking = true;
    try {
      const res = await runGuardianTick({
        hostsFile: DEFAULT_HOSTS_FILE,
        port: DEFAULT_PORT,
        lockFile: DEFAULT_LOCK_FILE,
        pidFile: DEFAULT_PID_FILE,
        guardianPidFile: DEFAULT_GUARDIAN_PID_FILE,
        restartingFile: DEFAULT_RESTARTING_FILE,
        bridgeEventsFile: DEFAULT_BRIDGE_EVENTS_FILE,
        consecutiveDeadCount,
      });
      consecutiveDeadCount = res.consecutiveDeadCount;
      if (res.action === "exit" || res.action === "cleaned-and-exit") {
        stopAndExit(0);
      }
    } catch (e) {
      err(`[HostsGuardian] Tick error: ${e.message}`);
    } finally {
      ticking = false;
    }
  };

  timer = setInterval(() => {
    executeTick().catch(() => {});
  }, GUARDIAN_INTERVAL_MS);

  log(`🛡️ [HostsGuardian] Watching port :${DEFAULT_PORT} & hosts (DATA_DIR=${DATA_DIR})`);
}

if (require.main === module) {
  startStandaloneGuardian();
}

module.exports = {
  GUARDIAN_INTERVAL_MS,
  PORT_PROBE_TIMEOUT_MS,
  MAX_DEAD_TICKS,
  RESTARTING_GRACE_MS,
  isRestartingMarkerFresh,
  hostsHasToolEntries,
  probeLocalPort,
  stripToolHostsAtomic,
  runGuardianTick,
};
