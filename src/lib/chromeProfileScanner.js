import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function isSystemProfilePath(dirPath) {
  if (!dirPath) return true;
  const normalized = String(dirPath).toLowerCase();
  return (
    normalized.includes("\\system32\\config\\systemprofile") ||
    normalized.includes("\\syswow64\\config\\systemprofile") ||
    normalized.includes("\\serviceprofiles\\")
  );
}

/**
 * Resolve real interactive Windows/Unix user environment paths so spawned child processes
 * (like aistudio2api.exe) never look inside systemprofile when 9Router runs elevated.
 */
export function resolveInteractiveUserEnv(baseEnv = process.env) {
  const env = { ...baseEnv };
  const osHome = os.homedir();

  if (process.platform !== "win32") {
    if (!env.HOME && osHome) env.HOME = osHome;
    return env;
  }

  let userProfile = env.USERPROFILE || "";
  if (isSystemProfilePath(userProfile)) {
    if (osHome && !isSystemProfilePath(osHome)) {
      userProfile = osHome;
    } else if (env.USERNAME && !/^(system|local service|network service)$/i.test(env.USERNAME)) {
      const candidate = path.join(env.SystemDrive || "C:", "Users", env.USERNAME);
      if (fs.existsSync(candidate)) {
        userProfile = candidate;
      }
    }
  }

  // Fallback: detect user directory from APPDATA if it points to a real C:\Users\<name>\AppData\Roaming
  if (isSystemProfilePath(userProfile) && env.APPDATA && !isSystemProfilePath(env.APPDATA)) {
    const match = String(env.APPDATA).match(/^([a-zA-Z]:\\Users\\[^\\]+)/i);
    if (match && fs.existsSync(match[1])) {
      userProfile = match[1];
    }
  }

  if (userProfile && !isSystemProfilePath(userProfile)) {
    env.USERPROFILE = userProfile;
    env.HOME = userProfile;
    if (!env.LOCALAPPDATA || isSystemProfilePath(env.LOCALAPPDATA)) {
      env.LOCALAPPDATA = path.join(userProfile, "AppData", "Local");
    }
    if (!env.APPDATA || isSystemProfilePath(env.APPDATA)) {
      env.APPDATA = path.join(userProfile, "AppData", "Roaming");
    }
    const driveMatch = userProfile.match(/^([a-zA-Z]:)(\\.*)$/);
    if (driveMatch) {
      env.HOMEDRIVE = driveMatch[1];
      env.HOMEPATH = driveMatch[2];
    }
  }

  return env;
}

export function getChromiumBrowserCandidates(env = resolveInteractiveUserEnv()) {
  if (process.platform === "win32") {
    const localAppData = env.LOCALAPPDATA || path.join(env.USERPROFILE || os.homedir(), "AppData", "Local");
    return [
      { id: "chrome", name: "Google Chrome", userDataDir: path.join(localAppData, "Google", "Chrome", "User Data") },
      { id: "chrome-beta", name: "Chrome Beta", userDataDir: path.join(localAppData, "Google", "Chrome Beta", "User Data") },
      { id: "edge", name: "Microsoft Edge", userDataDir: path.join(localAppData, "Microsoft", "Edge", "User Data") },
      { id: "brave", name: "Brave", userDataDir: path.join(localAppData, "BraveSoftware", "Brave-Browser", "User Data") },
      { id: "coccoc", name: "Cốc Cốc", userDataDir: path.join(localAppData, "CocCoc", "Browser", "User Data") },
    ];
  }

  const home = env.HOME || os.homedir();
  if (process.platform === "darwin") {
    const appSupport = path.join(home, "Library", "Application Support");
    return [
      { id: "chrome", name: "Google Chrome", userDataDir: path.join(appSupport, "Google", "Chrome") },
      { id: "edge", name: "Microsoft Edge", userDataDir: path.join(appSupport, "Microsoft Edge") },
      { id: "brave", name: "Brave", userDataDir: path.join(appSupport, "BraveSoftware", "Brave-Browser") },
    ];
  }

  const configDir = env.XDG_CONFIG_HOME || path.join(home, ".config");
  return [
    { id: "chrome", name: "Google Chrome", userDataDir: path.join(configDir, "google-chrome") },
    { id: "chromium", name: "Chromium", userDataDir: path.join(configDir, "chromium") },
    { id: "edge", name: "Microsoft Edge", userDataDir: path.join(configDir, "microsoft-edge") },
    { id: "brave", name: "Brave", userDataDir: path.join(configDir, "BraveSoftware", "Brave-Browser") },
  ];
}

function safeReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Scan local Chromium-based browser profiles (read-only) from Local State & Preferences.
 * Never reads or decrypts cookies; only discovers signed-in Google account emails & profile names
 * to provide accurate diagnostics and fallback guidance when AIStudio2API returns empty.
 */
export function scanLocalChromiumProfiles(candidates = null) {
  const browsers = Array.isArray(candidates) ? candidates : getChromiumBrowserCandidates();
  const profiles = [];
  const detectedBrowsers = [];

  for (const browser of browsers) {
    const { id: browserId, name: browserName, userDataDir } = browser;
    if (!userDataDir || !fs.existsSync(userDataDir)) continue;

    const localState = safeReadJson(path.join(userDataDir, "Local State"));
    const infoCache = localState?.profile?.info_cache;
    const profileDirs = new Set();

    if (infoCache && typeof infoCache === "object") {
      for (const dirName of Object.keys(infoCache)) {
        profileDirs.add(dirName);
      }
    }

    // Also inspect top-level Default / Profile * folders if Local State was missing/locked
    try {
      const entries = fs.readdirSync(userDataDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && (entry.name === "Default" || /^Profile\s+\d+$/i.test(entry.name))) {
          profileDirs.add(entry.name);
        }
      }
    } catch {
      /* ignore directory listing error */
    }

    let browserAccountCount = 0;
    const seenEmailsPerProfile = new Set();

    for (const profileDir of profileDirs) {
      const meta = infoCache?.[profileDir] || {};
      const prefs = safeReadJson(path.join(userDataDir, profileDir, "Preferences"));
      const displayName = String(meta.name || meta.gaia_name || prefs?.profile?.name || profileDir).trim();

      const emails = new Set();
      if (meta.user_name && String(meta.user_name).includes("@")) {
        emails.add(String(meta.user_name).trim());
      }
      if (Array.isArray(prefs?.account_info)) {
        for (const acc of prefs.account_info) {
          if (acc?.email && String(acc.email).includes("@")) {
            emails.add(String(acc.email).trim());
          }
        }
      }
      if (prefs?.google?.services?.username && String(prefs.google.services.username).includes("@")) {
        emails.add(String(prefs.google.services.username).trim());
      }

      for (const email of emails) {
        const dedupKey = `${browserId}:${profileDir}:${email.toLowerCase()}`;
        if (seenEmailsPerProfile.has(dedupKey)) continue;
        seenEmailsPerProfile.add(dedupKey);
        browserAccountCount += 1;

        profiles.push({
          id: `${browserId}:${profileDir}:${email}`,
          browserId,
          browserName,
          profile: profileDir,
          displayName,
          email,
          userDataDir,
        });
      }
    }

    detectedBrowsers.push({
      id: browserId,
      name: browserName,
      userDataDir,
      profileCount: profileDirs.size,
      accountCount: browserAccountCount,
    });
  }

  return { profiles, detectedBrowsers };
}

/**
 * Best-effort check whether Chrome is currently running (useful diagnostic on Windows
 * where Chrome v127+ App-Bound Encryption or SQLite locks can prevent direct cookie import).
 */
export async function isChromeProcessRunning() {
  try {
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(
        "tasklist",
        ["/FI", "IMAGENAME eq chrome.exe", "/NH"],
        { timeout: 2500, windowsHide: true }
      );
      return /chrome\.exe/i.test(String(stdout || ""));
    }
    const { stdout } = await execFileAsync("pgrep", ["-x", "chrome|Google Chrome"], { timeout: 2500 });
    return Boolean(String(stdout || "").trim());
  } catch {
    return false;
  }
}
