"use client";

import { useState } from "react";
import { Button, ModelSelectModal, CapacityBadges, Toggle } from "@/shared/components";
import {
  CAPACITY_ADAPTER_CAPS,
  DEFAULT_FALLBACK_MODEL,
  EMPTY_CAP_ENTRY,
} from "../constants";

function CapacityAdapterCap({ cap, entry, onChange, activeProviders, getCaps }) {
  const [showModelSelect, setShowModelSelect] = useState(false);
  const { enabled, roundRobin, models } = entry;

  const patch = (p) => onChange({ ...entry, ...p });

  const handleAdd = (model) => {
    const value = model?.value || model?.name || model;
    if (!value || models.includes(value)) return;
    patch({ models: [...models, value] });
  };

  const handleDeselect = (model) => {
    const value = model?.value || model?.name || model;
    const next = models.filter((m) => m !== value);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleSelectBatch = (batch) => {
    const vals = (batch || []).map((m) => m?.value || m?.name || m).filter(Boolean);
    const next = [...new Set([...models, ...vals])];
    if (next.length > models.length) {
      patch({ models: next });
    }
  };

  const handleDeselectBatch = (batch) => {
    const toRemove = new Set((batch || []).map((m) => m?.value || m?.name || m).filter(Boolean));
    const next = models.filter((m) => !toRemove.has(m));
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleRemove = (index) => {
    const next = models.filter((_, i) => i !== index);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleMove = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= models.length) return;
    const next = [...models];
    [next[index], next[target]] = [next[target], next[index]];
    patch({ models: next });
  };

  return (
    <div className={`glass-panel rounded-2xl p-4 transition-all ${!enabled ? "opacity-55" : ""}`}>
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <Toggle
            checked={enabled}
            onChange={(v) => patch({ enabled: v })}
            aria-label={`Bật bộ điều hợp ${cap.label}`}
          />
          <div className="size-9 rounded-xl bg-gradient-to-br from-sky-400/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-sky-300 text-[18px]">{cap.icon}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <code className="font-mono text-sm font-semibold text-text-main">{cap.label}</code>
              <span className="text-xs text-text-muted">— {cap.desc}</span>
            </div>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3 sm:shrink-0">
          <label className="glass-well flex items-center gap-2 rounded-xl px-2.5 py-1 text-xs text-text-muted cursor-pointer select-none">
            <Toggle
              checked={roundRobin}
              onChange={(v) => patch({ roundRobin: v })}
              disabled={!enabled}
              aria-label={`Xoay vòng ${cap.label}`}
            />
            <span>Xoay vòng</span>
          </label>
          <Button
            icon="add"
            variant="ghost"
            size="sm"
            onClick={() => setShowModelSelect(true)}
            disabled={!enabled}
            title={`Thêm model ${cap.label}`}
          >
            Thêm Model
          </Button>
        </div>
      </div>

      {models.length === 0 ? (
        <div className="glass-well mt-3 py-3 rounded-xl text-center text-xs text-text-muted italic">
          Chưa có model trong pool (sẽ tự động chuyển về {DEFAULT_FALLBACK_MODEL})
        </div>
      ) : (
        <div className="glass-well mt-3 overflow-hidden rounded-xl border border-white/[0.08]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-text-muted">
                <th className="w-12 px-3 py-2 font-medium text-center">#</th>
                <th className="px-3 py-2 font-medium">Model</th>
                <th className="w-24 px-3 py-2 font-medium text-center">Thứ tự</th>
                <th className="w-12 px-3 py-2 font-medium text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono">
              {models.map((model, index) => (
                <tr key={`${model}-${index}`} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-3 py-2 text-center text-text-muted text-[11px] font-sans">#{index + 1}</td>
                  <td className="px-3 py-2 text-text-main">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{model}</span>
                      <CapacityBadges caps={getCaps?.(model)} />
                      {model === DEFAULT_FALLBACK_MODEL && (
                        <span className="rounded-full bg-emerald-400/15 border border-emerald-400/30 px-2 py-0.5 font-sans text-[10px] font-medium text-emerald-300">
                          mặc định miễn phí
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={!enabled || index === 0}
                        className={`p-1 rounded-lg transition-colors ${
                          !enabled || index === 0
                            ? "text-text-muted/20 cursor-not-allowed"
                            : "text-text-muted hover:text-sky-300 hover:bg-white/10"
                        }`}
                        title="Di chuyển lên"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">arrow_upward</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={!enabled || index === models.length - 1}
                        className={`p-1 rounded-lg transition-colors ${
                          !enabled || index === models.length - 1
                            ? "text-text-muted/20 cursor-not-allowed"
                            : "text-text-muted hover:text-sky-300 hover:bg-white/10"
                        }`}
                        title="Di chuyển xuống"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">arrow_downward</span>
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(index)}
                      disabled={!enabled}
                      className={`p-1 rounded-lg transition-colors ${
                        !enabled
                          ? "text-text-muted/20 cursor-not-allowed"
                          : "text-text-muted hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      }`}
                      title="Xóa model"
                    >
                      <span className="material-symbols-outlined text-[16px] leading-none">close</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModelSelect && (
        <ModelSelectModal
          isOpen={showModelSelect}
          onClose={() => setShowModelSelect(false)}
          onSelect={handleAdd}
          onDeselect={handleDeselect}
          onSelectBatch={handleSelectBatch}
          onDeselectBatch={handleDeselectBatch}
          activeProviders={activeProviders}
          title={`Thêm Model ${cap.label}`}
          addedModelValues={models}
          capFilter={cap.key}
          closeOnSelect={false}
        />
      )}
    </div>
  );
}

export default function CapacityAdapterSection({ capacityAdapter, onChange, activeProviders, getCaps }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-tight text-text-main">Bộ điều hợp Năng lực (Capacity Adapter)</h2>
        <p className="text-xs text-text-muted">
          Nếu model yêu cầu không đọc được hình ảnh hoặc âm thanh, hệ thống tự động định tuyến sang model trong nhóm dự phòng tương ứng bên dưới.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        {CAPACITY_ADAPTER_CAPS.map((cap) => (
          <CapacityAdapterCap
            key={cap.key}
            cap={cap}
            entry={capacityAdapter[cap.key] || EMPTY_CAP_ENTRY}
            onChange={(entry) => onChange({ ...capacityAdapter, [cap.key]: entry })}
            activeProviders={activeProviders}
            getCaps={getCaps}
          />
        ))}
      </div>
    </div>
  );
}
