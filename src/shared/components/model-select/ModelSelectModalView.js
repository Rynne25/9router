"use client";

import { useState, useMemo } from "react";
import Modal from "../Modal";
import ProviderIcon from "../ProviderIcon";
import ComboSelectSection from "./ComboSelectSection";
import ModelGroupList from "./ModelGroupList";

export default function ModelSelectModalView({
  isOpen,
  onClose,
  title,
  size,
  allowProviderWildcard,
  searchQuery,
  onSearchChange,
  parsedQuery,
  filteredCombos,
  filteredGroups,
  visibleModels,
  visibleUnadded,
  visibleAdded,
  selectedModel,
  addedModelValues,
  closeOnSelect,
  getCaps,
  onSelect,
  onSelectAllVisible,
  onDeselectAllVisible,
}) {
  const [selectedProviderTab, setSelectedProviderTab] = useState("all");

  const providerEntries = useMemo(() => Object.entries(filteredGroups), [filteredGroups]);

  // Auto-fallback to "all" when selected tab is absent (e.g. filtered out by search)
  const effectiveTab = useMemo(() => {
    if (selectedProviderTab === "all") return "all";
    if (selectedProviderTab === "combos") {
      return filteredCombos.length > 0 ? "combos" : "all";
    }
    return filteredGroups[selectedProviderTab] ? selectedProviderTab : "all";
  }, [selectedProviderTab, filteredCombos.length, filteredGroups]);

  const displayedCombos = useMemo(() => {
    if (effectiveTab === "all" || effectiveTab === "combos") return filteredCombos;
    return [];
  }, [effectiveTab, filteredCombos]);

  const displayedGroups = useMemo(() => {
    if (effectiveTab === "all") return filteredGroups;
    if (effectiveTab === "combos") return {};
    const target = filteredGroups[effectiveTab];
    return target ? { [effectiveTab]: target } : {};
  }, [effectiveTab, filteredGroups]);

  const displayedModels = useMemo(() => {
    if (effectiveTab === "all") return visibleModels;
    const list = [];
    Object.values(displayedGroups).forEach((group) => {
      group.models.forEach((m) => {
        if (!m.isPlaceholder) list.push(m);
      });
    });
    return list;
  }, [effectiveTab, visibleModels, displayedGroups]);

  const displayedUnadded = useMemo(() => {
    if (effectiveTab === "all") return visibleUnadded;
    return displayedModels.filter((m) => !addedModelValues.includes(m.value));
  }, [effectiveTab, visibleUnadded, displayedModels, addedModelValues]);

  const displayedAdded = useMemo(() => {
    if (effectiveTab === "all") return visibleAdded;
    return displayedModels.filter((m) => addedModelValues.includes(m.value));
  }, [effectiveTab, visibleAdded, displayedModels, addedModelValues]);

  const totalModelCount = useMemo(
    () => providerEntries.reduce((sum, [, g]) => sum + g.models.length, 0),
    [providerEntries]
  );

  const showProviderBar = providerEntries.length > 1 || (providerEntries.length >= 1 && filteredCombos.length > 0);

  const handleClose = () => {
    setSelectedProviderTab("all");
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      size={size}
      className="max-w-5xl"
    >
      <div className="flex flex-col gap-3" data-i18n-skip="true">
        {/* Smoked Glass Search Bar */}
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-subtle text-[18px] pointer-events-none">
            search
          </span>
          <input
            type="text"
            placeholder={
              allowProviderWildcard
                ? "Tìm nhanh model, combo hoặc nhà cung cấp (vd: argon, claude, !mini)..."
                : "Tìm nhanh model hoặc nhà cung cấp (vd: argon, gpt, !lite)..."
            }
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-9.5 pr-16 py-2.5 glass-well rounded-xl text-sm text-text-main placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/30 focus:border-[#6c93ff]/55 transition-all"
            autoFocus
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {parsedQuery.negativeTerms.length > 0 && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-400/25 font-mono"
                title={`Đang loại trừ: ${parsedQuery.negativeTerms.join(", ")}`}
              >
                -{parsedQuery.negativeTerms.length}
              </span>
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="flex size-6 items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-white/[0.08] cursor-pointer transition-colors"
                title="Xóa tìm kiếm"
                aria-label="Xóa tìm kiếm"
              >
                <span className="material-symbols-outlined text-[15px]">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Provider Filter Pills Bar */}
        {showProviderBar && (
          <div
            role="tablist"
            aria-label="Lọc nhanh theo nhà cung cấp"
            className="flex flex-wrap items-center gap-1.5 pb-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "all"}
              onClick={() => setSelectedProviderTab("all")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                effectiveTab === "all"
                  ? "bg-white/[0.12] text-text-main border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                  : "bg-white/[0.03] text-text-muted border-white/[0.08] hover:bg-white/[0.07] hover:text-text-main"
              }`}
            >
              <span>Tất cả</span>
              <span className="font-mono text-[10px] opacity-75 tabular-nums">
                {totalModelCount + filteredCombos.length}
              </span>
            </button>

            {filteredCombos.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === "combos"}
                onClick={() =>
                  setSelectedProviderTab((cur) => (cur === "combos" ? "all" : "combos"))
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  effectiveTab === "combos"
                    ? "bg-violet-500/20 text-violet-100 border-violet-400/45 shadow-[inset_0_1px_0_rgba(196,181,253,0.22)]"
                    : "bg-white/[0.03] text-text-muted border-white/[0.08] hover:bg-white/[0.07] hover:text-text-main"
                }`}
              >
                <span className="material-symbols-outlined text-[14px] text-violet-300">layers</span>
                <span>Combos</span>
                <span className="font-mono text-[10px] opacity-75 tabular-nums">
                  {filteredCombos.length}
                </span>
              </button>
            )}

            {providerEntries.map(([providerId, group]) => {
              const active = effectiveTab === providerId;
              return (
                <button
                  key={providerId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() =>
                    setSelectedProviderTab((cur) => (cur === providerId ? "all" : providerId))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-[#6c93ff]/18 text-[#dbe7ff] border-[#6c93ff]/45 shadow-[inset_0_1px_0_rgba(191,219,254,0.20)]"
                      : "bg-white/[0.03] text-text-muted border-white/[0.08] hover:bg-white/[0.07] hover:text-text-main"
                  }`}
                >
                  <ProviderIcon
                    providerId={providerId}
                    src={`/providers/${providerId}.png`}
                    alt={group.name}
                    size={14}
                    className="object-contain rounded-sm shrink-0"
                    fallbackText={group.textIcon || (group.name || providerId).slice(0, 2).toUpperCase()}
                    fallbackColor={group.color}
                  />
                  <span className="truncate max-w-[140px]">{group.name}</span>
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    {group.models.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Batch Action Bar for Multi-Select Mode */}
        {!closeOnSelect && displayedModels.length > 0 && (
          <div className="flex items-center justify-between px-1 text-[11px] text-text-muted">
            <span className="flex items-center gap-1.5 font-mono tabular-nums">
              <span>{displayedModels.length} model</span>
              {addedModelValues.length > 0 && (
                <span className="text-[#85a6ff] font-semibold">
                  · {addedModelValues.length} đã chọn
                </span>
              )}
            </span>
            <div className="flex items-center gap-2">
              {displayedUnadded.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectAllVisible(displayedUnadded)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#6c93ff]/14 text-[#b8cdff] border border-[#6c93ff]/30 hover:bg-[#6c93ff]/24 transition-colors font-medium cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[13px]">done_all</span>
                  <span>Chọn tất cả ({displayedUnadded.length})</span>
                </button>
              )}
              {displayedAdded.length > 0 && (
                <button
                  type="button"
                  onClick={() => onDeselectAllVisible(displayedAdded)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 text-rose-300 border border-rose-400/25 hover:bg-rose-500/22 transition-colors font-medium cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[13px]">remove_done</span>
                  <span>Bỏ chọn ({displayedAdded.length})</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Model Cards Container */}
        <div className="max-h-[58vh] overflow-y-auto space-y-4 pr-1 custom-scrollbar">
          <ComboSelectSection
            combos={displayedCombos}
            selectedModel={selectedModel}
            addedModelValues={addedModelValues}
            onSelect={onSelect}
          />

          <ModelGroupList
            filteredGroups={displayedGroups}
            selectedModel={selectedModel}
            addedModelValues={addedModelValues}
            allowProviderWildcard={allowProviderWildcard}
            getCaps={getCaps}
            onSelect={onSelect}
          />

          {Object.keys(displayedGroups).length === 0 && displayedCombos.length === 0 && (
            <div className="text-center py-10 text-text-muted">
              <span className="material-symbols-outlined text-3xl mb-1.5 block text-text-subtle">
                search_off
              </span>
              <p className="text-xs">Không tìm thấy model phù hợp</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
