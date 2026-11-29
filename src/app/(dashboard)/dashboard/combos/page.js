"use client";

import { CardSkeleton, ConfirmModal, ComboFormModal } from "@/shared/components";
import { useCombosPage } from "./hooks/useCombosPage";
import ComboStrategyBar from "./components/ComboStrategyBar";
import ComboSelectionToolbar from "./components/ComboSelectionToolbar";
import ComboCard from "./components/ComboCard";
import ComboFlowCircuit from "./components/ComboFlowCircuit";
import CapacityAdapterSection from "./components/CapacityAdapterSection";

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

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      <ComboStrategyBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onCreateClick={() => setShowCreateModal(true)}
        presetLoading={presetLoading}
        onGeneratePresets={handleGeneratePresets}
      />

      {combos.length > 0 && (
        <ComboFlowCircuit
          combos={combos}
          filteredCombos={filteredCombos}
          comboStrategies={comboStrategies}
          copied={copied}
          onCopy={copy}
          onEdit={(combo) => setEditingCombo(combo)}
        />
      )}

      {combos.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl bg-sky-400/10 border border-sky-400/25 text-sky-300 mb-3 shadow-[0_0_20px_-6px_rgba(56,189,248,0.4)]">
            <span className="material-symbols-outlined text-[30px]">layers</span>
          </div>
          <p className="text-base font-semibold text-text-main mb-1">Chưa có combo nào</p>
          <p className="text-xs text-text-muted mb-4">Tạo nhóm model kết hợp kèm cơ chế dự phòng failover hoặc xoay vòng</p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            <span>Tạo Combo</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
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

          <div className="flex flex-col gap-3">
            {filteredCombos.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center">
                <p className="text-sm font-medium text-text-main mb-1">Không có combo nào khớp với &ldquo;{searchQuery.trim()}&rdquo;</p>
                <p className="text-xs text-text-muted mb-3">
                  Thử từ khóa ngắn hơn hoặc xóa tìm kiếm để xem tất cả {combos.length} combo.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="glass-well inline-flex items-center rounded-xl px-3.5 py-1.5 text-xs text-sky-300 hover:border-sky-400/40 cursor-pointer"
                >
                  Xóa tìm kiếm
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
                  onDelete={() => handleDelete(combo.id)}
                  strategy={comboStrategies[combo.name] || {}}
                  onSetStrategy={(patch) => handleSetComboStrategy(combo.name, patch)}
                  selected={selectedIds.includes(combo.id)}
                  onToggleSelect={() => toggleSelect(combo.id)}
                />
              ))
            )}
          </div>
        </div>
      )}

      <CapacityAdapterSection
        capacityAdapter={capacityAdapter}
        onChange={handleSetCapacityAdapter}
        activeProviders={activeProviders}
        getCaps={getCaps}
      />

      {showCreateModal && (
        <ComboFormModal
          key="create"
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onSave={handleCreate}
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
