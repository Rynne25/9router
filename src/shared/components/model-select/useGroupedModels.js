"use client";

import { useMemo, useCallback } from "react";
import { parseSearchQuery, matchesSearch } from "@/shared/utils/modelSearchFilter";
import { buildModelGroups } from "@/shared/utils/selectableModels";
import { collapseEffortVariantModels } from "./modelTheme";

function matchesModelOrVariant(model, parsedQuery) {
  if (matchesSearch(model, parsedQuery)) return true;
  if (model?.variantMap) {
    return Object.values(model.variantMap).some((variant) => matchesSearch(variant, parsedQuery));
  }
  return false;
}

/**
 * Derive grouped models (with effort-suffixed variants collapsed into base cards),
 * search-filtered combos/groups, and batch selection lists.
 */
export function useGroupedModels({
  filteredActiveProviders,
  effectiveConnections,
  kindFilter,
  capFilter,
  providerFilter = null,
  modelAliases,
  providerNodes,
  customModels,
  disabledModels,
  liveModels,
  combos,
  searchQuery,
  addedModelValues,
  allowProviderWildcard,
  getCaps,
}) {
  const groupedModels = useMemo(
    () =>
      buildModelGroups({
        connections: filteredActiveProviders,
        allConnections: effectiveConnections,
        kindFilter,
        modelAliases,
        providerNodes,
        customModels,
        disabledModels,
        liveModels,
      }),
    [
      filteredActiveProviders,
      effectiveConnections,
      kindFilter,
      modelAliases,
      providerNodes,
      customModels,
      disabledModels,
      liveModels,
    ]
  );

  const parsedQuery = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);

  // Hide combos when kindFilter or capFilter is set — combos are LLM-only by design.
  const filteredCombos = useMemo(() => {
    if (kindFilter || capFilter || providerFilter) return [];
    if (!combos || combos.length === 0) return [];
    if (parsedQuery.isEmpty) return combos;
    return combos.filter((c) => matchesSearch(c.name, parsedQuery));
  }, [combos, parsedQuery, kindFilter, capFilter, providerFilter]);

  const isModelOrVariantAdded = useCallback(
    (m) => {
      if (addedModelValues.includes(m.value)) return true;
      if (addedModelValues.some((v) => v.startsWith(`${m.value}(`))) return true;
      if (m.variantMap) {
        return Object.values(m.variantMap).some((v) => addedModelValues.includes(v.value));
      }
      return false;
    },
    [addedModelValues]
  );

  const sortModels = useCallback(
    (models) => {
      const added = models
        .filter((m) => isModelOrVariantAdded(m))
        .sort((a, b) => a.name.localeCompare(b.name));
      const rest = models
        .filter((m) => !isModelOrVariantAdded(m))
        .sort((a, b) => a.name.localeCompare(b.name));
      return [...added, ...rest];
    },
    [isModelOrVariantAdded]
  );

  const filteredGroups = useMemo(() => {
    const filtered = {};
    Object.entries(groupedModels).forEach(([providerId, group]) => {
      if (providerFilter && providerId !== providerFilter) return;

      // Collapse redundant -low/-medium/-high/-xhigh/-extra/-max/-ultra variant cards
      // into their single base model card (every card already renders inline thinking pills).
      let models = collapseEffortVariantModels(group.models);

      if (capFilter) {
        models = models.filter((m) => getCaps(m.value)?.[capFilter] === true);
        if (models.length === 0) return;
      }

      if (!parsedQuery.isEmpty) {
        const providerNameMatches = matchesSearch(group.name, parsedQuery);
        const aliasMatches =
          allowProviderWildcard &&
          ((group.alias && matchesSearch(group.alias, parsedQuery)) ||
            (providerId && matchesSearch(providerId, parsedQuery)) ||
            matchesSearch(`${group.alias}/*`, parsedQuery));

        models = models.filter((m) => {
          if (matchesModelOrVariant(m, parsedQuery)) return true;
          if (providerNameMatches || aliasMatches) {
            if (parsedQuery.negativeTerms.length > 0) {
              return matchesModelOrVariant(m, { ...parsedQuery, positiveTerms: [] });
            }
            return true;
          }
          return false;
        });

        if (models.length === 0) return;
      }

      filtered[providerId] = {
        ...group,
        models: sortModels(models),
      };
    });

    return filtered;
  }, [groupedModels, parsedQuery, allowProviderWildcard, capFilter, providerFilter, getCaps, sortModels]);

  const visibleModels = useMemo(() => {
    const list = [];
    Object.values(filteredGroups).forEach((group) => {
      group.models.forEach((m) => {
        if (!m.isPlaceholder) list.push(m);
      });
    });
    return list;
  }, [filteredGroups]);

  const visibleUnadded = useMemo(
    () => visibleModels.filter((m) => !addedModelValues.includes(m.value)),
    [visibleModels, addedModelValues]
  );

  const visibleAdded = useMemo(
    () => visibleModels.filter((m) => addedModelValues.includes(m.value)),
    [visibleModels, addedModelValues]
  );

  return {
    parsedQuery,
    filteredCombos,
    filteredGroups,
    visibleModels,
    visibleUnadded,
    visibleAdded,
  };
}
