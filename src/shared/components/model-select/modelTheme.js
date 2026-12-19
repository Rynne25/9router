/**
 * Smoked-Black Frosted Glass visual tokens, universal effort-variant collapsing,
 * and series subgrouping for ModelSelectModal cards.
 */

const EFFORT_LEVEL_ORDER = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "extra",
  "max",
  "ultra",
  "thinking",
];

const EFFORT_SUFFIX_RE = /^(.*)-(none|minimal|low|medium|med|high|xhigh|x-high|extra|max|ultra)$/i;

function normalizeEffortKey(raw) {
  const k = String(raw || "").toLowerCase().trim();
  if (k === "med") return "medium";
  if (k === "x-high") return "xhigh";
  return k;
}

export function sortThinkingLevels(levels) {
  const unique = Array.from(new Set((levels || []).map(normalizeEffortKey).filter(Boolean)));
  return unique.sort((a, b) => {
    const ia = EFFORT_LEVEL_ORDER.indexOf(a);
    const ib = EFFORT_LEVEL_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

/**
 * Collapse effort-suffixed sibling models (e.g. gemini-4-argon-low/-medium/-high/-extra,
 * gpt-6.1-sol-low/-medium/-high/-xhigh/-max/-ultra) into their single base model card
 * whenever the base model exists in the same provider group.
 * Preserves merged `variantLevels` and `variantMap` so no level or existing selection is lost.
 */
export function collapseEffortVariantModels(models = []) {
  if (!Array.isArray(models) || models.length === 0) return [];

  const byId = new Map();
  for (const m of models) {
    const key = String(m?.id || "").toLowerCase();
    if (key && !byId.has(key)) byId.set(key, m);
  }

  const variantsByBase = new Map();
  const collapsedIds = new Set();

  for (const m of models) {
    const idLower = String(m?.id || "").toLowerCase();
    const match = EFFORT_SUFFIX_RE.exec(idLower);
    if (!match) continue;

    const baseId = match[1];
    const level = normalizeEffortKey(match[2]);
    if (!byId.has(baseId)) continue;

    collapsedIds.add(idLower);
    if (!variantsByBase.has(baseId)) {
      variantsByBase.set(baseId, { levels: new Set(), map: {} });
    }
    const entry = variantsByBase.get(baseId);
    entry.levels.add(level);
    entry.map[level] = m;
  }

  if (collapsedIds.size === 0) return models;

  const result = [];
  for (const m of models) {
    const idLower = String(m?.id || "").toLowerCase();
    if (collapsedIds.has(idLower)) continue;

    const merged = variantsByBase.get(idLower);
    if (merged) {
      result.push({
        ...m,
        variantLevels: sortThinkingLevels(Array.from(merged.levels)),
        variantMap: merged.map,
      });
    } else {
      result.push(m);
    }
  }

  return result;
}

const MODEL_THEME_RULES = [
  {
    match: (str) => str.includes("orchestrator") || str.includes("g1-pro"),
    theme: () => ({
      icon: "hub",
      iconColor: "text-violet-300",
      badgeText: "Orchestrator",
      badge: "bg-violet-500/15 text-violet-200 border border-violet-400/25 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-violet-400/35",
      selectedRing: "border-violet-400/55 bg-violet-500/[0.12] shadow-[inset_0_1px_0_rgba(196,181,253,0.22)]",
    }),
  },
  {
    match: (str) => str.includes("gemini-4") || str.includes("gemini-helium"),
    theme: (str) => ({
      icon: "auto_awesome",
      iconColor: "text-[#85a6ff]",
      badgeText: str.includes("gemini-helium") ? "Helium" : "Gemini 4",
      badge: "bg-[#6c93ff]/15 text-[#b8cdff] border border-[#6c93ff]/30 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-[#6c93ff]/40",
      selectedRing: "border-[#6c93ff]/60 bg-[#6c93ff]/[0.12] shadow-[inset_0_1px_0_rgba(191,219,254,0.22)]",
    }),
  },
  {
    match: (str) => str.includes("claude"),
    theme: () => ({
      icon: "psychology",
      iconColor: "text-amber-300",
      badgeText: "Claude",
      badge: "bg-amber-500/14 text-amber-200 border border-amber-400/25 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-amber-400/35",
      selectedRing: "border-amber-400/55 bg-amber-500/[0.11] shadow-[inset_0_1px_0_rgba(253,230,138,0.20)]",
    }),
  },
  {
    match: (str) => str.includes("gpt") || str.includes("o1") || str.includes("o3") || str.includes("o4"),
    theme: () => ({
      icon: "smart_toy",
      iconColor: "text-emerald-300",
      badgeText: "OpenAI",
      badge: "bg-emerald-500/14 text-emerald-200 border border-emerald-400/25 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-emerald-400/35",
      selectedRing: "border-emerald-400/55 bg-emerald-500/[0.11] shadow-[inset_0_1px_0_rgba(233,213,255,0.20)]",
    }),
  },
  {
    match: (str) => str.includes("gemini-3") || str.includes("gemini-2") || str.includes("gemini"),
    theme: (str) => ({
      icon: "bolt",
      iconColor: "text-sky-300",
      badgeText: str.includes("image") ? "Image" : str.includes("gemini-3") ? "Gemini 3" : "Gemini",
      badge: "bg-sky-500/14 text-sky-200 border border-sky-400/25 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-sky-400/35",
      selectedRing: "border-sky-400/55 bg-sky-500/[0.11] shadow-[inset_0_1px_0_rgba(186,230,253,0.20)]",
    }),
  },
  {
    match: (str) => str.includes("deepseek") || str.includes("qwen") || str.includes("kimi") || str.includes("glm"),
    theme: () => ({
      icon: "memory",
      iconColor: "text-cyan-300",
      badgeText: "Reasoning",
      badge: "bg-cyan-500/14 text-cyan-200 border border-cyan-400/25 font-medium",
      card: "glass-surface glass-surface-interactive hover:border-cyan-400/35",
      selectedRing: "border-cyan-400/55 bg-cyan-500/[0.11] shadow-[inset_0_1px_0_rgba(165,243,252,0.20)]",
    }),
  },
];

const DEFAULT_MODEL_THEME = {
  icon: "deployed_code",
  iconColor: "text-text-muted",
  badgeText: null,
  badge: "bg-white/[0.06] text-text-muted border border-white/[0.10] font-medium",
  card: "glass-surface glass-surface-interactive hover:border-white/[0.20]",
  selectedRing: "border-[#6c93ff]/55 bg-[#6c93ff]/[0.12] shadow-[inset_0_1px_0_rgba(191,219,254,0.20)]",
};

export function getModelTheme(model) {
  const str = `${model?.id || ""} ${model?.value || ""} ${model?.name || ""}`.toLowerCase();
  const rule = MODEL_THEME_RULES.find((entry) => entry.match(str));
  return rule ? rule.theme(str) : DEFAULT_MODEL_THEME;
}

const ANTIGRAVITY_SUBGROUP_DEFS = [
  {
    key: "g1pro",
    label: "Gemini Pro & Orchestrator (G1 Pro)",
    dotColor: "bg-violet-400",
    match: (m) =>
      (m.id || "").includes("orchestrator") ||
      (m.id || "").includes("g1-pro") ||
      (m.value || "").includes("orchestrator") ||
      (m.value || "").includes("g1-pro"),
  },
  {
    key: "g4",
    label: "Dòng Gemini 4 (Argon · Carbon · Hydrogen · Neon)",
    dotColor: "bg-[#6c93ff]",
    match: (m) => (m.id || "").startsWith("gemini-4") || (m.value || "").includes("gemini-4"),
  },
  {
    key: "g3",
    label: "Dòng Gemini 3.x (Flash · Lite · Image)",
    dotColor: "bg-sky-400",
    match: (m) => (m.id || "").startsWith("gemini-3") || (m.value || "").includes("gemini-3"),
  },
  {
    key: "cl",
    label: "Dòng Claude (Opus & Sonnet)",
    dotColor: "bg-amber-400",
    match: (m) => (m.id || "").startsWith("claude") || (m.value || "").includes("claude"),
  },
];

export function getAntigravitySubGroups(models) {
  const assigned = new Set();
  const groups = ANTIGRAVITY_SUBGROUP_DEFS.map((def) => {
    const matched = [];
    for (const m of models) {
      const key = m?.value || m?.id;
      if (assigned.has(key)) continue;
      if (def.match(m)) {
        assigned.add(key);
        matched.push(m);
      }
    }
    return {
      key: def.key,
      label: def.label,
      dotColor: def.dotColor,
      models: matched,
    };
  });

  const otherModels = models.filter((m) => !assigned.has(m?.value || m?.id));
  groups.push({
    key: "other",
    label: "Các model khác",
    dotColor: "bg-slate-400",
    models: otherModels,
  });

  return groups.filter((sg) => sg.models.length > 0);
}

const AISTUDIO2API_FLAGSHIP_ORDER = [
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-4-neon",
  "gemini-4-argon",
  "gemini-4-hydrogen",
];

function flagshipRank(id) {
  const idx = AISTUDIO2API_FLAGSHIP_ORDER.indexOf(String(id || "").toLowerCase());
  return idx === -1 ? 999 : idx;
}

export function getAIStudio2ApiSubGroups(models) {
  const baseModels = collapseEffortVariantModels(models);

  const flagship = baseModels
    .filter((m) => flagshipRank(m.id) < 999)
    .sort((a, b) => flagshipRank(a.id) - flagshipRank(b.id));

  const flagshipSet = new Set(flagship.map((m) => m.id));
  const flagshipSearch = baseModels.filter(
    (m) => /^gemini-(?:helium|3\.8-flash|4-(?:neon|argon|hydrogen))-search$/i.test(String(m?.id || ""))
  );
  const searchSet = new Set(flagshipSearch.map((m) => m.id));

  const searchModels = baseModels.filter(
    (m) => !flagshipSet.has(m.id) && !searchSet.has(m.id) && String(m?.id || "").endsWith("-search")
  );
  const otherModels = baseModels.filter(
    (m) => !flagshipSet.has(m.id) && !searchSet.has(m.id) && !String(m?.id || "").endsWith("-search")
  );

  return [
    {
      key: "as2a-flagship",
      label: "Dòng chủ lực AIStudio2API (Helium · 3.8 Flash · Neon · Argon · Hydrogen)",
      dotColor: "bg-sky-400",
      models: flagship,
    },
    {
      key: "as2a-flagship-search",
      label: "Dòng chủ lực + Google Search",
      dotColor: "bg-emerald-400",
      models: flagshipSearch,
    },
    {
      key: "as2a-other",
      label: "Các dòng Gemini khác",
      dotColor: "bg-indigo-400",
      models: otherModels,
    },
    {
      key: "as2a-search",
      label: "Các model Search mở rộng",
      dotColor: "bg-teal-400",
      models: searchModels,
    },
  ].filter((sg) => sg.models.length > 0);
}
