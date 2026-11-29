"use client";

import { useState } from "react";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const STRATEGY_META = {
  fallback: { label: "Dự phòng tuần tự", desc: "Thử lần lượt #1 → #2", accent: "cyan" },
  "priority-fallback": { label: "Ưu tiên Fallback", desc: "Cạn hết tài khoản #1 trước", accent: "cyan" },
  "round-robin": { label: "Xoay vòng đều", desc: "Luân phiên tải các model", accent: "emerald" },
  smart: { label: "Định tuyến Smart", desc: "System One điều phối", accent: "indigo" },
  fusion: { label: "Hợp nhất Fusion", desc: "Hội đồng + Giám khảo", accent: "indigo" },
};

function splitModelName(modelId) {
  if (!modelId) return { prefix: "model", name: "Chưa cấu hình" };
  const slashIdx = String(modelId).indexOf("/");
  if (slashIdx <= 0) return { prefix: "model", name: String(modelId) };
  return {
    prefix: String(modelId).slice(0, slashIdx),
    name: String(modelId).slice(slashIdx + 1),
  };
}

/**
 * Optical Signal Rail for /dashboard/combos.
 * Station 01: Combo Target
 * Station 02: Primary Model #1
 * Station 03: Fallback Model #2
 * Station 04: Final Stage / Circuit
 * Rebuilt with ZERO text clipping across all viewports.
 */
export default function ComboFlowCircuit({
  combos = [],
  filteredCombos = [],
  comboStrategies = {},
  copied,
  onCopy,
  onEdit,
}) {
  const [selectedComboId, setSelectedComboId] = useState(null);
  const [activeStation, setActiveStation] = useState(null);

  if (!Array.isArray(combos) || combos.length === 0) return null;

  const visibleList = filteredCombos.length > 0 ? filteredCombos : combos;
  const selectedCombo =
    visibleList.find((c) => c.id === selectedComboId) || visibleList[0] || combos[0];

  if (!selectedCombo) return null;

  const strategyKey = comboStrategies?.[selectedCombo.name]?.fallbackStrategy || "fallback";
  const strategyInfo = STRATEGY_META[strategyKey] || STRATEGY_META.fallback;
  const models = Array.isArray(selectedCombo.models) ? selectedCombo.models : [];
  const primary = splitModelName(models[0]);
  const second = splitModelName(models[1]);
  const third = splitModelName(models[2]);
  const extraCount = Math.max(0, models.length - 3);

  const switcherPills = visibleList.slice(0, 6);

  return (
    <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Background ambient optical glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-1/3 size-72 rounded-full bg-sky-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 size-72 rounded-full bg-indigo-500/10 blur-3xl"
      />

      {/* Rail Control Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex size-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
          </span>
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-text-main">
            Thác định tuyến quang học Combo
          </h2>
          <span className="glass-well rounded-full px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-300">
            {models.length} model trong chuỗi
          </span>
          <span className="rounded-full border border-sky-400/35 bg-sky-400/12 px-2.5 py-0.5 text-xs font-semibold text-sky-300">
            {strategyInfo.label}
          </span>
        </div>

        {switcherPills.length > 1 && (
          <div className="flex items-center gap-1.5 rounded-xl p-1 glass-well overflow-x-auto">
            {switcherPills.map((combo) => {
              const active = combo.id === selectedCombo.id;
              return (
                <button
                  key={combo.id}
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    setSelectedComboId(combo.id);
                  }}
                  className={cn(
                    "max-w-[150px] truncate rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer",
                    active
                      ? "bg-sky-400 text-slate-950 shadow-xs"
                      : "text-text-muted hover:text-text-main hover:bg-white/5"
                  )}
                  title={combo.name}
                >
                  {combo.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4 Optical Station Cards */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Station 01: Combo Target */}
        <div
          onMouseEnter={() => setActiveStation(0)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 0 ? "border-sky-400/60 shadow-[0_8px_24px_-8px_rgba(56,189,248,0.3)]" : "border-white/10 hover:border-sky-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
              TRẠM 01
            </span>
            <span className="text-[11px] font-semibold text-sky-300 tracking-wide uppercase">
              Combo Target
            </span>
            <span className="size-2 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-sky-400/35 bg-sky-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-sky-400">layers</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-mono text-sm font-semibold text-text-main leading-snug">
                {selectedCombo.name}
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                Chiến lược: {strategyInfo.label}
              </p>
            </div>
          </div>

          <div className="glass-panel rounded-xl px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-text-muted">Định danh API</span>
            <button
              type="button"
              onClick={() => {
                playHudSound("click");
                onCopy?.(selectedCombo.name, `combo-flow-${selectedCombo.id}`);
              }}
              className="font-semibold text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">
                {copied === `combo-flow-${selectedCombo.id}` ? "check" : "content_copy"}
              </span>
              <span>{copied === `combo-flow-${selectedCombo.id}` ? "Đã chép" : "Sao chép"}</span>
            </button>
          </div>
        </div>

        {/* Station 02: Primary Model #1 */}
        <div
          onMouseEnter={() => setActiveStation(1)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 1 ? "border-emerald-400/60 shadow-[0_8px_24px_-8px_rgba(52,211,153,0.3)]" : "border-white/10 hover:border-emerald-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              TRẠM 02
            </span>
            <span className="text-[11px] font-semibold text-emerald-300 tracking-wide uppercase">
              Primary Model #1
            </span>
            <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-emerald-400/35 bg-emerald-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-emerald-400">bolt</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-mono text-sm font-semibold text-text-main leading-snug">
                {models[0] ? primary.name : "Chưa có model #1"}
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {models[0] ? `Nhà cung cấp: ${primary.prefix}` : "Vui lòng thêm ít nhất 1 model"}
              </p>
            </div>
          </div>

          <div className="glass-panel rounded-xl px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-text-muted">Trạng thái</span>
            <span className="font-semibold text-emerald-300">Tiếp nhận đầu tiên</span>
          </div>
        </div>

        {/* Station 03: Fallback Model #2 */}
        <div
          onMouseEnter={() => setActiveStation(2)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 2 ? "border-sky-400/60 shadow-[0_8px_24px_-8px_rgba(56,189,248,0.3)]" : "border-white/10 hover:border-sky-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
              TRẠM 03
            </span>
            <span className="text-[11px] font-semibold text-sky-300 tracking-wide uppercase">
              Fallback Model #2
            </span>
            <span className="size-2 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-sky-400/35 bg-sky-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-sky-400">
                {models[1] ? "alt_route" : "add_circle"}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-mono text-sm font-semibold text-text-main leading-snug">
                {models[1] ? second.name : "+ Thêm dự phòng"}
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {models[1] ? `Nhà cung cấp: ${second.prefix}` : "Kích hoạt khi model #1 quá tải/lỗi"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playHudSound("click");
              onEdit?.(selectedCombo);
            }}
            className="glass-panel hover:bg-white/10 rounded-xl px-3 py-2 flex items-center justify-between text-xs transition-colors cursor-pointer"
          >
            <span className="text-text-muted">Cấu hình #2</span>
            <span className="font-semibold text-sky-300 flex items-center gap-1">
              <span>{models[1] ? "Đổi model #2" : "Thêm ngay"}</span>
              <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
            </span>
          </button>
        </div>

        {/* Station 04: Final Stage / Circuit */}
        <div
          onMouseEnter={() => setActiveStation(3)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 3 ? "border-indigo-400/60 shadow-[0_8px_24px_-8px_rgba(99,102,241,0.3)]" : "border-white/10 hover:border-indigo-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-300">
              TRẠM 04
            </span>
            <span className="text-[11px] font-semibold text-indigo-300 tracking-wide uppercase">
              Final Stage
            </span>
            <span className="size-2 rounded-full bg-indigo-400 shadow-[0_0_6px_rgba(99,102,241,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-indigo-400/35 bg-indigo-500/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-indigo-400">shield</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-mono text-sm font-semibold text-text-main leading-snug">
                {models[2] ? third.name : "Tuyến chốt chặn"}
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {models[2]
                  ? extraCount > 0
                    ? `${third.prefix} (+${extraCount} model nữa)`
                    : `Nhà cung cấp: ${third.prefix}`
                  : `${models.length} model trong chuỗi`}
              </p>
            </div>
          </div>

          <div className="glass-panel rounded-xl px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-text-muted">Chỉnh sửa chuỗi</span>
            <button
              type="button"
              onClick={() => {
                playHudSound("click");
                onEdit?.(selectedCombo);
              }}
              className="font-semibold text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Chỉnh sửa</span>
              <span className="material-symbols-outlined text-[13px]">edit</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
