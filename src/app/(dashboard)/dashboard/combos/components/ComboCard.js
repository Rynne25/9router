"use client";

import { memo, useState } from "react";
import Link from "next/link";
import { ModelSelectModal, CapacityBadges, Select, Badge, SmartPolicyModal } from "@/shared/components";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { STRATEGY_OPTIONS, getPolicyBadgeLabel, getRouterModelStatus, fmtK } from "../constants";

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

const STRATEGY_CHIP_META = {
  "priority-fallback": {
    label: "Ưu tiên Fallback",
    tone: "border-sky-300/30 bg-sky-400/[0.12] text-sky-100",
  },
  fallback: {
    label: "Dự phòng tuần tự",
    tone: "border-sky-300/22 bg-[rgba(14,22,48,0.75)] text-sky-200",
  },
  "round-robin": {
    label: "Xoay vòng",
    tone: "border-emerald-300/28 bg-emerald-400/[0.11] text-emerald-200",
  },
  smart: {
    label: "Smart",
    tone: "border-indigo-300/30 bg-indigo-400/[0.12] text-indigo-200",
  },
  fusion: {
    label: "Fusion",
    tone: "border-indigo-300/35 bg-indigo-500/[0.14] text-indigo-100",
  },
};

function ComboCard({
  combo,
  getCaps,
  comboByName = {},
  activeProviders = [],
  copied,
  onCopy,
  onEdit,
  onDuplicate,
  onDelete,
  strategy = {},
  onSetStrategy,
  selected = false,
  onToggleSelect,
  isCircuitActive = false,
  onSelectCircuit,
}) {
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showRouterSelect, setShowRouterSelect] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [expandedChain, setExpandedChain] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const current = strategy.fallbackStrategy || "fallback";
  const judge = strategy.judgeModel || "";
  const routerModel = strategy.routerModel || "";
  const isFusion = current === "fusion";
  const isSmart = current === "smart";

  const strategyChip = STRATEGY_CHIP_META[current] || STRATEGY_CHIP_META.fallback;
  const comboCaps = aggregateComboCapabilities(combo.models, comboByName, getCaps);
  const routerStatus = isSmart ? getRouterModelStatus(routerModel, activeProviders) : null;
  const policyLabel = isSmart ? getPolicyBadgeLabel(strategy) : null;

  const copyId = `combo-${combo.id}`;
  const isCopied = copied === copyId;
  const displayedModels = expandedChain ? combo.models : combo.models.slice(0, 4);
  const hiddenModelsCount = Math.max(0, combo.models.length - 4);

  const handleTestCombo = async (e) => {
    e.stopPropagation();
    if (testing) return;
    safePlayHudSound("click");
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: combo.name, kind: combo.kind || "llm" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        safePlayHudSound("confirm");
        setTestResult({ ok: true, latencyMs: data.latencyMs });
      } else {
        safePlayHudSound("alert");
        setTestResult({
          ok: false,
          latencyMs: data?.latencyMs,
          error: data?.error || `HTTP ${res.status}`,
        });
      }
    } catch (err) {
      safePlayHudSound("alert");
      setTestResult({ ok: false, error: err?.message || "Lỗi kết nối" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <article
      onClick={() => {
        if (onSelectCircuit) {
          safePlayHudSound("click");
          onSelectCircuit();
        }
      }}
      className={cn(
        "group relative overflow-hidden transform-gpu isolate rounded-2xl border bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 backdrop-blur-xl transition-colors duration-150 [touch-action:pan-y]",
        onSelectCircuit && "cursor-pointer",
        isCircuitActive
          ? "border-sky-300/45 shadow-[0_12px_32px_-8px_rgba(56,189,248,0.28),inset_0_1px_0_rgba(186,230,253,0.22)]"
          : selected
            ? "border-sky-400/40 shadow-[0_10px_28px_-6px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.18)]"
            : "border-white/[0.11] shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] hover:border-sky-300/30"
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
      {/* Left Prismatic Bar when active in Optical Circuit */}
      {isCircuitActive && (
        <span
          className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-sky-300 via-indigo-400/80 to-sky-400/20"
          aria-hidden="true"
        />
      )}

      {/* Top Row: Checkbox + Name + Copy + Strategy Chip + Capabilities + Strategy Select + Quiet Action Bar */}
      <div className="relative z-10 flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 flex-wrap">
          <label
            onClick={(e) => e.stopPropagation()}
            className="flex shrink-0 items-center cursor-pointer"
            title="Chọn combo để thao tác hàng loạt"
          >
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelect}
              className="size-4 rounded border-white/25 bg-[rgba(14,22,48,0.80)] text-sky-400 focus:ring-sky-400/40 cursor-pointer"
              aria-label={`Chọn ${combo.name}`}
            />
          </label>

          <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-300/25 bg-gradient-to-br from-sky-400/20 to-indigo-500/20 text-sky-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.18)]">
            <span className="material-symbols-outlined text-[17px]">layers</span>
          </div>

          {/* Combo Name + 1-click Copy */}
          <div className="inline-flex min-w-0 max-w-full items-center gap-1.5">
            <code className="truncate font-mono text-sm font-semibold text-text-main">
              {combo.name}
            </code>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                safePlayHudSound("click");
                onCopy?.(combo.name, copyId);
              }}
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                isCopied
                  ? "border-emerald-300/35 bg-emerald-400/15 text-emerald-200"
                  : "border-white/[0.10] bg-[rgba(14,22,48,0.75)] text-slate-300 hover:border-sky-300/35 hover:text-sky-100"
              )}
              title={isCopied ? "Đã sao chép tên combo" : "Sao chép tên combo"}
              aria-label={`Sao chép ${combo.name}`}
            >
              <span className="material-symbols-outlined text-[13px]">
                {isCopied ? "check" : "content_copy"}
              </span>
            </button>
          </div>

          {/* Strategy Chip */}
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              strategyChip.tone
            )}
          >
            <span>{strategyChip.label}</span>
          </span>

          {/* Capabilities Badges & Context Window */}
          {comboCaps && (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-white/[0.11] bg-[rgba(14,22,48,0.75)] px-2.5 py-0.5 text-[10.5px] font-mono tabular-nums text-slate-300">
              <CapacityBadges caps={comboCaps} />
              <span>ctx {fmtK(comboCaps.contextWindow)}</span>
              <span className="text-slate-500">·</span>
              <span>out {fmtK(comboCaps.maxOutput)}</span>
            </div>
          )}

          {/* Inline Test Feedback Pill */}
          {testResult && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setTestResult(null);
              }}
              title={testResult.ok ? "Nhấp để ẩn kết quả" : `${testResult.error} (Nhấp để đóng)`}
              className={cn(
                "inline-flex max-w-[240px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer",
                testResult.ok
                  ? "border-emerald-300/35 bg-emerald-400/15 text-emerald-200"
                  : "border-rose-300/35 bg-rose-500/15 text-rose-200"
              )}
            >
              <span className="material-symbols-outlined text-[13px] shrink-0">
                {testResult.ok ? "check_circle" : "error"}
              </span>
              <span className="truncate font-mono">
                {testResult.ok
                  ? `OK · ${testResult.latencyMs ?? 0}ms`
                  : testResult.error || "Lỗi kiểm tra"}
              </span>
            </span>
          )}
        </div>

        {/* Right Controls: Strategy Selector + Quiet Monochrome Action Bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:w-auto lg:justify-end lg:shrink-0"
        >
          <div className="w-full sm:w-[210px]">
            <Select
              options={STRATEGY_OPTIONS}
              value={current}
              onChange={(e) => onSetStrategy({ fallbackStrategy: e.target.value })}
              selectClassName="!bg-[rgba(14,22,48,0.80)] !border-white/[0.13] py-1.5 text-xs text-sky-50 hover:!border-sky-300/35"
              aria-label={`Chiến lược điều phối cho ${combo.name}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.11] bg-[rgba(14,22,48,0.75)] p-1">
            <button
              type="button"
              disabled={testing || combo.models.length === 0}
              onClick={handleTestCombo}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-sky-200 disabled:opacity-45 cursor-pointer"
              title="Kiểm tra phản hồi trực tiếp của combo"
            >
              <span
                className={cn(
                  "material-symbols-outlined text-[15px]",
                  testing && "animate-spin text-sky-300"
                )}
              >
                {testing ? "progress_activity" : "play_arrow"}
              </span>
              <span>Kiểm tra</span>
            </button>

            {isSmart && (
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  setShowPolicyModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-200/90 transition-colors hover:bg-indigo-400/15 hover:text-indigo-100 cursor-pointer"
                title="Chính sách định tuyến Smart & giữ cache phiên"
              >
                <span className="material-symbols-outlined text-[15px]">tune</span>
                <span>Chính sách Smart</span>
              </button>
            )}

            {onDuplicate && (
              <button
                type="button"
                onClick={() => {
                  safePlayHudSound("click");
                  onDuplicate();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-sky-200 cursor-pointer"
                title="Nhân bản combo này"
              >
                <span className="material-symbols-outlined text-[15px]">file_copy</span>
                <span>Nhân bản</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onEdit?.();
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-sky-200 cursor-pointer"
              title="Chỉnh sửa danh sách & thứ tự model"
            >
              <span className="material-symbols-outlined text-[15px]">edit</span>
              <span>Sửa</span>
            </button>

            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onDelete?.();
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
              title="Xóa combo"
            >
              <span className="material-symbols-outlined text-[15px]">delete</span>
              <span>Xóa</span>
            </button>
          </div>
        </div>
      </div>

      {/* Visual Model Chain Strip: Luminous Sapphire-Tinted Hardware Chips */}
      <div className="relative z-10 mt-3 flex min-w-0 flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-3">
        {combo.models.length === 0 ? (
          <span className="rounded-lg border border-dashed border-white/[0.14] bg-[rgba(14,22,48,0.75)] px-2.5 py-1 text-xs text-slate-400 italic">
            Chưa có model trong dây chuyền — bấm Sửa để thêm model
          </span>
        ) : (
          displayedModels.map((model, index) => (
            <div key={`${model}-${index}`} className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              {index > 0 && (
                <span
                  className="material-symbols-outlined text-[14px] text-sky-300/55 shrink-0"
                  aria-hidden="true"
                >
                  {isFusion ? "add" : "east"}
                </span>
              )}
              <code
                className={cn(
                  "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors",
                  index === 0
                    ? "border-emerald-300/28 bg-[rgba(14,30,54,0.82)] text-emerald-50 shadow-[inset_0_1px_0_rgba(167,243,208,0.12)]"
                    : "border-white/[0.13] bg-[rgba(14,22,48,0.78)] text-sky-50 shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]"
                )}
              >
                <span
                  className={cn(
                    "shrink-0 rounded px-1.5 py-[1px] text-[10px] font-semibold",
                    index === 0
                      ? "bg-emerald-400/20 text-emerald-200"
                      : "bg-sky-400/15 text-sky-200"
                  )}
                >
                  #{index + 1}
                </span>
                <span className="truncate">{model}</span>
                <CapacityBadges
                  caps={
                    comboByName[model]
                      ? aggregateComboCapabilities(comboByName[model], comboByName, getCaps)
                      : getCaps?.(model)
                  }
                />
              </code>
            </div>
          ))
        )}

        {combo.models.length > 4 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedChain((prev) => !prev);
            }}
            className="rounded-lg border border-sky-300/25 bg-[rgba(14,22,48,0.78)] px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-200 transition-colors hover:border-sky-300/45 hover:text-sky-100 cursor-pointer"
          >
            {expandedChain ? "Thu gọn" : `+${hiddenModelsCount} model nữa`}
          </button>
        )}
      </div>

      {/* Fusion Judge Sub-Strip */}
      {isFusion && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 mt-2.5 flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/[0.11] bg-[rgba(14,22,48,0.75)] px-3 py-2 text-xs"
        >
          <span className="font-medium text-slate-300">Giám khảo (Judge):</span>
          <button
            type="button"
            onClick={() => setShowJudgeSelect(true)}
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-dashed border-sky-300/35 bg-sky-400/[0.10] px-2.5 py-0.5 font-mono text-[11px] text-sky-200 hover:border-sky-300/55 transition-colors cursor-pointer"
            title="Chọn model tổng hợp phản hồi từ hội đồng"
          >
            <span className="material-symbols-outlined text-[13px]">gavel</span>
            <span className="truncate">{judge || `Tự động — ${combo.models[0] || "model đầu tiên"}`}</span>
          </button>
          {judge && (
            <button
              type="button"
              onClick={() => onSetStrategy({ judgeModel: "" })}
              className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
              title="Đặt lại về tự động"
            >
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          )}
        </div>
      )}

      {/* Smart Router AI Sub-Strip */}
      {isSmart && routerStatus && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 mt-2.5 flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/[0.11] bg-[rgba(14,22,48,0.75)] px-3 py-2 text-xs"
        >
          <span className="font-medium text-slate-300">Router AI:</span>
          <button
            type="button"
            onClick={() => setShowRouterSelect(true)}
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-dashed border-indigo-300/40 bg-indigo-400/[0.10] px-2.5 py-0.5 font-mono text-[11px] text-indigo-200 hover:border-indigo-300/60 transition-colors cursor-pointer"
            title="Chọn model System One quyết định điều phối"
          >
            <span className="material-symbols-outlined text-[13px]">psychology</span>
            <span className="truncate">{routerModel || "Tự động — oc/jev-1.13-free"}</span>
          </button>
          {routerStatus.ready ? (
            <Badge variant="success" size="sm" dot>
              {routerStatus.label}
            </Badge>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Badge variant="error" size="sm" dot>
                {routerStatus.label}
              </Badge>
              <Link
                href={`/dashboard/media-providers/systemone/${routerStatus.providerId}`}
                className="text-[11px] font-semibold text-sky-300 hover:underline"
                title="Cấu hình trong Media Providers"
              >
                Cấu hình
              </Link>
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowPolicyModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[11px] text-sky-100 hover:border-sky-300/35 transition-colors cursor-pointer"
            title="Cấu hình chính sách định tuyến và giữ cache prompt"
          >
            <span className="material-symbols-outlined text-[13px] text-sky-300">tune</span>
            <span className="font-medium">{policyLabel}</span>
          </button>
          {routerModel && (
            <button
              type="button"
              onClick={() => onSetStrategy({ routerModel: "" })}
              className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
              title="Đặt lại router về tự động"
            >
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          )}
        </div>
      )}

      {showJudgeSelect && (
        <ModelSelectModal
          isOpen={showJudgeSelect}
          onClose={() => setShowJudgeSelect(false)}
          onSelect={(m) => {
            onSetStrategy({ judgeModel: m?.value || "" });
            setShowJudgeSelect(false);
          }}
          activeProviders={activeProviders}
          title="Chọn Model Giám khảo (Judge)"
          addedModelValues={judge ? [judge] : []}
          closeOnSelect={true}
        />
      )}

      {showRouterSelect && (
        <ModelSelectModal
          isOpen={showRouterSelect}
          onClose={() => setShowRouterSelect(false)}
          onSelect={(m) => {
            onSetStrategy({ routerModel: m?.value || "" });
            setShowRouterSelect(false);
          }}
          activeProviders={activeProviders}
          title="Chọn Model System One Router"
          kindFilter="systemone"
          addedModelValues={routerModel ? [routerModel] : []}
          closeOnSelect={true}
        />
      )}

      {showPolicyModal && (
        <SmartPolicyModal
          isOpen={showPolicyModal}
          onClose={() => setShowPolicyModal(false)}
          comboName={combo.name}
          currentPolicy={strategy.smartPolicy || (strategy.sessionSticky === false ? "per-turn" : "smart")}
          currentThreshold={strategy.confidenceThreshold ?? 80}
          onSave={onSetStrategy}
        />
      )}
    </article>
  );
}

export default memo(ComboCard);
