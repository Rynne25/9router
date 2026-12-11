import { DEFAULT_CLAUDE_CACHE_TTL } from "open-sse/config/runtimeConfig.js";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";
const DEFAULT_HEADROOM_URL = process.env.HEADROOM_URL || "http://localhost:8787";

const DEFAULT_SETTINGS = {
  cloudEnabled: false,
  tunnelEnabled: false,
  tunnelUrl: "",
  tunnelProvider: "cloudflare",
  tailscaleEnabled: false,
  tailscaleUrl: "",
  stickyRoundRobinLimit: 3,
  providerStrategies: {},
  quotaVisibility: {},
  comboStrategy: "fallback",
  comboStickyRoundRobinLimit: 1,
  comboStrategies: {},
  capacityAdapter: {
    vision: { enabled: true, roundRobin: false, models: [] },
    pdf: { enabled: false, roundRobin: false, models: [] },
    audioInput: { enabled: true, roundRobin: false, models: [] },
    videoInput: { enabled: false, roundRobin: false, models: [] },
  },
  requireLogin: true,
  requireApiKey: true,
  tunnelDashboardAccess: true,
  authMode: "password",
  ssoType: "oidc",
  oidcIssuerUrl: "",
  oidcClientId: "",
  oidcClientSecret: "",
  oidcScopes: "openid profile email",
  oidcLoginLabel: "Sign in with OIDC",
  samlEntryPoint: "",
  samlIssuer: "urn:9router:sp",
  samlCert: "",
  samlLoginLabel: "Sign in with SAML SSO",
  samlAttributeEmail: "email",
  samlAttributeName: "name",
  enableObservability: false,
  observabilityMaxRecords: 1000,
  observabilityBatchSize: 20,
  observabilityFlushIntervalMs: 5000,
  observabilityMaxJsonSize: 5,
  outboundProxyEnabled: false,
  outboundProxyUrl: "",
  outboundNoProxy: "",
  mitmRouterBaseUrl: DEFAULT_MITM_ROUTER_BASE,
  mitmAutoFailSafe: true,
  dnsToolEnabled: {},
  rtkEnabled: true,
  jsonPruneEnabled: true,
  toolSchemaCompactEnabled: true,
  compactEnabled: true,
  toonEnabled: true,
  toolDedupEnabled: true,
  toolDedupMode: "cache-safe",
  tokenSaverPreset: "balanced",
  headroomEnabled: false,
  headroomSmartGate: true,
  shortCallSkipEnabled: true,
  shortCallMinChars: 1500,
  headroomUrl: DEFAULT_HEADROOM_URL,
  headroomCompressUserMessages: false,
  headroomTimeoutMs: 3000,
  cavemanEnabled: false,
  cavemanLevel: "full",
  ponytailEnabled: false,
  ponytailLevel: "full",
  // User-authored system prompt, injected independently of the built-in savers.
  customPromptEnabled: false,
  customPrompt: "",
  pxpipeEnabled: false,
  pxpipeAutoInstall: true,
  pxpipeMinChars: 25000,
  pxpipeTimeoutMs: 15000,
  // Anthropic prompt-cache TTL for conversation breakpoints: "5m" or "1h". Defaults to 1h to maximize prompt-cache hit rate.
  claudeCacheTtl: "1h",
  // Per-provider user header overrides applied at dispatch: { [providerId]: { headers: {..} } }
  providerOverrides: {},
  // Remote Account Sync Settings
  syncRole: "receiver", // "receiver" (chỉ nhận, cấm gửi) | "sender" (máy nguồn gửi đi)
  syncToken: "",
  syncEnabled: true,
  syncAutoDiscoveryEnabled: true,
  syncAllowLanDiscovery: true,
  syncRemotePeerUrl: "",
  syncRemoteToken: "",
  syncAutoIntervalMinutes: 5,
  syncOnPageLoad: true,
  syncFilterProviders: [],
  syncLastRunAt: null,
  syncLastStatus: null,
  syncDiscoveredPeer: null,
  // AI System Watchdog (Hybrid 4-layer health monitor via AIStudio2API gemini-3.8-flash)
  watchdogConfig: {
    enabled: true,
    checkIntervalSec: 90,
    periodicSummaryMin: 0,
    cooldownMin: 15,
    model: "gemini-3.8-flash",
    thinkingLevel: "low",
    fallbackModel: "",
    sources: {
      consoleLogs: true,
      requestErrors: true,
      providers: true,
      sidecars: true,
    },
  },
};

// Keyed by db adapter instance so test suites opening fresh SQLite files never read stale state.
const settingsCacheByDb = new WeakMap();

export function invalidateSettingsCache(db = null) {
  if (db) {
    settingsCacheByDb.delete(db);
  }
}

async function readRaw(dbArg = null) {
  const db = dbArg || (await getAdapter());
  const row = db.get(`SELECT data FROM settings WHERE id = 1`);
  return row ? parseJson(row.data, {}) : {};
}

// Merge raw settings with defaults; backward-compat for missing keys
export function mergeWithDefaults(raw) {
  const merged = structuredClone({ ...DEFAULT_SETTINGS, ...(raw || {}) });
  for (const [key, defVal] of Object.entries(DEFAULT_SETTINGS)) {
    if (merged[key] === undefined) {
      if (
        key === "outboundProxyEnabled" &&
        typeof merged.outboundProxyUrl === "string" &&
        merged.outboundProxyUrl.trim()
      ) {
        merged[key] = true;
      } else {
        merged[key] = defVal;
      }
    }
  }
  if (merged.capacityAdapter && typeof merged.capacityAdapter === "object") {
    for (const capKey of Object.keys(merged.capacityAdapter)) {
      const entry = merged.capacityAdapter[capKey];
      if (Array.isArray(entry?.models)) {
        entry.models = entry.models.map((m) =>
          m === "oc/mimo-v2.5-free" ? "oc/mimo-v2.6-flash-free" : m
        );
      }
    }
  }
  if (merged.watchdogConfig && typeof merged.watchdogConfig === "object") {
    merged.watchdogConfig = {
      ...DEFAULT_SETTINGS.watchdogConfig,
      ...merged.watchdogConfig,
      sources: {
        ...DEFAULT_SETTINGS.watchdogConfig.sources,
        ...(merged.watchdogConfig.sources || {}),
      },
    };
  }
  return merged;
}

export async function getSettings() {
  const db = await getAdapter();
  const cached = settingsCacheByDb.get(db);
  if (cached && cached.epoch === db._configEpoch) {
    return structuredClone(cached.value);
  }
  const raw = await readRaw(db);
  const merged = mergeWithDefaults(raw);
  settingsCacheByDb.set(db, { epoch: db._configEpoch || 0, value: structuredClone(merged) });
  return merged;
}

// Atomic read-merge-write inside transaction (prevents losing concurrent updates)
export async function updateSettings(updates) {
  const db = await getAdapter();
  let next;
  db.transaction(function () {
    const row = db.get(`SELECT data FROM settings WHERE id = 1`);
    const current = row ? parseJson(row.data, {}) : {};
    next = { ...current, ...updates };
    db.run(
      `INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      [stringifyJson(next)],
    );
  });
  const merged = mergeWithDefaults(next);
  settingsCacheByDb.set(db, { epoch: db._configEpoch || 0, value: structuredClone(merged) });
  return merged;
}

export async function isCloudEnabled() {
  const settings = await getSettings();
  return settings.cloudEnabled === true;
}

export async function getCloudUrl() {
  const settings = await getSettings();
  return (
    settings.cloudUrl ||
    process.env.CLOUD_URL ||
    process.env.NEXT_PUBLIC_CLOUD_URL ||
    ""
  );
}

export async function exportSettings() {
  return await readRaw();
}
