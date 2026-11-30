"use client";

import { useState, useId, useMemo } from "react";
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
    desc: "Cạn hết tài khoản #1 trước khi chuyển",
    icon: "bolt",
    ringOuter: "rgba(125,211,252,0.24)",
    ringMid: "rgba(125,211,252,0.36)",
    ringInnerFill: "rgba(56,189,248,0.10)",
    ringInnerStroke: "rgba(186,230,253,0.40)",
    badgeClass: "border-sky-300/30 bg-sky-400/[0.12] text-sky-100",
    iconClass: "text-sky-200",
  },
  fallback: {
    label: "Dự phòng tuần tự",
    desc: "Thử lần lượt #1 → #2 → #3 khi lỗi",
    icon: "alt_route",
    ringOuter: "rgba(125,211,252,0.22)",
    ringMid: "rgba(129,140,248,0.34)",
    ringInnerFill: "rgba(56,189,248,0.09)",
    ringInnerStroke: "rgba(186,230,253,0.36)",
    badgeClass: "border-sky-300/25 bg-sky-400/[0.10] text-sky-200",
    iconClass: "text-sky-200",
  },
  "round-robin": {
    label: "Xoay vòng",
    desc: "Luân phiên chia đều tải giữa các model",
    icon: "sync",
    ringOuter: "rgba(110,231,183,0.24)",
    ringMid: "rgba(110,231,183,0.36)",
    ringInnerFill: "rgba(52,211,153,0.10)",
    ringInnerStroke: "rgba(167,243,208,0.40)",
    badgeClass: "border-emerald-300/30 bg-emerald-400/[0.12] text-emerald-100",
    iconClass: "text-emerald-200",
  },
  smart: {
    label: "Smart",
    desc: "System One AI chấm điểm & chọn model",
    icon: "psychology",
    ringOuter: "rgba(165,180,252,0.26)",
    ringMid: "rgba(129,140,248,0.38)",
    ringInnerFill: "rgba(99,102,241,0.12)",
    ringInnerStroke: "rgba(199,210,254,0.42)",
    badgeClass: "border-indigo-300/30 bg-indigo-400/[0.13] text-indigo-100",
    iconClass: "text-indigo-200",
  },
  fusion: {
    label: "Fusion",
    desc: "Hội đồng chạy song song + Giám khảo tổng hợp",
    icon: "auto_merge",
    ringOuter: "rgba(196,181,253,0.26)",
    ringMid: "rgba(129,140,248,0.40)",
    ringInnerFill: "rgba(139,92,246,0.12)",
    ringInnerStroke: "rgba(221,214,254,0.42)",
    badgeClass: "border-indigo-300/35 bg-indigo-500/[0.15] text-indigo-100",
    iconClass: "text-indigo-200",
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
  if (strategyKey === "smart") return index === 0 ? "Ứng viên #1" : `Ứng viên #${index + 1}`;
  return index === 0 ? "#1 Chính" : `#${index + 1} Dự phòng`;
}

/**
 * Interactive Luminous Optical Failover/Fusion SVG Circuit for /dashboard/combos.
 * Matches MitmFlowCircuit's v0.5.148 Luminous Sapphire-Indigo Obsidian Prism Glass aesthetic:
 *   - Stage 1 (Left): Endpoint Gọi Vào — displays model: "${selectedCombo.name}" + 1-click Copy
 *   - Stage 2 (Center Prism Core): Lõi Điều phối Chiến lược — concentric optical prism + quick Chỉnh sửa
 *   - Stage 3 (Right Branching Optical Waveguides): SVG Bézier optical fibers to #1, #2, #3 (+N more) models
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
  const uid = useId();
  const { motionPaused } = useHudPrefs();
  const [internalSelectedId, setInternalSelectedId] = useState(null);

  const gridPatternId = `${uid}-combo-grid`;
  const trunkGradId = `${uid}-combo-trunk`;
  const branchPrimaryGradId = `${uid}-combo-b1`;
  const branchSecondaryGradId = `${uid}-combo-b2`;
  const branchTertiaryGradId = `${uid}-combo-b3`;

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

  // Inviting Luminous Empty-Circuit Blueprint when combos.length === 0
  if (!Array.isArray(combos) || combos.length === 0 || !selectedCombo) {
    return (
      <section
        className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-5 sm:p-6 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] [touch-action:pan-y]"
        aria-label="Bản thiết kế mạch quang học Combo"
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.26] transform-gpu"
          aria-hidden="true"
        >
          <defs>
            <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="rgba(186,230,253,0.20)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
        </svg>
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 55% 65% at 50% 45%, rgba(56,189,248,0.12), transparent 72%), radial-gradient(ellipse 40% 55% at 85% 65%, rgba(129,140,248,0.10), transparent 72%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col items-center text-center gap-4">
          {/* Optical Blueprint Preview Strip */}
          <div className="grid w-full max-w-3xl grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-xl border border-white/[0.11] bg-[rgba(14,22,48,0.75)] p-3.5 text-xs">
            <div className="rounded-lg border border-sky-300/20 bg-[rgba(18,28,62,0.75)] px-3 py-2 text-left">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Endpoint Gọi Vào</div>
              <code className="mt-0.5 block font-mono text-[11px] text-sky-200 truncate">
                model: &quot;my-combo&quot;
              </code>
            </div>
            <span className="hidden sm:inline material-symbols-outlined text-[16px] text-sky-300/60">
              trending_flat
            </span>
            <div className="rounded-lg border border-indigo-300/25 bg-[rgba(20,32,68,0.82)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-indigo-200/80">Lõi Lăng kính</div>
              <div className="mt-0.5 font-semibold text-sky-100">Failover · Smart · Fusion</div>
            </div>
            <span className="hidden sm:inline material-symbols-outlined text-[16px] text-emerald-300/60">
              call_split
            </span>
            <div className="rounded-lg border border-emerald-300/22 bg-[rgba(14,32,56,0.75)] px-3 py-2 text-left">
              <div className="text-[10px] uppercase tracking-wider text-emerald-200/85">#1 Chính → #2 Dự phòng</div>
              <div className="mt-0.5 text-[11px] text-slate-300 truncate">Tự chuyển mạch 0ms</div>
            </div>
          </div>

          <div className="max-w-lg space-y-1.5">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-text-main">
              Khởi tạo Mạch Điều phối Quang học Combo
            </h2>
            <p className="text-xs text-slate-300/80 leading-relaxed">
              Kết hợp nhiều model từ bất kỳ nhà cung cấp nào vào một định danh duy nhất. Khi model chính chạm ngưỡng quota hoặc lỗi, luồng tín hiệu tự bẻ sang nhánh dự phòng tức thì.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onCreateClick?.();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/16 px-4 py-2 text-xs font-semibold text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.22)] transition-colors hover:border-sky-300/45 hover:bg-sky-400/24 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-sky-200">add</span>
            <span>Tạo Combo đầu tiên</span>
          </button>
        </div>
      </section>
    );
  }

  const strategyKey = comboStrategies?.[selectedCombo.name]?.fallbackStrategy || "fallback";
  const strategyInfo = STRATEGY_META[strategyKey] || STRATEGY_META.fallback;
  const models = Array.isArray(selectedCombo.models) ? selectedCombo.models : [];
  const extraCount = Math.max(0, models.length - 3);
  const animate = models.length > 0 && !motionPaused;
  const copyKey = `combo-flow-${selectedCombo.id}`;
  const isCopied = copied === copyKey;

  // Build visible right-side optical branch slots (#1, #2, and optional #3)
  const hasThreeBranches = models.length >= 3;
  const primaryModel = models[0] || null;
  const secondaryModel = models[1] || null;
  const tertiaryModel = hasThreeBranches ? models[2] : null;

  const primaryParts = splitModelName(primaryModel);
  const secondaryParts = splitModelName(secondaryModel);
  const tertiaryParts = splitModelName(tertiaryModel);

  // Desktop splitter SVG geometry
  // When 3 branches: viewBox 0 0 136 216 (y = 34, 108, 182; origin = 4, 108)
  // When 2 branches: viewBox 0 0 136 164 (y = 40, 124; origin = 4, 82)
  const svgHeight = hasThreeBranches ? 216 : 164;
  const originY = hasThreeBranches ? 108 : 82;
  const y1 = hasThreeBranches ? 34 : 40;
  const y2 = hasThreeBranches ? 108 : 124;
  const y3 = 182;

  const pathBranch1 = `M 4 ${originY} C 56 ${originY}, 68 ${y1}, 132 ${y1}`;
  const pathBranch2 = `M 4 ${originY} C 56 ${originY}, 68 ${y2}, 132 ${y2}`;
  const pathBranch3 = `M 4 ${originY} C 56 ${originY}, 68 ${y3}, 132 ${y3}`;

  return (
    <section
      className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] min-w-0 [touch-action:pan-y]"
      aria-label="Mạch điều phối quang học Combo"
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

      {/* Subtle Optical Dot Matrix & Luminous Refraction */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.26] transform-gpu"
        aria-hidden="true"
      >
        <defs>
          <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(186,230,253,0.18)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
      </svg>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 52% 65% at 48% 50%, rgba(56,189,248,0.12), transparent 74%), radial-gradient(ellipse 36% 52% at 86% 24%, rgba(52,211,153,0.10), transparent 70%), radial-gradient(ellipse 38% 55% at 86% 80%, rgba(129,140,248,0.11), transparent 72%)",
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col gap-3.5 p-4 sm:p-5">
        {/* 1. Optical Circuit Header & Combo Selector Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-sky-300/22 bg-sky-400/[0.09] text-sky-200">
              <span className="material-symbols-outlined text-[15px]">hub</span>
            </span>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-text-main leading-tight">
                Mạch Điều phối Quang học
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  strategyInfo.badgeClass
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full bg-emerald-300 shrink-0",
                    animate && "animate-pulse"
                  )}
                />
                <span>{strategyInfo.label}</span>
              </span>
              <span className="rounded-full border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-200/90">
                {models.length} model
              </span>
            </div>
          </div>

          {switcherPills.length > 1 && (
            <div
              role="tablist"
              aria-label="Chọn combo hiển thị trên mạch quang học"
              className="flex max-w-full items-center gap-1 overflow-x-auto overscroll-contain [-webkit-overflow-scrolling:touch] rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] p-1 [touch-action:pan-x]"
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
                      "max-w-[160px] shrink-0 truncate rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer",
                      active
                        ? "border-sky-300/35 bg-sky-400/20 text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.20)]"
                        : "border-transparent text-slate-300/80 hover:bg-white/[0.05] hover:text-sky-100"
                    )}
                    title={combo.name}
                  >
                    {combo.name}
                  </button>
                );
              })}
              {visibleList.length > switcherPills.length && (
                <span className="px-2 font-mono text-[10.5px] text-slate-400 shrink-0">
                  +{visibleList.length - switcherPills.length}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 2. DESKTOP 3-STAGE OPTICAL CIRCUIT (lg+) */}
        <div className="hidden lg:grid lg:grid-cols-[minmax(0,1.05fr)_56px_minmax(0,1.08fr)_136px_minmax(0,1.35fr)] items-center rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(14,24,52,0.72)] via-[rgba(10,18,40,0.78)] to-[rgba(7,12,30,0.86)] shadow-[inset_0_1px_0_rgba(186,230,253,0.12)] px-4 py-4 min-w-0 transform-gpu">
          {/* STAGE 1 (Left): Endpoint Gọi Vào */}
          <div className="relative overflow-hidden rounded-xl border border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.86)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] p-3.5 flex flex-col gap-2.5 min-w-0 shadow-[0_8px_28px_-8px_rgba(56,189,248,0.18),inset_0_1px_0_rgba(186,230,253,0.20)]">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-200/85">
                Endpoint Gọi Vào
              </span>
              <span className="font-mono text-[10px] text-slate-400 truncate">
                /v1/chat/completions
              </span>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/22 bg-sky-400/[0.10] text-sky-200">
                <span className="material-symbols-outlined text-[16px]">terminal</span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-slate-300/80">Định danh model hợp nhất</div>
                <code
                  className="mt-0.5 block truncate font-mono text-xs font-semibold text-sky-100"
                  title={`model: "${selectedCombo.name}"`}
                >
                  model: &quot;{selectedCombo.name}&quot;
                </code>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.13] bg-[rgba(14,22,48,0.75)] px-2.5 py-1.5 text-[11px]">
              <span className="truncate font-mono text-slate-300/85">{selectedCombo.name}</span>
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onCopy?.(selectedCombo.name, copyKey);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-300/25 bg-sky-400/15 px-2 py-0.5 text-[10.5px] font-semibold text-sky-100 transition-colors hover:bg-sky-400/25 cursor-pointer"
                title="Sao chép tên combo để dán vào IDE / API client"
              >
                <span className="material-symbols-outlined text-[12px]">
                  {isCopied ? "check" : "content_copy"}
                </span>
                <span>{isCopied ? "Đã chép" : "Sao chép"}</span>
              </button>
            </div>
          </div>

          {/* WAVEGUIDE 1: Endpoint -> Prism Core */}
          <div className="relative flex flex-col items-center justify-center h-20 select-none pointer-events-none transform-gpu">
            <svg viewBox="0 0 56 40" className="w-full h-10 overflow-visible transform-gpu" aria-hidden="true">
              <defs>
                <linearGradient id={trunkGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.40" />
                  <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.90" />
                </linearGradient>
              </defs>
              <path
                d="M 2 20 L 54 20"
                fill="none"
                stroke="#7dd3fc"
                strokeOpacity="0.18"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M 2 20 L 54 20"
                fill="none"
                stroke={`url(#${trunkGradId})`}
                strokeWidth="1.7"
                strokeDasharray={models.length > 0 ? "4 5" : "2 4"}
              />
              <circle cx="3" cy="20" r="2.3" fill="#7dd3fc" />
              <circle cx="53" cy="20" r="2.3" fill="#6ee7b7" />
              {animate && (
                <g>
                  <circle r="3.4" fill="#7dd3fc" fillOpacity="0.30">
                    <animateMotion dur="2.1s" repeatCount="indefinite" path="M 2 20 L 54 20" />
                  </circle>
                  <circle r="1.6" fill="#e0f2fe">
                    <animateMotion dur="2.1s" repeatCount="indefinite" path="M 2 20 L 54 20" />
                  </circle>
                </g>
              )}
            </svg>
            <span className="font-mono text-[9.5px] text-slate-400 -mt-1">0ms</span>
          </div>

          {/* STAGE 2 (Center Prism Core): Lõi Điều phối Chiến lược */}
          <div className="relative overflow-hidden rounded-2xl border border-sky-400/28 bg-gradient-to-b from-[rgba(20,34,74,0.90)] via-[rgba(14,24,54,0.92)] to-[rgba(8,14,38,0.96)] p-4 flex flex-col items-center text-center gap-2.5 min-w-0 shadow-[0_8px_32px_-8px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.24)]">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 38%, rgba(56,189,248,0.16) 0%, rgba(129,140,248,0.08) 46%, transparent 72%)",
              }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/35 via-indigo-400/20 to-transparent"
              aria-hidden="true"
            />

            {/* Concentric Prism Rings */}
            <div className="relative flex size-14 items-center justify-center">
              <svg
                viewBox="0 0 72 72"
                className="absolute inset-0 size-14 overflow-visible transform-gpu"
                aria-hidden="true"
              >
                <circle
                  cx="36"
                  cy="36"
                  r="33"
                  fill="none"
                  stroke={strategyInfo.ringOuter}
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="24"
                  fill="none"
                  stroke={strategyInfo.ringMid}
                  strokeWidth="1"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="16.5"
                  fill={strategyInfo.ringInnerFill}
                  stroke={strategyInfo.ringInnerStroke}
                  strokeWidth="1"
                />
              </svg>
              <span className={cn("material-symbols-outlined relative z-10 text-[19px]", strategyInfo.iconClass)}>
                {strategyInfo.icon}
              </span>
            </div>

            <div className="min-w-0 w-full">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-200/80">
                Lõi Điều phối Chiến lược
              </div>
              <div className="mt-0.5 text-xs font-semibold text-text-main truncate">
                {strategyInfo.label}
              </div>
              <p className="mt-0.5 text-[10.5px] text-slate-300/80 line-clamp-1">
                {strategyInfo.desc}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <span className="rounded-full border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-sky-200/90">
                {models.length} nhánh
              </span>
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onEdit?.(selectedCombo);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-sky-300/30 bg-sky-400/16 px-2.5 py-0.5 text-[10.5px] font-semibold text-sky-100 transition-colors hover:border-sky-300/45 hover:bg-sky-400/24 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[12px]">edit</span>
                <span>Chỉnh sửa</span>
              </button>
            </div>
          </div>

          {/* WAVEGUIDE 2: Branching SVG Bézier Optical Fibers */}
          <div
            className="relative flex items-center justify-center select-none pointer-events-none transform-gpu"
            style={{ height: `${svgHeight}px` }}
          >
            <svg
              viewBox={`0 0 136 ${svgHeight}`}
              className="w-full h-full overflow-visible transform-gpu"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={branchPrimaryGradId} x1="0%" y1="50%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#6ee7b7" stopOpacity="0.50" />
                  <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.95" />
                </linearGradient>
                <linearGradient id={branchSecondaryGradId} x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#93c5fd" stopOpacity="0.90" />
                </linearGradient>
                <linearGradient id={branchTertiaryGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#a5b4fc" stopOpacity="0.90" />
                </linearGradient>
              </defs>

              {/* Branch #1: Primary Emerald Fiber */}
              <path
                d={pathBranch1}
                fill="none"
                stroke="#6ee7b7"
                strokeOpacity={primaryModel ? "0.18" : "0.08"}
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <path
                d={pathBranch1}
                fill="none"
                stroke={`url(#${branchPrimaryGradId})`}
                strokeWidth={primaryModel ? "1.8" : "1.2"}
                strokeLinecap="round"
                strokeDasharray={primaryModel ? "5 6" : "2 4"}
              />

              {/* Branch #2: Fallback Sky-Indigo Fiber */}
              <path
                d={pathBranch2}
                fill="none"
                stroke="#7dd3fc"
                strokeOpacity={secondaryModel ? "0.15" : "0.07"}
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d={pathBranch2}
                fill="none"
                stroke={`url(#${branchSecondaryGradId})`}
                strokeWidth={secondaryModel ? "1.6" : "1.15"}
                strokeLinecap="round"
                strokeDasharray={secondaryModel ? "5 7" : "3 5"}
              />

              {/* Branch #3: Tertiary Indigo Fiber (when >= 3 models) */}
              {hasThreeBranches && (
                <>
                  <path
                    d={pathBranch3}
                    fill="none"
                    stroke="#a5b4fc"
                    strokeOpacity="0.15"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  <path
                    d={pathBranch3}
                    fill="none"
                    stroke={`url(#${branchTertiaryGradId})`}
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeDasharray="5 7"
                  />
                </>
              )}

              {/* Animated Optical Light Pulses */}
              {animate && primaryModel && (
                <g>
                  <circle r="3.6" fill="#6ee7b7" fillOpacity="0.30">
                    <animateMotion dur="2.2s" repeatCount="indefinite" path={pathBranch1} />
                  </circle>
                  <circle r="1.6" fill="#d1fae5">
                    <animateMotion dur="2.2s" repeatCount="indefinite" path={pathBranch1} />
                  </circle>
                </g>
              )}
              {animate && secondaryModel && (
                <g>
                  <circle r="3.3" fill="#7dd3fc" fillOpacity="0.26">
                    <animateMotion
                      dur={strategyKey === "fusion" || strategyKey === "round-robin" ? "2.4s" : "3.3s"}
                      repeatCount="indefinite"
                      path={pathBranch2}
                    />
                  </circle>
                  <circle r="1.5" fill="#e0f2fe">
                    <animateMotion
                      dur={strategyKey === "fusion" || strategyKey === "round-robin" ? "2.4s" : "3.3s"}
                      repeatCount="indefinite"
                      path={pathBranch2}
                    />
                  </circle>
                </g>
              )}
              {animate && hasThreeBranches && tertiaryModel && (
                <g>
                  <circle r="3.3" fill="#a5b4fc" fillOpacity="0.26">
                    <animateMotion
                      dur={strategyKey === "fusion" || strategyKey === "round-robin" ? "2.6s" : "3.9s"}
                      repeatCount="indefinite"
                      path={pathBranch3}
                    />
                  </circle>
                  <circle r="1.5" fill="#e0e7ff">
                    <animateMotion
                      dur={strategyKey === "fusion" || strategyKey === "round-robin" ? "2.6s" : "3.9s"}
                      repeatCount="indefinite"
                      path={pathBranch3}
                    />
                  </circle>
                </g>
              )}

              {/* Optical Terminal Nodes */}
              <circle cx="4" cy={originY} r="2.6" fill="#7dd3fc" />
              <circle cx="132" cy={y1} r="2.5" fill="#6ee7b7" />
              <circle cx="132" cy={y2} r="2.4" fill={secondaryModel ? "#7dd3fc" : "#64748b"} />
              {hasThreeBranches && <circle cx="132" cy={y3} r="2.4" fill="#a5b4fc" />}
            </svg>
          </div>

          {/* STAGE 3 (Right): Real Model Destination Nodes (#1 Chính, #2/#3 Dự phòng) */}
          <div className="flex flex-col gap-2.5 min-w-0">
            {/* Slot #1: Primary Model (Emerald Glow) */}
            <div className="relative overflow-hidden rounded-xl border border-emerald-400/32 bg-gradient-to-b from-[rgba(14,34,58,0.86)] via-[rgba(10,25,46,0.90)] to-[rgba(8,16,36,0.95)] px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 shadow-[0_0_24px_-6px_rgba(52,211,153,0.24),inset_0_1px_0_rgba(167,243,208,0.22)]">
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-emerald-300/35 via-sky-300/15 to-transparent"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="shrink-0 rounded-md border border-emerald-300/35 bg-emerald-400/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                    {getSlotRoleLabel(0, strategyKey)}
                  </span>
                  {primaryModel && (
                    <span className="truncate font-mono text-[10.5px] text-emerald-200/80">
                      {primaryParts.prefix}
                    </span>
                  )}
                </div>
                <div
                  className="mt-1 truncate font-mono text-xs font-semibold text-text-main"
                  title={primaryModel || "Chưa có model #1"}
                >
                  {primaryModel ? primaryParts.name : "Chưa gán model #1"}
                </div>
              </div>
              <span className="size-2 shrink-0 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]" />
            </div>

            {/* Slot #2: Secondary / Fallback Model (Sky-Indigo Glow) */}
            {secondaryModel ? (
              <div className="relative overflow-hidden rounded-xl border border-sky-400/28 bg-gradient-to-b from-[rgba(18,28,62,0.86)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 shadow-[0_0_22px_-6px_rgba(56,189,248,0.20),inset_0_1px_0_rgba(186,230,253,0.20)]">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/30 via-indigo-400/15 to-transparent"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0 rounded-md border border-sky-300/30 bg-sky-400/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                      {getSlotRoleLabel(1, strategyKey)}
                    </span>
                    <span className="truncate font-mono text-[10.5px] text-sky-200/75">
                      {secondaryParts.prefix}
                    </span>
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-xs font-semibold text-sky-50"
                    title={secondaryModel}
                  >
                    {secondaryParts.name}
                  </div>
                </div>
                <span className="size-2 shrink-0 rounded-full bg-sky-300 shadow-[0_0_7px_rgba(125,211,252,0.8)]" />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onEdit?.(selectedCombo);
                }}
                className="relative overflow-hidden rounded-xl border border-dashed border-sky-300/28 bg-[rgba(14,22,48,0.75)] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors hover:border-sky-300/45 hover:bg-sky-400/[0.08] cursor-pointer min-w-0"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-300/85">
                    #2 Dự phòng
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-slate-300 truncate">
                    + Thêm nhánh dự phòng failover
                  </div>
                </div>
                <span className="material-symbols-outlined text-[16px] text-sky-300 shrink-0">
                  add_circle
                </span>
              </button>
            )}

            {/* Slot #3: Tertiary / Tail Branch (Sky-Indigo Glow + +N badge) */}
            {hasThreeBranches && tertiaryModel && (
              <div className="relative overflow-hidden rounded-xl border border-indigo-400/28 bg-gradient-to-b from-[rgba(18,28,62,0.86)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 shadow-[0_0_22px_-6px_rgba(129,140,248,0.22),inset_0_1px_0_rgba(199,210,254,0.20)]">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-indigo-300/30 via-sky-300/15 to-transparent"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0 rounded-md border border-indigo-300/30 bg-indigo-400/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                      {getSlotRoleLabel(2, strategyKey)}
                    </span>
                    <span className="truncate font-mono text-[10.5px] text-indigo-200/75">
                      {tertiaryParts.prefix}
                    </span>
                    {extraCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          safePlayHudSound("click");
                          onEdit?.(selectedCombo);
                        }}
                        className="ml-auto shrink-0 rounded-full border border-sky-300/30 bg-sky-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-100 hover:bg-sky-400/25 cursor-pointer"
                        title="Xem toàn bộ model trong chuỗi"
                      >
                        +{extraCount} nữa
                      </button>
                    )}
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-xs font-semibold text-indigo-50"
                    title={tertiaryModel}
                  >
                    {tertiaryParts.name}
                  </div>
                </div>
                {extraCount === 0 && (
                  <span className="size-2 shrink-0 rounded-full bg-indigo-300 shadow-[0_0_7px_rgba(165,180,252,0.8)]" />
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3. MOBILE & TABLET VERTICAL OPTICAL STACK (< lg) */}
        <div className="lg:hidden flex flex-col rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(14,24,52,0.72)] via-[rgba(10,18,40,0.78)] to-[rgba(7,12,30,0.86)] p-3 min-w-0 transform-gpu shadow-[inset_0_1px_0_rgba(186,230,253,0.12)]">
          {/* Stage 1: Endpoint Gọi Vào */}
          <div className="relative overflow-hidden rounded-xl border border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.86)] via-[rgba(12,20,46,0.90)] to-[rgba(8,14,34,0.95)] p-3 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-200/80">
                Endpoint Gọi Vào
              </div>
              <code className="mt-0.5 block truncate font-mono text-xs font-semibold text-sky-100">
                model: &quot;{selectedCombo.name}&quot;
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onCopy?.(selectedCombo.name, copyKey);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300/30 bg-sky-400/16 px-2.5 py-1 text-[11px] font-semibold text-sky-100 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">
                {isCopied ? "check" : "content_copy"}
              </span>
              <span>{isCopied ? "Đã chép" : "Chép"}</span>
            </button>
          </div>

          {/* Vertical Trunk */}
          <div className="flex justify-center h-6 select-none pointer-events-none">
            <svg viewBox="0 0 320 24" className="w-full h-6 overflow-visible" aria-hidden="true">
              <path
                d="M 160 2 L 160 22"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="1.6"
                strokeDasharray="4 4"
              />
            </svg>
          </div>

          {/* Stage 2: Lõi Điều phối Chiến lược */}
          <div className="relative overflow-hidden rounded-xl border border-sky-400/28 bg-gradient-to-b from-[rgba(20,34,74,0.90)] via-[rgba(14,24,54,0.92)] to-[rgba(8,14,38,0.96)] p-3 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sky-300/30 bg-sky-400/[0.10] text-sky-200">
                <span className="material-symbols-outlined text-[16px]">{strategyInfo.icon}</span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-text-main truncate">
                  {strategyInfo.label} · {models.length} model
                </div>
                <div className="text-[11px] text-slate-300/80 truncate">{strategyInfo.desc}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onEdit?.(selectedCombo);
              }}
              className="shrink-0 rounded-lg border border-sky-300/30 bg-sky-400/16 px-2.5 py-1 text-[11px] font-semibold text-sky-100 cursor-pointer"
            >
              Chỉnh sửa
            </button>
          </div>

          {/* Vertical Splitter */}
          <div className="flex justify-center h-9 select-none pointer-events-none">
            <svg viewBox="0 0 320 36" className="w-full h-9 overflow-visible" aria-hidden="true">
              <path
                d="M 160 2 C 160 18, 80 16, 80 34"
                fill="none"
                stroke="#6ee7b7"
                strokeWidth="1.6"
                strokeDasharray="4 5"
              />
              <path
                d="M 160 2 C 160 18, 240 16, 240 34"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="1.6"
                strokeDasharray="4 5"
              />
            </svg>
          </div>

          {/* Stage 3: Branching Model Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-xl border border-emerald-400/30 bg-gradient-to-b from-[rgba(14,34,58,0.86)] to-[rgba(8,16,36,0.95)] p-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold text-emerald-200">
                  {getSlotRoleLabel(0, strategyKey)}
                </span>
                {primaryModel && (
                  <span className="font-mono text-[10px] text-emerald-200/75 truncate">
                    {primaryParts.prefix}
                  </span>
                )}
              </div>
              <div className="mt-1 font-mono text-xs font-semibold text-text-main truncate">
                {primaryModel ? primaryParts.name : "Chưa gán model #1"}
              </div>
            </div>

            {secondaryModel ? (
              <div className="rounded-xl border border-sky-400/28 bg-gradient-to-b from-[rgba(18,28,62,0.86)] to-[rgba(8,14,34,0.95)] p-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-sky-200">
                    {getSlotRoleLabel(1, strategyKey)}
                  </span>
                  <span className="font-mono text-[10px] text-sky-200/75 truncate">
                    {models.length > 2 ? `+${models.length - 1} dự phòng` : secondaryParts.prefix}
                  </span>
                </div>
                <div className="mt-1 font-mono text-xs font-semibold text-sky-50 truncate">
                  {secondaryParts.name}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onEdit?.(selectedCombo);
                }}
                className="rounded-xl border border-dashed border-sky-300/28 bg-[rgba(14,22,48,0.75)] p-2.5 text-left"
              >
                <div className="font-mono text-[10px] font-semibold text-sky-300">#2 Dự phòng</div>
                <div className="mt-1 text-xs text-slate-300">+ Thêm dự phòng</div>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
