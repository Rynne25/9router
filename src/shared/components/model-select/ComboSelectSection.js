"use client";

export default function ComboSelectSection({ combos, selectedModel, addedModelValues, onSelect }) {
  if (!combos || combos.length === 0) return null;

  return (
    <div className="rounded-2xl glass-surface border-violet-400/20 p-3">
      <div className="flex items-center gap-2 mb-2.5 px-1">
        <span className="material-symbols-outlined text-violet-300 text-[16px]">layers</span>
        <span className="text-xs font-semibold text-text-main">Combos</span>
        <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 text-violet-200 tabular-nums">
          {combos.length}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {combos.map((combo) => {
          const isSelected = selectedModel === combo.name;
          const isAdded = addedModelValues.includes(combo.name);
          return (
            <button
              key={combo.id || combo.name}
              type="button"
              onClick={() => onSelect({ id: combo.name, name: combo.name, value: combo.name })}
              className={`px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer border ${
                isSelected || isAdded
                  ? "border-violet-400/55 bg-violet-500/[0.14] text-text-main shadow-[inset_0_1px_0_rgba(196,181,253,0.22)]"
                  : "border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] hover:border-violet-400/35 text-text-main"
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{combo.name}</div>
                <div className="text-[10.5px] text-text-muted truncate">
                  {combo.models?.length || 0} model trong combo
                </div>
              </div>
              {(isSelected || isAdded) && (
                <span className="material-symbols-outlined text-violet-300 text-[16px] shrink-0">
                  check_circle
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
