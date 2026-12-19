"use client";

import ProviderIcon from "../ProviderIcon";
import CapacityBadges from "../CapacityBadges";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import {
  getModelTheme,
  getAntigravitySubGroups,
  getAIStudio2ApiSubGroups,
  sortThinkingLevels,
} from "./modelTheme";

const LEVEL_SHORT_LABELS = {
  none: "Tắt",
  minimal: "Min",
  low: "Low",
  medium: "Med",
  high: "High",
  xhigh: "XHigh",
  extra: "Extra",
  max: "Max",
  ultra: "Ultra",
  thinking: "Think",
};

function resolveSelectedLevel(model, selectedModel) {
  if (!selectedModel || !model) return null;
  if (selectedModel === model.value) return "";
  if (selectedModel.startsWith(`${model.value}(`) && selectedModel.endsWith(")")) {
    return selectedModel.slice(model.value.length + 1, -1).toLowerCase();
  }
  if (model.variantMap) {
    for (const [lvl, variant] of Object.entries(model.variantMap)) {
      if (variant?.value === selectedModel) return lvl;
    }
  }
  return null;
}

function resolveAddedLevels(model, addedModelValues) {
  const set = new Set();
  if (!Array.isArray(addedModelValues) || addedModelValues.length === 0) return set;
  for (const val of addedModelValues) {
    if (val === model.value) {
      set.add("");
    } else if (val.startsWith(`${model.value}(`) && val.endsWith(")")) {
      set.add(val.slice(model.value.length + 1, -1).toLowerCase());
    }
  }
  if (model.variantMap) {
    for (const [lvl, variant] of Object.entries(model.variantMap)) {
      if (variant?.value && addedModelValues.includes(variant.value)) {
        set.add(lvl);
      }
    }
  }
  return set;
}

export default function ModelGroupList({
  filteredGroups,
  selectedModel,
  addedModelValues,
  allowProviderWildcard,
  getCaps,
  onSelect,
}) {
  return Object.entries(filteredGroups).map(([providerId, group]) => {
    const providerWildcardValue = `${group.alias}/*`;
    const isProviderWildcardSelected = selectedModel === providerWildcardValue;
    const isProviderWildcardAdded = addedModelValues.includes(providerWildcardValue);

    const renderModelCard = (model) => {
      const baseLevels = model.isPlaceholder ? [] : getThinkingLevels(providerId, model.id);
      const liveLevels = !model.isPlaceholder && (!baseLevels || baseLevels.length === 0) && Array.isArray(model.thinkingLevels)
        ? model.thinkingLevels
        : [];
      const mergedLevels = model.isPlaceholder
        ? []
        : sortThinkingLevels([...(baseLevels || []), ...liveLevels, ...(model.variantLevels || [])]);
      const baseLevelSet = new Set((baseLevels || []).map((l) => String(l).toLowerCase()));

      const selectedLevel = resolveSelectedLevel(model, selectedModel);
      const addedLevels = resolveAddedLevels(model, addedModelValues);
      const isSelected = selectedLevel !== null;
      const isAdded = addedLevels.size > 0;
      const theme = getModelTheme(model);
      const isActiveCard = isSelected || isAdded;

      const handlePickLevel = (lvl) => {
        if (!lvl) {
          onSelect(model);
          return;
        }
        if (baseLevelSet.has(lvl)) {
          onSelect({
            ...model,
            id: `${model.id}(${lvl})`,
            name: `${model.name} (${LEVEL_SHORT_LABELS[lvl] || lvl})`,
            value: `${model.value}(${lvl})`,
          });
          return;
        }
        const explicitVariant = model.variantMap?.[lvl];
        if (explicitVariant) {
          onSelect(explicitVariant);
          return;
        }
        onSelect({
          ...model,
          id: `${model.id}(${lvl})`,
          name: `${model.name} (${LEVEL_SHORT_LABELS[lvl] || lvl})`,
          value: `${model.value}(${lvl})`,
        });
      };

      return (
        <div
          key={model.value}
          role="button"
          tabIndex={0}
          onClick={() => onSelect(model)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(model);
            }
          }}
          className={`px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-2 min-w-0 ${
            isActiveCard ? `${theme.card} ${theme.selectedRing}` : theme.card
          }`}
        >
          {/* Header Row: Icon + Name + Category Badge + Check */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`material-symbols-outlined text-[16px] shrink-0 ${theme.iconColor}`}>
                {theme.icon}
              </span>
              <span
                className="font-semibold text-[13px] tracking-tight truncate text-text-main"
                title={model.name}
              >
                {model.name}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {theme.badgeText && (
                <span className={`text-[9.5px] px-1.5 py-0.5 rounded-md leading-none ${theme.badge}`}>
                  {theme.badgeText}
                </span>
              )}
              {isActiveCard && (
                <span className="material-symbols-outlined text-[15px] text-[#85a6ff] leading-none">
                  check_circle
                </span>
              )}
            </div>
          </div>

          {/* Compact Inline Thinking Effort Selector */}
          {mergedLevels.length > 0 && (
            <div
              data-i18n-skip="true"
              className="flex flex-wrap items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[10px] text-text-subtle mr-0.5 select-none">Suy nghĩ:</span>
              <button
                type="button"
                title={`Mặc định (${model.value})`}
                onClick={(e) => {
                  e.stopPropagation();
                  handlePickLevel("");
                }}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition-all cursor-pointer border ${
                  selectedLevel === "" || addedLevels.has("")
                    ? "bg-[#5b85ff]/90 text-white border-white/20 shadow-xs"
                    : "bg-white/[0.04] text-text-muted border-white/[0.08] hover:bg-white/[0.09] hover:text-text-main"
                }`}
              >
                Auto
              </button>
              {mergedLevels.map((lvl) => {
                const lvlActive = selectedLevel === lvl || addedLevels.has(lvl);
                const label = LEVEL_SHORT_LABELS[lvl] || lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    title={`${model.name} — mức suy nghĩ ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePickLevel(lvl);
                    }}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium transition-all cursor-pointer border ${
                      lvlActive
                        ? "bg-[#5b85ff]/90 text-white border-white/20 shadow-xs"
                        : "bg-white/[0.04] text-text-muted border-white/[0.08] hover:bg-white/[0.09] hover:text-text-main"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Footer: Model ID + Capability Badges */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
            <span
              className="text-[10.5px] font-mono text-text-subtle truncate"
              title={model.value}
            >
              {model.value}
            </span>
            {!model.isPlaceholder && (
              <div className="shrink-0 flex items-center">
                <CapacityBadges
                  caps={
                    model.capabilities
                      ? { ...(getCaps(model.value) || {}), ...model.capabilities }
                      : getCaps(model.value)
                  }
                  size="xs"
                />
              </div>
            )}
          </div>
        </div>
      );
    };

    const isAntigravity = providerId === "antigravity";
    const isAIStudio2Api = providerId === "aistudio2api";
    const subGroups = isAntigravity
      ? getAntigravitySubGroups(group.models)
      : isAIStudio2Api
        ? getAIStudio2ApiSubGroups(group.models)
        : null;
    const displayedCount = subGroups
      ? subGroups.reduce((sum, sg) => sum + sg.models.length, 0)
      : group.models.length;

    return (
      <div key={providerId} className="space-y-2.5" data-i18n-skip="true">
        {/* Sticky Smoked Glass Provider Header */}
        <div className="flex items-center gap-2 sticky top-0 z-10 px-3 py-1.5 rounded-xl bg-[#0b0e17]/90 backdrop-blur-xl border border-white/[0.09] shadow-sm">
          <div className="size-5 rounded-md bg-white/[0.06] border border-white/[0.08] flex items-center justify-center overflow-hidden shrink-0">
            <ProviderIcon
              providerId={providerId}
              src={`/providers/${providerId}.png`}
              alt={group.name}
              size={14}
              className="object-contain rounded-sm shrink-0"
              fallbackText={group.textIcon || (group.name || providerId).slice(0, 2).toUpperCase()}
              fallbackColor={group.color}
            />
          </div>
          <span className="text-xs font-semibold text-text-main truncate">{group.name}</span>
          <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-text-muted tabular-nums">
            {displayedCount}
          </span>
        </div>

        {/* Provider Wildcard Option (e.g. antigravity/*) */}
        {allowProviderWildcard && group.alias && (
          <button
            type="button"
            onClick={() =>
              onSelect({
                id: "*",
                name: `Tất cả model của ${group.name} (${providerWildcardValue})`,
                value: providerWildcardValue,
              })
            }
            className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer border ${
              isProviderWildcardSelected || isProviderWildcardAdded
                ? "border-[#6c93ff]/55 bg-[#6c93ff]/[0.12] text-text-main"
                : "border-dashed border-white/[0.14] bg-white/[0.02] hover:bg-white/[0.06] text-text-muted hover:text-text-main"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[15px] text-[#85a6ff] shrink-0">
                select_all
              </span>
              <span className="font-medium truncate">Tất cả model của {group.name}</span>
              <span className="text-[10.5px] font-mono text-text-subtle truncate">
                ({providerWildcardValue})
              </span>
            </div>
            {(isProviderWildcardSelected || isProviderWildcardAdded) && (
              <span className="material-symbols-outlined text-[#85a6ff] text-[16px] shrink-0">
                check_circle
              </span>
            )}
          </button>
        )}

        {/* Subgrouped or Flat Model Grid */}
        {subGroups ? (
          <div className="space-y-3.5">
            {subGroups.map((sg) => (
              <div key={sg.key} className="space-y-2">
                <div className="flex items-center gap-2 px-1">
                  <span className={`size-1.5 rounded-full shrink-0 ${sg.dotColor}`} />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                    {sg.label}
                  </span>
                  <span className="text-[10.5px] font-mono text-text-subtle tabular-nums">
                    ({sg.models.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {sg.models.map(renderModelCard)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {group.models.map(renderModelCard)}
          </div>
        )}
      </div>
    );
  });
}
