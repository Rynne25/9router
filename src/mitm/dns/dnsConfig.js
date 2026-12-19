const { exec, spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { log, err } = require("../logger");
const { TOOL_HOSTS } = require("../../shared/constants/mitmToolHosts.js");
const { runElevatedPowerShell, isAdmin, quotePs } = require("../winElevated.js");

/**
 * Atomic-ish write for Windows hosts file with rollback on failure.
 * Strategy: write `.new` sibling → rename current to `.bak` → rename `.new` to target.
 * If anything fails mid-way, restore from `.bak`. Same-volume renames are atomic on NTFS.
 */
function atomicWriteHostsWin(target, originalContent, newContent) {
  const tmpNew = `${target}.9router.new`;
  const tmpBak = `${target}.9router.bak`;
  try {
    fs.writeFileSync(tmpNew, newContent, "utf8");
    try { fs.unlinkSync(tmpBak); } catch { /* none */ }
    fs.renameSync(target, tmpBak);
    try {
      fs.renameSync(tmpNew, target);
    } catch (e) {
      // Rollback: restore original
      try { fs.renameSync(tmpBak, target); } catch { fs.writeFileSync(target, originalContent, "utf8"); }
      throw e;
    }
    try { fs.unlinkSync(tmpBak); } catch { /* best effort */ }
  } finally {
    try { fs.unlinkSync(tmpNew); } catch { /* already moved or never created */ }
  }
}

async function writeHostsWinWithElevationFallback(target, originalContent, newContent) {
  try {
    atomicWriteHostsWin(target, originalContent, newContent);
    return;
  } catch (e) {
    const isPermErr =
      e?.code === "EPERM" ||
      e?.code === "EACCES" ||
      /permission|access is denied/i.test(String(e?.message || ""));
    if (!isPermErr || isAdmin()) throw e;

    const tmpStage = path.join(os.tmpdir(), `9router-hosts-${process.pid}-${Date.now()}.tmp`);
    try {
      fs.writeFileSync(tmpStage, newContent, "utf8");
      const psTarget = quotePs(target);
      const psStage = quotePs(tmpStage);
      const script = [
        `$target = ${psTarget}`,
        `$stage = ${psStage}`,
        `$content = [System.IO.File]::ReadAllText($stage, [System.Text.Encoding]::UTF8)`,
        `[System.IO.File]::WriteAllText($target, $content, (New-Object System.Text.UTF8Encoding($false)))`,
      ].join("; ");
      await runElevatedPowerShell(script);
    } finally {
      try { fs.unlinkSync(tmpStage); } catch { /* ignore */ }
    }
  }
}

const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const HOSTS_FILE = IS_WIN
  ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts")
  : "/etc/hosts";

/** True when `sudo` exists (e.g. missing on minimal Docker images like Alpine). */
function isSudoAvailable() {
  if (IS_WIN) return false;
  try {
    execSync("command -v sudo", { stdio: "ignore", windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function canRunSudoWithoutPassword() {
  if (IS_WIN || !isSudoAvailable()) return true;
  try {
    execSync("sudo -n true", { stdio: "ignore", windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function isSudoPasswordRequired() {
  return !IS_WIN && isSudoAvailable() && !canRunSudoWithoutPassword();
}

/**
 * Execute command with sudo password via stdin (macOS/Linux only).
 * Without sudo in PATH (containers), runs via sh — same user, no elevation.
 */
function execWithPassword(command, password) {
  return new Promise((resolve, reject) => {
    const useSudo = isSudoAvailable();
    const child = useSudo
      ? spawn("sudo", ["-S", "sh", "-c", command], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true })
      : spawn("sh", ["-c", command], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });

    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || `Exit code ${code}`));
    });

    if (useSudo) {
      child.stdin.write(`${password}\n`);
      child.stdin.end();
    }
  });
}

/**
 * Trim trailing blank lines/whitespace, ensure file ends with exactly one newline.
 */
function normalizeHostsContent(content) {
  const eol = IS_WIN ? "\r\n" : "\n";
  return content.replace(/[\r\n\s]+$/g, "") + eol;
}

/**
 * Flush DNS cache (macOS/Linux)
 */
async function flushDNS(sudoPassword) {
  if (IS_WIN) return; // Windows flushes inline via flushDNSWinBackground
  if (IS_MAC) {
    await execWithPassword("dscacheutil -flushcache && killall -HUP mDNSResponder", sudoPassword);
  } else {
    await execWithPassword("resolvectl flush-caches 2>/dev/null || true", sudoPassword);
  }
}

/**
 * Flush Windows DNS cache asynchronously without blocking the HTTP response.
 * When already running as Admin, invoke ipconfig.exe directly (~15ms) instead of spawning PowerShell (~600ms).
 */
function flushDNSWinBackground() {
  if (!IS_WIN) return;
  try {
    if (typeof isAdmin === "function" && isAdmin()) {
      exec("ipconfig /flushdns", { windowsHide: true }, () => {});
    } else {
      runElevatedPowerShell("ipconfig /flushdns | Out-Null").catch(() => {});
    }
  } catch { /* best effort */ }
}

function hasHostIpMapping(hostsContent, ip, host) {
  if (!hostsContent || !ip || !host) return false;
  const lines = hostsContent.split(/\r?\n/);
  for (const rawLine of lines) {
    const clean = rawLine.split("#")[0].trim();
    if (!clean) continue;
    const parts = clean.split(/\s+/);
    if (parts.length >= 2 && parts[0] === ip && parts.slice(1).includes(host)) {
      return true;
    }
  }
  return false;
}

function hasDualStackHostMapping(hostsContent, host) {
  return (
    hasHostIpMapping(hostsContent, "127.0.0.1", host) &&
    hasHostIpMapping(hostsContent, "::1", host)
  );
}

function getMissingHostLines(hostsContent, hosts) {
  const missing = [];
  for (const h of hosts) {
    if (!hasHostIpMapping(hostsContent, "127.0.0.1", h)) {
      missing.push(`127.0.0.1 ${h}`);
    }
    if (!hasHostIpMapping(hostsContent, "::1", h)) {
      missing.push(`::1 ${h}`);
    }
  }
  return missing;
}

/**
 * Check if DNS entry exists for a specific host (both IPv4 127.0.0.1 and IPv6 ::1)
 */
function checkDNSEntry(host = null) {
  try {
    const hostsContent = fs.readFileSync(HOSTS_FILE, "utf8");
    if (host) return hasDualStackHostMapping(hostsContent, host);
    // Legacy: check all antigravity hosts (backward compat)
    return TOOL_HOSTS.antigravity.every(h => hasDualStackHostMapping(hostsContent, h));
  } catch {
    return false;
  }
}

/**
 * Check DNS status per tool — returns { [tool]: boolean }
 */
function checkAllDNSStatus() {
  try {
    const hostsContent = fs.readFileSync(HOSTS_FILE, "utf8");
    const result = {};
    for (const [tool, hosts] of Object.entries(TOOL_HOSTS)) {
      result[tool] = hosts.every(h => hasDualStackHostMapping(hostsContent, h));
    }
    return result;
  } catch {
    return Object.fromEntries(Object.keys(TOOL_HOSTS).map(t => [t, false]));
  }
}

/**
 * Add dual-stack (127.0.0.1 + ::1) DNS entries for a specific tool.
 * Adding ::1 prevents Go/Electron Happy Eyeballs clients from bypassing MITM over real IPv6.
 */
async function addDNSEntry(tool, sudoPassword) {
  const hosts = TOOL_HOSTS[tool];
  if (!hosts) throw new Error(`Unknown tool: ${tool}`);

  try {
    const current = fs.readFileSync(HOSTS_FILE, "utf8");
    const missingLines = getMissingHostLines(current, hosts);
    if (missingLines.length === 0) {
      log(`🌐 DNS ${tool}: already active`);
      return;
    }

    if (IS_WIN) {
      // Read → trim → append → atomic write (Node-side, with UAC fallback if non-Admin)
      const trimmed = current.replace(/[\r\n\s]+$/g, "");
      const toAppend = missingLines.join("\r\n");
      const next = `${trimmed}\r\n${toAppend}\r\n`;
      await writeHostsWinWithElevationFallback(HOSTS_FILE, current, next);
      flushDNSWinBackground();
    } else {
      const trimmed = current.replace(/[\r\n\s]+$/g, "");
      const toAppend = missingLines.join("\n");
      const next = `${trimmed}\n${toAppend}\n`;
      // Use tee via sudo to overwrite atomically — escape single quotes in content
      const escaped = next.replace(/'/g, "'\\''");
      await execWithPassword(`printf '%s' '${escaped}' | tee ${HOSTS_FILE} > /dev/null`, sudoPassword);
      flushDNS(sudoPassword).catch(() => {});
    }
    log(`🌐 DNS ${tool}: ✅ added ${missingLines.join(", ")}`);
  } catch (error) {
    const msg = error.message?.includes("incorrect password") ? "Wrong sudo password" : `Failed to add DNS entry: ${error.message}`;
    throw new Error(msg);
  }
}

/**
 * Remove DNS entries for a specific tool (both IPv4 and IPv6 lines)
 */
async function removeDNSEntry(tool, sudoPassword) {
  const hosts = TOOL_HOSTS[tool];
  if (!hosts) throw new Error(`Unknown tool: ${tool}`);

  let current = "";
  try {
    current = fs.readFileSync(HOSTS_FILE, "utf8");
  } catch {
    return;
  }
  const entriesToRemove = hosts.filter(h => current.includes(h));
  if (entriesToRemove.length === 0) {
    log(`🌐 DNS ${tool}: already inactive`);
    return;
  }

  try {
    if (IS_WIN) {
      const filtered = current.split(/\r?\n/).filter(l => !entriesToRemove.some(h => l.includes(h))).join("\r\n");
      const next = filtered.replace(/[\r\n\s]+$/g, "") + "\r\n";
      await writeHostsWinWithElevationFallback(HOSTS_FILE, current, next);
      flushDNSWinBackground();
    } else {
      const filtered = current.split(/\r?\n/).filter(l => !entriesToRemove.some(h => l.includes(h))).join("\n");
      const next = filtered.replace(/[\r\n\s]+$/g, "") + "\n";
      const escaped = next.replace(/'/g, "'\\''");
      await execWithPassword(`printf '%s' '${escaped}' | tee ${HOSTS_FILE} > /dev/null`, sudoPassword);
      flushDNS(sudoPassword).catch(() => {});
    }
    log(`🌐 DNS ${tool}: ✅ removed ${entriesToRemove.join(", ")}`);
  } catch (error) {
    const msg = error.message?.includes("incorrect password") ? "Wrong sudo password" : `Failed to remove DNS entry: ${error.message}`;
    throw new Error(msg);
  }
}

/**
 * Remove ALL tool DNS entries (used when stopping server)
 */
async function removeAllDNSEntries(sudoPassword) {
  for (const tool of Object.keys(TOOL_HOSTS)) {
    try {
      await removeDNSEntry(tool, sudoPassword);
    } catch (e) {
      err(`DNS ${tool}: failed to remove — ${e.message}`);
    }
  }
}

/**
 * Sync removal of ALL tool DNS entries — for use during process shutdown
 * when async ops aren't safe. Assumes caller already has root/admin rights.
 */
function removeAllDNSEntriesSync() {
  try {
    if (!fs.existsSync(HOSTS_FILE)) return;
    const allHosts = Object.values(TOOL_HOSTS).flat();
    const content = fs.readFileSync(HOSTS_FILE, "utf8");
    const eol = IS_WIN ? "\r\n" : "\n";
    const filtered = content.split(/\r?\n/).filter(l => !allHosts.some(h => l.includes(h))).join(eol);
    const next = filtered.replace(/[\r\n\s]+$/g, "") + eol;
    if (next === content) return;
    fs.writeFileSync(HOSTS_FILE, next, "utf8");
    if (IS_WIN) {
      try { execSync("ipconfig /flushdns", { windowsHide: true, stdio: "ignore" }); } catch { /* ignore */ }
    } else if (IS_MAC) {
      try { execSync("dscacheutil -flushcache && killall -HUP mDNSResponder", { stdio: "ignore" }); } catch { /* ignore */ }
    } else {
      try { execSync("resolvectl flush-caches 2>/dev/null || true", { stdio: "ignore" }); } catch { /* ignore */ }
    }
  } catch { /* best effort during shutdown */ }
}

module.exports = {
  TOOL_HOSTS,
  hasHostIpMapping,
  hasDualStackHostMapping,
  getMissingHostLines,
  addDNSEntry,
  removeDNSEntry,
  removeAllDNSEntries,
  removeAllDNSEntriesSync,
  execWithPassword,
  isSudoAvailable,
  canRunSudoWithoutPassword,
  isSudoPasswordRequired,
  checkDNSEntry,
  checkAllDNSStatus,
};
