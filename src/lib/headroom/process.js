import fs from "fs";
import net from "net";
import path from "path";
import { execFileSync, spawn } from "child_process";
import { DATA_DIR } from "@/lib/dataDir.js";
import { findHeadroomBinary, findPython310, HEADROOM_COMPRESSION_EXTRAS, EXTRA_MARKERS, getInstalledHeadroomExtras, invalidateHeadroomEnvCache, probeProxyRunning, EXTENDED_PATH } from "./detect.js";

const HEADROOM_DIR = path.join(DATA_DIR, "headroom");
const PID_FILE = path.join(HEADROOM_DIR, "proxy.pid");
const LOG_FILE = path.join(HEADROOM_DIR, "proxy.log");
const INSTALL_LOG_FILE = path.join(HEADROOM_DIR, "install.log");
const DEFAULT_PORT = 8787;
const STARTUP_TIMEOUT_MS = 8000;
const PROXY_HELP_TIMEOUT_MS = 15000;
const PROXY_FLAGS_CACHE_TTL_MS = 5 * 60 * 1000;
const proxyFlagsCache = new Map();

function ensureDir() {
  if (!fs.existsSync(HEADROOM_DIR)) fs.mkdirSync(HEADROOM_DIR, { recursive: true });
}

function readPid() {
  try {
    if (fs.existsSync(PID_FILE)) return parseInt(fs.readFileSync(PID_FILE, "utf8"), 10);
  } catch { /* ignore */ }
  return null;
}

function writePid(pid) {
  ensureDir();
  fs.writeFileSync(PID_FILE, String(pid));
}

function clearPid() {
  try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
}

// process.kill throws if pid is dead — use this to probe.
export function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

export function getManagedPid() {
  const pid = readPid();
  return pid && isPidAlive(pid) ? pid : null;
}

// Build proxy CLI flags for the active compression extras and runtime options.
// `[code]` is off by default -> `--code-aware`; `[ml]` is on by default -> `--disable-kompress`.
function extrasProxyArgs({ codeAware, kompress, mode, targetRatio } = {}) {
  const args = [];
  if (codeAware) args.push("--code-aware");
  if (kompress === false) args.push("--disable-kompress");
  if (mode === "token") args.push("--mode", "token");
  if (typeof targetRatio === "number" && Number.isFinite(targetRatio) && targetRatio >= 0.1 && targetRatio <= 0.95) {
    args.push("--target-ratio", String(targetRatio));
  }
  return args;
}

function validateProxyOptions(binary, flags) {
  const flagNames = flags.filter((flag) => flag.startsWith("--"));
  if (!flagNames.length) return;

  const now = Date.now();
  let supported;
  const cached = !process.env.VITEST ? proxyFlagsCache.get(binary) : null;
  if (cached && now - cached.timestamp < PROXY_FLAGS_CACHE_TTL_MS) {
    supported = cached.supported;
  } else {
    let help;
    try {
      help = execFileSync(binary, ["proxy", "--help"], {
        encoding: "utf8",
        timeout: PROXY_HELP_TIMEOUT_MS,
        windowsHide: true,
        env: { ...process.env, PATH: EXTENDED_PATH },
      });
    } catch {
      throw new Error("Could not check which proxy options the installed Headroom CLI supports");
    }
    supported = help.match(/--[\w-]+/g) || [];
    if (!process.env.VITEST) {
      proxyFlagsCache.set(binary, { supported, timestamp: now });
    }
  }

  const unsupported = flagNames.filter((flag) => !supported.includes(flag));
  if (unsupported.length) {
    const error = new Error(`The installed Headroom CLI does not support: ${unsupported.join(", ")}`);
    error.code = "UNSUPPORTED_PROXY_OPTION";
    throw error;
  }
}

function getProxyCommand(options) {
  const binary = findHeadroomBinary();
  if (!binary) {
    const err = new Error("Headroom CLI not installed");
    err.code = "NOT_INSTALLED";
    throw err;
  }

  const flags = extrasProxyArgs(options);
  validateProxyOptions(binary, flags);
  return { binary, flags };
}

function isPortBound(port, host = "127.0.0.1", timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (bound) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(bound);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

function scheduleHeadroomCompressWarmup(healthUrl, expectedPid) {
  if (process.env.VITEST) return;
  const base = String(healthUrl).replace(/\/$/, "").replace(/^(https?:\/\/)localhost/i, "$1127.0.0.1");
  (async () => {
    const deadline = Date.now() + 65000;
    while (Date.now() < deadline) {
      if (getManagedPid() !== expectedPid) return;
      try {
        const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const kompressCheck = data?.checks?.kompress;
          const kompressReady = !kompressCheck?.enabled || kompressCheck.ready === true;
          if (data?.ready && kompressReady) {
            await fetch(`${base}/v1/compress`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                model: "claude-sonnet-4-5",
                messages: [
                  { role: "user", content: "warmup" },
                  { role: "tool", tool_call_id: "warmup-0", content: "line\n".repeat(40) },
                ],
              }),
              signal: AbortSignal.timeout(25000),
            }).catch(() => {});
            return;
          }
        }
      } catch {
        // Still booting
      }
      await new Promise((r) => {
        const t = setTimeout(r, 2000);
        t.unref?.();
      });
    }
  })().catch(() => {});
}

export function startHeadroomProxy(options = {}) {
  return startProxy(options);
}

async function startProxy({ url, port = DEFAULT_PORT, ...options }, command) {
  const safePort = Number(port) > 0 && Number(port) < 65536 ? Number(port) : DEFAULT_PORT;
  const healthUrl = url || `http://localhost:${safePort}`;
  const external = { running: true, external: true, alreadyRunning: true };
  const existing = getManagedPid();
  if (existing) return { pid: existing, alreadyRunning: true };

  const healthy = await probeProxyRunning(healthUrl);
  const concurrentPid = getManagedPid();
  if (concurrentPid) return { pid: concurrentPid, alreadyRunning: true };
  if (healthy) return external;

  const { binary, flags } = command || getProxyCommand(options);

  if (!process.env.VITEST && await isPortBound(safePort)) {
    if (await probeProxyRunning(healthUrl)) return external;
    const err = new Error(`Port ${safePort} is already in use by another process — cannot bind Headroom proxy`);
    err.code = "PORT_IN_USE";
    throw err;
  }

  ensureDir();
  // spawn stdio requires fd numbers, not WriteStream objects.
  const outFd = fs.openSync(LOG_FILE, "a");

  const args = ["proxy", "--port", String(safePort), ...flags];
  // Opt out of anonymous session beacon upload unless caller explicitly enables telemetry
  const childEnv = options.telemetry === true
    ? { ...process.env, PATH: EXTENDED_PATH }
    : { HEADROOM_BEACON: "off", HEADROOM_TELEMETRY: "off", ...process.env, PATH: EXTENDED_PATH };
  const child = spawn(binary, args, {
    stdio: ["ignore", outFd, outFd],
    detached: true,
    windowsHide: true,
    env: childEnv,
  });

  if (!child.pid) {
    fs.closeSync(outFd);
    const err = new Error("Failed to spawn headroom proxy");
    err.code = "SPAWN_FAILED";
    throw err;
  }

  child.unref();
  writePid(child.pid);

  // Wait until the process either stays alive briefly (success) or exits fast (failure).
  try {
    await new Promise((resolve, reject) => {
      const startupTimer = setTimeout(() => {
        if (isPidAlive(child.pid)) resolve();
        else {
          const error = new Error("headroom proxy exited during startup — see proxy.log");
          error.code = "EARLY_EXIT";
          reject(error);
        }
      }, STARTUP_TIMEOUT_MS);

      child.once("exit", (code) => {
        clearTimeout(startupTimer);
        if (readPid() === child.pid) clearPid();
        const error = new Error(`headroom proxy exited early (code=${code}) — see proxy.log`);
        error.code = "EARLY_EXIT";
        reject(error);
      });
    });
  } catch (error) {
    if (error.code === "EARLY_EXIT" && await probeProxyRunning(healthUrl)) {
      const managedPid = getManagedPid();
      return managedPid ? { pid: managedPid, alreadyRunning: true } : external;
    }
    throw error;
  } finally {
    // Close the parent's copy once. The child retains its own after unref.
    fs.closeSync(outFd);
  }

  scheduleHeadroomCompressWarmup(healthUrl, child.pid);
  return { pid: child.pid, alreadyRunning: false };
}

// Kill process tree on Windows so child Python Uvicorn workers do not stay orphaned on :8787
function killProcessTree(pid) {
  if (process.platform === "win32" && !process.env.VITEST) {
    try {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
        timeout: 5000,
      });
      return;
    } catch {
      // Fall back to POSIX-style kill if process already exited or taskkill failed
    }
  }
  process.kill(pid, "SIGTERM");
  setTimeout(() => {
    if (isPidAlive(pid)) {
      try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ }
    }
  }, 2000);
}

export function stopHeadroomProxy() {
  const pid = getManagedPid();
  if (!pid) return { stopped: false, reason: "not_running" };
  try {
    killProcessTree(pid);
    clearPid();
    return { stopped: true, pid };
  } catch (e) {
    clearPid();
    const err = new Error(`Failed to stop headroom proxy: ${e.message}`);
    err.code = "STOP_FAILED";
    throw err;
  }
}

// Stop the managed proxy (if any), wait for the pid to die, then start again
// with the given flags. Used when toggling active extras that require a restart.
export async function restartHeadroomProxy(opts = {}) {
  const pid = getManagedPid();
  const command = pid ? getProxyCommand(opts) : null;
  if (pid) {
    try { killProcessTree(pid); } catch { /* already gone */ }
    // Wait up to ~3s for graceful exit, force-kill if still alive.
    for (let i = 0; i < 30 && isPidAlive(pid); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (isPidAlive(pid)) {
      try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ }
      await new Promise((r) => setTimeout(r, 300));
    }
    clearPid();
  }
  return startProxy(opts, command);
}

export function getHeadroomLogTail(maxLines = 200) {
  try {
    if (!fs.existsSync(LOG_FILE)) return "";
    const content = fs.readFileSync(LOG_FILE, "utf8");
    const lines = content.split(/\r?\n/).filter(Boolean);
    return lines.slice(-maxLines).join("\n");
  } catch { return ""; }
}

// Install (or upgrade) headroom-ai with the requested compression extras.
// `extras` is a whitelist from HEADROOM_COMPRESSION_EXTRAS — anything else
// is rejected to keep the install surface predictable. Always installs the
// `proxy` base + whatever extras the user picked, regardless of what is
// already present.
export async function installHeadroomExtras(extras = []) {
  const requested = Array.isArray(extras) ? extras.filter((e) => HEADROOM_COMPRESSION_EXTRAS.includes(e)) : [];
  const py = findPython310();
  if (!py) {
    const err = new Error("Python >= 3.10 not found");
    err.code = "NO_PYTHON";
    throw err;
  }
  if (!findHeadroomBinary()) {
    const err = new Error("headroom-ai not installed (run `pip install headroom-ai[proxy]` first)");
    err.code = "NOT_INSTALLED";
    throw err;
  }
  // pip install string is built from a closed set (HEADROOM_COMPRESSION_EXTRAS),
  // so it cannot be poisoned by caller input — the comma-list is a fixed
  // ['proxy', ...requested]. No shell interpolation.
  const extrasList = ["proxy", ...requested].join(",");
  const spec = `headroom-ai[${extrasList}]`;
  const args = ["-m", "pip", "install", "--upgrade", spec];

  ensureDir();
  // Truncate ("w") so the log reflects only the current install for live progress.
  const outFd = fs.openSync(INSTALL_LOG_FILE, "w");
  const child = spawn(py, args, {
    stdio: ["ignore", outFd, outFd],
    windowsHide: true,
    env: { ...process.env },
  });

  return new Promise((resolve, reject) => {
    child.once("error", (e) => { fs.closeSync(outFd); reject(e); });
    child.once("exit", (code) => {
      fs.closeSync(outFd);
      if (code === 0) {
        invalidateHeadroomEnvCache();
        const status = getInstalledHeadroomExtras(py, { refresh: true });
        resolve({ success: true, code, spec, extras: requested, ...status });
      } else {
        const err = new Error(`pip install exited with code=${code} — see headroom/install.log`);
        err.code = "INSTALL_FAILED";
        reject(err);
      }
    });
  });
}

// Uninstall the marker packages that back a single extra (e.g. `ml` → torch,
// huggingface-hub). `headroom-ai` base and the `proxy` extra are never removed.
export async function uninstallHeadroomExtras(extras = []) {
  const requested = Array.isArray(extras) ? extras.filter((e) => HEADROOM_COMPRESSION_EXTRAS.includes(e)) : [];
  const py = findPython310();
  if (!py) {
    const err = new Error("Python >= 3.10 not found");
    err.code = "NO_PYTHON";
    throw err;
  }
  const pkgs = [...new Set(requested.flatMap((e) => EXTRA_MARKERS[e] || []))];
  if (pkgs.length === 0) {
    const err = new Error("No valid extras to remove");
    err.code = "INVALID_EXTRAS";
    throw err;
  }
  const args = ["-m", "pip", "uninstall", "-y", ...pkgs];

  ensureDir();
  const outFd = fs.openSync(INSTALL_LOG_FILE, "w");
  const child = spawn(py, args, {
    stdio: ["ignore", outFd, outFd],
    windowsHide: true,
    env: { ...process.env },
  });

  return new Promise((resolve, reject) => {
    child.once("error", (e) => { fs.closeSync(outFd); reject(e); });
    child.once("exit", (code) => {
      fs.closeSync(outFd);
      if (code === 0) {
        invalidateHeadroomEnvCache();
        const status = getInstalledHeadroomExtras(py, { refresh: true });
        resolve({ success: true, code, removed: pkgs, extras: requested, ...status });
      } else {
        const err = new Error(`pip uninstall exited with code=${code} — see headroom/install.log`);
        err.code = "UNINSTALL_FAILED";
        reject(err);
      }
    });
  });
}

// Read the tail of the install/uninstall log for live progress in the UI.
export function getInstallLogTail(maxLines = 15) {
  try {
    if (!fs.existsSync(INSTALL_LOG_FILE)) return "";
    const lines = fs.readFileSync(INSTALL_LOG_FILE, "utf8").split(/\r?\n/).filter(Boolean);
    return lines.slice(-maxLines).join("\n");
  } catch { return ""; }
}
