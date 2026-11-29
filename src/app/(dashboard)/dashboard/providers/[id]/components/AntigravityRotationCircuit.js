"use client";

import { useState } from "react";
import Link from "next/link";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const TIER_PILLS = [
  { id: "all", label: "Tất cả" },
  { id: "pro", label: "Pro" },
  { id: "ultra", label: "Ultra" },
  { id: "plus", label: "Plus" },
  { id: "free", label: "Miễn phí" },
];

/**
 * Optical Signal Rail for /dashboard/providers/antigravity.
 * Rebuilt as a spacious 4-station optical track with zero text clipping.
 */
export default function AntigravityRotationCircuit({
  connections = [],
  tierCounts = {},
  antigravityTierFilter = "all",
  onSelectTierFilter,
  providerStrategy = null,
  onToggleRoundRobin,
}) {
  const [activeStation, setActiveStation] = useState(null);

  const activeConnections = connections.filter((c) => c.isActive !== false);
  const healthyCount = activeConnections.filter(
    (c) =>
      !c.validationBlocked &&
      !c.providerSpecificData?.validationBlocked &&
      c.testStatus !== "error" &&
      c.testStatus !== "unavailable"
  ).length;
  const issueCount = activeConnections.length - healthyCount;

  const isRoundRobin = providerStrategy === "round-robin";
  const isSoonestReset = providerStrategy === "soonest-reset";
  const strategyTitle = isRoundRobin
    ? "Xoay vòng Round-Robin"
    : isSoonestReset
      ? "Reset sớm nhất"
      : "Ưu tiên mặc định";

  return (
    <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Background ambient optical glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-1/4 size-72 rounded-full bg-sky-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/4 size-72 rounded-full bg-indigo-500/10 blur-3xl"
      />

      {/* Rail Control Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex size-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
          </span>
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-text-main">
            Mạch tín hiệu quang học điều phối tài khoản
          </h2>
          <span className="glass-well rounded-full px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-300">
            {activeConnections.length}/{connections.length} tài khoản đang bật
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
              healthyCount > 0
                ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                : issueCount > 0
                  ? "border-rose-400/35 bg-rose-400/12 text-rose-300"
                  : "border-sky-400/35 bg-sky-400/12 text-sky-300"
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                healthyCount > 0 ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : issueCount > 0 ? "bg-rose-400" : "bg-sky-400"
              )}
            />
            <span>{strategyTitle}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              playHudSound("toggle");
              onToggleRoundRobin?.();
            }}
            className="glass-well inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 px-3 py-1 text-xs font-semibold text-sky-200 hover:border-sky-400/60 hover:bg-sky-400/15 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">sync_alt</span>
            <span>{isRoundRobin ? "Tắt Round-Robin" : "Bật Round-Robin"}</span>
          </button>
        </div>
      </div>

      {/* 4 Optical Station Cards */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Station 01: Lưu lượng */}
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
              Lưu lượng
            </span>
            <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-sky-400/35 bg-sky-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-sky-400">bolt</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-main leading-snug">
                Yêu cầu Antigravity
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {connections.length} hồ sơ liên kết trong cụm
              </p>
            </div>
          </div>

          <div className="glass-panel rounded-xl px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-text-muted">Đang kích hoạt</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-300">
              {activeConnections.length} tài khoản
            </span>
          </div>
        </div>

        {/* Station 02: Điều phối */}
        <div
          onMouseEnter={() => setActiveStation(1)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 1 ? "border-indigo-400/60 shadow-[0_8px_24px_-8px_rgba(99,102,241,0.3)]" : "border-white/10 hover:border-indigo-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-300">
              TRẠM 02
            </span>
            <span className="text-[11px] font-semibold text-indigo-300 tracking-wide uppercase">
              Điều phối
            </span>
            <span className="size-2 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-indigo-400/35 bg-indigo-500/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-indigo-400">sync_alt</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-main leading-snug">
                {strategyTitle}
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {isRoundRobin ? "Luân chuyển tải đều qua các tài khoản" : "Thử tài khoản theo độ ưu tiên"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playHudSound("toggle");
              onToggleRoundRobin?.();
            }}
            className="glass-panel hover:bg-white/10 rounded-xl px-3 py-2 flex items-center justify-between text-xs transition-colors cursor-pointer"
          >
            <span className="text-text-muted">Chế độ</span>
            <span className="font-semibold text-sky-300 flex items-center gap-1">
              <span>{isRoundRobin ? "Đang bật Round-Robin" : "Mặc định (Ưu tiên)"}</span>
              <span className="material-symbols-outlined text-[14px]">tune</span>
            </span>
          </button>
        </div>

        {/* Station 03: Phân tầng */}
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
              Phân tầng
            </span>
            <span className="size-2 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)] ml-auto" />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-sky-400/35 bg-sky-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-sky-400">workspace_premium</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-main leading-snug">
                Lọc nhanh theo gói
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                Tách biệt lưu lượng Pro, Ultra và Plus
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {TIER_PILLS.map((tier) => {
              const count = tierCounts?.[tier.id] ?? 0;
              if (tier.id !== "all" && count === 0) return null;
              const active = antigravityTierFilter === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    onSelectTierFilter?.(tier.id);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-sky-400/60 bg-sky-400/20 text-sky-200 shadow-xs"
                      : "border-white/10 bg-white/[0.02] text-text-muted hover:text-text-main hover:border-sky-400/30"
                  )}
                >
                  <span>{tier.label}</span>
                  <span className="font-mono text-[10px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Station 04: Tình trạng */}
        <div
          onMouseEnter={() => setActiveStation(3)}
          onMouseLeave={() => setActiveStation(null)}
          className={cn(
            "glass-well rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all duration-200",
            activeStation === 3 ? "border-emerald-400/60 shadow-[0_8px_24px_-8px_rgba(52,211,153,0.3)]" : "border-white/10 hover:border-emerald-400/35"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              TRẠM 04
            </span>
            <span className="text-[11px] font-semibold text-emerald-300 tracking-wide uppercase">
              Tình trạng
            </span>
            <span
              className={cn(
                "size-2 rounded-full ml-auto",
                healthyCount > 0 ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : "bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.8)]"
              )}
            />
          </div>

          <div className="flex items-start gap-3">
            <div className="size-9 rounded-xl border border-emerald-400/35 bg-emerald-400/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] text-emerald-400">verified</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-main leading-snug">
                Sẵn sàng: {healthyCount} tài khoản
              </p>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {issueCount > 0 ? `${issueCount} tài khoản cảnh báo / lỗi 403` : "Tất cả tài khoản hoạt động ổn định"}
              </p>
            </div>
          </div>

          <div className="glass-panel rounded-xl px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-text-muted">Chi tiết hạn mức</span>
            <Link
              href="/dashboard/quota?provider=antigravity"
              onClick={() => playHudSound("click")}
              className="font-semibold text-sky-300 hover:underline flex items-center gap-1"
            >
              <span>Bảng Quota</span>
              <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
