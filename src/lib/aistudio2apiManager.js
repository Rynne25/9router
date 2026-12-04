import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn, execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { DATA_DIR } from "@/lib/dataDir.js";
import { getSettings, updateSettings } from "@/lib/localDb";

const execFileAsync = promisify(execFile);

const GITHUB_RELEASE_LATEST_API = "https://api.github.com/repos/Mag1cFall/AIStudio2API/releases/latest";
const GITHUB_RELEASE_TAG_API = "https://api.github.com/repos/Mag1cFall/AIStudio2API/releases/tags";
const DEFAULT_ORIGIN = "http://127.0.0.1:2048";

export const AISTUDIO_DIR = path.join(DATA_DIR, "aistudio2api");
const BIN_NAME = process.platform === "win32" ? "aistudio2api.exe" : "aistudio2api";
export const MANAGED_BIN_PATH = path.join(AISTUDIO_DIR, BIN_NAME);
export const MANAGED_AUTH_DIR = path.join(AISTUDIO_DIR, "auth");
const TMP_DIR = path.join(AISTUDIO_DIR, "tmp");
const PID_FILE = path.join(AISTUDIO_DIR, "aistudio2api.pid");
const LOG_FILE = path.join(AISTUDIO_DIR, "aistudio2api.log");
const META_FILE = path.join(AISTUDIO_DIR, "install-meta.json");

const g = (globalThis.__aistudio2apiManager ??= {
  installing: false,
  installStage: "idle", // idle | checking | downloading | extracting | configuring | starting | done | error
  installProgress: 0,
  installMessage: "",
  installError: null,
  installPromise: null,
});

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function setInstallState(patch) {
  Object.assign(g, patch);
}

export function getInstallProgressState() {
  return {
    installing: g.installing,
    installStage: g.installStage,
    installProgress: g.installProgress,
    installMessage: g.installMessage,
    installError: g.installError,
  };
}

function readPid() {
  try {
    if (fs.existsSync(PID_FILE)) {
      const pid = parseInt(fs.readFileSync(PID_FILE, "utf8").trim(), 10);
      return Number.isFinite(pid) && pid > 0 ? pid : null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writePid(pid) {
  ensureDir(AISTUDIO_DIR);
  fs.writeFileSync(PID_FILE, String(pid), "utf8");
}

function clearPid() {
  try {
    if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
  } catch {
    /* ignore */
  }
}

export function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function getManagedPid() {
  const pid = readPid();
  if (pid && isPidAlive(pid)) return pid;
  if (pid) clearPid();
  return null;
}

function readInstallMeta() {
  try {
    if (fs.existsSync(META_FILE)) {
      return JSON.parse(fs.readFileSync(META_FILE, "utf8"));
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeInstallMeta(meta) {
  ensureDir(AISTUDIO_DIR);
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2), "utf8");
}

function findInPath(executableName) {
  try {
    const cmd = process.platform === "win32" ? "where" : "which";
    const out = execFileSync(cmd, [executableName], {
      encoding: "utf8",
      timeout: 3000,
      windowsHide: true,
    });
    const first = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    /* not on PATH */
  }
  return null;
}

export function resolveAIStudio2ApiBinary(settings = null) {
  const configured = settings?.aistudio2apiBinPath ? String(settings.aistudio2apiBinPath).trim() : "";
  if (configured && fs.existsSync(configured)) {
    return { binPath: configured, source: "configured", workDir: path.dirname(configured) };
  }

  if (fs.existsSync(MANAGED_BIN_PATH)) {
    return { binPath: MANAGED_BIN_PATH, source: "managed", workDir: AISTUDIO_DIR };
  }

  const systemCandidates =
    process.platform === "win32"
      ? [
          "D:\\AIStudio2API\\aistudio2api.exe",
          "C:\\AIStudio2API\\aistudio2api.exe",
          path.join(process.env.LOCALAPPDATA || "", "AIStudio2API", "aistudio2api.exe"),
          path.join(os.homedir(), "AIStudio2API", "aistudio2api.exe"),
        ]
      : [
          path.join(os.homedir(), "AIStudio2API", "aistudio2api"),
          path.join(os.homedir(), ".local", "bin", "aistudio2api"),
          "/usr/local/bin/aistudio2api",
        ];

  for (const candidate of systemCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return { binPath: candidate, source: "system", workDir: path.dirname(candidate) };
    }
  }

  const fromPath = findInPath(BIN_NAME);
  if (fromPath) {
    return { binPath: fromPath, source: "path", workDir: path.dirname(fromPath) };
  }

  return { binPath: null, source: null, workDir: AISTUDIO_DIR };
}

export function parseOriginListenAddr(origin = DEFAULT_ORIGIN) {
  try {
    const parsed = new URL(origin || DEFAULT_ORIGIN);
    const host = parsed.hostname || "127.0.0.1";
    const port = parsed.port ? parseInt(parsed.port, 10) : parsed.protocol === "https:" ? 443 : 80;
    return {
      origin: parsed.origin,
      host,
      port: Number.isFinite(port) && port > 0 ? port : 2048,
      listenAddr: `${host}:${Number.isFinite(port) && port > 0 ? port : 2048}`,
      isLoopback: host === "127.0.0.1" || host === "localhost" || host === "::1",
    };
  } catch {
    return {
      origin: DEFAULT_ORIGIN,
      host: "127.0.0.1",
      port: 2048,
      listenAddr: "127.0.0.1:2048",
      isLoopback: true,
    };
  }
}

export async function probeAIStudio2Api(origin = DEFAULT_ORIGIN, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${origin.replace(/\/+$/, "")}/api/status`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return { running: false, status: null, httpStatus: res.status };
    }
    const status = await res.json().catch(() => null);
    return {
      running: Boolean(status && (status.running !== false || status.state === "RUNNING")),
      status,
      httpStatus: res.status,
    };
  } catch {
    return { running: false, status: null, httpStatus: null };
  } finally {
    clearTimeout(timer);
  }
}

function isPortOpen(port, host = "127.0.0.1", timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

function selectReleaseAsset(assets = []) {
  const platform = process.platform;
  const arch = process.arch;

  let patterns = [];
  if (platform === "win32") {
    patterns = arch === "arm64"
      ? [/windows-arm64\.zip$/i, /windows-amd64\.zip$/i]
      : [/windows-amd64\.zip$/i, /windows.*\.zip$/i];
  } else if (platform === "darwin") {
    patterns = arch === "arm64"
      ? [/darwin-arm64\.tar\.gz$/i, /darwin-universal\.zip$/i, /darwin-amd64\.tar\.gz$/i]
      : [/darwin-amd64\.tar\.gz$/i, /darwin-universal\.zip$/i];
  } else {
    patterns = arch === "arm64"
      ? [/linux-arm64\.tar\.gz$/i, /linux-amd64\.tar\.gz$/i]
      : [/linux-amd64\.tar\.gz$/i];
  }

  for (const regex of patterns) {
    const found = assets.find((a) => regex.test(String(a?.name || "")));
    if (found) return found;
  }
  return null;
}

function findExtractedBinary(rootDir, binName) {
  const direct = path.join(rootDir, binName);
  if (fs.existsSync(direct)) return direct;

  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const nested = findExtractedBinary(path.join(rootDir, entry.name), binName);
      if (nested) return nested;
    }
  }
  return null;
}

async function downloadFileWithProgress(url, destPath, onProgress) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "9router-aistudio2api-installer" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Tải về thất bại (HTTP ${res.status})`);
    }
    const total = Number(res.headers.get("content-length") || 0);
    const reader = res.body?.getReader();
    if (!reader) {
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(destPath, buf);
      onProgress?.(1);
      return;
    }

    const fileStream = fs.createWriteStream(destPath);
    let received = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          fileStream.write(value);
          if (total > 0) {
            onProgress?.(Math.min(1, received / total));
          }
        }
      }
    } finally {
      await new Promise((resolve) => fileStream.end(resolve));
    }
  } finally {
    clearTimeout(timeout);
  }
}

export async function installAIStudio2Api({ version = "latest", force = false } = {}) {
  if (g.installing && g.installPromise) {
    return g.installPromise;
  }

  if (!force && fs.existsSync(MANAGED_BIN_PATH)) {
    const meta = readInstallMeta();
    return {
      ok: true,
      alreadyInstalled: true,
      binPath: MANAGED_BIN_PATH,
      version: meta?.version || null,
    };
  }

  g.installing = true;
  setInstallState({
    installStage: "checking",
    installProgress: 5,
    installMessage: "Đang kiểm tra bản phát hành AIStudio2API mới nhất trên GitHub...",
    installError: null,
  });

  const run = (async () => {
    ensureDir(AISTUDIO_DIR);
    ensureDir(MANAGED_AUTH_DIR);
    ensureDir(TMP_DIR);

    try {
      const apiUrl =
        version && version !== "latest"
          ? `${GITHUB_RELEASE_TAG_API}/${encodeURIComponent(version)}`
          : GITHUB_RELEASE_LATEST_API;

      const relRes = await fetch(apiUrl, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "9router-aistudio2api-installer",
        },
        cache: "no-store",
      });
      if (!relRes.ok) {
        throw new Error(`Không thể truy vấn GitHub Releases (HTTP ${relRes.status})`);
      }

      const release = await relRes.json();
      const tag = release.tag_name || version;
      const asset = selectReleaseAsset(release.assets || []);
      if (!asset?.browser_download_url) {
        throw new Error(`Không tìm thấy gói cài đặt phù hợp cho ${process.platform}/${process.arch}`);
      }

      const archivePath = path.join(TMP_DIR, asset.name);
      const extractDir = path.join(TMP_DIR, "extract");
      if (fs.existsSync(extractDir)) {
        fs.rmSync(extractDir, { recursive: true, force: true });
      }
      ensureDir(extractDir);

      setInstallState({
        installStage: "downloading",
        installProgress: 12,
        installMessage: `Đang tải ${asset.name} (${tag})...`,
      });

      await downloadFileWithProgress(asset.browser_download_url, archivePath, (ratio) => {
        const pct = Math.round(12 + ratio * 63);
        setInstallState({
          installStage: "downloading",
          installProgress: pct,
          installMessage: `Đang tải ${asset.name}... ${Math.round(ratio * 100)}%`,
        });
      });

      setInstallState({
        installStage: "extracting",
        installProgress: 80,
        installMessage: "Đang giải nén tệp cài đặt...",
      });

      if (asset.name.endsWith(".zip")) {
        if (process.platform === "win32") {
          const psScript = `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`;
          await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psScript], {
            timeout: 60_000,
            windowsHide: true,
          });
        } else {
          await execFileAsync("unzip", ["-o", archivePath, "-d", extractDir], { timeout: 60_000 });
        }
      } else if (asset.name.endsWith(".tar.gz")) {
        await execFileAsync("tar", ["-xzf", archivePath, "-C", extractDir], { timeout: 60_000 });
      } else {
        throw new Error(`Định dạng tệp không được hỗ trợ: ${asset.name}`);
      }

      setInstallState({
        installStage: "configuring",
        installProgress: 90,
        installMessage: "Đang hoàn tất cấu hình nhị phân...",
      });

      const foundBin = findExtractedBinary(extractDir, BIN_NAME);
      if (!foundBin) {
        throw new Error(`Không tìm thấy ${BIN_NAME} sau khi giải nén`);
      }

      if (fs.existsSync(MANAGED_BIN_PATH)) {
        fs.unlinkSync(MANAGED_BIN_PATH);
      }
      fs.copyFileSync(foundBin, MANAGED_BIN_PATH);
      if (process.platform !== "win32") {
        fs.chmodSync(MANAGED_BIN_PATH, 0o755);
      }

      writeInstallMeta({
        version: tag,
        assetName: asset.name,
        installedAt: new Date().toISOString(),
        platform: process.platform,
        arch: process.arch,
        binPath: MANAGED_BIN_PATH,
      });

      try {
        fs.rmSync(TMP_DIR, { recursive: true, force: true });
      } catch {
        /* best effort */
      }

      setInstallState({
        installStage: "done",
        installProgress: 100,
        installMessage: `Đã cài đặt AIStudio2API ${tag} thành công.`,
        installError: null,
      });

      return {
        ok: true,
        alreadyInstalled: false,
        binPath: MANAGED_BIN_PATH,
        version: tag,
      };
    } catch (error) {
      setInstallState({
        installStage: "error",
        installError: error.message || "Cài đặt thất bại",
        installMessage: error.message || "Cài đặt thất bại",
      });
      throw error;
    } finally {
      g.installing = false;
      g.installPromise = null;
    }
  })();

  g.installPromise = run;
  return run;
}

export async function startAIStudio2Api({
  origin = DEFAULT_ORIGIN,
  autoInstall = false,
  enableAutoStart = true,
} = {}) {
  const settings = await getSettings().catch(() => ({}));
  const addr = parseOriginListenAddr(origin || settings?.aistudio2apiOrigin || DEFAULT_ORIGIN);

  if (!addr.isLoopback) {
    throw new Error("Chỉ hỗ trợ khởi chạy AIStudio2API trên địa chỉ nội bộ (127.0.0.1 / localhost).");
  }

  const probeBefore = await probeAIStudio2Api(addr.origin, 1500);
  if (probeBefore.running) {
    if (enableAutoStart) {
      await updateSettings({ aistudio2apiAutoStart: true }).catch(() => {});
    }
    return {
      ok: true,
      alreadyRunning: true,
      origin: addr.origin,
      pid: getManagedPid(),
      status: probeBefore.status,
    };
  }

  let resolved = resolveAIStudio2ApiBinary(settings);
  if (!resolved.binPath) {
    if (!autoInstall) {
      const err = new Error("Chưa cài đặt AIStudio2API trên máy này.");
      err.code = "NOT_INSTALLED";
      throw err;
    }
    await installAIStudio2Api();
    resolved = resolveAIStudio2ApiBinary(settings);
    if (!resolved.binPath) {
      throw new Error("Cài đặt xong nhưng không tìm thấy tệp thực thi AIStudio2API.");
    }
  }

  const workDir = resolved.workDir || AISTUDIO_DIR;
  const authDir = path.join(workDir, "auth");
  ensureDir(workDir);
  ensureDir(authDir);
  ensureDir(AISTUDIO_DIR);

  setInstallState({
    installStage: "starting",
    installProgress: 95,
    installMessage: `Đang khởi chạy AIStudio2API tại ${addr.listenAddr}...`,
    installError: null,
  });

  const outFd = fs.openSync(LOG_FILE, "a");
  let child;
  try {
    child = spawn(resolved.binPath, ["-listen", addr.listenAddr, "-auth", authDir], {
      cwd: workDir,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", outFd, outFd],
      env: { ...process.env },
    });
  } finally {
    try {
      fs.closeSync(outFd);
    } catch {
      /* ignore */
    }
  }

  if (!child.pid) {
    throw new Error("Không thể khởi tạo tiến trình AIStudio2API.");
  }

  writePid(child.pid);
  child.unref();

  let exited = false;
  let exitCode = null;
  child.once("exit", (code) => {
    exited = true;
    exitCode = code;
  });

  const deadline = Date.now() + 18_000;
  let probe = null;
  while (Date.now() < deadline) {
    if (exited) {
      clearPid();
      throw new Error(`AIStudio2API đã thoát sớm (mã ${exitCode ?? "unknown"}). Kiểm tra log tại ${LOG_FILE}`);
    }
    probe = await probeAIStudio2Api(addr.origin, 1200);
    if (probe.running) break;
    await new Promise((r) => setTimeout(r, 400));
  }

  if (!probe?.running) {
    const portUp = await isPortOpen(addr.port, addr.host);
    if (!portUp) {
      throw new Error("AIStudio2API khởi chạy quá thời gian chờ phản hồi.");
    }
  }

  if (enableAutoStart) {
    await updateSettings({ aistudio2apiAutoStart: true }).catch(() => {});
  }

  // Ensure localDb reflects the running service immediately
  try {
    const { syncLocalAIStudio2ApiToDb } = await import("@/lib/aistudio2apiSync.js");
    await syncLocalAIStudio2ApiToDb(addr.origin).catch(() => {});
  } catch {
    /* best effort */
  }

  setInstallState({
    installStage: "done",
    installProgress: 100,
    installMessage: "AIStudio2API đang hoạt động.",
    installError: null,
  });

  return {
    ok: true,
    alreadyRunning: false,
    origin: addr.origin,
    pid: child.pid,
    binPath: resolved.binPath,
    source: resolved.source,
    status: probe?.status || null,
  };
}

async function killPidTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    try {
      await execFileAsync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        timeout: 8000,
        windowsHide: true,
      });
      return;
    } catch {
      /* fallback */
    }
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    /* ignore */
  }
  await new Promise((r) => setTimeout(r, 500));
  if (isPidAlive(pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* ignore */
    }
  }
}

async function stopExternalProcessByPort(port) {
  if (!port) return false;
  if (process.platform === "win32") {
    try {
      const ps = `$conns = Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue; foreach ($c in $conns) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -like '*aistudio2api*') { Stop-Process -Id $p.Id -Force; Write-Output $p.Id } }`;
      const { stdout } = await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
        { timeout: 8000, windowsHide: true }
      );
      return Boolean(String(stdout || "").trim());
    } catch {
      return false;
    }
  }
  try {
    const { stdout } = await execFileAsync("lsof", ["-ti", `tcp:${Number(port)}`], { timeout: 5000 });
    const pids = stdout
      .split(/\s+/)
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    for (const pid of pids) {
      try {
        const { stdout: comm } = await execFileAsync("ps", ["-p", String(pid), "-o", "comm="], { timeout: 3000 });
        if (comm.toLowerCase().includes("aistudio2api")) {
          await killPidTree(pid);
          return true;
        }
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function stopAIStudio2Api({ origin = DEFAULT_ORIGIN, disableAutoStart = false } = {}) {
  const addr = parseOriginListenAddr(origin);
  const managedPid = getManagedPid();
  let stopped = false;

  if (managedPid) {
    await killPidTree(managedPid);
    clearPid();
    stopped = true;
  }

  const stillUp = await probeAIStudio2Api(addr.origin, 1000);
  if (stillUp.running && addr.isLoopback) {
    const extStopped = await stopExternalProcessByPort(addr.port);
    if (extStopped) stopped = true;
  }

  if (disableAutoStart) {
    await updateSettings({ aistudio2apiAutoStart: false }).catch(() => {});
  }

  return {
    ok: true,
    stopped,
    origin: addr.origin,
  };
}

export async function restartAIStudio2Api({ origin = DEFAULT_ORIGIN } = {}) {
  await stopAIStudio2Api({ origin, disableAutoStart: false });
  await new Promise((r) => setTimeout(r, 500));
  return startAIStudio2Api({ origin, autoInstall: true, enableAutoStart: false });
}

export async function getAIStudio2ApiManagerStatus(origin = DEFAULT_ORIGIN) {
  const settings = await getSettings().catch(() => ({}));
  const addr = parseOriginListenAddr(origin || settings?.aistudio2apiOrigin || DEFAULT_ORIGIN);
  const resolved = resolveAIStudio2ApiBinary(settings);
  const managedPid = getManagedPid();
  const probe = await probeAIStudio2Api(addr.origin, 1800);
  const meta = readInstallMeta();

  return {
    origin: addr.origin,
    isLoopback: addr.isLoopback,
    installed: Boolean(resolved.binPath),
    managedInstalled: fs.existsSync(MANAGED_BIN_PATH),
    binPath: resolved.binPath,
    binSource: resolved.source,
    running: probe.running,
    managedPid,
    isExternalRunning: Boolean(probe.running && !managedPid),
    autoStart: Boolean(settings?.aistudio2apiAutoStart),
    installedVersion: probe.status?.version || meta?.version || null,
    camoufoxReady: Boolean(probe.status?.camoufox?.ready),
    camoufoxPreparing: Boolean(probe.status?.camoufox?.preparing),
    serviceStatus: probe.status,
    ...getInstallProgressState(),
  };
}

export function readAIStudio2ApiLogs(lines = 80) {
  try {
    if (!fs.existsSync(LOG_FILE)) return "";
    const content = fs.readFileSync(LOG_FILE, "utf8");
    const arr = content.split(/\r?\n/);
    return arr.slice(-Math.max(10, lines)).join("\n");
  } catch {
    return "";
  }
}
