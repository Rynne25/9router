"use client";

import { useState } from "react";
import { cn } from "@/shared/utils/cn";

const THINKING_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "low", label: "Low (Nhanh)" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High (Sâu)" },
];

const SOURCE_TOGGLES = [
  { key: "consoleLogs", label: "Lớp 1 · Console Logs", desc: "Lỗi error/warn & stack trace server" },
  { key: "requestErrors", label: "Lớp 2 · Request & Lỗi API", desc: "HTTP 4xx/5xx/429 & độ trễ p95" },
  { key: "providers", label: "Lớp 3 · Tài khoản Provider", desc: "OAuth hết hạn, cooldown, provider sập" },
  { key: "sidecars", label: "Lớp 4 · Hạ tầng & Sidecar", desc: "MITM, Headroom, PXPIPE, Tunnel, AIStudio2API, RAM" },
];

export default function WatchdogConfigPanel({
  config,
  saving,
  onSave,
  onOpenModelPicker,
}) {
  const [draft, setDraft] = useState(() => ({
    enabled: config?.enabled !== false,
    checkIntervalSec: Number(config?.checkIntervalSec || 90),
    periodicSummaryMin: Number(config?.periodicSummaryMin || 0),
    cooldownMin: Number(config?.cooldownMin || 15),
    model: config?.model || "gemini-3.8-flash",
    thinkingLevel: config?.thinkingLevel || "low",
    fallbackModel: config?.fallbackModel || "",
    sources: {
      consoleLogs: config?.sources?.consoleLogs !== false,
      requestErrors: config?.sources?.requestErrors !== false,
      providers: config?.sources?.providers !== false,
      sidecars: config?.sources?.sidecars !== false,
    },
  }));

  const updateField = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));
  const toggleSource = (key) =>
    setDraft((prev) => ({
      ...prev,
      sources: { ...prev.sources, [key]: !prev.sources[key] },
    }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(draft);
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-i18n-skip="true"
      className="glass-elevated rounded-2xl p-4 sm:p-5 space-y-5 border border-white/[0.10]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-text-main">Cấu hình AI Watchdog</h2>
          <p className="text-xs text-text-muted">
            Mặc định gọi trực tiếp AIStudio2API (`gemini-3.8-flash`) không ghi vào request log để tránh vòng lặp tự giám sát.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => updateField("enabled", e.target.checked)}
            className="size-4 accent-[#6c93ff] rounded cursor-pointer"
          />
          <span className="text-xs font-medium text-text-main">Bật quét nền tự động</span>
        </label>
      </div>

      {/* Model & Cadence Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* Primary Model */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">Model giám sát chính</label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draft.model}
              onChange={(e) => updateField("model", e.target.value)}
              placeholder="gemini-3.8-flash"
              className="flex-1 min-w-0 h-9 rounded-xl glass-well px-3 text-xs font-mono text-text-main focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35"
            />
            <button
              type="button"
              onClick={() =>
                onOpenModelPicker("primary", draft.model, (pickedValue) => updateField("model", pickedValue))
              }
              className="h-9 shrink-0 rounded-xl border border-white/[0.10] bg-white/[0.05] px-2.5 text-xs font-medium text-text-main hover:bg-white/[0.10] transition-colors cursor-pointer"
            >
              Chọn
            </button>
          </div>
        </div>

        {/* Thinking Level */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">Mức độ suy nghĩ</label>
          <select
            value={draft.thinkingLevel}
            onChange={(e) => updateField("thinkingLevel", e.target.value)}
            className="w-full h-9 rounded-xl glass-well px-3 text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35 cursor-pointer"
          >
            {THINKING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#0d111d] text-white">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Fallback Model */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">
            Model dự phòng (tùy chọn khi AIStudio2API tắt)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draft.fallbackModel}
              onChange={(e) => updateField("fallbackModel", e.target.value)}
              placeholder="Để trống = dùng Rule-based cục bộ"
              className="flex-1 min-w-0 h-9 rounded-xl glass-well px-3 text-xs font-mono text-text-main placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35"
            />
            <button
              type="button"
              onClick={() =>
                onOpenModelPicker("fallback", draft.fallbackModel, (pickedValue) =>
                  updateField("fallbackModel", pickedValue)
                )
              }
              className="h-9 shrink-0 rounded-xl border border-white/[0.10] bg-white/[0.05] px-2.5 text-xs font-medium text-text-main hover:bg-white/[0.10] transition-colors cursor-pointer"
            >
              Chọn
            </button>
            {draft.fallbackModel && (
              <button
                type="button"
                onClick={() => updateField("fallbackModel", "")}
                className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.10] bg-white/[0.04] text-text-muted hover:text-rose-300 cursor-pointer"
                title="Xóa model dự phòng"
              >
                <span className="material-symbols-outlined text-[15px]">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Local sweep interval */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">Chu kỳ quét cục bộ (0 token)</label>
          <select
            value={draft.checkIntervalSec}
            onChange={(e) => updateField("checkIntervalSec", Number(e.target.value))}
            className="w-full h-9 rounded-xl glass-well px-3 text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35 cursor-pointer"
          >
            <option value={30} className="bg-[#0d111d]">Mỗi 30 giây</option>
            <option value={60} className="bg-[#0d111d]">Mỗi 60 giây</option>
            <option value={90} className="bg-[#0d111d]">Mỗi 90 giây (Khuyến nghị)</option>
            <option value={180} className="bg-[#0d111d]">Mỗi 3 phút</option>
            <option value={300} className="bg-[#0d111d]">Mỗi 5 phút</option>
          </select>
        </div>

        {/* Optional Periodic Summary */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">Báo cáo tổng kết định kỳ</label>
          <select
            value={draft.periodicSummaryMin}
            onChange={(e) => updateField("periodicSummaryMin", Number(e.target.value))}
            className="w-full h-9 rounded-xl glass-well px-3 text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35 cursor-pointer"
          >
            <option value={0} className="bg-[#0d111d]">Tắt (Chỉ gọi AI khi có lỗi / bấm tay)</option>
            <option value={30} className="bg-[#0d111d]">Mỗi 30 phút</option>
            <option value={60} className="bg-[#0d111d]">Mỗi 1 giờ</option>
            <option value={180} className="bg-[#0d111d]">Mỗi 3 giờ</option>
          </select>
        </div>

        {/* Deduplication Cooldown */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-text-muted">Cooldown gộp lỗi trùng</label>
          <select
            value={draft.cooldownMin}
            onChange={(e) => updateField("cooldownMin", Number(e.target.value))}
            className="w-full h-9 rounded-xl glass-well px-3 text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35 cursor-pointer"
          >
            <option value={5} className="bg-[#0d111d]">5 phút</option>
            <option value={15} className="bg-[#0d111d]">15 phút (Khuyến nghị)</option>
            <option value={30} className="bg-[#0d111d]">30 phút</option>
            <option value={60} className="bg-[#0d111d]">60 phút</option>
          </select>
        </div>
      </div>

      {/* 4 Telemetry Source Toggles */}
      <div className="space-y-2">
        <div className="text-[11px] font-medium text-text-muted">Công tắc 4 lớp dữ liệu giám sát</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {SOURCE_TOGGLES.map((item) => {
            const on = Boolean(draft.sources[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleSource(item.key)}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer",
                  on
                    ? "border-[#6c93ff]/40 bg-[#6c93ff]/10 text-text-main"
                    : "border-white/[0.08] bg-white/[0.02] text-text-muted opacity-70 hover:opacity-100"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{item.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                      on ? "bg-emerald-500/20 text-emerald-200" : "bg-white/[0.07] text-text-subtle"
                    )}
                  >
                    {on ? "Bật" : "Tắt"}
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-text-subtle line-clamp-1">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#85a6ff]/40 bg-[#6c93ff]/22 px-4 text-xs font-semibold text-[#dbe7ff] hover:bg-[#6c93ff]/32 transition-colors cursor-pointer disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[15px]">save</span>
          <span>{saving ? "Đang lưu..." : "Lưu cấu hình"}</span>
        </button>
      </div>
    </form>
  );
}
