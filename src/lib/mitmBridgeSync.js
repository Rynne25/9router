import { PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";
import { resolveProviderAlias } from "open-sse/services/model.js";

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";

const ALIAS_TO_PROVIDER_ID = Object.fromEntries(
  Object.entries(PROVIDER_ID_TO_ALIAS).map(([id, alias]) => [alias, id])
);

function normalizeRouterBaseUrl(rawUrl) {
  if (rawUrl == null || String(rawUrl).trim() === "") {
    return DEFAULT_MITM_ROUTER_BASE;
  }
  const trimmed = String(rawUrl).trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return trimmed;
    }
  } catch {
    /* fallback to default */
  }
  return DEFAULT_MITM_ROUTER_BASE;
}

function isComboMatch(targetValue, comboName) {
  if (typeof targetValue !== "string" || !comboName) return false;
  const trimmed = targetValue.trim();
  return trimmed === comboName || trimmed === `combo/${comboName}`;
}

/**
 * Reconcile all MITM tool aliases when a combo is renamed.
 * Updates SQLite mitmAlias, JSON read-replica, and logs a bridge event.
 */
export async function reconcileMitmOnComboRename(oldName, newName) {
  if (!oldName || !newName || oldName === newName) {
    return { updatedTools: [], updatedSlots: 0 };
  }

  const [{ getMitmAlias, setMitmAliasAll }, { writeAliasForTool }, dbReader] = await Promise.all([
    import("@/models"),
    import("@/lib/mitmAliasCache"),
    import("@/mitm/dbReader"),
  ]);

  const allToolMappings = (await getMitmAlias()) || {};
  const updatedTools = [];
  let updatedSlots = 0;

  for (const [tool, mappings] of Object.entries(allToolMappings)) {
    if (!mappings || typeof mappings !== "object") continue;

    let toolChanged = false;
    const updated = { ...mappings };

    for (const [slot, target] of Object.entries(mappings)) {
      if (isComboMatch(target, oldName)) {
        updated[slot] = newName;
        updatedSlots += 1;
        toolChanged = true;
      }
    }

    if (toolChanged) {
      await setMitmAliasAll(tool, updated);
      writeAliasForTool(tool, updated);
      updatedTools.push(tool);
    }
  }

  if (updatedSlots > 0) {
    dbReader.appendBridgeEvent?.({
      type: "combo-renamed",
      tool: "all",
      status: "synced",
      model: oldName,
      mappedModel: newName,
      reason: "Combo renamed -> MITM aliases auto-synced",
    });
  }

  return { updatedTools, updatedSlots };
}

/**
 * Reconcile all MITM tool aliases when a combo is deleted.
 * Removes stale slots so Antigravity/tools fall back cleanly to native Passthrough instead of 404.
 */
export async function reconcileMitmOnComboDelete(deletedName) {
  if (!deletedName) {
    return { updatedTools: [], clearedSlots: 0 };
  }

  const [{ getMitmAlias, setMitmAliasAll }, { writeAliasForTool }, dbReader] = await Promise.all([
    import("@/models"),
    import("@/lib/mitmAliasCache"),
    import("@/mitm/dbReader"),
  ]);

  const allToolMappings = (await getMitmAlias()) || {};
  const updatedTools = [];
  let clearedSlots = 0;

  for (const [tool, mappings] of Object.entries(allToolMappings)) {
    if (!mappings || typeof mappings !== "object") continue;

    let toolChanged = false;
    const updated = { ...mappings };

    for (const [slot, target] of Object.entries(mappings)) {
      if (isComboMatch(target, deletedName)) {
        delete updated[slot];
        clearedSlots += 1;
        toolChanged = true;
      }
    }

    if (toolChanged) {
      await setMitmAliasAll(tool, updated);
      writeAliasForTool(tool, updated);
      updatedTools.push(tool);
    }
  }

  if (clearedSlots > 0) {
    dbReader.appendBridgeEvent?.({
      type: "combo-deleted",
      tool: "all",
      status: "cleared",
      model: deletedName,
      reason: "Combo deleted -> MITM aliases cleared to native Passthrough",
    });
  }

  return { updatedTools, clearedSlots };
}

/**
 * Push active router API key, router base URL, and Fail-Safe settings to MITM runtime JSON files
 * so running :443 picks up key/settings mutations with 0ms reload.
 */
export async function syncMitmRuntimeAuth() {
  const [{ getSettings, getApiKeys }, credentialStore] = await Promise.all([
    import("@/lib/localDb"),
    import("@/mitm/credentialStore"),
  ]);

  const [settings, keys] = await Promise.all([
    getSettings().catch(() => ({})),
    getApiKeys().catch(() => []),
  ]);

  const activeKey = Array.isArray(keys)
    ? keys.find((k) => k && k.isActive !== false)?.key
    : null;
  const routerApiKey = (activeKey && String(activeKey).trim()) || "sk_9router";
  const routerBaseUrl = normalizeRouterBaseUrl(settings?.mitmRouterBaseUrl);
  const autoFailSafe = settings?.mitmAutoFailSafe !== false;
  const fallbackOn429 = Boolean(settings?.mitmFallbackOn429);

  credentialStore.syncRuntimeConfigFile?.({ routerApiKey, routerBaseUrl });
  credentialStore.syncFailSafeConfigFile?.(autoFailSafe, fallbackOn429);

  return { routerApiKey, routerBaseUrl, autoFailSafe, fallbackOn429 };
}

/**
 * Inspect Antigravity MITM alias mappings against active combos, model aliases, and provider connections.
 */
export async function inspectMitmMappingsHealth() {
  const [{ getMitmAlias, getModelAliases }, { getCombos, getProviderConnections }] = await Promise.all([
    import("@/models"),
    import("@/lib/localDb"),
  ]);

  const [mappings, combos, connections, modelAliases] = await Promise.all([
    getMitmAlias("antigravity").catch(() => ({})),
    getCombos().catch(() => []),
    getProviderConnections().catch(() => []),
    getModelAliases().catch(() => ({})),
  ]);

  const safeMappings = mappings && typeof mappings === "object" ? mappings : {};
  const comboByName = new Map(
    (Array.isArray(combos) ? combos : []).filter((c) => c?.name).map((c) => [c.name, c])
  );
  const connList = Array.isArray(connections) ? connections.filter(Boolean) : [];
  const activeProviders = new Set(
    connList.filter((c) => c.isActive !== false).map((c) => c.provider)
  );
  const knownConnectionProviders = new Set(connList.map((c) => c.provider));
  const aliasKeys = modelAliases && typeof modelAliases === "object" ? modelAliases : {};

  let totalMapped = 0;
  let healthyCount = 0;
  const staleTargets = [];

  for (const [slot, rawTarget] of Object.entries(safeMappings)) {
    const target = typeof rawTarget === "string" ? rawTarget.trim() : "";
    if (!target) continue;

    totalMapped += 1;

    if (target.startsWith("combo/")) {
      const comboName = target.slice("combo/".length);
      const combo = comboByName.get(comboName);
      if (!combo) {
        staleTargets.push({ slot, target, reason: "Combo no longer exists" });
      } else if (!Array.isArray(combo.models) || combo.models.length === 0) {
        staleTargets.push({ slot, target, reason: "Combo has no models" });
      } else {
        healthyCount += 1;
      }
      continue;
    }

    if (!target.includes("/")) {
      if (Object.prototype.hasOwnProperty.call(aliasKeys, target)) {
        healthyCount += 1;
        continue;
      }
      const combo = comboByName.get(target);
      if (!combo) {
        staleTargets.push({ slot, target, reason: "Combo no longer exists" });
      } else if (!Array.isArray(combo.models) || combo.models.length === 0) {
        staleTargets.push({ slot, target, reason: "Combo has no models" });
      } else {
        healthyCount += 1;
      }
      continue;
    }

    const slashIndex = target.indexOf("/");
    const prefix = target.slice(0, slashIndex);
    const resolvedProvider =
      resolveProviderAlias(prefix) ||
      ALIAS_TO_PROVIDER_ID[prefix] ||
      (Object.prototype.hasOwnProperty.call(PROVIDER_ID_TO_ALIAS, prefix) ? prefix : null);

    if (resolvedProvider) {
      const providerConns = connList.filter((c) => c.provider === resolvedProvider);
      if (providerConns.length === 0) {
        staleTargets.push({
          slot,
          target,
          reason: `No connected account for provider "${resolvedProvider}"`,
        });
      } else if (providerConns.every((c) => c.isActive === false)) {
        staleTargets.push({
          slot,
          target,
          reason: `Provider "${resolvedProvider}" connections are disabled`,
        });
      } else {
        healthyCount += 1;
      }
      continue;
    }

    if (knownConnectionProviders.has(prefix)) {
      if (!activeProviders.has(prefix)) {
        staleTargets.push({
          slot,
          target,
          reason: `Provider "${prefix}" connections are disabled`,
        });
      } else {
        healthyCount += 1;
      }
    } else {
      staleTargets.push({
        slot,
        target,
        reason: `Unknown or deleted provider alias "${prefix}"`,
      });
    }
  }

  return { totalMapped, healthyCount, staleTargets };
}
