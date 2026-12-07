"use client";

import { useState, useMemo } from "react";
import { playHudSound } from "@/shared/utils/hudAudio";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { cn } from "@/shared/utils/cn";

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

const STRATEGY_META = {
  "priority-fallback": {
    label: "Ưu tiên Fallback",
    desc: "Cạn hết tài khoản #1 trước khi chuyển sang nhánh kế tiếp",
    icon: "bolt",
    badgeClass: "border-violet-400/28 bg-violet-500/[0.14] text-violet-100",
    dotClass: "bg-violet-400",
    iconClass: "text-violet-200",
  },
  fallback: {
    label: "Dự phòng tuần tự",
    desc: "Thử lần lượt #1 → #2 → #3 khi gặp lỗi hoặc hết hạn mức",
    icon: "alt_route",
    badgeClass: "border-indigo-400/28 bg-indigo-500/[0.14] text-indigo-100",
    dotClass: "bg-indigo-400",
    iconClass: "text-indigo-200",
  },
  "round-robin": {
    label: "Xoay vòng",
    desc: "Luân phiên chia đều lưu lượng giữa các nhánh model",
    icon: "sync",
    badgeClass: "border-violet-400/28 bg-violet-500/[0.14] text-violet-100",
    dotClass: "bg-violet-300",
    iconClass: "text-violet-200",
  },
  smart: {
    label: "Smart AI",
    desc: "System One tự chấm điểm và chọn model tối ưu theo ngữ cảnh",
    icon: "psychology",
    badgeClass: "border-indigo-400/28 bg-indigo-500/[0.14] text-indigo-100",
    dotClass: "bg-indigo-300",
    iconClass: "text-indigo-200",
  },
  fusion: {
    label: "Fusion",
    desc: "Chạy song song các nhánh và tổng hợp phản hồi tốt nhất",
    icon: "auto_merge",
    badgeClass: "border-violet-400/28 bg-violet-500/[0.14] text-violet-100",
    dotClass: "bg-violet-300",
    iconClass: "text-violet-200",
  },
};

function splitModelName(modelId) {
  if (!modelId) return { prefix: "model", name: "Chưa cấu hình" };
  const raw = String(modelId);
  const slashIdx = raw.indexOf("/");
  if (slashIdx <= 0) return { prefix: "combo", name: raw };
  return {
    prefix: raw.slice(0, slashIdx),
    name: raw.slice(slashIdx + 1),
  };
}

function getSlotRoleLabel(index, strategyKey) {
  if (strategyKey === "fusion") return `Hội đồng #${index + 1}`;
  if (strategyKey === "round-robin") return `Luân phiên #${index + 1}`;
  if (strategyKey === "smart") return `Ứng viên #${index + 1}`;
  return index === 0 ? "#1 Chính" : `#${index + 1} Dự phòng`;
}

/**
 * Compact Smoked Frosted Glass Pipeline Strip for /dashboard/combos.
 * Replaces the bulky 3-box SVG dot-grid diagram with a unified 1-row frosted glass pipeline.
 */
export default function ComboFlowCircuit({
  combos = [],
  filteredCombos = [],
  selectedCombo: externalSelectedCombo = null,
  onSelectCombo,
  comboStrategies = {},
  copied,
  onCopy,
  onEdit,
  onCreateClick,
}) {
  const { motionPaused } = useHudPrefs();
  const [internalSelectedId, setInternalSelectedId] = useState(null);

  const visibleList = filteredCombos.length > 0 ? filteredCombos : combos;

  const selectedCombo = useMemo(() => {
    if (!Array.isArray(combos) || combos.length === 0) return null;
    if (externalSelectedCombo && combos.some((c) => c.id === externalSelectedCombo.id)) {
      return externalSelectedCombo;
    }
    return (
      visibleList.find((c) => c.id === internalSelectedId) ||
      visibleList[0] ||
      combos[0] ||
      null
    );
  }, [combos, externalSelectedCombo, internalSelectedId, visibleList]);

  const switcherPills = useMemo(() => {
    if (!Array.isArray(visibleList) || visibleList.length <= 1) return [];
    const top = visibleList.slice(0, 8);
    if (selectedCombo && !top.some((c) => c.id === selectedCombo.id)) {
      return [selectedCombo, ...top.slice(0, 7)];
    }
    return top;
  }, [selectedCombo, visibleList]);

  const handleSelectCombo = (combo) => {
    safePlayHudSound("click");
    setInternalSelectedId(combo.id);
    onSelectCombo?.(combo.id);
  };

  if (!Array.isArray(combos) || combos.length === 0 || !selectedCombo) {
    return (
      <section className="v25-bento overflow-hidden min-w-0 px-5 py-6" data-i18n-skip="true">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-violet-400/28 bg-violet-500/14 text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <span className="material-symbols-outlined text-[20px]">hub</span>
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Khởi tạo Luồng Điều phối Combo
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Gộp nhiều model vào một định danh duy nhất để tự động chuyển nhánh dự phòng khi chạm ngưỡng quota.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onCreateClick?.();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/16 px-4 py-2 text-xs font-medium text-violet-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors hover:border-violet-400/45 hover:bg-violet-500/24 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-violet-200">add</span>
            <span>Tạo Combo đầu tiên</span>
          </button>
        </div>
      </section>
    );
  }

  const strategyKey = comboStrategies?.[selectedCombo.name]?.fallbackStrategy || "fallback";
  const strategyInfo = STRATEGY_META[strategyKey] || STRATEGY_META.fallback;
  const models = Array.isArray(selectedCombo.models) ? selectedCombo.models : [];
  const visibleModels = models.slice(0, 3);
  const extraCount = Math.max(0, models.length - visibleModels.length);
  const copyKey = `combo-flow-${selectedCombo.id}`;
  const isCopied = copied === copyKey;

  return (
    <section
      className="v25-bento overflow-hidden min-w-0 px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col gap-3"
      data-i18n-skip="true"
    >
      {/* 1. Compact Header + Segmented Combo Switcher + Quick Edit */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/26 bg-violet-500/14 text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]">
            <span className="material-symbols-outlined text-[16px]">hub</span>
          </span>
          <h2 className="text-[13.5px] font-semibold tracking-tight text-white">
            Luồng Điều phối Combo
          </h2>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
              strategyInfo.badgeClass
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                strategyInfo.dotClass,
                models.length > 0 && !motionPaused && "animate-pulse"
              )}
            />
            <span>{strategyInfo.label}</span>
          </span>
          <span className="inline-flex items-center rounded-full border border-white/[0.09] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] tabular-nums text-slate-300">
            {models.length} nhánh
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {switcherPills.length > 1 && (
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-full border border-white/[0.09] bg-white/[0.03] p-1 max-w-full"
              role="tablist"
              aria-label="Chọn combo hiển thị"
            >
              {switcherPills.map((combo) => {
                const active = combo.id === selectedCombo.id;
                return (
                  <button
                    key={combo.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCombo(combo)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-mono text-[11px] transition-all cursor-pointer truncate max-w-[130px]",
                      active
                        ? "border border-violet-400/32 bg-violet-500/20 text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                    )}
                    title={combo.name}
                  >
                    {combo.name}
                  </button>
                );
              })}
            </div>
          )}

          {onEdit && (
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onEdit(selectedCombo);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-violet-400/28 bg-violet-500/14 px-3 py-1 text-[11px] font-medium text-violet-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] transition-colors hover:border-violet-400/45 hover:bg-violet-500/22 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">edit</span>
              <span>Chỉnh sửa</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Single-Row Smoked Frosted Glass Pipeline Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,26%)_auto_minmax(210px,24%)_auto_minmax(260px,1fr)] items-stretch gap-2 min-w-0">
        {/* Segment 1: Unified Entry Endpoint */}
        <div className="glass-well px-3.5 py-2.5 flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
            <span className="font-medium text-slate-300 truncate">Endpoint gọi vào</span>
            <span className="font-mono text-[10px] text-slate-400 truncate">
              /v1/chat/completions
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="material-symbols-outlined text-[14px] text-violet-300 shrink-0">
                terminal
              </span>
              <code className="font-mono text-xs text-white truncate">
                <span className="text-slate-400">model: </span>
                <span className="font-semibold text-violet-100">
                  &quot;{selectedCombo.name}&quot;
                </span>
              </code>
            </div>

            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onCopy?.(selectedCombo.name, copyKey);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.11] bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] font-medium text-slate-200 transition-colors hover:border-violet-400/35 hover:bg-violet-500/18 hover:text-white cursor-pointer"
              title={`Sao chép model "${selectedCombo.name}"`}
            >
              <span className="material-symbols-outlined text-[12px]">
                {isCopied ? "check" : "content_copy"}
              </span>
              <span>{isCopied ? "Đã chép" : "Chép"}</span>
            </button>
          </div>
        </div>

        {/* Directional Pill 1 */}
        <div className="hidden lg:flex items-center justify-center px-0.5" aria-hidden="true">
          <span className="flex size-7 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-violet-300/80">
            <span className="material-symbols-outlined text-[15px]">east</span>
          </span>
        </div>

        {/* Segment 2: Strategy Core */}
        <div className="glass-well px-3.5 py-2.5 flex items-center gap-3 min-w-0 border-violet-400/20">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/28 bg-violet-500/14 text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]">
            <span className={cn("material-symbols-outlined text-[17px]", strategyInfo.iconClass)}>
              {strategyInfo.icon}
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-medium text-violet-300/90">Cơ chế điều phối</span>
            </div>
            <div className="text-[12.5px] font-semibold text-white truncate mt-0.5">
              {strategyInfo.label}
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5" title={strategyInfo.desc}>
              {strategyInfo.desc}
            </p>
          </div>
        </div>

        {/* Directional Pill 2 */}
        <div className="hidden lg:flex items-center justify-center px-0.5" aria-hidden="true">
          <span className="flex size-7 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-indigo-300/80">
            <span className="material-symbols-outlined text-[15px]">call_split</span>
          </span>
        </div>

        {/* Segment 3: Horizontal Model Branches Strip */}
        <div className="glass-well px-3 py-2.5 flex flex-col justify-center gap-1.5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 min-w-0">
            {visibleModels.map((modelId, idx) => {
              const parts = splitModelName(modelId);
              const isPrimary = idx === 0;
              return (
                <div
                  key={`${modelId}-${idx}`}
                  className={cn(
                    "rounded-xl border px-2.5 py-2 flex flex-col justify-between gap-1 min-w-0 transition-colors",
                    isPrimary
                      ? "border-violet-400/26 bg-violet-500/[0.10]"
                      : "border-white/[0.09] bg-white/[0.04]"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0",
                        isPrimary
                          ? "border-violet-400/30 bg-violet-500/18 text-violet-100"
                          : "border-indigo-400/24 bg-indigo-500/12 text-indigo-200"
                      )}
                    >
                      {getSlotRoleLabel(idx, strategyKey)}
                    </span>
                    <span className="rounded-full border border-white/[0.09] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-slate-300 truncate max-w-[90px]">
                      {parts.prefix}
                    </span>
                  </div>
                  <div
                    className="font-mono text-[12px] font-medium text-white truncate mt-0.5"
                    title={modelId}
                  >
                    {parts.name}
                  </div>
                </div>
              );
            })}

            {visibleModels.length === 0 && (
              <div className="col-span-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-400">
                Chưa có nhánh model nào trong combo này.
              </div>
            )}
          </div>

          {extraCount > 0 && (
            <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-slate-400">
              <span>+{extraCount} nhánh dự phòng tiếp theo trong chuỗi</span>
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    safePlayHudSound("click");
                    onEdit(selectedCombo);
                  }}
                  className="font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                >
                  Xem toàn bộ →
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
