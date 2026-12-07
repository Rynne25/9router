// JSON cache for mitmAlias / mitmCustomModels / mitmHiddenModels — read by standalone MITM server.
// Source of truth = SQLite kv tables. JSON is a read-replica synced on app start and after every UI write.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { DATA_DIR } from "@/lib/dataDir.js";

const require = createRequire(import.meta.url);
const { DEFAULT_ANTIGRAVITY_9ROUTER_MODELS } = require("@/mitm/antigravityCatalog");

const CACHE_FILE = path.join(DATA_DIR, "mitm", "aliases.json");
const CUSTOM_MODELS_FILE = path.join(DATA_DIR, "mitm", "custom-models.json");
const HIDDEN_MODELS_FILE = path.join(DATA_DIR, "mitm", "hidden-models.json");

function writeAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

// Sync entire mitmAlias + mitmCustomModels + mitmHiddenModels maps from DB → JSON files
export async function syncToJson() {
  try {
    const {
      getMitmAlias,
      getMitmCustomModels,
      setMitmCustomModels,
      getMitmHiddenModels,
    } = await import("@/lib/db/repos/aliasRepo.js");
    const [allAliases, allCustomModels, allHiddenModels] = await Promise.all([
      getMitmAlias(),
      getMitmCustomModels(),
      getMitmHiddenModels(),
    ]);
    const customMap =
      allCustomModels && typeof allCustomModels === "object" ? { ...allCustomModels } : {};
    const existingAg = Array.isArray(customMap.antigravity) ? [...customMap.antigravity] : [];
    const existingIds = new Set(
      existingAg.map((m) => String(m?.id || "").trim().toLowerCase()).filter(Boolean)
    );
    let agUpdated = false;
    for (const preset of DEFAULT_ANTIGRAVITY_9ROUTER_MODELS) {
      const presetId = String(preset.id || "").trim().toLowerCase();
      if (presetId && !existingIds.has(presetId)) {
        existingAg.push({ ...preset });
        existingIds.add(presetId);
        agUpdated = true;
      }
    }
    customMap.antigravity = existingAg;
    if (agUpdated && typeof setMitmCustomModels === "function") {
      await setMitmCustomModels("antigravity", existingAg).catch(() => {});
    }
    writeAtomic(CACHE_FILE, allAliases || {});
    writeAtomic(CUSTOM_MODELS_FILE, customMap);
    writeAtomic(HIDDEN_MODELS_FILE, allHiddenModels || {});
  } catch (e) {
    console.log("[mitmAliasCache] sync failed:", e.message);
  }
}

export function writeAliasForTool(tool, mappings) {
  try {
    let current = {};
    if (fs.existsSync(CACHE_FILE)) {
      try { current = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")); } catch { /* corrupted → reset */ }
    }
    current[tool] = mappings || {};
    writeAtomic(CACHE_FILE, current);
  } catch (e) {
    console.log("[mitmAliasCache] write failed:", e.message);
  }
}

export function writeCustomModelsForTool(tool, models) {
  try {
    let current = {};
    if (fs.existsSync(CUSTOM_MODELS_FILE)) {
      try { current = JSON.parse(fs.readFileSync(CUSTOM_MODELS_FILE, "utf8")); } catch { /* corrupted → reset */ }
    }
    current[tool] = Array.isArray(models) ? models : [];
    writeAtomic(CUSTOM_MODELS_FILE, current);
  } catch (e) {
    console.log("[mitmAliasCache] custom models write failed:", e.message);
  }
}

export function writeHiddenModelsForTool(tool, hiddenIds) {
  try {
    let current = {};
    if (fs.existsSync(HIDDEN_MODELS_FILE)) {
      try { current = JSON.parse(fs.readFileSync(HIDDEN_MODELS_FILE, "utf8")); } catch { /* corrupted → reset */ }
    }
    current[tool] = Array.isArray(hiddenIds) ? hiddenIds : [];
    writeAtomic(HIDDEN_MODELS_FILE, current);
  } catch (e) {
    console.log("[mitmAliasCache] hidden models write failed:", e.message);
  }
}
