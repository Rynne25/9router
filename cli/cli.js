#!/usr/bin/env node

const { spawn, exec, execSync, execFileSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const net = require("net");
const os = require("os");

function triggerServerBootstrap(port) {
  try {
    const req = http.get(`http://127.0.0.1:${port}/api/settings/require-login`, (res) => {
      res.resume();
    });
    req.on("error", () => {});
    req.setTimeout(5000, () => req.destroy());
  } catch {}
}

// Poll until the server accepts TCP connections on port, or timeout — avoids blind fixed waits.
function waitServerReady(port, { timeoutMs = 15000, intervalMs = 150 } = {}) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tryConnect = () => {
      const socket = net.connect({ host: "127.0.0.1", port }, () => {
        socket.destroy();
        resolve(true);
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() >= deadline) return resolve(false);
        setTimeout(tryConnect, intervalMs);
      });
    };
    tryConnect();
  });
}

// Native spinner - no external dependency
function createSpinner(text) {
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  let interval = null;
  let currentText = text;
  return {
    start() {
      if (process.stdout.isTTY) {
        process.stdout.write(`\r${frames[0]} ${currentText}`);
        interval = setInterval(() => {
          process.stdout.write(`\r${frames[i++ % frames.length]} ${currentText}`);
        }, 80);
      }
      return this;
    },
    stop() {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
      if (process.stdout.isTTY) {
        process.stdout.write("\r\x1b[K");
      }
    },
    succeed(msg) {
      this.stop();
      console.log(`✅ ${msg}`);
    },
    fail(msg) {
      this.stop();
      console.log(`❌ ${msg}`);
    }
  };
}

const pkg = require("./package.json");
const {
  getPidFilePath,
  writePidRecord,
  readPidRecord,
  removePidRecordIfOwner,
  stopRecordedInstance,
  isPortInUse,
  waitForPortFree,
  waitForPidsExit,
  hasAddrInUseError,
  extractBusyPort,
} = require("./src/cli/utils/launcherProcess");
const { ensureSqliteRuntime, buildEnvWithRuntime } = require("./hooks/sqliteRuntime");
const { ensureTrayRuntime } = require("./hooks/trayRuntime");
const args = process.argv.slice(2);

// Subcommands (`9router xai video …`) run against an already-running gateway
// and bypass the launcher flow (no runtime self-heal, no server spawn).
if (args[0] === "xai" && args[1] === "video") {
  const { run } = require("./src/cli/commands/xaiVideo");
  run(args.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`❌ ${err?.message || err}`);
      process.exit(1);
    });
  return;
}

// `9router connect <url>` configures local CLI tools against a remote server, and
// `9router show` prints what they're currently set to — no local server, no
// runtime deps. Usable via `npx 9router …`.
if (args[0] === "connect" || args[0] === "show") {
  const { run } = require(args[0] === "show" ? "./src/cli/commands/show" : "./src/cli/commands/connect");
  run(args.slice(1))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`❌ ${err?.message || err}`);
      process.exit(1);
    });
  return;
}

// `9router setup-saver` installs/inspects Layer-2 Antigravity Token-Saver plugins
// and MCP tools standalone without starting the local server.
if (args[0] === "setup-saver") {
  const { run } = require("./src/cli/commands/setupSaver");
  run(args.slice(1))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`❌ ${err?.message || err}`);
      process.exit(1);
    });
  return;
}

// `9router update` stops any running 9router/MITM instances first to prevent
// Windows EBUSY file locks, then runs npm install -g cleanly with auto-retry.
if (args[0] === "update") {
  (async () => {
    const updateArgs = args.slice(1);
    const shouldRestart = updateArgs.includes("--restart") || updateArgs.includes("-r");
    const targetIdx = updateArgs.indexOf("--target");
    const targetPkg = (targetIdx !== -1 && updateArgs[targetIdx + 1])
      ? updateArgs[targetIdx + 1]
      : "https://github.com/Rynne25/9router/releases/latest/download/9router.tgz";

    const dataDir = process.platform === "win32"
      ? path.join(process.env.APPDATA || "", "9router")
      : path.join(os.homedir(), ".9router");

    console.log("🛑 Đang dừng các tiến trình 9Router đang chạy để tránh lỗi khóa file (EBUSY)...");
    const rec = readPidRecord(getPidFilePath(dataDir));
    if (rec) {
      stopRecordedInstance(rec);
    }
    try {
      killProxyByPidFile();
    } catch {}
    try {
      const cleaned = cleanHostsEntriesSync();
      if (cleaned?.hadEntries && !cleaned?.cleaned) {
        console.warn("⚠️  Phát hiện entry MITM còn sót trong file hosts nhưng không thể tự động gỡ (cần quyền Administrator/sudo). Hãy xóa thủ công hoặc chạy `9router update` với quyền Admin.");
      } else if (cleaned?.cleaned) {
        console.log("🧹 Đã dọn dẹp entry MITM trong file hosts.");
      }
    } catch {}

    if (process.platform === "win32") {
      try {
        const psCmd = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { ($_.CommandLine -like '*9router*') -and ($_.ProcessId -ne ${process.pid}) } | Select-Object -ExpandProperty ProcessId`;
        const out = execSync(`powershell -NonInteractive -NoProfile -WindowStyle Hidden -Command "${psCmd}"`, {
          encoding: "utf8",
          windowsHide: true,
          timeout: 4000,
        });
        for (const line of out.split(/\r?\n/)) {
          const p = parseInt(line.trim(), 10);
          if (p && p !== process.pid) {
            try { execSync(`taskkill /F /T /PID ${p}`, { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch {}
          }
        }
      } catch {}
    }

    await waitForPortFree(20128, { timeoutMs: 4000, intervalMs: 150 });
    await new Promise((r) => setTimeout(r, 800));

    const isWin = process.platform === "win32";
    const npmCmd = isWin ? "npm.cmd" : "npm";
    const maxAttempts = 2;
    let ok = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      console.log(`📦 Đang cập nhật 9Router (lần ${attempt}/${maxAttempts})...`);
      try {
        execSync(`${npmCmd} install -g ${targetPkg} --prefer-online`, {
          stdio: "inherit",
          windowsHide: false,
        });
        ok = true;
        break;
      } catch {
        if (attempt < maxAttempts) {
          console.log("⚠️  Gặp lỗi khóa file, đang đợi giải phóng handle để thử lại...");
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }

    if (!ok) {
      console.error("❌ Cập nhật thất bại. Nếu đang chạy bằng quyền Administrator, hãy mở CMD/PowerShell bằng Run as Administrator rồi chạy lại `9router update`.");
      process.exit(1);
    }

    console.log("✅ Cập nhật 9Router thành công!");
    if (shouldRestart) {
      console.log("🚀 Đang khởi động lại 9Router...");
      const child = spawn(isWin ? "9router.cmd" : "9router", ["--no-browser", "--skip-update"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        shell: isWin,
      });
      child.unref();
    } else {
      console.log("👉 Chạy `9router` để khởi động lại.");
    }
    process.exit(0);
  })();
  return;
}

// Self-heal SQLite runtime deps (sql.js + better-sqlite3) into ~/.9router/runtime
// so the server can resolve them via NODE_PATH. Best-effort — sql.js is required,
// better-sqlite3 is optional. Logs to stderr only on failure.
try { ensureSqliteRuntime({ silent: true }); } catch {}

// Self-heal tray runtime (systray for macOS/Linux only). Windows skipped.
try { ensureTrayRuntime({ silent: true }); } catch {}

// Configuration constants
const APP_NAME = pkg.name; // Use from package.json
const INSTALL_CMD_LATEST = `npm install -g https://github.com/Rynne25/9router/releases/latest/download/9router.tgz`;

const DEFAULT_PORT = 20128;
const DEFAULT_HOST = process.env.HOST || "127.0.0.1";

// First non-internal IPv4 — the address remote peers actually reach when bound to 0.0.0.0.
function getLanIp() {
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family === "IPv4" && !i.internal) return i.address;
    }
  }
  return null;
}

// Parse arguments
let port = DEFAULT_PORT;
let host = DEFAULT_HOST;
let noBrowser = false;
let skipUpdate = false;
let showLog = false;
let trayMode = false;

// Local URL stays "localhost"; warn separately when bound to all interfaces (network-exposed).
function getDisplayHost() {
  return host === "0.0.0.0" || host === "::" || host === "127.0.0.1" ? "localhost" : host;
}
const MAX_PORT_ATTEMPTS = 10;
// Upper bounds for waiting on killed processes / a released port. Both waits
// return as soon as the condition holds, so the common case costs nothing.
const PROCESS_EXIT_WAIT_MS = 1000;
const PORT_RELEASE_WAIT_MS = 3000;
// Identifiers for killAllAppProcesses - only kill 9router specifically
const PROCESS_IDENTIFIERS = [
  '9router'  // Only package name - avoid killing other apps
];

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port" || args[i] === "-p") {
    port = parseInt(args[i + 1], 10) || DEFAULT_PORT;
    i++;
  } else if (args[i] === "--host" || args[i] === "-H") {
    host = args[i + 1] || DEFAULT_HOST;
    i++;
  } else if (args[i] === "--no-browser" || args[i] === "-n") {
    noBrowser = true;
  } else if (args[i] === "--log" || args[i] === "-l") {
    showLog = true;
  } else if (args[i] === "--skip-update") {
    skipUpdate = true;
  } else if (args[i] === "--tray" || args[i] === "-t") {
    trayMode = true;
    process.env.TRAY_MODE = "1";
  } else if (args[i] === "--help" || args[i] === "-h") {
    console.log(`
Usage: ${APP_NAME} [options]

Options:
  -p, --port <port>   Port to run the server (default: ${DEFAULT_PORT})
  -H, --host <host>   Host to bind (default: ${DEFAULT_HOST})
  -n, --no-browser    Don't open browser automatically
  -l, --log           Show server logs (default: hidden)
  -t, --tray          Run in system tray mode (background)
  --skip-update       Skip auto-update check
  -h, --help          Show this help message
  -v, --version       Show version

Commands:
  update              Stop running 9router safely and update to latest version
                      (use --restart to auto-start after update)
  connect <server-url> Configure Claude Code for a remote 9router server
                      (npx 9router connect http://host:20128 — no install needed)
  show [tool…]        Show each CLI tool's current 9router config and models
                      (e.g. 9router show claude)
  setup-saver         Install/manage Layer-2 Antigravity Token-Saver plugins & MCP
                      (use --status, --yes, --pack smart|node20, --plugin <id>)
  xai video --prompt "..." --output video.mp4
                      Generate a Grok Imagine video via the running gateway
                      (see: ${APP_NAME} xai video --help)
`);
    process.exit(0);
  } else if (args[i] === "--version" || args[i] === "-v") {
    console.log(pkg.version);
    process.exit(0);
  }
}

// Auto-relaunch after update: detached process has no TTY → fallback to tray
if (skipUpdate && !trayMode && !process.stdin.isTTY) {
  trayMode = true;
  process.env.TRAY_MODE = "1";
}

// Always use Node.js runtime with absolute path
const RUNTIME = process.execPath;

// Compare semver versions: returns 1 if a > b, -1 if a < b, 0 if equal
function compareVersions(a, b) {
  const partsA = a.split(".").map(Number);
  const partsB = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (partsA[i] > partsB[i]) return 1;
    if (partsA[i] < partsB[i]) return -1;
  }
  return 0;
}

// Get app data dir (matches app/src/lib/dataDir.js convention)
function getAppDataDir() {
  return process.platform === "win32"
    ? path.join(process.env.APPDATA || "", "9router")
    : path.join(os.homedir(), ".9router");
}

// Kill PID from file (best-effort, removes file after)
function killByPidFile(pidFile) {
  try {
    if (!fs.existsSync(pidFile)) return;
    const pid = parseInt(fs.readFileSync(pidFile, "utf8").trim(), 10);
    if (!pid) return;
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 3000 });
      } else {
        process.kill(pid, "SIGKILL");
      }
    } catch { }
    try { fs.unlinkSync(pidFile); } catch { }
  } catch { }
}

// Kill tunnel processes (cloudflared/tailscale) by their PID files
function killTunnelByPidFile() {
  const tunnelDir = path.join(getAppDataDir(), "tunnel");
  killByPidFile(path.join(tunnelDir, "cloudflared.pid"));
  killByPidFile(path.join(tunnelDir, "tailscale.pid"));
}

// Kill cloudflared whose --url targets this app's port (covers stale PID file case).
// Runs the process scan asynchronously so it never blocks launcher startup.
function killCloudflaredByAppPort(appPort) {
  if (!appPort) return;
  const portMatchers = [`localhost:${appPort}`, `127.0.0.1:${appPort}`];
  const isWin = process.platform === "win32";
  const scanCmd = isWin
    ? `powershell -NonInteractive -WindowStyle Hidden -Command "Get-WmiObject Win32_Process -Filter 'Name=\\"cloudflared.exe\\"' | Select-Object ProcessId,CommandLine | ConvertTo-Csv -NoTypeInformation"`
    : "ps -eo pid,command 2>/dev/null";
  exec(scanCmd, { encoding: "utf8", windowsHide: true, timeout: 5000 }, (err, output) => {
    if (err || !output) return;
    const pids = [];
    const lines = isWin ? output.split("\n").slice(1) : output.split("\n");
    lines.forEach(line => {
      if (!portMatchers.some(m => line.includes(m))) return;
      if (isWin) {
        const match = line.match(/^"(\d+)"/);
        if (match) pids.push(Number(match[1]));
      } else if (line.includes("cloudflared")) {
        const pid = Number(line.trim().split(/\s+/)[0]);
        if (Number.isSafeInteger(pid) && pid > 0) pids.push(pid);
      }
    });
    pids.forEach(pid => {
      try {
        if (isWin) execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 3000 });
        else process.kill(pid, "SIGKILL");
      } catch { }
    });
  });
}

// Kill all 9router processes (full machine-wide scan — slow on Windows, so the
// launcher only uses it as a fallback; see stopPreviousInstance).
function killAllAppProcesses() {
  return new Promise((resolve) => {
    try {
      const platform = process.platform;
      let pids = [];

      if (platform === "win32") {
        // Windows: use WMI to get full CommandLine (tasklist /V doesn't include it)
        try {
          const psCmd = `powershell -NonInteractive -WindowStyle Hidden -Command "Get-WmiObject Win32_Process -Filter 'Name=\\"node.exe\\"' | Select-Object ProcessId,CommandLine | ConvertTo-Csv -NoTypeInformation"`;
          const output = execSync(psCmd, {
            encoding: "utf8",
            windowsHide: true,
            timeout: 5000
          });
          const lines = output.split("\n").slice(1).filter(l => l.trim());
          lines.forEach(line => {
            // Whitelist: real node process running 9router/cli.js, or next-server.
            // Avoids killing editors/grep/strace/cursor that just have "9router" in cmdline.
            const cmd = line.toLowerCase();
            const isAppProcess =
              (cmd.includes("node") && cmd.includes("9router") && (cmd.includes("cli.js") || cmd.includes("\\9router") || cmd.includes("/9router")))
              || cmd.includes("next-server");
            if (isAppProcess) {
              const match = line.match(/^"(\d+)"/);
              if (match && match[1] && match[1] !== process.pid.toString()) {
                pids.push(match[1]);
              }
            }
          });
        } catch (e) {
          // No processes found or error - continue
        }
      } else {
        // macOS/Linux: use ps to find all matching processes
        try {
          const output = execSync('ps aux 2>/dev/null', {
            encoding: 'utf8',
            timeout: 5000
          });
          const lines = output.split('\n');

          lines.forEach(line => {
            // Whitelist: real node process running 9router/cli.js, or next-server.
            // Avoids killing grep/strace/editors/cursor that incidentally match "9router".
            const cmd = line.toLowerCase();
            const isAppProcess =
              (cmd.includes("node") && cmd.includes("9router") && (cmd.includes("cli.js") || cmd.includes("/9router")))
              || cmd.includes("next-server");
            if (isAppProcess) {
              const parts = line.trim().split(/\s+/);
              const pid = parts[1];
              if (pid && !isNaN(pid) && pid !== process.pid.toString()) {
                pids.push(pid);
              }
            }
          });
        } catch (e) {
          // No processes found or error - continue
        }
      }

      // Kill all found processes
      if (pids.length > 0) {
        pids.forEach(pid => {
          try {
            if (platform === "win32") {
              execSync(`taskkill /F /PID ${pid} 2>nul`, { stdio: 'ignore', shell: true, windowsHide: true, timeout: 3000 });
            } else {
              execSync(`kill -9 ${pid} 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
            }
          } catch (err) {
            // Process already dead or can't kill - continue
          }
        });

        // Wait for processes to terminate — returns as soon as they are gone.
        waitForPidsExit(pids.map(Number), { timeoutMs: PROCESS_EXIT_WAIT_MS }).then(() => resolve());
      } else {
        resolve();
      }
    } catch (err) {
      // Silent fail - continue anyway
      resolve();
    }
  });
}

// Sleep helper using SharedArrayBuffer wait (sync, no busy-loop)
function sleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* ignore */ }
}

// Wait until process dies or timeout reached
function waitForExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { process.kill(pid, 0); } catch { return true; }
    sleepSync(100);
  }
  return false;
}

function getMitmToolHostsList() {
  for (const modPath of ["./app/src/shared/constants/mitmToolHosts", "../src/shared/constants/mitmToolHosts"]) {
    try {
      const shared = require(modPath);
      if (shared && shared.TOOL_HOSTS) {
        return Object.values(shared.TOOL_HOSTS).flat();
      }
    } catch { /* try next */ }
  }
  return [
    "daily-cloudcode-pa.googleapis.com",
    "cloudcode-pa.googleapis.com",
    "api.individual.githubcopilot.com",
    "runtime.us-east-1.kiro.dev",
    "q.us-east-1.amazonaws.com",
    "codewhisperer.us-east-1.amazonaws.com",
    "api2.cursor.sh",
  ];
}

function cleanHostsEntriesSync() {
  try {
    const hostsFile = process.platform === "win32"
      ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts")
      : "/etc/hosts";
    if (!fs.existsSync(hostsFile)) return { hadEntries: false, cleaned: false };
    const allHosts = getMitmToolHostsList();
    const content = fs.readFileSync(hostsFile, "utf8");
    const eol = process.platform === "win32" ? "\r\n" : "\n";
    const filtered = content.split(/\r?\n/).filter((l) => !allHosts.some((h) => l.includes(h))).join(eol);
    const next = filtered.replace(/[\r\n\s]+$/g, "") + eol;
    if (next === content) return { hadEntries: false, cleaned: false };
    try {
      fs.writeFileSync(hostsFile, next, "utf8");
      if (process.platform === "win32") {
        try { execSync("ipconfig /flushdns", { windowsHide: true, stdio: "ignore", timeout: 2000 }); } catch { }
      }
      return { hadEntries: true, cleaned: true };
    } catch {
      return { hadEntries: true, cleaned: false };
    }
  } catch {
    return { hadEntries: false, cleaned: false };
  }
}

function requestGracefulMitmShutdownSync() {
  try {
    const tokenFile = path.join(getAppDataDir(), "mitm", ".mitm.token");
    if (!fs.existsSync(tokenFile)) return false;
    const token = fs.readFileSync(tokenFile, "utf8").trim();
    if (!token) return false;
    const script = [
      'const https = require("https");',
      'const token = process.env.MITM_SHUTDOWN_TOKEN || "";',
      'const req = https.request({ hostname: "127.0.0.1", port: 443, path: "/_mitm_shutdown", method: "POST", rejectUnauthorized: false, timeout: 1000, headers: { "x-mitm-shutdown-token": token, "content-length": "0" } }, (res) => { res.resume(); process.exit(res.statusCode === 200 ? 0 : 1); });',
      'req.on("timeout", () => { req.destroy(); process.exit(1); });',
      'req.on("error", () => process.exit(1));',
      'req.end();',
    ].join(" ");
    execFileSync(process.execPath, ["-e", script], {
      env: { ...process.env, MITM_SHUTDOWN_TOKEN: token },
      timeout: 1500,
      windowsHide: true,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

// Kill MIT server by PID file (runs privileged, needs special handling)
// Sends graceful HTTP shutdown first so MITM cleans up host entries before dying.
function killProxyByPidFile() {
  try {
    const mitmDir = path.join(getAppDataDir(), "mitm");
    const pidFile = path.join(mitmDir, ".mitm.pid");
    const guardianPidFile = path.join(mitmDir, ".guardian.pid");
    const tokenFile = path.join(mitmDir, ".mitm.token");
    killByPidFile(guardianPidFile);
    if (fs.existsSync(pidFile)) {
      const pid = parseInt(fs.readFileSync(pidFile, "utf8").trim(), 10);
      if (pid) {
        const gracefulSent = requestGracefulMitmShutdownSync();
        if (!gracefulSent || !waitForExit(pid, 1500)) {
          if (process.platform === "win32") {
            // Graceful first (lets server cleanup hosts), then force
            try { execSync(`taskkill /T /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 2000 }); } catch { }
            if (!waitForExit(pid, 1500)) {
              try { execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch { }
            }
            // Last-resort: PowerShell Stop-Process (sometimes succeeds where taskkill fails on admin processes)
            if (!waitForExit(pid, 500)) {
              try { execSync(`powershell -NonInteractive -WindowStyle Hidden -Command "Stop-Process -Id ${pid} -Force"`, { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch { }
            }
          } else {
            // SIGTERM via cached sudo token first
            try { execSync(`sudo -n kill -TERM ${pid} 2>/dev/null`, { stdio: "ignore", timeout: 2000 }); }
            catch { try { process.kill(pid, "SIGTERM"); } catch { } }
            if (!waitForExit(pid, 1500)) {
              try { execSync(`sudo -n kill -9 ${pid} 2>/dev/null`, { stdio: "ignore", timeout: 2000 }); }
              catch { try { process.kill(pid, "SIGKILL"); } catch { } }
            }
          }
        }
      }
      try { fs.unlinkSync(pidFile); } catch { }
    }
    try { fs.unlinkSync(tokenFile); } catch { }
  } catch { }
  cleanHostsEntriesSync();
}

// Kill any process on specific port
function killProcessOnPort(port) {
  return new Promise((resolve) => {
    try {
      const platform = process.platform;
      let pid;

      if (platform === "win32") {
        try {
          const output = execSync(`netstat -ano | findstr :${port}`, {
            encoding: 'utf8',
            shell: true,
            windowsHide: true,
            timeout: 5000
          }).trim();
          const lines = output.split('\n').filter(l => l.includes('LISTENING'));
          if (lines.length > 0) {
            pid = lines[0].trim().split(/\s+/).pop();
            execSync(`taskkill /F /PID ${pid} 2>nul`, { stdio: 'ignore', shell: true, windowsHide: true, timeout: 3000 });
          }
        } catch (e) {
          // Port is free or error
        }
      } else {
        // macOS/Linux
        try {
          const pidOutput = execSync(`lsof -ti:${port}`, {
            encoding: 'utf8',
            stdio: ['pipe', 'pipe', 'ignore']
          }).trim();
          if (pidOutput) {
            pid = pidOutput.split('\n')[0];
            execSync(`kill -9 ${pid} 2>/dev/null`, { stdio: 'ignore', timeout: 3000 });
          }
        } catch (e) {
          // Port is free or error
        }
      }

      // Wait for the port only when something was killed; return once it is free.
      if (pid) waitForPortFree(port, { timeoutMs: PORT_RELEASE_WAIT_MS }).then(() => resolve());
      else resolve();
    } catch (err) {
      // Silent fail - continue anyway
      resolve();
    }
  });
}


// Detect if running in restricted environment (Codespaces, Docker)
function isRestrictedEnvironment() {
  // Check for Codespaces
  if (process.env.CODESPACES === "true" || process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
    return "GitHub Codespaces";
  }

  // Check for Docker
  if (fs.existsSync("/.dockerenv") || (fs.existsSync("/proc/1/cgroup") && fs.readFileSync("/proc/1/cgroup", "utf8").includes("docker"))) {
    return "Docker";
  }

  return null;
}

const GITHUB_REPO = "Rynne25/9router";
const GITHUB_RAW_PKG = `https://raw.githubusercontent.com/${GITHUB_REPO}/master/package.json`;

// Check if new version available from GitHub repository Rynne25/9router, return latest version or null
function checkForUpdate() {
  return new Promise((resolve) => {
    if (skipUpdate) {
      resolve(null);
      return;
    }

    let resolved = false;

    const safetyTimeout = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(null);
      }
    }, 4500);

    const done = (version) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(safetyTimeout);
      resolve(version);
    };

    const fetchJson = (url, cb) => {
      const r = https.get(
        url,
        { headers: { "User-Agent": "9Router-CLI", Accept: "application/json" }, timeout: 3000 },
        (res) => {
          let data = "";
          res.on("data", chunk => (data += chunk));
          res.on("end", () => {
            try {
              cb(JSON.parse(data));
            } catch {
              cb(null);
            }
          });
        }
      );
      r.on("error", () => cb(null));
      r.on("timeout", () => {
        r.destroy();
        cb(null);
      });
    };

    // 1. Zero-rate-limit redirect check via github.com/.../releases/latest
    const checkMasterFallback = () => {
      fetchJson(GITHUB_RAW_PKG, (remotePkg) => {
        if (remotePkg?.version && compareVersions(remotePkg.version, pkg.version) > 0) {
          done(remotePkg.version);
          return;
        }
        done(null);
      });
    };

    const checkReleaseApiFallback = () => {
      fetchJson(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, (release) => {
        if (release?.tag_name) {
          const v = release.tag_name.replace(/^v/, "");
          if (compareVersions(v, pkg.version) > 0) {
            done(v);
            return;
          }
          done(null);
          return;
        }
        checkMasterFallback();
      });
    };

    const redirectReq = https.get(
      `https://github.com/${GITHUB_REPO}/releases/latest`,
      {
        headers: { "User-Agent": `9router-cli/${pkg.version}` },
        timeout: 3000,
      },
      (res) => {
        res.resume();
        const loc = res.headers?.location || "";
        const match = loc.match(/\/releases\/tag\/v?([^/?#]+)/i);
        if (match?.[1]) {
          const v = match[1].replace(/^v/, "");
          if (compareVersions(v, pkg.version) > 0) {
            done(v);
            return;
          }
          done(null);
          return;
        }
        checkReleaseApiFallback();
      }
    );
    redirectReq.on("error", () => {
      checkReleaseApiFallback();
    });
    redirectReq.on("timeout", () => {
      redirectReq.destroy();
      checkReleaseApiFallback();
    });
  });
}

// Open browser
function openBrowser(url) {
  const platform = process.platform;
  let cmd;

  if (platform === "darwin") {
    cmd = `open "${url}"`;
  } else if (platform === "win32") {
    cmd = `start "" "${url}"`;
  } else {
    cmd = `xdg-open "${url}"`;
  }

  exec(cmd, { windowsHide: true }, (err) => {
    if (err) {
      console.log(`Open browser manually: ${url}`);
    }
  });
}

// Find standalone server (bundled in bin/app for published package).
// Prefer custom-server.js (injects real socket IP) when present.
const standaloneDir = path.join(__dirname, "app");
const customServerPath = path.join(standaloneDir, "custom-server.js");
const serverPath = fs.existsSync(customServerPath)
  ? customServerPath
  : path.join(standaloneDir, "server.js");

if (!fs.existsSync(serverPath)) {
  console.error("Error: Standalone build not found.");
  console.error("Please run 'npm run build:cli' first.");
  process.exit(1);
}

const launcherPidFile = getPidFilePath(getAppDataDir());

// Stop the previous launcher by its PID record (fast path). The machine-wide
// process scan (~0.5s per PowerShell call on Windows) runs only when the port is
// still occupied afterwards, e.g. by a launcher from a version without a record.
async function stopPreviousInstance(appPort) {
  // MITM + tunnel run on separate ports/processes — killing them doesn't free the
  // app port, so keep them off the critical path.
  // Keep healthy MITM alive across normal restarts so hosts entries stay intact and
  // server-side MITM manager reuses or upgrades it seamlessly (keepHosts: true).
  const forceKillMitm = process.env.NINEROUTER_KILL_MITM === "1" || process.argv.includes("--kill-mitm");
  setImmediate(() => {
    if (forceKillMitm) {
      try { killProxyByPidFile(); } catch {}
    }
    try { killTunnelByPidFile(); } catch {}
    try { killCloudflaredByAppPort(appPort); } catch {}
  });

  const killed = stopRecordedInstance(readPidRecord(launcherPidFile));
  try { fs.unlinkSync(launcherPidFile); } catch { }
  if (killed.length > 0) await waitForPidsExit(killed, { timeoutMs: PROCESS_EXIT_WAIT_MS });

  if (!(await isPortInUse(appPort))) return;
  await killAllAppProcesses();
  await killProcessOnPort(appPort);
}

// Show progress immediately; run update check in parallel (not on the critical path).
const startupSpinner = createSpinner(`Starting ${APP_NAME} v${pkg.version}...`).start();
const updatePromise = checkForUpdate();
stopPreviousInstance(port).then(() => {
  startupSpinner.stop();
  startServer(updatePromise);
});

// Show interface selection menu
async function showInterfaceMenu(latestVersion) {
  const { selectMenu } = require("./src/cli/utils/input");
  const { clearScreen } = require("./src/cli/utils/display");
  const { getEndpoint } = require("./src/cli/utils/endpoint");

  clearScreen();

  const displayHost = getDisplayHost();

  // Detect tunnel/local mode for server URL display
  let serverUrl;
  try {
    const { endpoint, tunnelEnabled } = await getEndpoint(port);
    serverUrl = tunnelEnabled ? endpoint.replace(/\/v1$/, "") : `http://${displayHost}:${port}`;
  } catch (e) {
    serverUrl = `http://${displayHost}:${port}`;
  }

  const subtitle = `🚀 Server: \x1b[32m${serverUrl}\x1b[0m`;

  const menuItems = [];

  if (latestVersion) {
    menuItems.push({ label: `Update to v${latestVersion} (current: v${pkg.version})`, icon: "⬆" });
  }

  menuItems.push(
    { label: "Web UI (Open in Browser)", icon: "🌐" },
    { label: "Terminal UI (Interactive CLI)", icon: "💻" },
    { label: "Hide to Tray (Background)", icon: "🔔" },
    { label: "⚡ Setup Antigravity Token Saver Pack", icon: "⚡" },
    { label: "Exit", icon: "🚪" }
  );

  const selected = await selectMenu(`Choose Interface (v${pkg.version})`, menuItems, 0, subtitle);

  const offset = latestVersion ? 1 : 0;

  if (latestVersion && selected === 0) return "update";
  if (selected === offset) return "web";
  if (selected === offset + 1) return "terminal";
  if (selected === offset + 2) return "hide";
  if (selected === offset + 3) return "setup-saver";
  return "exit";
}

const MAX_RESTARTS = 2;
const RESTART_RESET_MS = 30000; // Reset counter if alive > 30s

function startServer(updatePromise) {
  // Accept either a Promise (parallel update check) or a resolved value.
  const latestVersionPromise = Promise.resolve(updatePromise);
  const displayHost = getDisplayHost();
  const url = `http://${displayHost}:${port}/dashboard`;
  // Surface real network exposure when explicitly bound to all interfaces (0.0.0.0 / ::).
  if (host === "0.0.0.0" || host === "::") {
    const lanIp = getLanIp();
    if (lanIp) console.log(`\x1b[33m⚠ Network-exposed: reachable at http://${lanIp}:${port} (bound ${host}). Use --host 127.0.0.1 for local-only.\x1b[0m`);
  }

  let restartCount = 0;
  let hasDisabledMitmOnCrash = false;
  let serverStartTime = Date.now();

  const CRASH_LOG_LINES = 50;
  let crashLog = [];

  function spawnServer() {
    serverStartTime = Date.now();
    crashLog = [];
    const child = spawn(RUNTIME, ["--max-old-space-size=6144", serverPath], {
      cwd: os.tmpdir(),
      stdio: showLog ? "inherit" : ["ignore", "ignore", "pipe"],
      detached: true,
      windowsHide: true,
      env: {
        ...buildEnvWithRuntime(process.env),
        PORT: port.toString(),
        HOSTNAME: host
      }
    });
    if (!showLog && child.stderr) {
      child.stderr.on("data", (data) => {
        const lines = data.toString().split("\n").filter(Boolean);
        crashLog.push(...lines);
        if (crashLog.length > CRASH_LOG_LINES) crashLog = crashLog.slice(-CRASH_LOG_LINES);
      });
    }
    // Lets the next launch stop exactly this instance without a process scan.
    try {
      writePidRecord(launcherPidFile, { cliPid: process.pid, serverPid: child.pid || null, port, exe: path.basename(RUNTIME) });
    } catch { /* non-fatal: next launch falls back to the port check */ }
    return child;
  }

  let server = spawnServer();
  const bootSpinner = createSpinner("Starting server...");

  // Cleanup function - force kill server process
  let isCleaningUp = false;
  function cleanup() {
    if (isCleaningUp) return;
    isCleaningUp = true;
    bootSpinner.stop();
    removePidRecordIfOwner(launcherPidFile, process.pid);
    try {
      // Kill tray if running
      try {
        const { killTray } = require("./src/cli/tray/tray");
        killTray();
      } catch (e) { }
      // Kill MIT server (privileged process) via PID file
      killProxyByPidFile();
      // Kill cloudflared/tailscale via PID file (only this app's tunnel)
      killTunnelByPidFile();
      // Kill server process directly
      if (server.pid) {
        process.kill(server.pid, "SIGKILL");
      }
      // Also try to kill process group
      process.kill(-server.pid, "SIGKILL");
    } catch (e) { }
  }

  // Suppress all errors during shutdown (systray lib throws JSON parse errors)
  let isShuttingDown = false;
  process.on("uncaughtException", (err) => {
    if (isShuttingDown) return;
    console.error("Error:", err.message);
  });

  // Handle all exit scenarios
  process.on("SIGINT", () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log("\nExiting...");
    cleanup();
    setTimeout(() => process.exit(0), 100);
  });
  process.on("SIGTERM", () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    cleanup();
    setTimeout(() => process.exit(0), 100);
  });
  process.on("SIGHUP", () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    cleanup();
    setTimeout(() => process.exit(0), 100);
  });

  // Initialize tray icon (runs alongside TUI)
  const initTrayIcon = (callbacks = {}) => {
    try {
      const { initTray } = require("./src/cli/tray/tray");
      initTray({
        port,
        onQuit: () => {
          isShuttingDown = true;
          console.log("\n👋 Shutting down from tray...");
          cleanup();
          setTimeout(() => process.exit(0), 100);
        },
        onOpenDashboard: () => openBrowser(url),
        ...callbacks
      });
    } catch (err) {
      // Tray not available - continue without it
      if (typeof callbacks.onError === "function") callbacks.onError(err);
    }
  };

  // Tray-only mode: no TUI, just tray icon
  if (trayMode) {
    attachServerEvents();
    // Ignore SIGHUP so macOS terminal close doesn't kill the background tray process
    process.removeAllListeners("SIGHUP");
    process.on("SIGHUP", () => {});

    console.log(`\n🚀 ${pkg.name} v${pkg.version}`);
    console.log(`Server: http://${displayHost}:${port}`);

    bootSpinner.start();
    waitServerReady(port).then(() => {
      bootSpinner.stop();
      triggerServerBootstrap(port);
      // Only claim the tray is running once the tray process actually became
      // ready. Reporting it up front hid every failure (missing
      // libappindicator, EACCES, wrong architecture) behind a success message.
      initTrayIcon({
        onReady: () => {
          console.log("\n💡 Router is now running in system tray. Close this terminal if you want.");
          console.log("   Right-click tray icon to open dashboard or quit.\n");
        },
        onError: (err) => {
          console.log("\n⚠️  No tray icon — the server keeps running.");
          if (err?.message) console.log(`   ${err.message.split("\n").join("\n   ")}`);
          console.log(`   Dashboard: http://${displayHost}:${port}\n`);
        }
      });
    });

    return;
  }

  // Wait for server to be ready, then show interface menu loop + tray
  bootSpinner.start();
  waitServerReady(port).then(async () => {
    bootSpinner.stop();
    triggerServerBootstrap(port);
    // Resolve parallel update check (already running); don't block server start on it.
    const latestVersion = await latestVersionPromise;
    // Start tray icon alongside TUI
    initTrayIcon();

    try {
      while (true) {
        const choice = await showInterfaceMenu(latestVersion);

        if (choice === "update") {
          isShuttingDown = true;
          const { clearScreen } = require("./src/cli/utils/display");
          clearScreen();
          const targetTarball = `https://github.com/${GITHUB_REPO}/releases/latest/download/9router.tgz`;
          console.log(`\n⬆  Đang tự động cập nhật 9Router: v${pkg.version} → v${latestVersion}\n`);
          console.log(`🛑 Đang dừng server hiện tại để cập nhật an toàn...`);

          try { process.stdin.pause(); } catch {}
          cleanup();
          await killAllAppProcesses(port);
          await killProcessOnPort(port);
          await waitForPortFree(port, { timeoutMs: 4000, intervalMs: 150 });
          await new Promise((r) => setTimeout(r, 600));

          const isWin = process.platform === "win32";
          const npmCmd = isWin ? "npm.cmd" : "npm";
          let updated = false;

          for (let attempt = 1; attempt <= 2; attempt++) {
            console.log(`\n📦 Đang tải và cài đặt v${latestVersion} (lần ${attempt}/2)...\n`);
            try {
              execSync(`${npmCmd} install -g ${targetTarball} --prefer-online`, {
                cwd: os.tmpdir(),
                stdio: "inherit",
                windowsHide: false,
              });
              updated = true;
              break;
            } catch {
              if (attempt < 2) {
                console.log("\n⚠️  Gặp lỗi khóa file, đang đợi giải phóng handle để thử lại...");
                await new Promise((r) => setTimeout(r, 2000));
              }
            }
          }

          if (!updated) {
            console.error("\n❌ Tự động cập nhật thất bại. Nếu đang thiếu quyền, hãy mở terminal bằng Run as Administrator rồi chạy: 9router update");
            process.exit(1);
          }

          console.log(`\n✅ Đã cập nhật 9Router lên v${latestVersion} thành công!`);
          console.log("🚀 Đang khởi động lại 9Router...\n");
          const relaunched = spawn(isWin ? "9router.cmd" : "9router", ["--skip-update", "-p", port.toString()], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
            shell: isWin,
          });
          relaunched.unref();
          setTimeout(() => process.exit(0), 250);
          return;
        } else if (choice === "web") {
          openBrowser(url);
          // Wait for user to come back
          const { pause } = require("./src/cli/utils/input");
          await pause("\nPress Enter to go back to menu...");
        } else if (choice === "terminal") {
          // Start Terminal UI - it will return when user selects Back
          const { startTerminalUI } = require("./src/cli/terminalUI");
          await startTerminalUI(port);
          // Loop continues, show menu again
        } else if (choice === "hide") {
          const { clearScreen } = require("./src/cli/utils/display");
          clearScreen();

          // Enable auto startup on OS boot
          try {
            const { enableAutoStart } = require("./src/cli/tray/autostart");
            enableAutoStart(__filename);
          } catch (e) { }

          if (process.platform === "darwin") {
            // macOS: keep current process alive — spawning a detached child puts
            // it outside the login session so NSStatusItem silently fails.
            process.removeAllListeners("SIGHUP");
            process.on("SIGHUP", () => {});

            console.log(`\n⏳ Switching to tray mode... (icon already visible in menu bar)`);
            console.log(`🔔 9Router is running in tray (PID: ${process.pid})`);
            console.log(`   Server: http://${displayHost}:${port}`);
            console.log(`\n💡 You can close this terminal. Right-click tray icon to quit.\n`);

            // Tray already init'd at startup — just keep event loop alive.
            return;
          }

          // Windows/Linux: spawn detached bgProcess (systray works fine in child)
          console.log(`\n⏳ Starting background process... (tray icon will appear in ~3s)`);

          const bgProcess = spawn(process.execPath, [__filename, "--tray", "--skip-update", "-p", port.toString()], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
            env: { ...process.env }
          });
          bgProcess.unref();

          console.log(`🔔 9Router is now running in background (PID: ${bgProcess.pid})`);
          console.log(`   Server: http://${displayHost}:${port}`);
          console.log(`\n💡 You can close this terminal. Right-click tray icon to quit.\n`);

          // cleanup() kills server so bgProcess can claim the port fresh
          cleanup();
          process.exit(0);
        } else if (choice === "setup-saver") {
          const { clearScreen } = require("./src/cli/utils/display");
          const { pause } = require("./src/cli/utils/input");
          const { run } = require("./src/cli/commands/setupSaver");
          clearScreen();
          await run([]);
          await pause("\nPress Enter to go back to menu...");
        } else if (choice === "exit") {
          isShuttingDown = true;
          console.log("\nExiting...");
          cleanup();
          setTimeout(() => process.exit(0), 100);
        }
      }
    } catch (err) {
      console.error("Error:", err.message);
      cleanup();
      process.exit(1);
    }
  });

  function exitOnPortInUse(reason) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    bootSpinner.stop();
    removePidRecordIfOwner(launcherPidFile, process.pid);
    const busyPort = extractBusyPort(reason, port);
    console.error(`\n❌ Port ${busyPort} is already in use (EADDRINUSE).`);
    console.error(`   Stop the existing process listening on port ${busyPort} or start 9Router with --port <other-port>.`);
    if (crashLog.length) {
      console.error("\n--- Server crash log ---");
      crashLog.forEach(l => console.error(l));
      console.error("--- End crash log ---\n");
    }
    process.exit(1);
  }

  function attachServerEvents() {
    server.on("error", (err) => {
      console.error("Failed to start server:", err.message);
      if (hasAddrInUseError(err)) {
        exitOnPortInUse(err);
        return;
      }
      if (!isShuttingDown) tryRestart();
      else { cleanup(); process.exit(1); }
    });

    server.on("close", (code) => {
      if (isShuttingDown || code === 0) {
        process.exit(code || 0);
        return;
      }
      tryRestart(code);
    });
  }

  function tryRestart(code) {
    if (hasAddrInUseError(crashLog)) {
      exitOnPortInUse(crashLog);
      return;
    }

    const aliveMs = Date.now() - serverStartTime;
    // Reset counter if last run was stable
    if (aliveMs >= RESTART_RESET_MS) {
      restartCount = 0;
      hasDisabledMitmOnCrash = false;
    }

    if (restartCount >= MAX_RESTARTS) {
      if (hasDisabledMitmOnCrash) {
        console.error(`\n❌ Server crashed ${MAX_RESTARTS} times even with MITM disabled. Exiting.`);
        if (crashLog.length) {
          console.error("\n--- Server crash log ---");
          crashLog.forEach(l => console.error(l));
          console.error("--- End crash log ---\n");
        }
        isShuttingDown = true;
        bootSpinner.stop();
        removePidRecordIfOwner(launcherPidFile, process.pid);
        process.exit(1);
        return;
      }
      hasDisabledMitmOnCrash = true;
      console.error(`\n⚠️  Server crashed ${MAX_RESTARTS} times. Disabling MITM and restarting...`);
      try { killProxyByPidFile(); } catch { /* best effort */ }
      try {
        const mitmDir = path.join(getAppDataDir(), "mitm");
        fs.mkdirSync(mitmDir, { recursive: true });
        fs.writeFileSync(path.join(mitmDir, ".mitm.crash-disabled"), String(Date.now()), "utf8");
      } catch { /* best effort */ }
      try {
        const dbPath = path.join(getAppDataDir(), "db.json");
        if (fs.existsSync(dbPath)) {
          const db = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
          if (db.settings) db.settings.mitmEnabled = false;
          fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
        }
      } catch { /* best effort */ }
      restartCount = 0;
      server = spawnServer();
      attachServerEvents();
      return;
    }

    restartCount++;
    const delay = Math.min(1000 * restartCount, 10000);
    console.error(`\n⚠️  Server exited (code=${code ?? "unknown"}). Restarting in ${delay / 1000}s... (${restartCount}/${MAX_RESTARTS})`);
    if (crashLog.length) {
      console.error("\n--- Server crash log ---");
      crashLog.forEach(l => console.error(l));
      console.error("--- End crash log ---\n");
    }

    setTimeout(() => {
      server = spawnServer();
      attachServerEvents();
    }, delay);
  }

  attachServerEvents();
}
