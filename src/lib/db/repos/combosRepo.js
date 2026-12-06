import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import { invalidateServerCache } from "../../serverCache.js";

function rowToCombo(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    models: parseJson(row.models, []),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const combosCacheByDb = new WeakMap();

function getCachedCombosState(db) {
  const epoch = db?._configEpoch;
  if (typeof epoch !== "number") return null;
  const hit = combosCacheByDb.get(db);
  if (hit && hit.epoch === epoch) return hit;

  const list = db.all(`SELECT * FROM combos ORDER BY createdAt ASC`).map(rowToCombo);
  const byName = new Map();
  const byId = new Map();
  for (const c of list) {
    if (c.name && !byName.has(c.name)) byName.set(c.name, c);
    if (c.id) byId.set(c.id, c);
  }
  const state = { epoch, list, byName, byId };
  combosCacheByDb.set(db, state);
  return state;
}

export async function getCombos() {
  const db = await getAdapter();
  const state = getCachedCombosState(db);
  if (state) return state.list.map((c) => ({ ...c, models: [...c.models] }));
  const rows = db.all(`SELECT * FROM combos ORDER BY createdAt ASC`);
  return rows.map(rowToCombo);
}

export async function getComboById(id) {
  const db = await getAdapter();
  const state = getCachedCombosState(db);
  if (state) {
    const c = state.byId.get(id);
    return c ? { ...c, models: [...c.models] } : null;
  }
  const row = db.get(`SELECT * FROM combos WHERE id = ?`, [id]);
  return rowToCombo(row);
}

export async function getComboByName(name) {
  const db = await getAdapter();
  const state = getCachedCombosState(db);
  if (state) {
    const c = state.byName.get(name);
    return c ? { ...c, models: [...c.models] } : null;
  }
  const row = db.get(`SELECT * FROM combos WHERE name = ?`, [name]);
  return rowToCombo(row);
}

export async function createCombo(data) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const combo = {
    id: uuidv4(),
    name: data.name,
    kind: data.kind || null,
    models: data.models || [],
    createdAt: now,
    updatedAt: now,
  };
  db.run(
    `INSERT INTO combos(id, name, kind, models, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
    [combo.id, combo.name, combo.kind, stringifyJson(combo.models), combo.createdAt, combo.updatedAt]
  );
  invalidateServerCache("api:combos:list");
  return combo;
}

export async function updateCombo(id, data) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM combos WHERE id = ?`, [id]);
    if (!row) return;
    const merged = { ...rowToCombo(row), ...data, updatedAt: new Date().toISOString() };
    db.run(
      `UPDATE combos SET name = ?, kind = ?, models = ?, updatedAt = ? WHERE id = ?`,
      [merged.name, merged.kind, stringifyJson(merged.models || []), merged.updatedAt, id]
    );
    result = merged;
  });
  if (result) invalidateServerCache("api:combos:list");
  return result;
}

export async function deleteCombo(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM combos WHERE id = ?`, [id]);
  const deleted = (res?.changes ?? 0) > 0;
  if (deleted) invalidateServerCache("api:combos:list");
  return deleted;
}
