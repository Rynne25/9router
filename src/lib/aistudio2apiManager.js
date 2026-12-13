import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn, execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { DATA_DIR } from "@/lib/dataDir.js";
import { getSettings, updateSettings } from "@/lib/localDb";
import { resolveInteractiveUserEnv, getChromiumBrowserCandidates } from "@/lib/chromeProfileScanner.js";

const execFileAsync = promisify(execFile);

const GITHUB_REPO = String(process.env.AISTUDIO2API_GITHUB_REPO || "").trim() || "Rynne25/AIStudio2API";
export const RECOMMENDED_MIN_VERSION = "v0.4.1";
const GITHUB_WEB_BASE = `https://github.com/${GITHUB_REPO}`;

function parseSemverParts(version) {
  const match = String(version || "").trim().match(/^v?(\d+)\.(\d+)\.(\d+)/i);
  if (!match) return null;
  return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
}

export function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function needsAIStudio2ApiUpgrade({
  installedVersion = null,
  meta = null,
  managedInstalled = false,
  targetRepo = GITHUB_REPO,
  minVersion = RECOMMENDED_MIN_VERSION,
} = {}) {
  const cmp = compareSemver(installedVersion, minVersion);
  if (cmp !== null && cmp < 0) return true;
  if (managedInstalled) {
    const metaRepo = String(meta?.repo || "").trim();
    if (!metaRepo || metaRepo.toLowerCase() !== String(targetRepo || "").trim().toLowerCase()) {
      return true;
    }
  }
  return false;
}
const GITHUB_RELEASE_LATEST_WEB = `${GITHUB_WEB_BASE}/releases/latest`;
const GITHUB_RELEASE_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const GITHUB_RELEASE_TAG_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/tags`;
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
    if (candidate && fs.existsSync(/* turbopackIgnore: true */ candidate)) {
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
      return { reachable: false, running: false, state: "OFFLINE", status: null, httpStatus: res.status };
    }
    const status = await res.json().catch(() => null);
    const rawState = String(status?.state || "").toUpperCase();
    const isRunning = Boolean(
      status && (rawState === "RUNNING" || status.running === true || (rawState === "" && status.running !== false))
    );
    const state = rawState || (isRunning ? "RUNNING" : "STOPPED");
    return {
      reachable: true,
      running: isRunning,
      state,
      status,
      httpStatus: res.status,
    };
  } catch {
    return { reachable: false, running: false, state: "OFFLINE", status: null, httpStatus: null };
  } finally {
    clearTimeout(timer);
  }
}

async function triggerControlPlaneAction(origin, action = "start", timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${origin.replace(/\/+$/, "")}/api/control/${action}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, httpStatus: res.status, data };
  } catch (err) {
    return { ok: false, httpStatus: null, error: err.message };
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

function buildDirectAssetCandidates(tag) {
  const cleanTag = String(tag || "").trim();
  if (!cleanTag) return [];
  const base = `${GITHUB_WEB_BASE}/releases/download/${encodeURIComponent(cleanTag)}`;
  const platform = process.platform;
  const arch = process.arch;

  const names = [];
  if (platform === "win32") {
    if (arch === "arm64") {
      names.push(`aistudio2api-${cleanTag}-windows-arm64.zip`, `aistudio2api-${cleanTag}-windows-amd64.zip`);
    } else {
      names.push(`aistudio2api-${cleanTag}-windows-amd64.zip`);
    }
  } else if (platform === "darwin") {
    if (arch === "arm64") {
      names.push(
        `aistudio2api-${cleanTag}-darwin-arm64.tar.gz`,
        `aistudio2api-${cleanTag}-darwin-universal.zip`,
        `aistudio2api-${cleanTag}-darwin-amd64.tar.gz`
      );
    } else {
      names.push(
        `aistudio2api-${cleanTag}-darwin-amd64.tar.gz`,
        `aistudio2api-${cleanTag}-darwin-universal.zip`
      );
    }
  } else {
    if (arch === "arm64") {
      names.push(`aistudio2api-${cleanTag}-linux-arm64.tar.gz`, `aistudio2api-${cleanTag}-linux-amd64.tar.gz`);
    } else {
      names.push(`aistudio2api-${cleanTag}-linux-amd64.tar.gz`);
    }
  }

  return names.map((name) => ({
    name,
    browser_download_url: `${base}/${encodeURIComponent(name)}`,
  }));
}

function parseExpandedAssetsHtml(html) {
  const assets = [];
  const seen = new Set();
  const escapedRepo = GITHUB_REPO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`href="(\\/${escapedRepo}\\/releases\\/download\\/[^"]+)"`, "gi");
  let match;
  while ((match = regex.exec(String(html || ""))) !== null) {
    const relPath = match[1];
    if (seen.has(relPath)) continue;
    seen.add(relPath);
    const name = decodeURIComponent(relPath.split("/").pop() || "");
    if (!name) continue;
    assets.push({
      name,
      browser_download_url: `https://github.com${relPath}`,
    });
  }
  return assets;
}

/**
 * Resolve latest/requested AIStudio2API release WITHOUT hitting api.github.com's
 * 60 req/hr unauthenticated rate limit (HTTP 403).
 *
 * Strategy:
 * 1. Follow HTTP redirect of github.com/.../releases/latest -> tag (zero API rate limit)
 * 2. Fetch lightweight HTML /releases/expanded_assets/<tag> to list exact release assets
 * 3. Predict standard asset URLs for <tag> if HTML layout changes
 * 4. Final fallback: api.github.com (with optional GITHUB_TOKEN if configured)
 */
export async function resolveAIStudio2ApiRelease(version = "latest", { githubToken = process.env.GITHUB_TOKEN || "" } = {}) {
  let tag = version && version !== "latest" ? String(version).trim() : null;
  const errors = [];

  // Tier 1: Zero-rate-limit tag resolution via GitHub Web redirect
  if (!tag) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch(GITHUB_RELEASE_LATEST_WEB, {
          method: "GET",
          redirect: "manual",
          headers: { "User-Agent": "9router-aistudio2api-installer" },
          cache: "no-store",
          signal: controller.signal,
        });
        const loc = res.headers.get("location") || res.url || "";
        const tagMatch = loc.match(/\/releases\/tag\/([^/?#]+)/i);
        if (tagMatch?.[1]) {
          tag = decodeURIComponent(tagMatch[1]);
        } else if (res.ok) {
          // Some proxies auto-follow redirects; parse final URL or canonical link
          const finalMatch = String(res.url || "").match(/\/releases\/tag\/([^/?#]+)/i);
          if (finalMatch?.[1]) {
            tag = decodeURIComponent(finalMatch[1]);
          } else {
            const html = await res.text().catch(() => "");
            const escapedRepo = GITHUB_REPO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const htmlMatch = html.match(new RegExp(`\\/${escapedRepo}\\/releases\\/tag\\/([^"'/?#\\s]+)`, "i"));
            if (htmlMatch?.[1]) tag = decodeURIComponent(htmlMatch[1]);
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      errors.push(`GitHub web redirect: ${err.message}`);
    }
  }

  // Tier 2: Zero-rate-limit asset listing via /releases/expanded_assets/<tag>
  if (tag) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const expUrl = `${GITHUB_WEB_BASE}/releases/expanded_assets/${encodeURIComponent(tag)}`;
        const expRes = await fetch(expUrl, {
          headers: {
            "User-Agent": "9router-aistudio2api-installer",
            Accept: "text/html",
          },
          cache: "no-store",
          signal: controller.signal,
        });
        if (expRes.ok) {
          const html = await expRes.text();
          const assets = parseExpandedAssetsHtml(html);
          const asset = selectReleaseAsset(assets);
          if (asset?.browser_download_url) {
            return { tag, asset, source: "github-web-expanded" };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      errors.push(`expanded_assets: ${err.message}`);
    }

    // Tier 3: Predict direct asset URL for the resolved tag (HEAD check or direct download)
    const directCandidates = buildDirectAssetCandidates(tag);
    if (directCandidates.length > 0) {
      return { tag, asset: directCandidates[0], fallbackAssets: directCandidates.slice(1), source: "github-web-direct" };
    }
  }

  // Tier 4: Fallback to GitHub REST API (uses optional GITHUB_TOKEN to avoid 403)
  const apiUrl =
    tag
      ? `${GITHUB_RELEASE_TAG_API}/${encodeURIComponent(tag)}`
      : GITHUB_RELEASE_LATEST_API;
  const apiHeaders = {
    Accept: "application/vnd.github+json",
    "User-Agent": "9router-aistudio2api-installer",
  };
  if (githubToken && String(githubToken).trim()) {
    apiHeaders.Authorization = `Bearer ${String(githubToken).trim()}`;
  }

  const relRes = await fetch(apiUrl, {
    headers: apiHeaders,
    cache: "no-store",
  });
  if (!relRes.ok) {
    const rateHint =
      relRes.status === 403
        ? " (GitHub tạm giới hạn IP — hãy thử lại sau vài phút hoặc chọn 'Cài từ file .zip/.exe thủ công')"
        : "";
    const detail = errors.length ? ` [${errors.join("; ")}]` : "";
    throw new Error(`Không thể truy vấn bản phát hành AIStudio2API (HTTP ${relRes.status})${rateHint}${detail}`);
  }

  const release = await relRes.json();
  const resolvedTag = release.tag_name || tag || version;
  const asset = selectReleaseAsset(release.assets || []);
  if (!asset?.browser_download_url) {
    throw new Error(`Không tìm thấy gói cài đặt phù hợp cho ${process.platform}/${process.arch}`);
  }
  return { tag: resolvedTag, asset, source: "github-api" };
}

function validateArchiveHeader(filePath, fileName) {
  if (!fs.existsSync(filePath)) {
    throw new Error("Tệp tải về không tồn tại sau khi lưu (có thể bị phần mềm diệt virus xóa).");
  }
  const stat = fs.statSync(filePath);
  if (stat.size < 65_536) {
    throw new Error(`Tệp tải về quá nhỏ (${stat.size} bytes) — mạng hoặc proxy có thể trả về trang lỗi thay vì gói cài đặt.`);
  }
  const fd = fs.openSync(filePath, "r");
  const header = Buffer.alloc(4);
  try {
    fs.readSync(fd, header, 0, 4, 0);
  } finally {
    fs.closeSync(fd);
  }
  const lower = String(fileName || filePath).toLowerCase();
  if (lower.endsWith(".zip")) {
    // ZIP magic: PK\x03\x04
    if (!(header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04)) {
      throw new Error("Tệp .zip tải về bị hỏng hoặc không đúng định dạng (có thể bị tường lửa/mạng chặn).");
    }
  } else if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    // GZIP magic: 1f 8b
    if (!(header[0] === 0x1f && header[1] === 0x8b)) {
      throw new Error("Tệp .tar.gz tải về bị hỏng hoặc không đúng định dạng.");
    }
  }
}

function validateExecutableBinary(binPath) {
  if (!fs.existsSync(binPath)) {
    const err = new Error(
      `Tệp ${BIN_NAME} bị xóa ngay sau khi cài đặt — Windows Defender / phần mềm diệt virus có thể đã cách ly. Hãy thêm thư mục "${AISTUDIO_DIR}" vào danh sách loại trừ (Exclusion) rồi thử lại.`
    );
    err.code = "ANTIVIRUS_BLOCKED";
    throw err;
  }
  const stat = fs.statSync(binPath);
  if (stat.size < 256_000) {
    throw new Error(`Tệp nhị phân ${BIN_NAME} không hợp lệ (${stat.size} bytes).`);
  }
  const fd = fs.openSync(binPath, "r");
  const magic = Buffer.alloc(4);
  try {
    fs.readSync(fd, magic, 0, 4, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (process.platform === "win32") {
    // MZ header
    if (!(magic[0] === 0x4d && magic[1] === 0x5a)) {
      throw new Error(`Tệp ${BIN_NAME} không phải tệp thực thi Windows hợp lệ.`);
    }
  } else if (process.platform === "linux") {
    if (!(magic[0] === 0x7f && magic[1] === 0x45 && magic[2] === 0x4c && magic[3] === 0x46)) {
      throw new Error(`Tệp ${BIN_NAME} không phải tệp thực thi Linux ELF hợp lệ.`);
    }
  }
}

async function extractArchiveSafely(archivePath, extractDir, fileName) {
  const lower = String(fileName || archivePath).toLowerCase();
  if (lower.endsWith(".zip")) {
    if (process.platform === "win32") {
      // Prefer built-in bsdtar (tar.exe) on Windows 10/11: faster & immune to PowerShell policy/profile errors
      try {
        await execFileAsync("tar.exe", ["-xf", archivePath, "-C", extractDir], {
          timeout: 60_000,
          windowsHide: true,
        });
        return;
      } catch {
        // Fallback to PowerShell Expand-Archive
        const psScript = `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`;
        await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psScript], {
          timeout: 90_000,
          windowsHide: true,
        });
        return;
      }
    }
    await execFileAsync("unzip", ["-o", archivePath, "-d", extractDir], { timeout: 60_000 });
    return;
  }

  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    await execFileAsync("tar", ["-xzf", archivePath, "-C", extractDir], { timeout: 60_000 });
    return;
  }

  throw new Error(`Định dạng tệp không được hỗ trợ: ${fileName}`);
}

async function downloadFileWithProgress(url, destPath, onProgress) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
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
      return;
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 900));
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError || new Error("Tải tệp AIStudio2API thất bại.");
}

export async function installAIStudio2Api({ version = "latest", force = false, targetBinPath = null } = {}) {
  if (g.installing && g.installPromise) {
    return g.installPromise;
  }

  const destinationBinPath = String(targetBinPath || "").trim() || MANAGED_BIN_PATH;

  if (!force && !targetBinPath && fs.existsSync(MANAGED_BIN_PATH)) {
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
    installMessage: "Đang kiểm tra bản phát hành AIStudio2API mới nhất (không qua API rate-limit)...",
    installError: null,
  });

  const run = (async () => {
    ensureDir(AISTUDIO_DIR);
    ensureDir(MANAGED_AUTH_DIR);
    ensureDir(TMP_DIR);

    try {
      const resolvedRelease = await resolveAIStudio2ApiRelease(version);
      const { tag } = resolvedRelease;
      const candidateAssets = [resolvedRelease.asset, ...(resolvedRelease.fallbackAssets || [])].filter(Boolean);
      let downloadedAsset = null;
      let archivePath = null;
      let lastDownloadErr = null;

      for (const candidate of candidateAssets) {
        const targetArchive = path.join(TMP_DIR, candidate.name);
        setInstallState({
          installStage: "downloading",
          installProgress: 12,
          installMessage: `Đang tải ${candidate.name} (${tag})...`,
        });
        try {
          await downloadFileWithProgress(candidate.browser_download_url, targetArchive, (ratio) => {
            const pct = Math.round(12 + ratio * 63);
            setInstallState({
              installStage: "downloading",
              installProgress: pct,
              installMessage: `Đang tải ${candidate.name}... ${Math.round(ratio * 100)}%`,
            });
          });
          validateArchiveHeader(targetArchive, candidate.name);
          downloadedAsset = candidate;
          archivePath = targetArchive;
          break;
        } catch (err) {
          lastDownloadErr = err;
          try {
            if (fs.existsSync(targetArchive)) fs.unlinkSync(targetArchive);
          } catch {
            /* ignore */
          }
        }
      }

      if (!downloadedAsset || !archivePath) {
        throw lastDownloadErr || new Error("Không thể tải gói cài đặt AIStudio2API.");
      }

      const extractDir = path.join(TMP_DIR, "extract");
      if (fs.existsSync(extractDir)) {
        fs.rmSync(extractDir, { recursive: true, force: true });
      }
      ensureDir(extractDir);

      setInstallState({
        installStage: "extracting",
        installProgress: 80,
        installMessage: "Đang giải nén tệp cài đặt...",
      });

      await extractArchiveSafely(archivePath, extractDir, downloadedAsset.name);

      setInstallState({
        installStage: "configuring",
        installProgress: 90,
        installMessage: "Đang hoàn tất cấu hình nhị phân...",
      });

      const foundBin = findExtractedBinary(extractDir, BIN_NAME);
      if (!foundBin) {
        const err = new Error(
          `Không tìm thấy ${BIN_NAME} sau khi giải nén (Windows Defender / Antivirus có thể đã chặn). Hãy thêm "${AISTUDIO_DIR}" vào danh sách loại trừ rồi thử lại.`
        );
        err.code = "ANTIVIRUS_BLOCKED";
        throw err;
      }

      ensureDir(path.dirname(destinationBinPath));
      const backupPath = `${destinationBinPath}.bak-upgrade`;
      let movedToBackup = false;
      if (fs.existsSync(/* turbopackIgnore: true */ destinationBinPath)) {
        try {
          if (fs.existsSync(/* turbopackIgnore: true */ backupPath)) fs.unlinkSync(/* turbopackIgnore: true */ backupPath);
          fs.renameSync(/* turbopackIgnore: true */ destinationBinPath, backupPath);
          movedToBackup = true;
        } catch (unlinkErr) {
          throw new Error(`Không thể ghi đè ${path.basename(destinationBinPath)} (tệp đang được tiến trình khác sử dụng): ${unlinkErr.message}`);
        }
      }
      try {
        fs.copyFileSync(foundBin, destinationBinPath);
        if (process.platform !== "win32") {
          fs.chmodSync(/* turbopackIgnore: true */ destinationBinPath, 0o755);
        }
        validateExecutableBinary(destinationBinPath);
        if (movedToBackup && fs.existsSync(/* turbopackIgnore: true */ backupPath)) {
          try {
            fs.unlinkSync(/* turbopackIgnore: true */ backupPath);
          } catch {
            /* best effort */
          }
        }
      } catch (replaceErr) {
        if (movedToBackup && fs.existsSync(/* turbopackIgnore: true */ backupPath)) {
          try {
            if (fs.existsSync(/* turbopackIgnore: true */ destinationBinPath)) fs.unlinkSync(/* turbopackIgnore: true */ destinationBinPath);
            fs.renameSync(/* turbopackIgnore: true */ backupPath, destinationBinPath);
          } catch {
            /* best effort rollback */
          }
        }
        throw replaceErr;
      }

      writeInstallMeta({
        version: tag,
        repo: GITHUB_REPO,
        assetName: downloadedAsset.name,
        releaseSource: resolvedRelease.source,
        installedAt: new Date().toISOString(),
        platform: process.platform,
        arch: process.arch,
        binPath: destinationBinPath,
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
        binPath: destinationBinPath,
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

/**
 * Manual offline fallback: install AIStudio2API from a local .zip/.tar.gz or binary path.
 */
export async function installAIStudio2ApiFromLocalFile(filePath) {
  const cleanPath = String(filePath || "").trim().replace(/^["']|["']$/g, "");
  if (!cleanPath || !fs.existsSync(cleanPath)) {
    throw new Error("Không tìm thấy tệp cục bộ đã chọn.");
  }

  ensureDir(AISTUDIO_DIR);
  ensureDir(MANAGED_AUTH_DIR);
  ensureDir(TMP_DIR);

  const lower = cleanPath.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    validateArchiveHeader(cleanPath, path.basename(cleanPath));
    const extractDir = path.join(TMP_DIR, "manual-extract");
    if (fs.existsSync(extractDir)) fs.rmSync(extractDir, { recursive: true, force: true });
    ensureDir(extractDir);
    await extractArchiveSafely(cleanPath, extractDir, path.basename(cleanPath));
    const foundBin = findExtractedBinary(extractDir, BIN_NAME);
    if (!foundBin) {
      throw new Error(`Không tìm thấy ${BIN_NAME} bên trong tệp nén.`);
    }
    if (fs.existsSync(MANAGED_BIN_PATH)) fs.unlinkSync(MANAGED_BIN_PATH);
    fs.copyFileSync(foundBin, MANAGED_BIN_PATH);
    try {
      fs.rmSync(extractDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  } else {
    if (fs.existsSync(MANAGED_BIN_PATH)) fs.unlinkSync(MANAGED_BIN_PATH);
    fs.copyFileSync(cleanPath, MANAGED_BIN_PATH);
  }

  if (process.platform !== "win32") {
    fs.chmodSync(MANAGED_BIN_PATH, 0o755);
  }
  validateExecutableBinary(MANAGED_BIN_PATH);

  writeInstallMeta({
    version: "manual",
    assetName: path.basename(cleanPath),
    releaseSource: "manual-local",
    installedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    binPath: MANAGED_BIN_PATH,
  });

  setInstallState({
    installStage: "done",
    installProgress: 100,
    installMessage: "Đã cài đặt AIStudio2API từ tệp cục bộ thành công.",
    installError: null,
  });

  return {
    ok: true,
    binPath: MANAGED_BIN_PATH,
    version: "manual",
  };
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
    try {
      const { syncLocalAIStudio2ApiToDb } = await import("@/lib/aistudio2apiSync.js");
      await syncLocalAIStudio2ApiToDb(addr.origin).catch(() => {});
    } catch {
      /* best effort */
    }
    return {
      ok: true,
      alreadyRunning: true,
      origin: addr.origin,
      pid: getManagedPid(),
      status: probeBefore.status,
    };
  }

  // Case 2: AIStudio2API desktop/management server is ALREADY running on :2048 (e.g. state=STOPPED or LAUNCHING).
  // NEVER spawn a 2nd aistudio2api.exe (single-instance lock causes exit code 0). Instead call /api/control/start!
  if (probeBefore.reachable) {
    setInstallState({
      installStage: "starting",
      installProgress: 95,
      installMessage: `AIStudio2API đã mở trên ${addr.listenAddr}, đang kích hoạt dịch vụ API...`,
      installError: null,
    });
    if (probeBefore.state !== "LAUNCHING") {
      await triggerControlPlaneAction(addr.origin, "start");
    }
    const deadline = Date.now() + 18_000;
    let probe = probeBefore;
    while (Date.now() < deadline) {
      probe = await probeAIStudio2Api(addr.origin, 1200);
      if (probe.running) break;
      await new Promise((r) => setTimeout(r, 400));
    }
    if (enableAutoStart) {
      await updateSettings({ aistudio2apiAutoStart: true }).catch(() => {});
    }
    try {
      const { syncLocalAIStudio2ApiToDb } = await import("@/lib/aistudio2apiSync.js");
      await syncLocalAIStudio2ApiToDb(addr.origin).catch(() => {});
    } catch {
      /* best effort */
    }
    setInstallState({
      installStage: "done",
      installProgress: 100,
      installMessage: probe.running
        ? "AIStudio2API đang hoạt động."
        : "AIStudio2API đang khởi động nền (LAUNCHING)...",
      installError: null,
    });
    return {
      ok: true,
      alreadyRunning: false,
      origin: addr.origin,
      pid: getManagedPid(),
      status: probe.status,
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
  } else if (resolved.source === "managed" && !g.autoUpgradeAttempted) {
    const meta = readInstallMeta();
    if (needsAIStudio2ApiUpgrade({ installedVersion: meta?.version, meta, managedInstalled: true })) {
      g.autoUpgradeAttempted = true;
      try {
        await installAIStudio2Api({ version: "latest", force: true, targetBinPath: resolved.binPath });
      } catch (upgradeErr) {
        console.warn("[AIStudio2API] Auto-upgrade skipped (continuing with existing binary):", upgradeErr?.message || upgradeErr);
      }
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

  // Official AIStudio2API CLI uses `-open-ui=false` + env vars (LISTEN_ADDR, AISTUDIO_AUTH_STATES, AUTO_START).
  const childEnv = {
    ...resolveInteractiveUserEnv(process.env),
    LISTEN_ADDR: addr.listenAddr,
    AISTUDIO_AUTH_STATES: authDir,
    AUTO_START: "true",
  };
  const outFd = fs.openSync(LOG_FILE, "a");
  let child;
  try {
    child = spawn(resolved.binPath, ["-open-ui=false"], {
      cwd: workDir,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", outFd, outFd],
      env: childEnv,
    });
  } catch (spawnErr) {
    const isAvBlock =
      spawnErr?.code === "EACCES" ||
      spawnErr?.code === "EPERM" ||
      spawnErr?.code === "UNKNOWN" ||
      /virus|unwanted|225|operation did not complete/i.test(String(spawnErr?.message || ""));
    if (isAvBlock) {
      const err = new Error(
        `Windows Defender hoặc phần mềm diệt virus đã chặn khởi chạy ${BIN_NAME}. Hãy thêm thư mục "${workDir}" vào danh sách loại trừ (Exclusion) rồi thử lại.`
      );
      err.code = "ANTIVIRUS_BLOCKED";
      throw err;
    }
    throw spawnErr;
  } finally {
    try {
      fs.closeSync(outFd);
    } catch {
      /* ignore */
    }
  }

  let spawnAsyncError = null;
  child.once("error", (err) => {
    spawnAsyncError = err;
  });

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

  const deadline = Date.now() + 20_000;
  let probe = null;
  let sentControlStart = false;
  while (Date.now() < deadline) {
    if (spawnAsyncError) {
      clearPid();
      throw new Error(`Không thể chạy AIStudio2API: ${spawnAsyncError.message}`);
    }
    probe = await probeAIStudio2Api(addr.origin, 1200);
    if (probe.running) break;
    if (probe.reachable && !sentControlStart && probe.state === "STOPPED") {
      sentControlStart = true;
      await triggerControlPlaneAction(addr.origin, "start");
    }
    if (exited) {
      clearPid();
      // Single-instance desktop launcher exits with code 0 after delegating to an existing instance.
      // Re-probe before treating exit code 0 as a failure!
      if (exitCode === 0) {
        await new Promise((r) => setTimeout(r, 400));
        probe = await probeAIStudio2Api(addr.origin, 1500);
        if (probe.reachable) {
          if (!probe.running && probe.state !== "LAUNCHING") {
            await triggerControlPlaneAction(addr.origin, "start");
            probe = await probeAIStudio2Api(addr.origin, 1500);
          }
          break;
        }
      }
      const tailLog = readAIStudio2ApiLogs(12).trim();
      const logHint = tailLog ? ` — Chi tiết log:\n${tailLog}` : ` (xem log tại ${LOG_FILE})`;
      throw new Error(`AIStudio2API đã thoát sớm (mã ${exitCode ?? "unknown"})${logHint}`);
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  if (!probe?.running && !probe?.reachable) {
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

export async function upgradeAIStudio2Api({ origin = DEFAULT_ORIGIN, version = "latest" } = {}) {
  const settings = await getSettings().catch(() => ({}));
  const addr = parseOriginListenAddr(origin || settings?.aistudio2apiOrigin || DEFAULT_ORIGIN);
  if (!addr.isLoopback) {
    throw new Error("Chỉ hỗ trợ cập nhật AIStudio2API trên địa chỉ nội bộ (127.0.0.1 / localhost).");
  }
  const resolved = resolveAIStudio2ApiBinary(settings);
  const targetBinPath = resolved.binPath || MANAGED_BIN_PATH;

  await stopAIStudio2Api({ origin: addr.origin, disableAutoStart: false });
  await new Promise((r) => setTimeout(r, 700));

  const installRes = await installAIStudio2Api({ version, force: true, targetBinPath });
  const startRes = await startAIStudio2Api({
    origin: addr.origin,
    autoInstall: false,
    enableAutoStart: false,
  });

  return {
    ok: true,
    upgraded: true,
    version: installRes?.version || null,
    binPath: installRes?.binPath || targetBinPath,
    pid: startRes?.pid || null,
    status: startRes?.status || null,
  };
}

export async function getAIStudio2ApiManagerStatus(origin = DEFAULT_ORIGIN) {
  const settings = await getSettings().catch(() => ({}));
  const addr = parseOriginListenAddr(origin || settings?.aistudio2apiOrigin || DEFAULT_ORIGIN);
  const resolved = resolveAIStudio2ApiBinary(settings);
  const managedPid = getManagedPid();
  const probe = await probeAIStudio2Api(addr.origin, 1800);
  const meta = readInstallMeta();
  const managedInstalled = fs.existsSync(MANAGED_BIN_PATH);
  const installedVersion = probe.status?.version || meta?.version || null;
  const upgradeRecommended =
    Boolean(resolved.binPath) &&
    needsAIStudio2ApiUpgrade({
      installedVersion,
      meta,
      managedInstalled: resolved.source === "managed" && managedInstalled,
    });

  const userEnv = resolveInteractiveUserEnv(process.env);
  const chromeCandidate = getChromiumBrowserCandidates(userEnv).find((b) => b.id === "chrome");

  return {
    origin: addr.origin,
    isLoopback: addr.isLoopback,
    installed: Boolean(resolved.binPath) || probe.reachable,
    managedInstalled,
    binPath: resolved.binPath,
    binSource: resolved.source,
    aistudioDir: AISTUDIO_DIR,
    githubRepo: GITHUB_REPO,
    recommendedVersion: RECOMMENDED_MIN_VERSION,
    upgradeRecommended,
    reachable: probe.reachable,
    running: probe.running,
    serviceState: probe.state,
    managedPid,
    isExternalRunning: Boolean((probe.running || probe.reachable) && !managedPid),
    autoStart: Boolean(settings?.aistudio2apiAutoStart),
    installedVersion,
    camoufoxReady: Boolean(probe.status?.camoufox?.ready),
    camoufoxPreparing: Boolean(probe.status?.camoufox?.preparing),
    serviceStatus: probe.status,
    diagnostics: {
      runtimeUser: userEnv.USERNAME || userEnv.USER || null,
      localAppData: userEnv.LOCALAPPDATA || null,
      chromeUserDataExists: Boolean(chromeCandidate?.userDataDir && fs.existsSync(chromeCandidate.userDataDir)),
    },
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
