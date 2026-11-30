"use client";

import { memo, useState } from "react";
import { ModelSelectModal, CapacityBadges } from "@/shared/components";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import {
  CAPACITY_ADAPTER_CAPS,
  DEFAULT_FALLBACK_MODEL,
  EMPTY_CAP_ENTRY,
} from "../constants";

function safePlayHudSound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking audio cue
    }
  });
}

/**
 * Unified Soft Toggle (`SoftToggle`):
 * Active: border-sky-300/35 bg-sky-400/20 + bg-sky-100 pearl thumb
 * Inactive: border-white/[0.10] bg-white/[0.05] + bg-slate-400 thumb
 */
function SoftToggle({ checked, onChange, disabled = false, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (disabled) return;
        safePlayHudSound("click");
        onChange?.(!checked);
      }}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
        checked
          ? "border-sky-300/35 bg-sky-400/20"
          : "border-white/[0.10] bg-white/[0.05]"
      )}
    >
      <span
        className={cn(
          "inline-block size-4 transform rounded-full shadow transition-transform",
          checked ? "translate-x-5.5 bg-sky-100" : "translate-x-1 bg-slate-400"
        )}
      />
    </button>
  );
}

const CapacityAdapterCap = memo(function CapacityAdapterCap({
  cap,
  entry,
  onChange,
  activeProviders,
  getCaps,
}) {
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
    <div
      className={cn(
        "relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 sm:p-5 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] transition-opacity [touch-action:pan-y]",
        !enabled && "opacity-65"
      )}
    >
      {/* Signature Prismatic Edge Sheens */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />

      <div className="relative z-10 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <SoftToggle
            checked={enabled}
            onChange={(v) => patch({ enabled: v })}
            label={`Bật bộ điều hợp ${cap.label}`}
          />
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-sky-300/28 bg-gradient-to-br from-sky-400/20 to-indigo-500/20 text-sky-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.20)]">
            <span className="material-symbols-outlined text-[18px]">{cap.icon}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="font-mono text-sm font-semibold text-text-main">{cap.label}</code>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                  enabled
                    ? "border-emerald-300/28 bg-emerald-400/[0.10] text-emerald-200"
                    : "border-white/[0.10] bg-white/[0.04] text-slate-400"
                )}
              >
                {enabled ? "Đang bảo vệ" : "Đang tắt"}
              </span>
              <span className="text-xs text-slate-300/80">— {cap.desc}</span>
            </div>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end sm:shrink-0">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] px-3 py-1.5 text-xs text-slate-200">
            <SoftToggle
              checked={roundRobin}
              onChange={(v) => patch({ roundRobin: v })}
              disabled={!enabled}
              label={`Xoay vòng ${cap.label}`}
            />
            <span className="font-medium select-none">Xoay vòng tải</span>
          </div>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              setShowModelSelect(true);
            }}
            disabled={!enabled}
            title={`Thêm model ${cap.label}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/16 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.20)] transition-colors hover:border-sky-300/45 hover:bg-sky-400/24 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[15px] text-sky-200">add</span>
            <span>Thêm Model</span>
          </button>
        </div>
      </div>

      {models.length === 0 ? (
        <div className="relative z-10 mt-3.5 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] px-4 py-3.5 text-center text-xs text-slate-300/85">
          <span className="material-symbols-outlined text-[16px] text-sky-300/85">shield_spark</span>
          <span>
            Chưa gán model riêng trong nhóm — tự động định tuyến an toàn về{" "}
            <code className="rounded border border-emerald-300/28 bg-emerald-400/[0.12] px-1.5 py-0.5 font-mono text-[11px] text-emerald-200">
              {DEFAULT_FALLBACK_MODEL}
            </code>
          </span>
        </div>
      ) : (
        <div className="relative z-10 mt-3.5 overflow-x-auto overscroll-contain [-webkit-overflow-scrolling:touch] rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] [touch-action:pan-y]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.10] bg-[rgba(18,28,62,0.72)] text-slate-300/85">
                <th className="w-12 px-3 py-2.5 font-semibold text-center">#</th>
                <th className="px-3 py-2.5 font-semibold">Model đảm nhiệm</th>
                <th className="w-24 px-3 py-2.5 font-semibold text-center">Thứ tự</th>
                <th className="w-12 px-3 py-2.5 font-semibold text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] font-mono">
              {models.map((model, index) => (
                <tr
                  key={`${model}-${index}`}
                  className="even:bg-[rgba(16,26,58,0.45)] odd:bg-[rgba(11,19,44,0.55)] hover:bg-sky-400/[0.09] transition-colors"
                >
                  <td className="px-3 py-2.5 text-center font-sans">
                    <span
                      className={cn(
                        "inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold",
                        index === 0
                          ? "border-emerald-300/30 bg-emerald-400/15 text-emerald-200"
                          : "border-sky-300/22 bg-sky-400/10 text-sky-200/90"
                      )}
                    >
                      #{index + 1}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-text-main">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="truncate font-medium text-sky-50">{model}</span>
                      <CapacityBadges caps={getCaps?.(model)} />
                      {model === DEFAULT_FALLBACK_MODEL && (
                        <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-2 py-0.5 font-sans text-[10px] font-medium text-emerald-200">
                          mặc định miễn phí
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={!enabled || index === 0}
                        className={cn(
                          "rounded-lg p-1 transition-colors",
                          !enabled || index === 0
                            ? "text-slate-500/35 cursor-not-allowed"
                            : "text-slate-300 hover:bg-sky-400/15 hover:text-sky-200 cursor-pointer"
                        )}
                        title="Di chuyển lên"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">
                          arrow_upward
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={!enabled || index === models.length - 1}
                        className={cn(
                          "rounded-lg p-1 transition-colors",
                          !enabled || index === models.length - 1
                            ? "text-slate-500/35 cursor-not-allowed"
                            : "text-slate-300 hover:bg-sky-400/15 hover:text-sky-200 cursor-pointer"
                        )}
                        title="Di chuyển xuống"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">
                          arrow_downward
                        </span>
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(index)}
                      disabled={!enabled}
                      className={cn(
                        "rounded-lg p-1 transition-colors",
                        !enabled
                          ? "text-slate-500/35 cursor-not-allowed"
                          : "text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                      )}
                      title="Xóa model"
                    >
                      <span className="material-symbols-outlined text-[16px] leading-none">
                        close
                      </span>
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
});

export default function CapacityAdapterSection({
  capacityAdapter,
  onChange,
  activeProviders,
  getCaps,
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3.5 transform-gpu [touch-action:pan-y]">
      <div className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 sm:p-5 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-sky-300/25 bg-sky-400/[0.10] text-sky-200">
                <span className="material-symbols-outlined text-[16px]">tune</span>
              </span>
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-text-main">
                Bộ điều hợp Dung lượng Đa phương thức (Capacity Adapter)
              </h2>
            </div>
            <p className="mt-1.5 text-xs text-slate-300/80 leading-relaxed">
              Khi request gửi kèm ảnh (Vision) hoặc âm thanh (Audio) tới model/combo chỉ hỗ trợ văn bản, 9Router tự động bẻ luồng sang nhóm model chuyên trách bên dưới thay vì báo lỗi hoặc làm rơi dữ liệu.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/25 bg-emerald-400/[0.10] px-2.5 py-1 text-[11px] font-medium text-emerald-200">
            <span className="size-1.5 rounded-full bg-emerald-300" />
            <span>Tự động bẻ luồng 0ms</span>
          </span>
        </div>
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
    </section>
  );
}
