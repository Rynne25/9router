// Standalone detached updater process.
// Spawns `npm i -g <pkg>@latest`, exposes progress via tiny HTTP server.
// Survives after parent Next server exits (detached + unref by spawner).

const { spawn, execFileSync } = require("child_process");
const http = require("http");
const net = require("net");
const path = require("path");
const fs = require("fs");
const os = require("os");

const TRUSTED_RELEASE_TARBALL_RE = /^https:\/\/github\.com\/Rynne25\/9router\/releases\/(latest\/download|download\/v[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?)\/(9router(?:-[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?)?|9router-patch)\.tgz$/;
const TRUSTED_NPM_SPEC_RE = /^9router(?:@[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?)?$/;
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

function assertTrustedPackageTarget(target) {
  const trimmed = typeof target === "string" ? target.trim() : "";
  if (!TRUSTED_RELEASE_TARBALL_RE.test(trimmed) && !TRUSTED_NPM_SPEC_RE.test(trimmed)) {
    throw new Error(`Untrusted update target rejected: ${trimmed.slice(0, 120)}`);
  }
  return trimmed;
}

function assertSafeArchiveEntries(tarFile) {
  const listing = execFileSync("tar", ["-tzf", tarFile], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 20000,
    maxBuffer: 16 * 1024 * 1024,
  });
  for (const rawLine of listing.split(/\r?\n/)) {
    const entry = rawLine.trim();
    if (!entry) continue;
    if (
      entry.startsWith("/") ||
      entry.startsWith("\\") ||
      /^[A-Za-z]:/.test(entry) ||
      /(^|[\\/])\.\.([\\/]|$)/.test(entry)
    ) {
      throw new Error(`Unsafe archive entry rejected (path traversal): ${entry}`);
    }
  }
}

async function fetchTrustedTarball(url) {
  assertTrustedPackageTarget(url);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.url) {
    const finalHost = new URL(res.url).hostname.toLowerCase();
    if (!ALLOWED_DOWNLOAD_HOSTS.has(finalHost)) {
      throw new Error(`Unexpected redirect host rejected: ${finalHost}`);
    }
  }
  return Buffer.from(await res.arrayBuffer());
}

const packageName = assertTrustedPackageTarget(process.env.UPDATER_PKG_NAME || "9router");
const port = parseInt(process.env.UPDATER_PORT || "20129", 10);
const tailLines = parseInt(process.env.UPDATER_TAIL_LINES || "8", 10);
const maxRetries = parseInt(process.env.UPDATER_RETRIES || "3", 10);
const retryDelayMs = parseInt(process.env.UPDATER_RETRY_DELAY_MS || "5000", 10);
const lingerMs = parseInt(process.env.UPDATER_LINGER_MS || "30000", 10);
const waitMinMs = parseInt(process.env.UPDATER_WAIT_MIN_MS || "3000", 10);
const waitMaxMs = parseInt(process.env.UPDATER_WAIT_MAX_MS || "15000", 10);
const waitCheckMs = parseInt(process.env.UPDATER_WAIT_CHECK_MS || "500", 10);
const appPort = parseInt(process.env.UPDATER_APP_PORT || "20128", 10);

// Data directory (match mitm/paths.js logic)
function getDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "9router");
  }
  return path.join(os.homedir(), ".9router");
}
const updateDir = path.join(getDataDir(), "update");
try { fs.mkdirSync(updateDir, { recursive: true }); } catch { /* best effort */ }
const statusFile = path.join(updateDir, "status.json");
const logFile = path.join(updateDir, "install.log");

const state = {
  phase: "starting",
  packageName,
  startedAt: Date.now(),
  finishedAt: null,
  attempt: 0,
  maxRetries,
  done: false,
  success: false,
  exitCode: null,
  error: null,
  logTail: [],
};

function pushLog(line) {
  const trimmed = line.replace(/\r?\n$/, "");
  if (!trimmed) return;
  state.logTail.push(trimmed);
  if (state.logTail.length > tailLines) state.logTail = state.logTail.slice(-tailLines);
  try { fs.appendFileSync(logFile, `${trimmed}\n`); } catch { /* best effort */ }
}

function persistStatus() {
  try { fs.writeFileSync(statusFile, JSON.stringify(state, null, 2)); } catch { /* best effort */ }
}

function setPhase(phase) {
  state.phase = phase;
  persistStatus();
}

// HTTP server exposing status (browser polls this while Next server is dead)
const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/update/status" || req.url === "/") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(state));
    return;
  }
  res.statusCode = 404;
  res.end("not found");
});

server.on("error", (e) => {
  state.error = `status server error: ${e.message}`;
  persistStatus();
});

server.listen(port, "127.0.0.1", () => {
  persistStatus();
  waitForAppExit().then(runInstall);
});

// Check if app port is still being listened on (= app server still alive)
function isAppPortBusy() {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const done = (busy) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(300);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(appPort, "127.0.0.1");
  });
}

function killPidForce(pid) {
  if (!pid || pid === process.pid) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/F", "/PID", String(Number(pid))], { stdio: "ignore", windowsHide: true, timeout: 3000 });
    } else {
      process.kill(pid, "SIGKILL");
    }
  } catch { /* already dead or no permission */ }
}

// Force-stop any lingering 9router processes holding file locks on node_modules/9router.
// Preserves MITM running from runtime/mitm/ so MITM Hold-and-Retry keeps clients alive.
function killLingeringProcesses() {
  const dataDir = getDataDir();
  const launcherPidFile = path.join(dataDir, "launcher.pid");

  try {
    if (fs.existsSync(launcherPidFile)) {
      const rec = JSON.parse(fs.readFileSync(launcherPidFile, "utf8"));
      if (rec && rec.serverPid) killPidForce(rec.serverPid);
      if (rec && rec.cliPid) killPidForce(rec.cliPid);
    }
  } catch { /* ignore */ }

  if (process.platform === "win32") {
    try {
      const psCmd = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { ($_.CommandLine -like '*9router*') -and ($_.CommandLine -notlike '*updater.js*') -and ($_.CommandLine -notlike '*runtime\\mitm*') } | Select-Object -ExpandProperty ProcessId";
      const out = execFileSync("powershell", ["-NonInteractive", "-NoProfile", "-WindowStyle", "Hidden", "-Command", psCmd], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 4000,
      });
      out.split(/\r?\n/).map((s) => parseInt(s.trim(), 10)).filter((p) => p && p !== process.pid).forEach(killPidForce);
    } catch { /* best effort */ }
  }
}

async function queryActiveStreamCount() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`http://127.0.0.1:${appPort}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return 0;
    const data = await res.json().catch(() => null);
    return Number(data?.activeStreams) || 0;
  } catch {
    return 0;
  }
}

// Wait for app process to drain active streams and exit cleanly before replacing files
async function waitForAppExit() {
  setPhase("waitingForExit");
  pushLog(`[updater] waiting for app to exit (min ${Math.round(waitMinMs / 1000)}s)...`);

  // Hard minimum delay: OS needs time to release file handles
  await sleep(waitMinMs);

  // Give active SSE streams up to 15s to finish cleanly before force-stopping
  const drainDeadline = Date.now() + 15000;
  while (Date.now() < drainDeadline) {
    const busy = await isAppPortBusy();
    if (!busy) {
      pushLog(`[updater] app port :${appPort} is free, proceeding`);
      return;
    }
    const activeStreams = await queryActiveStreamCount();
    if (activeStreams <= 0) break;
    pushLog(`[updater] waiting for ${activeStreams} active stream(s) to finish before restart...`);
    await sleep(600);
  }

  // Poll app port until free or max timeout; proactively kill lingering processes halfway
  const deadline = Date.now() + (waitMaxMs - waitMinMs);
  let killedLingering = false;
  while (Date.now() < deadline) {
    const busy = await isAppPortBusy();
    if (!busy) {
      pushLog(`[updater] app port :${appPort} is free, proceeding`);
      return;
    }
    if (!killedLingering) {
      killedLingering = true;
      pushLog(`[updater] port :${appPort} still busy, stopping lingering 9router processes...`);
      killLingeringProcesses();
    }
    await sleep(waitCheckMs);
  }
  pushLog(`[updater] timeout waiting for app, cleaning lingering handles and proceeding`);
  killLingeringProcesses();
  await sleep(500);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function resolveGlobalPkgDir() {
  try {
    const isWin = process.platform === "win32";
    const npmCmd = isWin ? "npm.cmd" : "npm";
    const root = execFileSync(npmCmd, ["root", "-g"], { encoding: "utf8", windowsHide: true, timeout: 5000, shell: isWin }).trim();
    if (!root) return null;
    const pkgDir = path.join(root, "9router");
    if (fs.existsSync(path.join(pkgDir, "node_modules")) && fs.existsSync(path.join(pkgDir, "cli.js"))) {
      return pkgDir;
    }
  } catch { /* ignore */ }
  return null;
}

function cleanStaleNextBuild(pkgDir) {
  for (const sub of ["static", "server"]) {
    const dir = path.join(pkgDir, "app", ".next-cli-build", sub);
    try {
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
}

async function tryDeltaPatchUpdate(tarballUrl, pkgDir) {
  const oldDepsPath = path.join(pkgDir, "app", ".fast-build-deps.sha256");
  const appNmPath = path.join(pkgDir, "app", "node_modules");
  if (!fs.existsSync(oldDepsPath) || !fs.existsSync(appNmPath)) return false;

  const oldDepsHash = fs.readFileSync(oldDepsPath, "utf8").trim();
  if (!oldDepsHash) return false;

  const patchUrl = tarballUrl.replace(/\/[^/]+\.tgz(\?.*)?$/i, "/9router-patch.tgz$1");
  if (patchUrl === tarballUrl) return false;

  const tmpFile = path.join(os.tmpdir(), `9router-patch-${Date.now()}.tgz`);
  try {
    pushLog(`[updater] checking delta patch: ${patchUrl}`);
    const buf = await fetchTrustedTarball(patchUrl);
    fs.writeFileSync(tmpFile, buf);
    assertSafeArchiveEntries(tmpFile);

    const newDepsHash = execFileSync("tar", ["-xOzf", tmpFile, "package/app/.fast-build-deps.sha256"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 15000,
    }).trim();

    if (!newDepsHash || newDepsHash !== oldDepsHash) {
      pushLog(`[updater] dependencies changed — switching to full tarball`);
      return false;
    }

    pushLog(`[updater] delta patch extracting (${(buf.length / 1048576).toFixed(1)} MB) via tar...`);
    cleanStaleNextBuild(pkgDir);
    execFileSync("tar", ["-xzf", tmpFile, "-C", pkgDir, "--strip-components=1"], {
      windowsHide: true,
      timeout: 60000,
    });
    const postInstall = path.join(pkgDir, "hooks", "postinstall.js");
    if (fs.existsSync(postInstall)) {
      execFileSync(process.execPath, [postInstall], { cwd: pkgDir, windowsHide: true, timeout: 30000 });
    }
    return true;
  } catch (e) {
    pushLog(`[updater] delta patch skipped (${e.message})`);
    return false;
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
}

async function tryFastTarballUpdate(tarballUrl, pkgDir) {
  const tmpFile = path.join(os.tmpdir(), `9router-update-${Date.now()}.tgz`);
  try {
    pushLog(`[updater] fast-path downloading ${tarballUrl}`);
    const buf = await fetchTrustedTarball(tarballUrl);
    fs.writeFileSync(tmpFile, buf);
    assertSafeArchiveEntries(tmpFile);
    pushLog(`[updater] fast-path extracting (${(buf.length / 1048576).toFixed(1)} MB) via tar...`);
    cleanStaleNextBuild(pkgDir);
    execFileSync("tar", ["-xzf", tmpFile, "-C", pkgDir, "--strip-components=1"], {
      windowsHide: true,
      timeout: 60000,
    });
    const postInstall = path.join(pkgDir, "hooks", "postinstall.js");
    if (fs.existsSync(postInstall)) {
      execFileSync(process.execPath, [postInstall], { cwd: pkgDir, windowsHide: true, timeout: 30000 });
    }
    return true;
  } catch (e) {
    pushLog(`[updater] fast-path fallback to npm (${e.message})`);
    return false;
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
}

async function runInstall() {
  state.attempt += 1;
  setPhase("installing");

  if (/^https?:\/\/.*\.tgz(\?.*)?$/i.test(packageName)) {
    const pkgDir = resolveGlobalPkgDir();
    if (pkgDir) {
      if (await tryDeltaPatchUpdate(packageName, pkgDir)) {
        finalize(true, 0, null);
        return;
      }
      const ok = await tryFastTarballUpdate(packageName, pkgDir);
      if (ok) {
        finalize(true, 0, null);
        return;
      }
      const latestTarballUrl = "https://github.com/Rynne25/9router/releases/latest/download/9router.tgz";
      if (packageName !== latestTarballUrl) {
        pushLog(`[updater] versioned tarball failed, falling back to latest release tarball: ${latestTarballUrl}`);
        if (await tryDeltaPatchUpdate(latestTarballUrl, pkgDir)) {
          finalize(true, 0, null);
          return;
        }
        if (await tryFastTarballUpdate(latestTarballUrl, pkgDir)) {
          finalize(true, 0, null);
          return;
        }
      }
    }
  }

  pushLog(`[updater] attempt ${state.attempt}/${maxRetries} — npm i -g ${packageName} --prefer-online --no-audit --no-fund`);

  const isWin = process.platform === "win32";
  const cmd = isWin ? "npm.cmd" : "npm";
  const args = ["i", "-g", packageName, "--prefer-online", "--no-audit", "--no-fund", "--loglevel=error"];

  const child = spawn(cmd, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    shell: isWin,
  });

  child.stdout.on("data", (buf) => {
    buf.toString().split(/\r?\n/).forEach(pushLog);
    persistStatus();
  });
  child.stderr.on("data", (buf) => {
    buf.toString().split(/\r?\n/).forEach(pushLog);
    persistStatus();
  });

  child.on("error", (e) => {
    pushLog(`[updater] spawn error: ${e.message}`);
    finalize(false, null, e.message);
  });

  child.on("close", (code) => {
    pushLog(`[updater] npm exited with code ${code}`);
    if (code === 0) {
      finalize(true, code, null);
      return;
    }
    if (state.attempt < maxRetries) {
      pushLog(`[updater] cleaning any remaining file locks and retrying in ${Math.round(retryDelayMs / 1000)}s...`);
      killLingeringProcesses();
      setTimeout(runInstall, retryDelayMs);
      return;
    }
    finalize(false, code, `Install failed after ${maxRetries} attempts`);
  });
}

function openBrowser(url) {
  const platform = process.platform;
  const cmd = platform === "darwin" ? `open "${url}"`
    : platform === "win32" ? `start "" "${url}"`
    : `xdg-open "${url}"`;
  try { spawn(cmd, { shell: true, detached: true, stdio: "ignore" }).unref(); } catch { /* ignore */ }
}

// Wait until app port is listening (server alive again), then open dashboard
async function waitForAppAndOpenBrowser() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const busy = await isAppPortBusy();
    if (busy) {
      openBrowser(`http://localhost:${appPort}/dashboard`);
      pushLog(`[updater] app ready, opened dashboard`);
      return;
    }
    await sleep(1000);
  }
  pushLog(`[updater] app not responding within 30s, skip browser open`);
}

function relaunchApp() {
  if (process.env.UPDATER_RELAUNCH !== "1") return;
  const cmd = process.env.UPDATER_RELAUNCH_CMD;
  if (!cmd) return;
  let args = [];
  try { args = JSON.parse(process.env.UPDATER_RELAUNCH_ARGS || "[]"); } catch { /* noop */ }
  const isWin = process.platform === "win32";
  try {
    const child = spawn(cmd, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      shell: isWin,
      env: { ...process.env, UPDATER_RELAUNCH: "", UPDATER_RELAUNCH_CMD: "", UPDATER_RELAUNCH_ARGS: "" },
    });
    child.unref();
    pushLog(`[updater] relaunched: ${cmd} ${args.join(" ")} (pid=${child.pid})`);
    // Wait for new app to come up, then auto-open browser so user sees the result
    waitForAppAndOpenBrowser();
  } catch (e) {
    pushLog(`[updater] relaunch failed: ${e.message}`);
  }
}

function finalize(success, exitCode, error) {
  state.done = true;
  state.success = success;
  state.exitCode = exitCode;
  state.error = error;
  state.finishedAt = Date.now();
  setPhase(success ? "done" : "error");
  if (success) relaunchApp();
  // Linger so browser can poll final status, then exit & close the port
  setTimeout(() => {
    try { server.close(); } catch { /* ignore */ }
    process.exit(success ? 0 : 1);
  }, lingerMs);
}
