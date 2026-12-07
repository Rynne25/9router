// CJS reader for MITM standalone process. Reads mitmAlias from JSON cache
// at $DATA_DIR/mitm/aliases.json (synced by app from SQLite on startup + writes).
// JSON-only: no SQLite native binding required in MITM bundle.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { performance } = require("perf_hooks");
const { DATA_DIR } = require("./paths");
const { DEFAULT_ANTIGRAVITY_9ROUTER_MODELS } = require("./antigravityCatalog");

const CACHE_FILE = path.join(DATA_DIR, "mitm", "aliases.json");
const CUSTOM_MODELS_FILE = path.join(DATA_DIR, "mitm", "custom-models.json");
const HIDDEN_MODELS_FILE = path.join(DATA_DIR, "mitm", "hidden-models.json");
const TOOL_STATE_FILE = path.join(DATA_DIR, "mitm", "tool-state.json");
const FAILSAFE_CONFIG_FILE = path.join(DATA_DIR, "mitm", "failsafe-config.json");
const RUNTIME_CONFIG_FILE = path.join(DATA_DIR, "mitm", "runtime-config.json");
const BRIDGE_EVENTS_FILE = path.join(DATA_DIR, "mitm", "bridge-events.json");
const MAX_BRIDGE_EVENTS = 50;

// Shield `:443` MITM hot path from per-request synchronous NTFS statSync storms in production,
// while preserving 0ms synchronous reload in unit tests (where VITEST / NODE_ENV=test is active).
const DEFAULT_STAT_TTL_MS = (process.env.VITEST || process.env.NODE_ENV === "test") ? 0 : 250;
const STAT_TTL_MS = process.env.MITM_STAT_TTL_MS !== undefined
  ? Math.max(0, Number(process.env.MITM_STAT_TTL_MS) || 0)
  : DEFAULT_STAT_TTL_MS;

function createStatCachedJsonReader(filePath, defaultValue, buildDerived = null) {
  let hasValue = false;
  let cachedValue = defaultValue;
  let cachedDerived = buildDerived ? buildDerived(defaultValue) : null;
  let cachedStatKey = "";
  let lastCheckedAt = -Infinity;

  return {
    read() {
      const now = STAT_TTL_MS > 0 ? performance.now() : 0;
      if (STAT_TTL_MS > 0 && hasValue && (now - lastCheckedAt) < STAT_TTL_MS) {
        return cachedValue;
      }
      lastCheckedAt = now;
      try {
        const stat = fs.statSync(filePath);
        const statKey = `${stat.mtimeMs}:${stat.size}:${stat.ctimeMs}`;
        if (hasValue && statKey === cachedStatKey) {
          return cachedValue;
        }
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        cachedValue = parsed && typeof parsed === "object" ? parsed : defaultValue;
        cachedDerived = buildDerived ? buildDerived(cachedValue) : null;
        cachedStatKey = statKey;
        hasValue = true;
        return cachedValue;
      } catch {
        cachedValue = defaultValue;
        cachedDerived = buildDerived ? buildDerived(defaultValue) : null;
        cachedStatKey = "";
        hasValue = true;
        return defaultValue;
      }
    },
    readDerived() {
      this.read();
      return cachedDerived;
    },
    invalidate() {
      hasValue = false;
      cachedStatKey = "";
      lastCheckedAt = -Infinity;
    },
  };
}

const THINKING_VARIANT_EXPANSIONS = [
  { suffix: "low", routerEffort: "low" },
  { suffix: "medium", routerEffort: "medium" },
  { suffix: "high", routerEffort: "high" },
  { suffix: "xhigh", routerEffort: "extra" },
];

function resolveEffectiveCustomModelsMap(allCustomModels) {
  const base =
    allCustomModels && typeof allCustomModels === "object" && !Array.isArray(allCustomModels)
      ? { ...allCustomModels }
      : {};
  if (!Array.isArray(base.antigravity) || base.antigravity.length === 0) {
    base.antigravity = DEFAULT_ANTIGRAVITY_9ROUTER_MODELS;
  }
  return base;
}

function buildCustomModelLookupMap(allCustomModels) {
  const byTool = new Map();
  const effectiveMap = resolveEffectiveCustomModelsMap(allCustomModels);
  for (const [toolName, list] of Object.entries(effectiveMap)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const toolMap = new Map();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || item.enabled === false) continue;
      const id = typeof item.id === "string" ? item.id.trim().toLowerCase() : "";
      const target = typeof item.targetModel === "string" ? item.targetModel.trim() : "";
      if (id && target) {
        const baseTarget = target.replace(/\([^()]+\)\s*$/, "").trim() || target;
        if (!toolMap.has(id)) {
          toolMap.set(id, target);
        }
        for (const v of THINKING_VARIANT_EXPANSIONS) {
          const variantKey = `${id}-${v.suffix}`;
          if (!toolMap.has(variantKey)) {
            toolMap.set(variantKey, `${baseTarget}(${v.routerEffort})`);
          }
        }
      }
    }
    if (toolMap.size > 0) byTool.set(toolName, toolMap);
  }
  return byTool;
}

const RUNTIME_FALLBACK = Object.freeze({
  mode: "intercept",
  bypass: false,
  routerApiKey: null,
  routerBaseUrl: null,
});
const FAILSAFE_FALLBACK = Object.freeze({ enabled: true });

const aliasReader = createStatCachedJsonReader(CACHE_FILE, null);
const customModelsReader = createStatCachedJsonReader(CUSTOM_MODELS_FILE, null, buildCustomModelLookupMap);
const hiddenModelsReader = createStatCachedJsonReader(HIDDEN_MODELS_FILE, null);
const toolStateReader = createStatCachedJsonReader(TOOL_STATE_FILE, {});
const failSafeReader = createStatCachedJsonReader(FAILSAFE_CONFIG_FILE, FAILSAFE_FALLBACK);
const runtimeConfigReader = createStatCachedJsonReader(RUNTIME_CONFIG_FILE, RUNTIME_FALLBACK);

function invalidateMitmReaderCache() {
  aliasReader.invalidate();
  customModelsReader.invalidate();
  hiddenModelsReader.invalidate();
  toolStateReader.invalidate();
  failSafeReader.invalidate();
  runtimeConfigReader.invalidate();
}

function getMitmAlias(toolName) {
  const all = aliasReader.read();
  return all?.[toolName] || null;
}

function getMitmCustomModels(toolName) {
  const all = resolveEffectiveCustomModelsMap(customModelsReader.read());
  const list = all?.[toolName];
  return Array.isArray(list) ? list : [];
}

function getCustomModelTarget(toolName, model) {
  if (!model || typeof model !== "string") return null;
  const byTool = customModelsReader.readDerived();
  const toolMap = byTool?.get(toolName);
  if (!toolMap) return null;
  return toolMap.get(model.trim().toLowerCase()) || null;
}

function isToolRoutingEnabled(toolName) {
  const state = toolStateReader.read();
  if (state && typeof state[toolName] === "boolean") {
    return state[toolName];
  }
  return true;
}

function readFailSafeConfig() {
  return failSafeReader.read() || FAILSAFE_FALLBACK;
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
  return runtimeConfigReader.read() || RUNTIME_FALLBACK;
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

function getMitmHiddenModels(toolName) {
  const all = hiddenModelsReader.read();
  const list = all?.[toolName];
  return Array.isArray(list) ? list : [];
}

module.exports = {
  getMitmAlias,
  getMitmCustomModels,
  getMitmHiddenModels,
  getCustomModelTarget,
  invalidateMitmReaderCache,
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
