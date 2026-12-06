import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import { makeKv } from "../helpers/kvStore.js";
import { invalidateServerCache } from "../../serverCache.js";

const aliasKv = makeKv("modelAliases");
const customKv = makeKv("customModels");
const mitmKv = makeKv("mitmAlias");
const mitmCustomModelsKv = makeKv("mitmCustomModels");
const mitmHiddenModelsKv = makeKv("mitmHiddenModels");

const aliasCacheByDb = new WeakMap();

// modelAliases: key=alias, value=modelString
export async function getModelAliases() {
  const db = await getAdapter();
  const epoch = db?._configEpoch;
  if (typeof epoch === "number") {
    const hit = aliasCacheByDb.get(db);
    if (hit && hit.epoch === epoch) return { ...hit.value };
    const rows = db.all(`SELECT key, value FROM kv WHERE scope = 'modelAliases'`);
    const out = {};
    for (const r of rows) out[r.key] = parseJson(r.value);
    aliasCacheByDb.set(db, { epoch, value: out });
    return { ...out };
  }
  return await aliasKv.getAll();
}

export async function setModelAlias(alias, model) {
  await aliasKv.set(alias, model);
  invalidateServerCache("api:models:list");
}

export async function deleteModelAlias(alias) {
  await aliasKv.remove(alias);
  invalidateServerCache("api:models:list");
}

// customModels: key=`${providerAlias}|${id}|${type}`, value=full model object
function customKey(providerAlias, id, type) {
  return `${providerAlias}|${id}|${type}`;
}

export async function getCustomModels() {
  const all = await customKv.getAll();
  return Object.values(all);
}

// Atomic upsert inside transaction to prevent duplicate races.
// Re-adding an existing model updates caps/name/transport without resetting omitted fields.
export async function addCustomModel({ providerAlias, id, type = "llm", name, caps, transport }) {
  const k = customKey(providerAlias, id, type);
  const db = await getAdapter();
  let added = false;
  db.transaction(() => {
    const row = db.get(`SELECT value FROM kv WHERE scope = 'customModels' AND key = ?`, [k]);
    if (row) {
      const prev = parseJson(row.value) || {};
      const next = { ...prev, ...(name ? { name } : {}), ...(caps ? { caps } : {}), ...(transport ? { transport } : {}) };
      db.run(`UPDATE kv SET value = ? WHERE scope = 'customModels' AND key = ?`, [stringifyJson(next), k]);
      return;
    }
    const value = stringifyJson({ providerAlias, id, type, name: name || id, ...(caps ? { caps } : {}), ...(transport ? { transport } : {}) });
    db.run(`INSERT INTO kv(scope, key, value) VALUES('customModels', ?, ?)`, [k, value]);
    added = true;
  });
  invalidateServerCache("api:models:list");
  return added;
}

export async function deleteCustomModel({ providerAlias, id, type = "llm" }) {
  await customKv.remove(customKey(providerAlias, id, type));
  invalidateServerCache("api:models:list");
}

// mitmAlias: key=toolName, value=mappings object
export async function getMitmAlias(toolName) {
  if (toolName) {
    const v = await mitmKv.get(toolName);
    return v || {};
  }
  return await mitmKv.getAll();
}

export async function setMitmAliasAll(toolName, mappings) {
  await mitmKv.set(toolName, mappings || {});
}

// mitmCustomModels: key=toolName, value=array of injected catalog model definitions
export async function getMitmCustomModels(toolName) {
  if (toolName) {
    const v = await mitmCustomModelsKv.get(toolName);
    return Array.isArray(v) ? v : [];
  }
  return await mitmCustomModelsKv.getAll();
}

export async function setMitmCustomModels(toolName, models) {
  await mitmCustomModelsKv.set(toolName, Array.isArray(models) ? models : []);
}

export async function getMitmHiddenModels(toolName) {
  if (toolName) {
    const v = await mitmHiddenModelsKv.get(toolName);
    return Array.isArray(v) ? v : [];
  }
  return await mitmHiddenModelsKv.getAll();
}

export async function setMitmHiddenModels(toolName, hiddenIds) {
  const cleaned = Array.isArray(hiddenIds)
    ? [...new Set(hiddenIds.map((x) => String(x || "").trim()).filter(Boolean))]
    : [];
  await mitmHiddenModelsKv.set(toolName, cleaned);
}
