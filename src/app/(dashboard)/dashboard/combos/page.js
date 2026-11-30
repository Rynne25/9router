"use client";

import { useState, useMemo, useCallback, startTransition } from "react";
import { CardSkeleton, ConfirmModal, ComboFormModal } from "@/shared/components";
import { useCombosPage } from "./hooks/useCombosPage";
import { CAPACITY_ADAPTER_CAPS } from "./constants";
import ComboStrategyBar from "./components/ComboStrategyBar";
import ComboSelectionToolbar from "./components/ComboSelectionToolbar";
import ComboCard from "./components/ComboCard";
import ComboFlowCircuit from "./components/ComboFlowCircuit";
import CapacityAdapterSection from "./components/CapacityAdapterSection";

function buildUniqueCopyName(baseName, existingCombos) {
  const existing = new Set((existingCombos || []).map((c) => c.name));
  const candidateBase = `${baseName}-copy`;
  if (!existing.has(candidateBase)) return candidateBase;
  let counter = 2;
  while (existing.has(`${candidateBase}-${counter}`)) {
    counter += 1;
  }
  return `${candidateBase}-${counter}`;
}

export default function CombosPage() {
  const {
    combos,
    loading,
    showCreateModal,
    setShowCreateModal,
    editingCombo,
    setEditingCombo,
    activeProviders,
    comboStrategies,
    capacityAdapter,
    confirmState,
    setConfirmState,
    presetLoading,
    selectedIds,
    bulkBusy,
    searchQuery,
    setSearchQuery,
    someSelected,
    normalizedQuery,
    filteredCombos,
    comboByName,
    allSelected,
    getCaps,
    copied,
    copy,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
    handleGeneratePresets,
    handleSetCapacityAdapter,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleBulkDelete,
    handleSetComboStrategy,
    handleBulkSetStrategy,
  } = useCombosPage();

  const [activeTab, setActiveTab] = useState("pipelines");
  const [selectedCircuitComboId, setSelectedCircuitComboId] = useState(null);
  const [duplicatingCombo, setDuplicatingCombo] = useState(null);

  const uniqueModelsCount = useMemo(() => {
    const set = new Set();
    for (const combo of combos) {
      for (const m of combo.models || []) {
        if (m) set.add(m);
      }
    }
    return set.size;
  }, [combos]);

  const enabledCapacityCount = useMemo(
    () =>
      CAPACITY_ADAPTER_CAPS.filter(
        (cap) => capacityAdapter?.[cap.key]?.enabled !== false
      ).length,
    [capacityAdapter]
  );

  const selectedCircuitCombo = useMemo(() => {
    if (combos.length === 0) return null;
    const pool = filteredCombos.length > 0 ? filteredCombos : combos;
    return (
      pool.find((c) => c.id === selectedCircuitComboId) ||
      combos.find((c) => c.id === selectedCircuitComboId) ||
      pool[0] ||
      combos[0] ||
      null
    );
  }, [combos, filteredCombos, selectedCircuitComboId]);

  const handleTabChange = useCallback((nextTab) => {
    startTransition(() => {
      setActiveTab(nextTab);
    });
  }, []);

  const handleSelectCircuitCombo = useCallback((comboId) => {
    startTransition(() => {
      setSelectedCircuitComboId(comboId);
    });
  }, []);

  const handleStartDuplicate = useCallback(
    (combo) => {
      setDuplicatingCombo({
        sourceName: combo.name,
        seed: {
          name: buildUniqueCopyName(combo.name, combos),
          models: Array.isArray(combo.models) ? [...combo.models] : [],
        },
      });
    },
    [combos]
  );

  const handleSaveDuplicate = useCallback(
    async (data) => {
      const sourceStrategy = duplicatingCombo?.sourceName
        ? comboStrategies?.[duplicatingCombo.sourceName]
        : null;
      await handleCreate(data);
      if (sourceStrategy && data?.name) {
        await handleSetComboStrategy(data.name, sourceStrategy);
      }
      setDuplicatingCombo(null);
    },
    [comboStrategies, duplicatingCombo, handleCreate, handleSetComboStrategy]
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 px-1 sm:px-0 transform-gpu [touch-action:pan-y]">
      {/* 1. Unified Sapphire Command & Workspace Ribbon */}
      <ComboStrategyBar
        combosCount={combos.length}
        uniqueModelsCount={uniqueModelsCount}
        enabledCapacityCount={enabledCapacityCount}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onCreateClick={() => setShowCreateModal(true)}
        presetLoading={presetLoading}
        onGeneratePresets={handleGeneratePresets}
      />

      {/* 2A. Workspace Tab 1: Dây chuyền Combo (0ms CSS block/hidden — never unmounts!) */}
      <div
        role="tabpanel"
        aria-label="Dây chuyền Combo"
        className={activeTab === "pipelines" ? "flex min-w-0 flex-col gap-4" : "hidden"}
      >
        <ComboFlowCircuit
          combos={combos}
          filteredCombos={filteredCombos}
          selectedCombo={selectedCircuitCombo}
          onSelectCombo={handleSelectCircuitCombo}
          comboStrategies={comboStrategies}
          copied={copied}
          onCopy={copy}
          onEdit={(combo) => setEditingCombo(combo)}
          onCreateClick={() => setShowCreateModal(true)}
        />

        {combos.length > 0 && (
          <div className="flex min-w-0 flex-col gap-3">
            <ComboSelectionToolbar
              allSelected={allSelected}
              someSelected={someSelected}
              selectedCount={selectedIds.length}
              filteredCount={filteredCombos.length}
              totalCount={combos.length}
              normalizedQuery={normalizedQuery}
              bulkBusy={bulkBusy}
              onToggleSelectAll={toggleSelectAll}
              onBulkSetStrategy={handleBulkSetStrategy}
              onBulkDelete={handleBulkDelete}
              onClearSelection={clearSelection}
            />

            <div className="flex min-w-0 flex-col gap-3">
              {filteredCombos.length === 0 ? (
                <div className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-8 text-center backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold text-text-main mb-1">
                    Không có combo nào khớp với &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className="text-xs text-slate-300/80 mb-3.5">
                    Thử từ khóa ngắn hơn hoặc xóa tìm kiếm để xem tất cả {combos.length} combo.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/16 px-3.5 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:border-sky-300/45 hover:bg-sky-400/24 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">close</span>
                    <span>Xóa tìm kiếm</span>
                  </button>
                </div>
              ) : (
                filteredCombos.map((combo) => (
                  <ComboCard
                    key={combo.id}
                    combo={combo}
                    getCaps={getCaps}
                    comboByName={comboByName}
                    activeProviders={activeProviders}
                    copied={copied}
                    onCopy={copy}
                    onEdit={() => setEditingCombo(combo)}
                    onDuplicate={() => handleStartDuplicate(combo)}
                    onDelete={() => handleDelete(combo.id)}
                    strategy={comboStrategies[combo.name] || {}}
                    onSetStrategy={(patch) => handleSetComboStrategy(combo.name, patch)}
                    selected={selectedIds.includes(combo.id)}
                    onToggleSelect={() => toggleSelect(combo.id)}
                    isCircuitActive={selectedCircuitCombo?.id === combo.id}
                    onSelectCircuit={() => handleSelectCircuitCombo(combo.id)}
                  />
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2B. Workspace Tab 2: Bộ điều hợp Dung lượng (0ms CSS block/hidden — never unmounts!) */}
      <div
        role="tabpanel"
        aria-label="Bộ điều hợp Dung lượng (Capacity Adapter)"
        className={activeTab === "capacity" ? "block min-w-0" : "hidden"}
      >
        <CapacityAdapterSection
          capacityAdapter={capacityAdapter}
          onChange={handleSetCapacityAdapter}
          activeProviders={activeProviders}
          getCaps={getCaps}
        />
      </div>

      {showCreateModal && (
        <ComboFormModal
          key="create"
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onSave={handleCreate}
          activeProviders={activeProviders}
        />
      )}

      {duplicatingCombo && (
        <ComboFormModal
          key={`dup-${duplicatingCombo.seed.name}`}
          isOpen={!!duplicatingCombo}
          combo={duplicatingCombo.seed}
          title="Nhân bản Combo"
          onClose={() => setDuplicatingCombo(null)}
          onSave={handleSaveDuplicate}
          activeProviders={activeProviders}
        />
      )}

      {editingCombo && (
        <ComboFormModal
          key={editingCombo.id}
          isOpen={!!editingCombo}
          combo={editingCombo}
          onClose={() => setEditingCombo(null)}
          onSave={(data) => handleUpdate(editingCombo.id, data)}
          activeProviders={activeProviders}
        />
      )}

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => !confirmState?.loading && setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Xác nhận"}
        message={confirmState?.message}
        confirmText={confirmState?.confirmText || "Xác nhận"}
        variant={confirmState?.variant || "danger"}
        loading={!!confirmState?.loading}
      />
    </div>
  );
}
