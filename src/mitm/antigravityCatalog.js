"use strict";

const zlib = require("zlib");

const PLACEHOLDER_RE = /^MODEL_PLACEHOLDER_M(\d+)$/;
const PLACEHOLDER_START = 900;
const PLACEHOLDER_MIN = 700;
const PLACEHOLDER_MAX = 1649;
const DEFAULT_RESET_OFFSET_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_TOKENS = 1048576;
const DEFAULT_MAX_OUTPUT_TOKENS = 65535;
const COUNT_TOKENS_FALLBACK_MODEL = "gemini-2.5-flash";

const THINKING_EFFORT_SPECS = [
  { suffix: "low", displayName: "Low", thinkingLevel: 1, routerEffort: "low" },
  { suffix: "medium", displayName: "Medium", thinkingLevel: 2, routerEffort: "medium" },
  { suffix: "high", displayName: "High", thinkingLevel: 3, routerEffort: "high" },
  { suffix: "xhigh", displayName: "Extra High", thinkingLevel: 100, routerEffort: "extra" },
];

const GEMINI_SPARKLE_ICON_URI =
  "https://www.gstatic.com/images/branding/productlogos/gemini_2026/v1/192px.svg";

const VALID_THINKING_SUFFIXES = new Set(THINKING_EFFORT_SPECS.map((s) => s.suffix));

const DEFAULT_ANTIGRAVITY_9ROUTER_MODELS = [
  {
    id: "9r-gemini-helium",
    displayName: "Gemini Helium",
    targetModel: "aistudio2api/gemini-helium",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
  {
    id: "9r-gemini-4-neon",
    displayName: "Gemini 4 Neon",
    targetModel: "aistudio2api/gemini-4-neon",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
  {
    id: "9r-gemini-4-argon",
    displayName: "Gemini 4 Argon",
    targetModel: "aistudio2api/gemini-4-argon",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
  {
    id: "9r-gemini-4-carbon",
    displayName: "Gemini 4 Carbon",
    targetModel: "aistudio2api/gemini-4-carbon",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
  {
    id: "9r-gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    targetModel: "aistudio2api/gemini-4-hydrogen",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
  {
    id: "9r-aistudio2api-gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    targetModel: "aistudio2api/gemini-3.8-flash",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high"],
    thinkingBudget: 24576,
    maxTokens: 1048576,
    maxOutputTokens: 65535,
  },
];

const DEFAULT_SUPPORTED_MIME_TYPES = Object.freeze({
  "application/json": true,
  "application/pdf": true,
  "image/jpeg": true,
  "image/png": true,
  "image/webp": true,
  "text/csv": true,
  "text/html": true,
  "text/javascript": true,
  "text/markdown": true,
  "text/plain": true,
  "text/ugm": true,
  "text/x-python": true,
  "text/x-typescript": true,
  "text/xml": true,
});

function isFetchAvailableModelsRequest(tool, req) {
  if (tool !== "antigravity" || !req) return false;
  if (String(req.method || "").toUpperCase() !== "POST") return false;
  return String(req.url || "").includes(":fetchAvailableModels");
}

function isCountTokensRequest(tool, req) {
  if (tool !== "antigravity" || !req) return false;
  if (String(req.method || "").toUpperCase() !== "POST") return false;
  return String(req.url || "").includes(":countTokens");
}

function sanitizeCustomModelId(rawId, fallbackSeed = "") {
  const base = String(rawId || fallbackSeed || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  if (!base) return "";
  return /^[a-z0-9]/.test(base) ? base : `9r-${base}`;
}

function inferModelProvider(targetModel) {
  const lower = String(targetModel || "").toLowerCase();
  if (/(^|[/_-])(claude|anthropic|cc\/)/.test(lower)) return "MODEL_PROVIDER_ANTHROPIC";
  if (/(^|[/_-])(gpt|o1|o3|o4|codex|openai|cx\/)/.test(lower)) return "MODEL_PROVIDER_OPENAI";
  if (/(^|[/_-])deepseek/.test(lower)) return "MODEL_PROVIDER_DEEPSEEK";
  if (/(^|[/_-])(glm|zhipu)/.test(lower)) return "MODEL_PROVIDER_GLM";
  if (/(^|[/_-])(kimi|moonshot)/.test(lower)) return "MODEL_PROVIDER_KIMI";
  if (/(^|[/_-])(grok|xai)/.test(lower)) return "MODEL_PROVIDER_XAI";
  if (/(^|[/_-])(gemini|google|ag\/|gc\/)/.test(lower)) return "MODEL_PROVIDER_GOOGLE";
  return "MODEL_PROVIDER_ANTIGRAVITY";
}

function normalizeThinkingLevels(rawLevels, supportsThinking = true) {
  if (!supportsThinking) return [];
  if (Array.isArray(rawLevels)) {
    const cleaned = [];
    for (const item of rawLevels) {
      const s = String(item || "").trim().toLowerCase();
      const mapped = s === "extra" || s === "x-high" ? "xhigh" : s === "med" ? "medium" : s;
      if (VALID_THINKING_SUFFIXES.has(mapped) && !cleaned.includes(mapped)) {
        cleaned.push(mapped);
      }
    }
    return THINKING_EFFORT_SPECS.map((s) => s.suffix).filter((s) => cleaned.includes(s));
  }
  return [];
}

function stripTargetThinkingSuffix(targetModel) {
  return String(targetModel || "").replace(/\([^()]+\)\s*$/, "").trim();
}

function normalizeCustomModelEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const targetModel = typeof raw.targetModel === "string" ? raw.targetModel.trim() : "";
  if (!targetModel) return null;

  const displayName = (typeof raw.displayName === "string" ? raw.displayName.trim() : "") || targetModel;
  const id = sanitizeCustomModelId(raw.id || raw.alias, `9r-${displayName}`);
  if (!id) return null;

  const supportsImages = raw.supportsImages !== false;
  const supportsThinking = raw.supportsThinking !== false;
  const thinkingLevels = normalizeThinkingLevels(raw.thinkingLevels, supportsThinking);
  const thinkingBudget =
    Number.isFinite(Number(raw.thinkingBudget)) && Number(raw.thinkingBudget) >= 0
      ? Math.round(Number(raw.thinkingBudget))
      : supportsThinking
        ? 24576
        : 0;
  const maxTokensNum = Number(raw.maxTokens);
  const maxOutputNum = Number(raw.maxOutputTokens);
  const tagTitle =
    typeof raw.tagTitle === "string" && raw.tagTitle.trim()
      ? raw.tagTitle.trim().slice(0, 24)
      : "9Router";
  const enabled = raw.enabled !== false;

  return {
    id,
    displayName: displayName.slice(0, 80),
    targetModel,
    tagTitle: tagTitle || "9Router",
    supportsImages,
    supportsThinking,
    thinkingLevels,
    thinkingBudget,
    maxTokens: Number.isFinite(maxTokensNum) && maxTokensNum >= 1024 ? Math.round(maxTokensNum) : DEFAULT_MAX_TOKENS,
    maxOutputTokens: Number.isFinite(maxOutputNum) && maxOutputNum >= 256 ? Math.round(maxOutputNum) : DEFAULT_MAX_OUTPUT_TOKENS,
    enabled,
  };
}

function normalizeCustomModelList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const normalized = normalizeCustomModelEntry(item);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    out.push(normalized);
  }
  return out;
}

function collectUsedPlaceholders(modelsMap) {
  const used = new Set();
  if (!modelsMap || typeof modelsMap !== "object") return used;
  for (const info of Object.values(modelsMap)) {
    const candidate = info?.model || info?.modelOrAlias?.model;
    if (typeof candidate === "string") {
      const m = PLACEHOLDER_RE.exec(candidate);
      if (m) used.add(Number(m[1]));
    }
  }
  return used;
}

function allocatePlaceholder(usedSet, startNum = PLACEHOLDER_START, minNum = PLACEHOLDER_MIN, maxNum = PLACEHOLDER_MAX) {
  for (let n = startNum; n <= maxNum; n++) {
    if (!usedSet.has(n)) {
      usedSet.add(n);
      return `MODEL_PLACEHOLDER_M${n}`;
    }
  }
  for (let n = minNum; n < startNum; n++) {
    if (!usedSet.has(n)) {
      usedSet.add(n);
      return `MODEL_PLACEHOLDER_M${n}`;
    }
  }
  return null;
}

function extractTemplateMimeTypes(modelsMap) {
  if (modelsMap && typeof modelsMap === "object") {
    for (const info of Object.values(modelsMap)) {
      if (
        info?.supportedMimeTypes &&
        typeof info.supportedMimeTypes === "object" &&
        Object.keys(info.supportedMimeTypes).length > 0
      ) {
        return { ...info.supportedMimeTypes };
      }
    }
  }
  return { ...DEFAULT_SUPPORTED_MIME_TYPES };
}

function buildExpandedHiddenSet(hiddenModels) {
  const set = new Set();
  if (!Array.isArray(hiddenModels)) return set;
  for (const raw of hiddenModels) {
    const id = String(raw || "").trim().toLowerCase();
    if (!id) continue;
    set.add(id);
    const base = id.replace(/-(?:low|medium|med|high|xhigh|x-high|extra)$/i, "");
    if (base) {
      set.add(base);
      for (const suffix of ["low", "medium", "high", "xhigh", "extra"]) {
        set.add(`${base}-${suffix}`);
      }
    }
  }
  return set;
}

function injectCustomModelsIntoCatalog(catalogObj, customModels, options = {}) {
  if (!catalogObj || typeof catalogObj !== "object" || Array.isArray(catalogObj)) {
    return { modified: false, catalog: catalogObj, injectedIds: [] };
  }

  const normalized = normalizeCustomModelList(customModels).filter((m) => m.enabled);
  const hiddenSet = buildExpandedHiddenSet(options.hiddenModels);

  if (normalized.length === 0 && hiddenSet.size === 0) {
    return { modified: false, catalog: catalogObj, injectedIds: [] };
  }

  const existingModels =
    catalogObj.models && typeof catalogObj.models === "object" && !Array.isArray(catalogObj.models)
      ? catalogObj.models
      : {};
  const nextModels = { ...existingModels };

  const existingGrouped =
    catalogObj.groupedModels && typeof catalogObj.groupedModels === "object" && !Array.isArray(catalogObj.groupedModels)
      ? catalogObj.groupedModels
      : null;
  const nextGrouped = existingGrouped ? { ...existingGrouped } : {};

  let modified = false;

  // 1. Hide any built-in Antigravity models disabled via the Eye toggle
  if (hiddenSet.size > 0) {
    for (const key of Object.keys(nextModels)) {
      const lower = key.toLowerCase();
      const base = lower.replace(/-(?:low|medium|med|high|xhigh|x-high|extra)$/i, "");
      if (hiddenSet.has(lower) || hiddenSet.has(base)) {
        delete nextModels[key];
        modified = true;
      }
    }
    for (const key of Object.keys(nextGrouped)) {
      if (hiddenSet.has(key.toLowerCase())) {
        delete nextGrouped[key];
        modified = true;
      }
    }
  }

  const usedPlaceholders = collectUsedPlaceholders(nextModels);
  const usedModelDisplayNames = new Set();
  for (const info of Object.values(nextModels)) {
    if (info && typeof info.displayName === "string") {
      usedModelDisplayNames.add(info.displayName);
    }
  }
  const templateMimeTypes = extractTemplateMimeTypes(nextModels);
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const resetTime = new Date(nowMs + DEFAULT_RESET_OFFSET_MS).toISOString();

  const injectedIds = [];
  const mappings = {};
  const placeholderToModelId = {};
  let placeholderIdx = 0;

  // 2. Inject enabled custom models (supporting both multi-effort Thinking submenu and single fixed entry)
  for (let i = 0; i < normalized.length; i++) {
    const item = normalized[i];
    if (Object.prototype.hasOwnProperty.call(nextModels, item.id)) {
      continue;
    }

    const activeSpecs =
      item.supportsThinking && Array.isArray(item.thinkingLevels) && item.thinkingLevels.length > 0
        ? THINKING_EFFORT_SPECS.filter((s) => item.thinkingLevels.includes(s.suffix))
        : [];

    const baseTarget = stripTargetThinkingSuffix(item.targetModel);
    const mimeTypes = { ...templateMimeTypes };
    if (!item.supportsImages) {
      delete mimeTypes["image/jpeg"];
      delete mimeTypes["image/png"];
      delete mimeTypes["image/webp"];
    }

    if (activeSpecs.length > 0) {
      // Register groupedModels entry so Antigravity IDE renders a single row with `Thinking effort >` submenu!
      nextGrouped[item.id] = {
        displayName: item.displayName,
        supportedThinkingLevels: activeSpecs.map((spec) => ({
          thinkingSuffix: spec.suffix,
          thinkingDisplayName: spec.displayName,
        })),
      };

      for (const spec of activeSpecs) {
        const variantId = `${item.id}-${spec.suffix}`;
        if (Object.prototype.hasOwnProperty.call(nextModels, variantId)) continue;
        const placeholder = allocatePlaceholder(usedPlaceholders);
        if (!placeholder) break;
        const rawVariantName = `${item.displayName} (${spec.displayName})`;
        const variantDisplayName = usedModelDisplayNames.has(rawVariantName)
          ? `${item.displayName} [${item.tagTitle || "9Router"}] (${spec.displayName})`
          : rawVariantName;
        usedModelDisplayNames.add(variantDisplayName);
        const provider = inferModelProvider(item.targetModel, item.id, item.displayName);
        nextModels[variantId] = {
          displayName: variantDisplayName,
          supportsImages: item.supportsImages,
          supportsThinking: true,
          thinkingBudget: item.thinkingBudget,
          thinkingLevel: spec.thinkingLevel,
          minThinkingBudget: 128,
          recommended: true,
          maxTokens: item.maxTokens,
          maxOutputTokens: item.maxOutputTokens,
          model: placeholder,
          modelOrAlias: { model: placeholder },
          apiProvider: "API_PROVIDER_GOOGLE_GEMINI",
          modelProvider: provider,
          ...(provider === "MODEL_PROVIDER_GOOGLE"
            ? { iconDetails: { uri: GEMINI_SPARKLE_ICON_URI } }
            : {}),
          quotaInfo: {
            remainingFraction: 1,
            resetTime,
          },
          tagTitle: item.tagTitle,
          supportedMimeTypes: mimeTypes,
          creditMultiplier: 1,
        };
        injectedIds.push(variantId);
        mappings[variantId] = `${baseTarget}(${spec.routerEffort})`;
        placeholderToModelId[placeholder] = variantId;
      }
      const defaultSpec = activeSpecs.find((s) => s.suffix === "high") || activeSpecs[0];
      mappings[item.id] = `${baseTarget}(${defaultSpec.routerEffort})`;
      modified = true;
    } else {
      const placeholder = allocatePlaceholder(usedPlaceholders);
      if (!placeholder) break;
      nextModels[item.id] = {
        displayName: item.displayName,
        supportsImages: item.supportsImages,
        supportsThinking: item.supportsThinking,
        thinkingBudget: item.thinkingBudget,
        minThinkingBudget: item.supportsThinking ? 128 : 0,
        recommended: true,
        maxTokens: item.maxTokens,
        maxOutputTokens: item.maxOutputTokens,
        model: placeholder,
        modelOrAlias: { model: placeholder },
        apiProvider: "API_PROVIDER_GOOGLE_GEMINI",
        modelProvider: inferModelProvider(item.targetModel, item.id, item.displayName),
        quotaInfo: {
          remainingFraction: 1,
          resetTime,
        },
        tagTitle: item.tagTitle,
        supportedMimeTypes: mimeTypes,
        creditMultiplier: 1,
      };
      injectedIds.push(item.id);
      mappings[item.id] = item.targetModel;
      placeholderToModelId[placeholder] = item.id;
      modified = true;
    }
  }

  if (!modified) {
    return { modified: false, catalog: catalogObj, injectedIds: [], mappings: {}, placeholderToModelId: {} };
  }

  let nextSorts = Array.isArray(catalogObj.agentModelSorts)
    ? catalogObj.agentModelSorts.map((sort) => {
        if (!sort || typeof sort !== "object") return sort;
        const groups = Array.isArray(sort.groups)
          ? sort.groups
              .map((g) => {
                if (!g || typeof g !== "object" || !Array.isArray(g.modelIds)) return g;
                const filteredIds =
                  hiddenSet.size > 0
                    ? g.modelIds.filter((id) => {
                        const lower = String(id || "").toLowerCase();
                        const base = lower.replace(/-(?:low|medium|med|high|xhigh|x-high|extra)$/i, "");
                        return !hiddenSet.has(lower) && !hiddenSet.has(base);
                      })
                    : [...g.modelIds];
                return { ...g, modelIds: filteredIds };
              })
              .filter((g) => !Array.isArray(g?.modelIds) || g.modelIds.length > 0)
          : [];
        return { ...sort, groups };
      })
    : [];

  if (injectedIds.length > 0) {
    if (nextSorts.length > 0) {
      let appendedToAnySort = false;
      nextSorts = nextSorts.map((sort) => {
        if (!sort || typeof sort !== "object" || !Array.isArray(sort.groups) || sort.groups.length === 0) {
          return sort;
        }
        appendedToAnySort = true;
        const groups = sort.groups.map((g, idx) => {
          if (idx !== 0 || !g || typeof g !== "object") return g;
          const currentIds = Array.isArray(g.modelIds) ? g.modelIds : [];
          const existingSet = new Set(currentIds);
          const appended = injectedIds.filter((id) => !existingSet.has(id));
          return {
            ...g,
            modelIds: [...currentIds, ...appended],
          };
        });
        return { ...sort, groups };
      });
      if (!appendedToAnySort) {
        nextSorts = [
          {
            displayName: "Recommended",
            groups: [{ modelIds: [...injectedIds] }],
          },
        ];
      }
    } else {
      nextSorts = [
        {
          displayName: "Recommended",
          groups: [{ modelIds: [...injectedIds] }],
        },
      ];
    }
  }

  const nextCatalog = {
    ...catalogObj,
    models: nextModels,
    agentModelSorts: nextSorts,
  };
  if (existingGrouped || Object.keys(nextGrouped).length > 0) {
    nextCatalog.groupedModels = nextGrouped;
  }

  return {
    modified: true,
    catalog: nextCatalog,
    injectedIds,
    mappings,
    placeholderToModelId,
  };
}

const MAX_DECOMPRESS_OUTPUT_BYTES = 64 * 1024 * 1024;

function decompressResponseBody(buf, contentEncoding) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return Buffer.alloc(0);
  const enc = String(contentEncoding || "").toLowerCase();
  try {
    if (enc.includes("gzip")) return zlib.gunzipSync(buf, { maxOutputLength: MAX_DECOMPRESS_OUTPUT_BYTES });
    if (enc.includes("br")) return zlib.brotliDecompressSync(buf, { maxOutputLength: MAX_DECOMPRESS_OUTPUT_BYTES });
    if (enc.includes("deflate")) return zlib.inflateSync(buf, { maxOutputLength: MAX_DECOMPRESS_OUTPUT_BYTES });
  } catch {
    // Fall through if upstream already sent plain JSON despite header
  }
  return buf;
}

function rewriteCountTokensBodyForCustomModel(bodyBuffer, lookupOrModels) {
  if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0 || !lookupOrModels) {
    return null;
  }
  const lookupCustomTarget =
    typeof lookupOrModels === "function"
      ? lookupOrModels
      : Array.isArray(lookupOrModels)
        ? (modelId) => {
            const lower = String(modelId || "").trim().toLowerCase();
            const base = lower.replace(/-(?:low|medium|high|xhigh|extra)$/i, "");
            const hit = lookupOrModels.find(
              (m) =>
                m &&
                m.enabled !== false &&
                (String(m.id || "").toLowerCase() === lower || String(m.id || "").toLowerCase() === base)
            );
            return hit?.targetModel || null;
          }
        : null;
  if (!lookupCustomTarget) {
    return null;
  }
  try {
    const parsed = JSON.parse(bodyBuffer.toString("utf8"));
    const candidateModel = parsed?.request?.model || parsed?.model || null;
    if (!candidateModel || typeof candidateModel !== "string") {
      return null;
    }
    const stripped = candidateModel.replace(/^models\//, "");
    const customTarget = lookupCustomTarget(stripped);
    if (!customTarget) {
      return null;
    }
    if (parsed.request && typeof parsed.request === "object" && parsed.request.model) {
      parsed.request.model = parsed.request.model.startsWith("models/")
        ? `models/${COUNT_TOKENS_FALLBACK_MODEL}`
        : COUNT_TOKENS_FALLBACK_MODEL;
    }
    if (typeof parsed.model === "string") {
      parsed.model = parsed.model.startsWith("models/")
        ? `models/${COUNT_TOKENS_FALLBACK_MODEL}`
        : COUNT_TOKENS_FALLBACK_MODEL;
    }
    return Buffer.from(JSON.stringify(parsed), "utf8");
  } catch {
    return null;
  }
}

module.exports = {
  PLACEHOLDER_RE,
  PLACEHOLDER_START,
  PLACEHOLDER_MIN,
  PLACEHOLDER_MAX,
  COUNT_TOKENS_FALLBACK_MODEL,
  THINKING_EFFORT_SPECS,
  DEFAULT_ANTIGRAVITY_9ROUTER_MODELS,
  isFetchAvailableModelsRequest,
  isCountTokensRequest,
  sanitizeCustomModelId,
  normalizeThinkingLevels,
  stripTargetThinkingSuffix,
  normalizeCustomModelEntry,
  normalizeCustomModelList,
  inferModelProvider,
  collectUsedPlaceholders,
  allocatePlaceholder,
  injectCustomModelsIntoCatalog,
  decompressResponseBody,
  rewriteCountTokensBodyForCustomModel,
};
