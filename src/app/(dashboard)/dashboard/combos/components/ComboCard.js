"use client";

import { memo, useState } from "react";
import Link from "next/link";
import { ModelSelectModal, CapacityBadges, Select, Badge, SmartPolicyModal } from "@/shared/components";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import { STRATEGY_OPTIONS, getPolicyBadgeLabel, getRouterModelStatus, fmtK } from "../constants";

function ComboCard({
  combo,
  getCaps,
  comboByName = {},
  activeProviders = [],
  copied,
  onCopy,
  onEdit,
  onDelete,
  strategy = {},
  onSetStrategy,
  selected = false,
  onToggleSelect,
}) {
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showRouterSelect, setShowRouterSelect] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  const current = strategy.fallbackStrategy || "fallback";
  const judge = strategy.judgeModel || "";
  const routerModel = strategy.routerModel || "";
  const isFusion = current === "fusion";
  const isSmart = current === "smart";

  const comboCaps = aggregateComboCapabilities(combo.models, comboByName, getCaps);
  const routerStatus = isSmart ? getRouterModelStatus(routerModel, activeProviders) : null;
  const policyLabel = isSmart ? getPolicyBadgeLabel(strategy) : null;

  return (
    <div
      className={`glass-panel group rounded-2xl p-4 transition-all duration-200 ${
        selected ? "border-sky-400/60 bg-sky-400/[0.05] shadow-[0_8px_28px_-10px_rgba(56,189,248,0.3)]" : "hover:border-sky-400/35"
      }`}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <label className="flex shrink-0 items-center pt-1 sm:pt-0 cursor-pointer" title="Chọn combo">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelect}
              onClick={(e) => e.stopPropagation()}
              className="size-4 rounded border-white/20 text-sky-400 focus:ring-sky-400"
              aria-label={`Chọn ${combo.name}`}
            />
          </label>

          <div className="size-9 rounded-xl bg-gradient-to-br from-sky-400/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-sky-300 text-[18px]">layers</span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <code className="block truncate font-mono text-sm font-semibold text-text-main">{combo.name}</code>
            </div>
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
              {combo.models.length === 0 ? (
                <span className="text-xs text-text-muted italic">Chưa có model</span>
              ) : (
                combo.models.slice(0, 3).map((model, index) => (
                  <code
                    key={`${model}-${index}`}
                    className="glass-well inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 font-mono text-xs text-text-main"
                  >
                    <span
                      className={`rounded px-1 text-[10px] font-semibold ${
                        index === 0 ? "bg-sky-400/20 text-sky-300" : "bg-white/10 text-text-muted"
                      }`}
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
                ))
              )}
              {combo.models.length > 3 && (
                <span className="glass-well rounded-md px-1.5 py-0.5 text-[10.5px] font-mono text-text-muted">+{combo.models.length - 3} model nữa</span>
              )}
            </div>

            {comboCaps && (
              <div className="mt-1.5 flex items-center gap-2 text-[10.5px] font-mono tabular-nums text-text-muted">
                <span>ctx: {fmtK(comboCaps.contextWindow)}</span>
                <span className="opacity-40">·</span>
                <span>max out: {fmtK(comboCaps.maxOutput)}</span>
              </div>
            )}

            {isFusion && (
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                <span className="text-text-muted font-medium">Giám khảo (Judge):</span>
                <button
                  type="button"
                  onClick={() => setShowJudgeSelect(true)}
                  className="glass-well inline-flex max-w-full items-center gap-1 rounded-lg border border-dashed border-sky-400/40 px-2 py-0.5 font-mono text-[11px] text-sky-300 hover:border-sky-400 transition-colors cursor-pointer"
                  title="Chọn model tổng hợp phản hồi từ hội đồng"
                >
                  <span className="material-symbols-outlined text-[13px]">gavel</span>
                  <span className="truncate">{judge || `Tự động — ${combo.models[0] || "model đầu tiên"}`}</span>
                </button>
                {judge && (
                  <button
                    type="button"
                    onClick={() => onSetStrategy({ judgeModel: "" })}
                    className="p-0.5 rounded text-text-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    title="Đặt lại về tự động"
                  >
                    <span className="material-symbols-outlined text-[13px]">close</span>
                  </button>
                )}
              </div>
            )}

            {isSmart && routerStatus && (
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                <span className="text-text-muted font-medium">Router AI:</span>
                <button
                  type="button"
                  onClick={() => setShowRouterSelect(true)}
                  className="glass-well inline-flex max-w-full items-center gap-1 rounded-lg border border-dashed border-indigo-400/40 px-2 py-0.5 font-mono text-[11px] text-indigo-300 hover:border-indigo-400 transition-colors cursor-pointer"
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
                  <span className="inline-flex items-center gap-1">
                    <Badge variant="error" size="sm" dot>
                      {routerStatus.label}
                    </Badge>
                    <Link
                      href={`/dashboard/media-providers/systemone/${routerStatus.providerId}`}
                      className="text-[11px] text-sky-300 hover:underline font-medium"
                      title="Cấu hình trong Media Providers"
                    >
                      Cấu hình
                    </Link>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowPolicyModal(true)}
                  className="glass-well inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-text-main hover:border-sky-400/40 transition-colors cursor-pointer"
                  title="Cấu hình chính sách định tuyến và giữ cache prompt"
                >
                  <span className="material-symbols-outlined text-[13px] text-text-muted">tune</span>
                  <span className="font-medium">{policyLabel}</span>
                </button>
                {routerModel && (
                  <button
                    type="button"
                    onClick={() => onSetStrategy({ routerModel: "" })}
                    className="p-0.5 rounded text-text-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    title="Đặt lại router về tự động"
                  >
                    <span className="material-symbols-outlined text-[13px]">close</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3 sm:shrink-0">
          <div className="w-full sm:w-[220px]">
            <Select
              options={STRATEGY_OPTIONS}
              value={current}
              onChange={(e) => onSetStrategy({ fallbackStrategy: e.target.value })}
              selectClassName="py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 sm:flex">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy(combo.name, `combo-${combo.id}`);
              }}
              className="flex flex-col items-center rounded-lg px-2 py-1 text-text-muted transition-colors hover:bg-white/5 hover:text-sky-300 cursor-pointer"
              title="Sao chép tên combo"
            >
              <span className="material-symbols-outlined text-[18px]">
                {copied === `combo-${combo.id}` ? "check" : "content_copy"}
              </span>
              <span className="text-[10px] leading-tight">Sao chép</span>
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="flex flex-col items-center rounded-lg px-2 py-1 text-text-muted transition-colors hover:bg-white/5 hover:text-sky-300 cursor-pointer"
              title="Chỉnh sửa"
            >
              <span className="material-symbols-outlined text-[18px]">edit</span>
              <span className="text-[10px] leading-tight">Sửa</span>
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex flex-col items-center rounded-lg px-2 py-1 text-rose-400 transition-colors hover:bg-rose-500/10 cursor-pointer"
              title="Xóa"
            >
              <span className="material-symbols-outlined text-[18px]">delete</span>
              <span className="text-[10px] leading-tight">Xóa</span>
            </button>
          </div>
        </div>
      </div>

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
    </div>
  );
}

export default memo(ComboCard);
