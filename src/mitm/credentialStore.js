const crypto = require("crypto");
const { isAdmin } = require("./winElevated.js");
const { isSudoPasswordRequired } = require("./dns/dnsConfig");
const { err } = require("./logger");

const IS_WIN = process.platform === "win32";
const ENCRYPT_ALGO = "aes-256-gcm";
const ENCRYPT_SALT = "9router-mitm-pwd";

let _getSettings = null;
let _updateSettings = null;

function getCachedPassword() {
  return globalThis.__mitmSudoPassword || null;
}

function setCachedPassword(pwd) {
  globalThis.__mitmSudoPassword = pwd;
}

function deriveKey() {
  try {
    const { machineIdSync } = require("node-machine-id");
    const raw = machineIdSync();
    return crypto.createHash("sha256").update(raw + ENCRYPT_SALT).digest();
  } catch {
    return crypto.createHash("sha256").update(ENCRYPT_SALT).digest();
  }
}

function encryptPassword(plaintext) {
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ENCRYPT_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decryptPassword(stored) {
  try {
    const [ivHex, tagHex, dataHex] = stored.split(":");
    if (!ivHex || !tagHex || !dataHex) return null;
    const key = deriveKey();
    const decipher = crypto.createDecipheriv(ENCRYPT_ALGO, key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return decipher.update(Buffer.from(dataHex, "hex")) + decipher.final("utf8");
  } catch {
    return null;
  }
}

function initDbHooks(getSettingsFn, updateSettingsFn) {
  _getSettings = getSettingsFn;
  _updateSettings = updateSettingsFn;
}

function getSettingsHook() {
  return _getSettings;
}

function updateSettingsHook() {
  return _updateSettings;
}

async function saveMitmSettings(enabled, password) {
  if (!_updateSettings) return;
  try {
    const updates = { mitmEnabled: enabled };
    if (password) updates.mitmSudoEncrypted = encryptPassword(password);
    await _updateSettings(updates);
  } catch (e) {
    err(`Failed to save settings: ${e.message}`);
  }
}

async function clearEncryptedPassword() {
  if (!_updateSettings) return;
  try {
    await _updateSettings({ mitmSudoEncrypted: null });
  } catch (e) {
    err(`Failed to clear encrypted password: ${e.message}`);
  }
}

async function loadEncryptedPassword() {
  if (!_getSettings) return null;
  try {
    const settings = await _getSettings();
    if (!settings.mitmSudoEncrypted) return null;
    return decryptPassword(settings.mitmSudoEncrypted);
  } catch {
    return null;
  }
}

const fs = require("fs");
const path = require("path");
const { DATA_DIR } = require("./paths");

const TOOL_STATE_FILE = path.join(DATA_DIR, "mitm", "tool-state.json");
const FAILSAFE_CONFIG_FILE = path.join(DATA_DIR, "mitm", "failsafe-config.json");
const RUNTIME_CONFIG_FILE = path.join(DATA_DIR, "mitm", "runtime-config.json");

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data || {}, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function syncToolStateFile(state) {
  try {
    writeJsonAtomic(TOOL_STATE_FILE, state || {});
  } catch { /* best effort */ }
}

function syncFailSafeConfigFile(enabled, fallbackOn429) {
  try {
    let resolvedFallback429 = fallbackOn429;
    if (resolvedFallback429 === undefined) {
      const existing = readJsonSafe(FAILSAFE_CONFIG_FILE);
      resolvedFallback429 = typeof existing?.fallbackOn429 === "boolean" ? existing.fallbackOn429 : false;
    } else {
      resolvedFallback429 = Boolean(resolvedFallback429);
    }
    writeJsonAtomic(FAILSAFE_CONFIG_FILE, {
      enabled: enabled !== false,
      fallbackOn429: resolvedFallback429,
    });
  } catch { /* best effort */ }
}

async function saveFailSafeSetting(enabled, fallbackOn429) {
  const nextEnabled = enabled !== false;
  syncFailSafeConfigFile(nextEnabled, fallbackOn429);
  if (!_updateSettings) return;
  try {
    const updates = { mitmAutoFailSafe: nextEnabled };
    if (fallbackOn429 !== undefined) {
      updates.mitmFallbackOn429 = Boolean(fallbackOn429);
    }
    await _updateSettings(updates);
  } catch (e) {
    err(`Failed to save fail-safe setting: ${e.message}`);
  }
}

async function loadFailSafeSetting() {
  if (!_getSettings) {
    syncFailSafeConfigFile(true);
    return true;
  }
  try {
    const s = await _getSettings();
    const enabled = s?.mitmAutoFailSafe !== false;
    const fallbackOn429 = s?.mitmFallbackOn429 !== undefined ? Boolean(s.mitmFallbackOn429) : undefined;
    syncFailSafeConfigFile(enabled, fallbackOn429);
    return enabled;
  } catch {
    return true;
  }
}

function readRuntimeConfigFile() {
  const existing = readJsonSafe(RUNTIME_CONFIG_FILE);
  const mode = existing?.mode === "bypass" || existing?.bypass === true ? "bypass" : "intercept";
  return {
    mode,
    bypass: mode === "bypass",
    routerApiKey: typeof existing?.routerApiKey === "string" ? existing.routerApiKey : "",
    routerBaseUrl: typeof existing?.routerBaseUrl === "string" ? existing.routerBaseUrl : "",
    updatedAt: existing?.updatedAt || null,
  };
}

function syncRuntimeConfigFile(patch = {}) {
  try {
    const existing = readRuntimeConfigFile();
    const merged = { ...existing, ...(patch && typeof patch === "object" ? patch : {}) };
    let nextBypass;
    if (patch?.mode !== undefined && patch?.bypass === undefined) {
      nextBypass = patch.mode === "bypass";
    } else if (patch?.bypass !== undefined && patch?.mode === undefined) {
      nextBypass = Boolean(patch.bypass);
    } else {
      nextBypass = merged.mode === "bypass" || merged.bypass === true;
    }
    const nextConfig = {
      mode: nextBypass ? "bypass" : "intercept",
      bypass: nextBypass,
      routerApiKey: typeof merged.routerApiKey === "string" ? merged.routerApiKey : "",
      routerBaseUrl: typeof merged.routerBaseUrl === "string" ? merged.routerBaseUrl : "",
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(RUNTIME_CONFIG_FILE, nextConfig);
    return nextConfig;
  } catch {
    return readRuntimeConfigFile();
  }
}

async function saveMitmModeSetting(mode) {
  const normalizedMode = mode === "bypass" || mode === "off" ? mode : "intercept";
  const isEnabled = normalizedMode !== "off";
  syncRuntimeConfigFile({
    mode: normalizedMode === "bypass" ? "bypass" : "intercept",
    bypass: normalizedMode === "bypass",
  });
  if (!_updateSettings) return normalizedMode;
  try {
    await _updateSettings({ mitmMode: normalizedMode, mitmEnabled: isEnabled });
  } catch (e) {
    err(`Failed to save MITM mode setting: ${e.message}`);
  }
  return normalizedMode;
}

async function saveDnsToolState(tool, enabled) {
  if (!_updateSettings || !_getSettings) return;
  try {
    const s = await _getSettings();
    const next = { ...(s.dnsToolEnabled || {}), [tool]: enabled };
    await _updateSettings({ dnsToolEnabled: next });
    syncToolStateFile(next);
  } catch (e) {
    err(`Failed to save DNS state: ${e.message}`);
  }
}

async function loadDnsToolState() {
  if (!_getSettings) return {};
  try {
    const s = await _getSettings();
    const state = s.dnsToolEnabled || {};
    syncToolStateFile(state);
    return state;
  } catch {
    return {};
  }
}

async function hasDnsPrivilege() {
  if (IS_WIN) return isAdmin();
  if (isAdmin()) return true;
  if (!isSudoPasswordRequired()) return true;
  const pwd = getCachedPassword() || await loadEncryptedPassword();
  return !!pwd;
}

module.exports = {
  getCachedPassword,
  setCachedPassword,
  deriveKey,
  encryptPassword,
  decryptPassword,
  initDbHooks,
  getSettingsHook,
  updateSettingsHook,
  saveMitmSettings,
  clearEncryptedPassword,
  loadEncryptedPassword,
  saveDnsToolState,
  loadDnsToolState,
  hasDnsPrivilege,
  syncFailSafeConfigFile,
  saveFailSafeSetting,
  loadFailSafeSetting,
  readRuntimeConfigFile,
  syncRuntimeConfigFile,
  saveMitmModeSetting,
  syncToolStateFile,
};
