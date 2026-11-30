"use client";

import { useState, useRef, useEffect } from "react";
import { playHudSound } from "@/shared/utils/hudAudio";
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

const STRATEGY_BADGES = [
  {
    name: "Ưu tiên Fallback",
    desc: "cạn #1 trước",
    tone: "border-sky-300/30 bg-sky-400/[0.13] text-sky-100",
    dot: "bg-sky-300",
  },
  {
    name: "Dự phòng tuần tự",
    desc: "#1 → #2",
    tone: "border-white/[0.12] bg-[rgba(14,22,48,0.75)] text-sky-200/90",
    dot: "bg-sky-400/80",
  },
  {
    name: "Xoay vòng",
    desc: "chia tải đều",
    tone: "border-emerald-300/25 bg-emerald-400/[0.10] text-emerald-200/95",
    dot: "bg-emerald-300",
  },
  {
    name: "Smart",
    desc: "System One",
    tone: "border-indigo-300/28 bg-indigo-400/[0.11] text-indigo-200/95",
    dot: "bg-indigo-300",
  },
  {
    name: "Fusion",
    desc: "hội đồng + giám khảo",
    tone: "border-indigo-300/30 bg-indigo-500/[0.13] text-indigo-100",
    dot: "bg-violet-300",
  },
];

const WORKSPACE_TABS = [
  {
    id: "pipelines",
    label: "Dây chuyền Combo",
    icon: "hub",
  },
  {
    id: "capacity",
    label: "Bộ điều hợp Dung lượng (Capacity Adapter)",
    icon: "tune",
  },
];

export default function ComboStrategyBar({
  combosCount = 0,
  uniqueModelsCount = 0,
  enabledCapacityCount = 0,
  activeTab = "pipelines",
  onTabChange,
  searchQuery = "",
  onSearchChange,
  onCreateClick,
  presetLoading = null,
  onGeneratePresets,
}) {
  const [presetsOpen, setPresetsOpen] = useState(false);
  const presetsRef = useRef(null);

  useEffect(() => {
    if (!presetsOpen) return undefined;
    const handlePointerDown = (e) => {
      if (presetsRef.current && !presetsRef.current.contains(e.target)) {
        setPresetsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setPresetsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [presetsOpen]);

  return (
    <header className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] [touch-action:pan-y]">
      {/* Signature Prismatic Edge Sheens */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      {/* Subtle Ambient Sapphire Refraction */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 55% 70% at 14% 0%, rgba(56,189,248,0.11), transparent 70%), radial-gradient(ellipse 45% 65% at 88% 15%, rgba(129,140,248,0.10), transparent 72%)",
        }}
        aria-hidden="true"
      />

      {/* Top Command Row */}
      <div className="relative z-10 flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
        {/* Left: Title + Live Telemetry Summary + Strategy Legend Chips */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-300/25 bg-sky-400/[0.10] text-sky-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.20)]">
              <span className="material-symbols-outlined text-[18px]">layers</span>
            </span>
            <h1 className="text-lg font-semibold tracking-tight text-text-main sm:text-xl">
              Kết hợp Model (Combos)
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/22 bg-[rgba(14,22,48,0.75)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-200/90">
              <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.8)]" />
              <span>
                {combosCount} combo đang hoạt động · {uniqueModelsCount} model tham gia
              </span>
            </span>
          </div>

          <p className="mt-1.5 text-xs text-slate-300/80 leading-relaxed">
            Gom nhiều model dưới một endpoint duy nhất với mạch điều phối quang học failover, xoay vòng, System One Smart và hội đồng Fusion.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            {STRATEGY_BADGES.map((item) => (
              <span
                key={item.name}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-colors",
                  item.tone
                )}
              >
                <span className={cn("size-1.5 rounded-full shrink-0", item.dot)} />
                <span className="font-semibold">{item.name}</span>
                <span className="opacity-75 hidden sm:inline">· {item.desc}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Right: Carved Sapphire Search + Quick Presets Trigger + Calm Ice-Blue Create Button */}
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto lg:shrink-0">
          {activeTab === "pipelines" && (
            <div className="relative w-full sm:w-60">
              <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-slate-400">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                placeholder="Tìm combo hoặc model..."
                aria-label="Tìm kiếm combo"
                className="w-full rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] py-2 pl-9 pr-8 text-xs text-text-main placeholder:text-slate-400/80 transition-colors focus:border-sky-300/45 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange?.("")}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-sky-200 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {onGeneratePresets && (
              <div ref={presetsRef} className="relative">
                <button
                  type="button"
                  disabled={Boolean(presetLoading)}
                  onClick={() => {
                    safePlayHudSound("click");
                    setPresetsOpen((prev) => !prev);
                  }}
                  aria-expanded={presetsOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.13] bg-[rgba(14,22,48,0.75)] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-300/35 hover:text-sky-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  title="Tạo nhanh bộ combo mẫu từ Cursor hoặc Claude"
                >
                  <span
                    className={cn(
                      "material-symbols-outlined text-[16px] text-sky-300",
                      presetLoading && "animate-spin"
                    )}
                  >
                    {presetLoading ? "progress_activity" : "auto_awesome"}
                  </span>
                  <span>Mẫu nhanh</span>
                  <span className="material-symbols-outlined text-[14px] text-slate-400">
                    expand_more
                  </span>
                </button>

                {presetsOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-30 mt-1.5 w-56 overflow-hidden rounded-xl border border-white/[0.14] bg-gradient-to-b from-[rgba(18,28,62,0.96)] to-[rgba(9,15,35,0.98)] p-1.5 backdrop-blur-xl shadow-[0_16px_36px_-8px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(186,230,253,0.18)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(presetLoading)}
                      onClick={() => {
                        setPresetsOpen(false);
                        safePlayHudSound("click");
                        onGeneratePresets("cursor");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-sky-400/[0.12] hover:text-sky-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px] text-sky-300">
                        terminal
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Mẫu Cursor Default</div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          Khởi tạo mã model chuẩn Cursor IDE
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(presetLoading)}
                      onClick={() => {
                        setPresetsOpen(false);
                        safePlayHudSound("click");
                        onGeneratePresets("claude");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-indigo-400/[0.12] hover:text-indigo-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px] text-indigo-300">
                        smart_toy
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Mẫu Claude Default</div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          Khởi tạo mã model chuẩn Claude Code
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                onCreateClick?.();
              }}
              className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/16 px-3.5 py-2 text-xs font-semibold text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.22)] transition-colors hover:border-sky-300/45 hover:bg-sky-400/24 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px] text-sky-200">add</span>
              <span>Tạo Combo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Hairline Workspace Tabs (0ms instant switch) */}
      <div
        role="tablist"
        aria-label="Không gian điều phối Combos"
        className="relative z-10 flex flex-wrap items-center gap-1 border-t border-white/[0.09] bg-[rgba(10,17,40,0.55)] px-3 sm:px-5 pt-1"
      >
        {WORKSPACE_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          const badgeValue =
            tab.id === "pipelines"
              ? combosCount
              : enabledCapacityCount > 0
                ? `${enabledCapacityCount}/2`
                : null;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (!isActive) safePlayHudSound("click");
                onTabChange?.(tab.id);
              }}
              className={cn(
                "relative inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer",
                isActive
                  ? "bg-white/[0.04] text-sky-100"
                  : "text-slate-400 hover:bg-white/[0.02] hover:text-slate-200"
              )}
            >
              <span
                className={cn(
                  "material-symbols-outlined text-[15px]",
                  isActive ? "text-sky-300" : "text-slate-400"
                )}
              >
                {tab.icon}
              </span>
              <span>
                {tab.id === "pipelines" ? `${tab.label} (${combosCount})` : tab.label}
              </span>
              {tab.id === "capacity" && badgeValue && (
                <span className="rounded-full border border-sky-300/25 bg-sky-400/15 px-1.5 py-[0.5px] font-mono text-[10px] tabular-nums text-sky-200">
                  {badgeValue}
                </span>
              )}
              {isActive && (
                <span
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-sky-300/85 via-indigo-400/65 to-transparent"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
}
