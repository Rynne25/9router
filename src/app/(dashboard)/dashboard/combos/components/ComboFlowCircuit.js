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
    ringOuter: "rgba(167,139,250,0.20)",
    ringMid: "rgba(129,140,248,0.34)",
    ringInnerFill: "rgba(124,106,230,0.12)",
    ringInnerStroke: "rgba(196,181,253,0.36)",
    badgeClass: "border-violet-400/25 bg-violet-500/[0.11] text-violet-200",
    dotClass: "bg-violet-400",
    iconClass: "text-violet-200",
  },
  fallback: {
    label: "Dự phòng tuần tự",
    desc: "Thử lần lượt #1 → #2 → #3 khi lỗi",
    icon: "alt_route",
    ringOuter: "rgba(129,140,248,0.20)",
    ringMid: "rgba(167,139,250,0.32)",
    ringInnerFill: "rgba(99,102,241,0.11)",
    ringInnerStroke: "rgba(165,180,252,0.36)",
    badgeClass: "border-indigo-400/25 bg-indigo-500/[0.11] text-indigo-200",
    dotClass: "bg-indigo-400",
    iconClass: "text-indigo-200",
  },
  "round-robin": {
    label: "Xoay vòng",
    desc: "Luân phiên chia đều tải giữa các model",
    icon: "sync",
    ringOuter: "rgba(167,139,250,0.22)",
    ringMid: "rgba(139,92,246,0.34)",
    ringInnerFill: "rgba(124,106,230,0.13)",
    ringInnerStroke: "rgba(196,181,253,0.38)",
    badgeClass: "border-violet-400/28 bg-violet-500/[0.13] text-violet-100",
    dotClass: "bg-violet-300",
    iconClass: "text-violet-200",
  },
  smart: {
    label: "Smart",
    desc: "System One AI chấm điểm & chọn model",
    icon: "psychology",
    ringOuter: "rgba(129,140,248,0.22)",
    ringMid: "rgba(99,102,241,0.36)",
    ringInnerFill: "rgba(99,102,241,0.12)",
    ringInnerStroke: "rgba(165,180,252,0.38)",
    badgeClass: "border-indigo-400/26 bg-indigo-500/[0.12] text-indigo-100",
    dotClass: "bg-indigo-300",
    iconClass: "text-indigo-200",
  },
  fusion: {
    label: "Fusion",
    desc: "Hội đồng chạy song song + Giám khảo tổng hợp",
    icon: "auto_merge",
    ringOuter: "rgba(167,139,250,0.24)",
    ringMid: "rgba(129,140,248,0.36)",
    ringInnerFill: "rgba(124,106,230,0.13)",
    ringInnerStroke: "rgba(196,181,253,0.40)",
    badgeClass: "border-violet-400/28 bg-violet-500/[0.13] text-violet-100",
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
  if (strategyKey === "smart") return index === 0 ? "Ứng viên #1" : `Ứng viên #${index + 1}`;
  return index === 0 ? "#1 Chính" : `#${index + 1} Dự phòng`;
}

/**
 * Interactive Smoked Obsidian Optical Failover/Fusion Circuit for /dashboard/combos.
 *   - Stage 1 (Left): Endpoint Gọi Vào — unified copyable model: "${selectedCombo.name}" bar
 *   - Stage 2 (Center): Lõi Điều phối — compact concentric prism + strategy & Chỉnh sửa
 *   - Stage 3 (Right): Balanced horizontal branch cards (#1, #2, #3) with provider badge & dot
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

  if (!Array.isArray(combos) || combos.length === 0 || !selectedCombo) {
    return (
      <section className="v25-bento overflow-hidden min-w-0" data-i18n-skip="true">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12] transform-gpu"
          aria-hidden="true"
        >
          <defs>
            <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.18)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
        </svg>

        <div className="relative z-10 flex flex-col items-center justify-center gap-4 px-5 py-9 text-center">
          <div className="relative flex size-14 items-center justify-center">
            <svg viewBox="0 0 64 64" className="absolute inset-0 size-14" aria-hidden="true">
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke="rgba(167,139,250,0.22)"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <circle
                cx="32"
                cy="32"
                r="20"
                fill="rgba(124,106,230,0.10)"
                stroke="rgba(196,181,253,0.34)"
                strokeWidth="1.2"
              />
            </svg>
            <span className="material-symbols-outlined relative z-10 text-[22px] text-violet-200">
              hub
            </span>
          </div>

          <div className="max-w-md space-y-1.5">
            <h2 className="text-base font-semibold tracking-tight text-white">
              Khởi tạo Mạch Điều phối Quang học
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Gộp nhiều model từ các nhà cung cấp vào một định danh duy nhất. Khi model chính chạm ngưỡng quota hoặc lỗi, luồng tự chuyển sang nhánh dự phòng tức thì.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              safePlayHudSound("click");
              onCreateClick?.();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/28 bg-violet-500/14 px-4 py-2 text-xs font-medium text-violet-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] transition-colors hover:border-violet-400/42 hover:bg-violet-500/22 cursor-pointer"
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
  const extraCount = Math.max(0, models.length - 3);
  const animate = models.length > 0 && !motionPaused;
  const copyKey = `combo-flow-${selectedCombo.id}`;
  const isCopied = copied === copyKey;

  const hasThreeBranches = models.length >= 3;
  const primaryModel = models[0] || null;
  const secondaryModel = models[1] || null;
  const tertiaryModel = hasThreeBranches ? models[2] : null;

  const primaryParts = splitModelName(primaryModel);
  const secondaryParts = splitModelName(secondaryModel);
  const tertiaryParts = splitModelName(tertiaryModel);

  const primaryColor = "#a78bfa";
  const secondaryColor = "#818cf8";
  const tertiaryColor = "#94a3b8";

  // Compact optical SVG coordinates synced with right-side card centers
  const splitterViewHeight = hasThreeBranches ? 216 : 148;
  const splitterMidY = splitterViewHeight / 2;
  const desktopBranch1Path = `M 4 ${splitterMidY} C 38 ${splitterMidY}, 46 34, 92 34`;
  const desktopBranch2Path = hasThreeBranches
    ? `M 4 ${splitterMidY} L 92 ${splitterMidY}`
    : `M 4 ${splitterMidY} C 38 ${splitterMidY}, 46 114, 92 114`;
  const desktopBranch3Path = `M 4 ${splitterMidY} C 38 ${splitterMidY}, 46 182, 92 182`;

  const visibleSlots = [
    {
      index: 0,
      model: primaryModel,
      parts: primaryParts,
      role: getSlotRoleLabel(0, strategyKey),
      cardClass: primaryModel
        ? "border-violet-400/24 hover:border-violet-400/38"
        : "border-white/[0.08]",
      badgeClass: "border-violet-400/26 bg-violet-500/[0.12] text-violet-200",
      dotClass: primaryModel ? "bg-violet-400" : "bg-slate-600",
    },
    ...(secondaryModel || !hasThreeBranches
      ? [
          {
            index: 1,
            model: secondaryModel,
            parts: secondaryParts,
            role: getSlotRoleLabel(1, strategyKey),
            cardClass: secondaryModel
              ? "border-indigo-400/22 hover:border-indigo-400/36"
              : "border-white/[0.07] opacity-70",
            badgeClass: secondaryModel
              ? "border-indigo-400/24 bg-indigo-500/[0.11] text-indigo-200"
              : "border-white/[0.08] bg-white/[0.03] text-slate-400",
            dotClass: secondaryModel ? "bg-indigo-400" : "bg-slate-600",
          },
        ]
      : []),
    ...(hasThreeBranches
      ? [
          {
            index: 2,
            model: tertiaryModel,
            parts: tertiaryParts,
            role: getSlotRoleLabel(2, strategyKey),
            cardClass: "border-white/[0.11] hover:border-white/[0.20]",
            badgeClass: "border-white/[0.11] bg-white/[0.05] text-slate-200",
            dotClass: "bg-slate-300",
          },
        ]
      : []),
  ];

  return (
    <section className="v25-bento overflow-hidden min-w-0" data-i18n-skip="true">
      {/* Subtle Optical Micro-Dot Field */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.11] transform-gpu"
        aria-hidden="true"
      >
        <defs>
          <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(255,255,255,0.18)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
      </svg>

      <div className="relative z-10 flex flex-col gap-3.5 p-4 sm:p-5">
        {/* 1. Compact Header + Segmented Combo Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-slate-200">
              <span className="material-symbols-outlined text-[16px]">hub</span>
            </span>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-[14px] font-semibold tracking-tight text-white leading-tight">
                Mạch Điều phối Quang học
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  strategyInfo.badgeClass
                )}
              >
                <span className={cn("size-1.5 rounded-full shrink-0", strategyInfo.dotClass)} />
                <span>{strategyInfo.label}</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {models.length} model
              </span>
            </div>
          </div>

          {switcherPills.length > 0 && (
            <div
              className="flex items-center gap-0.5 rounded-xl border border-white/[0.08] bg-black/30 p-0.5 overflow-x-auto max-w-full"
              role="tablist"
              aria-label="Chọn combo hiển thị mạch quang học"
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
                      "rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer",
                      active
                        ? "border border-violet-400/28 bg-violet-500/18 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "border border-transparent text-slate-400 hover:text-slate-200"
                    )}
                  >
                    {combo.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. DESKTOP 3-STAGE COMPACT OPTICAL CIRCUIT (>= lg) */}
        <div className="hidden lg:grid lg:grid-cols-[minmax(220px,25%)_56px_minmax(225px,27%)_92px_minmax(240px,1fr)] items-center rounded-xl border border-white/[0.07] bg-black/22 px-4 py-4 min-w-0">
          {/* Stage 1: Endpoint Gọi Vào (Single Clean Copyable Bar — No Duplicate) */}
          <div className="relative overflow-hidden rounded-xl border border-white/[0.09] bg-[#101322]/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-medium text-slate-300 truncate">
                Endpoint gọi vào
              </span>
              <span className="font-mono text-[10px] text-slate-500 truncate">
                /v1/chat/completions
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-black/38 px-2.5 py-2 min-w-0">
              <span className="material-symbols-outlined text-[15px] text-indigo-300/85 shrink-0">
                terminal
              </span>
              <code className="min-w-0 flex-1 truncate font-mono text-[12px]">
                <span className="text-slate-500">model: </span>
                <span className="font-semibold text-white">&quot;{selectedCombo.name}&quot;</span>
              </code>
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onCopy?.(selectedCombo.name, copyKey);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.10] bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-violet-400/35 hover:bg-violet-500/16 hover:text-white cursor-pointer"
                title="Sao chép tên model combo"
              >
                <span className="material-symbols-outlined text-[13px]">
                  {isCopied ? "check" : "content_copy"}
                </span>
                <span>{isCopied ? "Đã chép" : "Chép"}</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
              <span>Định danh hợp nhất</span>
              <span className="font-mono text-[10.5px] text-slate-500">0ms routing</span>
            </div>
          </div>

          {/* Waveguide 1: Input -> Center Core */}
          <div className="relative h-14 flex items-center justify-center select-none pointer-events-none">
            <svg viewBox="0 0 56 44" className="w-full h-11 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id={trunkGradId} x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#818cf8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.78" />
                </linearGradient>
              </defs>
              <line
                x1="2"
                y1="22"
                x2="54"
                y2="22"
                stroke={`url(#${trunkGradId})`}
                strokeWidth="1.5"
                strokeDasharray={animate ? "4 5" : "2 4"}
              >
                {animate && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="18"
                    to="0"
                    dur="1.8s"
                    repeatCount="indefinite"
                  />
                )}
              </line>
              <circle cx="4" cy="22" r="2.2" fill="#818cf8" fillOpacity="0.85" />
              <circle cx="52" cy="22" r="2.2" fill="#a78bfa" fillOpacity="0.9" />
            </svg>
          </div>

          {/* Stage 2: Compact Centered Strategy Core */}
          <div className="relative overflow-hidden rounded-xl border border-violet-400/22 bg-gradient-to-b from-[#13172b]/90 to-[#0d101e]/92 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col items-center justify-center text-center min-w-0">
            <div className="relative flex size-10 items-center justify-center shrink-0">
              <svg viewBox="0 0 48 48" className="absolute inset-0 size-10" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="none"
                  stroke={strategyInfo.ringOuter}
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="15"
                  fill={strategyInfo.ringInnerFill}
                  stroke={strategyInfo.ringInnerStroke}
                  strokeWidth="1.2"
                />
              </svg>
              <span className={cn("material-symbols-outlined relative z-10 text-[18px]", strategyInfo.iconClass)}>
                {strategyInfo.icon}
              </span>
            </div>

            <div className="mt-2 min-w-0 w-full">
              <div className="text-[10.5px] font-medium text-violet-300/80">
                Lõi điều phối
              </div>
              <div className="mt-0.5 text-[13.5px] font-semibold text-white truncate">
                {strategyInfo.label}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">
                {strategyInfo.desc}
              </p>
            </div>

            <div className="mt-3 flex items-center justify-center gap-2">
              <span className="inline-flex items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[10.5px] text-slate-300">
                {models.length} nhánh
              </span>
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    safePlayHudSound("click");
                    onEdit(selectedCombo);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-400/26 bg-violet-500/12 px-2.5 py-1 text-[11px] font-medium text-violet-100 transition-colors hover:border-violet-400/42 hover:bg-violet-500/20 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[13px]">edit</span>
                  <span>Chỉnh sửa</span>
                </button>
              )}
            </div>
          </div>

          {/* Waveguide 2: Center Core -> Right Model Slots */}
          <div
            className="relative flex items-center justify-center select-none pointer-events-none"
            style={{ height: `${splitterViewHeight}px` }}
          >
            <svg
              viewBox={`0 0 96 ${splitterViewHeight}`}
              className="w-full h-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={branchPrimaryGradId} x1="0%" y1="50%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={primaryColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={primaryColor} stopOpacity="0.85" />
                </linearGradient>
                <linearGradient id={branchSecondaryGradId} x1="0%" y1="50%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.82" />
                </linearGradient>
                <linearGradient id={branchTertiaryGradId} x1="0%" y1="50%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={tertiaryColor} stopOpacity="0.40" />
                  <stop offset="100%" stopColor={tertiaryColor} stopOpacity="0.75" />
                </linearGradient>
              </defs>

              <circle cx="4" cy={splitterMidY} r="2.5" fill={primaryColor} fillOpacity="0.9" />

              {/* Branch #1 */}
              <path
                d={desktopBranch1Path}
                fill="none"
                stroke={`url(#${branchPrimaryGradId})`}
                strokeWidth="1.5"
                strokeDasharray={animate ? "4 5" : "2 4"}
              >
                {animate && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="18"
                    to="0"
                    dur="1.8s"
                    repeatCount="indefinite"
                  />
                )}
              </path>
              <circle cx="92" cy="34" r="2.2" fill={primaryColor} fillOpacity="0.9" />

              {/* Branch #2 */}
              {(secondaryModel || !hasThreeBranches) && (
                <>
                  <path
                    d={desktopBranch2Path}
                    fill="none"
                    stroke={`url(#${branchSecondaryGradId})`}
                    strokeWidth="1.5"
                    strokeOpacity={secondaryModel ? "0.9" : "0.35"}
                    strokeDasharray={animate && secondaryModel ? "4 5" : "2 4"}
                  >
                    {animate && secondaryModel && (
                      <animate
                        attributeName="stroke-dashoffset"
                        from="18"
                        to="0"
                        dur="2.1s"
                        repeatCount="indefinite"
                      />
                    )}
                  </path>
                  <circle
                    cx="92"
                    cy={hasThreeBranches ? splitterMidY : 114}
                    r="2.2"
                    fill={secondaryColor}
                    fillOpacity={secondaryModel ? "0.88" : "0.35"}
                  />
                </>
              )}

              {/* Branch #3 */}
              {hasThreeBranches && (
                <>
                  <path
                    d={desktopBranch3Path}
                    fill="none"
                    stroke={`url(#${branchTertiaryGradId})`}
                    strokeWidth="1.5"
                    strokeDasharray={animate ? "4 5" : "2 4"}
                  >
                    {animate && (
                      <animate
                        attributeName="stroke-dashoffset"
                        from="18"
                        to="0"
                        dur="2.4s"
                        repeatCount="indefinite"
                      />
                    )}
                  </path>
                  <circle cx="92" cy="182" r="2.2" fill={tertiaryColor} fillOpacity="0.82" />
                </>
              )}
            </svg>
          </div>

          {/* Stage 3: Balanced Horizontal Model Branch Cards */}
          <div className="flex flex-col gap-2.5 min-w-0">
            {visibleSlots.map((slot) => (
              <div
                key={slot.index}
                className={cn(
                  "rounded-xl border bg-[#101322]/85 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors flex items-center justify-between gap-3 min-w-0",
                  slot.cardClass
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
                        slot.badgeClass
                      )}
                    >
                      {slot.role}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "mt-1 truncate font-mono text-[12.5px] font-medium",
                      slot.model ? "text-white" : "text-slate-500"
                    )}
                    title={slot.model || "Chưa gán model dự phòng"}
                  >
                    {slot.model ? slot.parts.name : "Chưa gán dự phòng"}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {slot.model && (
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-slate-300">
                      {slot.parts.prefix}
                    </span>
                  )}
                  <span className={cn("size-2 rounded-full shrink-0", slot.dotClass)} />
                </div>
              </div>
            ))}

            {extraCount > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 text-[11px] text-slate-400">
                <span>+{extraCount} model dự phòng khác trong chuỗi</span>
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      safePlayHudSound("click");
                      onEdit(selectedCombo);
                    }}
                    className="font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                  >
                    Xem hết
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3. MOBILE & TABLET COMPACT STACK (< lg) */}
        <div className="lg:hidden flex flex-col gap-2.5 rounded-xl border border-white/[0.07] bg-black/22 p-3 min-w-0">
          {/* Mobile Stage 1 */}
          <div className="rounded-xl border border-white/[0.09] bg-[#101322]/85 p-3 flex items-center justify-between gap-2.5 min-w-0">
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium text-slate-400">
                Endpoint gọi vào · /v1/chat/completions
              </div>
              <code className="mt-1 block truncate font-mono text-xs text-white">
                <span className="text-slate-500">model: </span>
                <span className="font-semibold">&quot;{selectedCombo.name}&quot;</span>
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onCopy?.(selectedCombo.name, copyKey);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-violet-400/35 hover:text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">
                {isCopied ? "check" : "content_copy"}
              </span>
              <span>{isCopied ? "Đã chép" : "Chép"}</span>
            </button>
          </div>

          {/* Mobile Stage 2 */}
          <div className="rounded-xl border border-violet-400/22 bg-[#13172b]/85 px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/12">
                <span className={cn("material-symbols-outlined text-[16px]", strategyInfo.iconClass)}>
                  {strategyInfo.icon}
                </span>
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {strategyInfo.label}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {strategyInfo.desc}
                </div>
              </div>
            </div>
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onEdit(selectedCombo);
                }}
                className="shrink-0 rounded-lg border border-violet-400/26 bg-violet-500/12 px-2.5 py-1 text-[11px] font-medium text-violet-100 cursor-pointer"
              >
                Sửa
              </button>
            )}
          </div>

          {/* Mobile Stage 3 */}
          <div className="flex flex-col gap-2">
            {visibleSlots
              .filter((s) => s.model)
              .map((slot) => (
                <div
                  key={slot.index}
                  className={cn(
                    "rounded-xl border bg-[#101322]/85 px-3 py-2 flex items-center justify-between gap-2.5 min-w-0",
                    slot.cardClass
                  )}
                >
                  <div className="min-w-0">
                    <span
                      className={cn(
                        "inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
                        slot.badgeClass
                      )}
                    >
                      {slot.role}
                    </span>
                    <div className="mt-1 truncate font-mono text-xs font-medium text-white">
                      {slot.parts.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {slot.parts.prefix}
                    </span>
                    <span className={cn("size-2 rounded-full", slot.dotClass)} />
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </section>
  );
}
