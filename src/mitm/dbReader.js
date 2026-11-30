// CJS reader for MITM standalone process. Reads mitmAlias from JSON cache
// at $DATA_DIR/mitm/aliases.json (synced by app from SQLite on startup + writes).
// JSON-only: no SQLite native binding required in MITM bundle.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DATA_DIR } = require("./paths");

const CACHE_FILE = path.join(DATA_DIR, "mitm", "aliases.json");
const TOOL_STATE_FILE = path.join(DATA_DIR, "mitm", "tool-state.json");
const FAILSAFE_CONFIG_FILE = path.join(DATA_DIR, "mitm", "failsafe-config.json");
const RUNTIME_CONFIG_FILE = path.join(DATA_DIR, "mitm", "runtime-config.json");
const BRIDGE_EVENTS_FILE = path.join(DATA_DIR, "mitm", "bridge-events.json");
const MAX_BRIDGE_EVENTS = 50;

let cachedData = null;
let cachedMtimeMs = 0;

let cachedToolState = null;
let cachedToolStateMtimeMs = 0;

let cachedFailSafeConfig = null;
let cachedFailSafeStatKey = "";

let cachedRuntimeConfig = null;
let cachedRuntimeStatKey = "";

function readCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) {
      cachedData = null;
      cachedMtimeMs = 0;
      return null;
    }
    const { mtimeMs } = fs.statSync(CACHE_FILE);
    if (cachedData !== null && mtimeMs === cachedMtimeMs) {
      return cachedData;
    }
    cachedData = JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8"));
    cachedMtimeMs = mtimeMs;
    return cachedData;
  } catch {
    return null;
  }
}

function readToolState() {
  try {
    if (!fs.existsSync(TOOL_STATE_FILE)) {
      cachedToolState = null;
      cachedToolStateMtimeMs = 0;
      return {};
    }
    const { mtimeMs } = fs.statSync(TOOL_STATE_FILE);
    if (cachedToolState !== null && mtimeMs === cachedToolStateMtimeMs) {
      return cachedToolState;
    }
    cachedToolState = JSON.parse(fs.readFileSync(TOOL_STATE_FILE, "utf-8"));
    cachedToolStateMtimeMs = mtimeMs;
    return cachedToolState || {};
  } catch {
    return {};
  }
}

function getMitmAlias(toolName) {
  const all = readCache();
  return all?.[toolName] || null;
}

function isToolRoutingEnabled(toolName) {
  const state = readToolState();
  if (state && typeof state[toolName] === "boolean") {
    return state[toolName];
  }
  return true;
}

function readFailSafeConfig() {
  try {
    if (!fs.existsSync(FAILSAFE_CONFIG_FILE)) {
      cachedFailSafeConfig = null;
      cachedFailSafeStatKey = "";
      return { enabled: true };
    }
    const stat = fs.statSync(FAILSAFE_CONFIG_FILE);
    const statKey = `${stat.mtimeMs}:${stat.size}:${stat.ctimeMs}`;
    if (cachedFailSafeConfig !== null && statKey === cachedFailSafeStatKey) {
      return cachedFailSafeConfig;
    }
    cachedFailSafeConfig = JSON.parse(fs.readFileSync(FAILSAFE_CONFIG_FILE, "utf-8"));
    cachedFailSafeStatKey = statKey;
    return cachedFailSafeConfig || { enabled: true };
  } catch {
    return { enabled: true };
  }
}

function isAutoFailSafeEnabled() {
  const cfg = readFailSafeConfig();
  return cfg?.enabled !== false;
}

function isFallbackOn429Enabled() {
  const cfg = readFailSafeConfig();
  return cfg?.fallbackOn429 === true;
}

function readRuntimeConfig() {
  const fallback = { mode: "intercept", bypass: false, routerApiKey: null, routerBaseUrl: null };
  try {
    if (!fs.existsSync(RUNTIME_CONFIG_FILE)) {
      cachedRuntimeConfig = null;
      cachedRuntimeStatKey = "";
      return fallback;
    }
    const stat = fs.statSync(RUNTIME_CONFIG_FILE);
    const statKey = `${stat.mtimeMs}:${stat.size}:${stat.ctimeMs}`;
    if (cachedRuntimeConfig !== null && statKey === cachedRuntimeStatKey) {
      return cachedRuntimeConfig;
    }
    const parsed = JSON.parse(fs.readFileSync(RUNTIME_CONFIG_FILE, "utf-8"));
    cachedRuntimeConfig = parsed && typeof parsed === "object" ? parsed : fallback;
    cachedRuntimeStatKey = statKey;
    return cachedRuntimeConfig;
  } catch {
    return fallback;
  }
}

function isGlobalBypassEnabled() {
  const cfg = readRuntimeConfig();
  return cfg?.mode === "bypass" || cfg?.bypass === true;
}

function getDynamicRouterApiKey() {
  const cfg = readRuntimeConfig();
  if (typeof cfg?.routerApiKey === "string" && cfg.routerApiKey.trim()) {
    return cfg.routerApiKey.trim();
  }
  return null;
}

function getDynamicRouterBaseUrl() {
  const cfg = readRuntimeConfig();
  if (typeof cfg?.routerBaseUrl === "string" && cfg.routerBaseUrl.trim()) {
    return cfg.routerBaseUrl.trim().replace(/\/+$/, "");
  }
  return null;
}

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmpFile, filePath);
  } catch (e) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch { /* ignore */ }
    throw e;
  }
}

function readBridgeEvents(limit = 30) {
  try {
    if (!fs.existsSync(BRIDGE_EVENTS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(BRIDGE_EVENTS_FILE, "utf-8"));
    if (!Array.isArray(parsed)) return [];
    const normalizedLimit = Number.isInteger(limit) && limit >= 0 ? limit : 30;
    return normalizedLimit === 0 ? [] : parsed.slice(0, normalizedLimit);
  } catch {
    return [];
  }
}

function appendBridgeEvent(evt) {
  try {
    const existing = readBridgeEvents(MAX_BRIDGE_EVENTS);
    const entry = {
      id: evt?.id || (typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
      ts: evt?.ts || new Date().toISOString(),
      type: evt?.type || "info",
      tool: evt?.tool || null,
      status: evt?.status ?? null,
      model: evt?.model || null,
      mappedModel: evt?.mappedModel || null,
      reason: evt?.reason || null,
    };
    const next = [entry, ...existing].slice(0, MAX_BRIDGE_EVENTS);
    atomicWriteJson(BRIDGE_EVENTS_FILE, next);
    return entry;
  } catch {
    return null;
  }
}

function clearBridgeEvents() {
  try {
    atomicWriteJson(BRIDGE_EVENTS_FILE, []);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  getMitmAlias,
  isToolRoutingEnabled,
  isAutoFailSafeEnabled,
  readFailSafeConfig,
  isFallbackOn429Enabled,
  readRuntimeConfig,
  isGlobalBypassEnabled,
  getDynamicRouterApiKey,
  getDynamicRouterBaseUrl,
  readBridgeEvents,
  appendBridgeEvent,
  clearBridgeEvents,
};
