"use client";

import { memo } from "react";
import Button from "@/shared/components/Button";
import Input from "@/shared/components/Input";
import Modal from "@/shared/components/Modal";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { CLAUDE_CACHE_TTLS } from "../../endpoint/endpointConstants";
import {
  AUX_SUB_TABS,
  PLUGIN_FALLBACK_DESC,
  fmtCompact,
  fmtTime,
  extractLayerBadges,
} from "../tokenSaverPresets";

export function SoftSwitch({
  checked = false,
  onChange,
  disabled = false,
  label,
  size = "md",
  className,
}) {
  const isSm = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onChange) onChange(!checked);
      }}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 select-none",
        isSm ? "h-4 w-7" : "h-5 w-9",
        checked
          ? "border-sky-300/35 bg-sky-400/20 shadow-[0_0_12px_rgba(56,189,248,0.22)]"
          : "border-white/[0.10] bg-white/[0.05] hover:border-white/[0.18]",
        disabled && "opacity-40 cursor-not-allowed",
        className
      )}
      title={checked ? "Nhấp để tắt" : "Nhấp để bật"}
    >
      <span
        className={cn(
          "inline-block rounded-full shadow-sm transition-transform duration-200",
          isSm ? "size-2.5" : "size-3.5",
          checked
            ? cn("bg-sky-100", isSm ? "translate-x-3.5" : "translate-x-[18px]")
            : cn("bg-slate-400", isSm ? "translate-x-[2px]" : "translate-x-[2px]")
        )}
      />
    </button>
  );
}

export const TokenSaverAuxPluginsPanel = memo(function TokenSaverAuxPluginsPanel({
  activeAuxSubTab,
  setActiveAuxSubTab,
  promptSavedHint,
  handleCustomPromptSave,
  customPromptEnabled,
  handleCustomPromptToggle,
  customPrompt,
  setCustomPrompt,
  claudeCacheTtl,
  handleClaudeCacheTtl,
  pluginState,
  pluginActionBusy,
  handlePluginAction,
  pluginFeedback,
  showPluginLog,
  setShowPluginLog,
}) {
  return (
    <div className="space-y-4">
      {/* Segmented Sub-Tab Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div
          role="tablist"
          aria-label="Phân mục phụ trợ và Plugins"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.10] bg-white/[0.045] p-1"
        >
          {AUX_SUB_TABS.map((sub) => {
            const active = activeAuxSubTab === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  playHudSound("click");
                  setActiveAuxSubTab(sub.id);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  active
                    ? "bg-indigo-500/20 text-indigo-200 border border-indigo-400/45 shadow-[0_0_12px_rgba(99,102,241,0.2)]"
                    : "text-text-muted hover:text-text-main border border-transparent"
                )}
              >
                <span className="material-symbols-outlined text-[15px]">{sub.icon}</span>
                <span>{sub.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeAuxSubTab === "customPrompt" && (
        <div className="space-y-3.5">
          <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-bold text-text-main">
                Chỉ thị hệ thống tùy biến toàn cục
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Tự động chèn vào mọi yêu cầu, hoạt động độc lập với các tầng nén.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {promptSavedHint && (
                <span className="font-mono text-xs text-emerald-300 font-semibold whitespace-nowrap">
                  Đã lưu
                </span>
              )}
              <Button size="xs" variant="primary" onClick={handleCustomPromptSave}>
                Lưu prompt
              </Button>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {customPromptEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={customPromptEnabled}
                  onChange={handleCustomPromptToggle}
                  label="Bật hoặc tắt Prompt riêng"
                />
              </div>
            </div>
          </div>

          <textarea
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            onBlur={handleCustomPromptSave}
            rows={5}
            placeholder="Ví dụ: Luôn viết code sạch, ưu tiên sửa trực tiếp thay vì sinh mã mẫu giả định..."
            className="w-full rounded-xl border border-white/[0.12] bg-white/[0.045] p-3 font-mono text-xs text-text-main focus:outline-none focus:border-sky-400/60 shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)]"
          />
        </div>
      )}

      {activeAuxSubTab === "claudeCache" && (
        <div className="space-y-3.5">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-text-main">
              Thời hạn bộ nhớ đệm Anthropic Claude (Cache TTL)
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Kiểm soát thời gian giữ breakpoint hội thoại trên Prompt Cache của Anthropic.
            </p>
          </div>

          <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-3">
            {CLAUDE_CACHE_TTLS.map((opt) => {
              const isSelected = claudeCacheTtl === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleClaudeCacheTtl(opt.id)}
                  className={cn(
                    "text-left p-3.5 rounded-xl border transition-all cursor-pointer",
                    isSelected
                      ? "border-amber-400/50 bg-amber-500/12 shadow-[0_0_16px_rgba(251,191,36,0.14)]"
                      : "border-white/[0.09] bg-white/[0.035] hover:bg-sky-400/[0.06] hover:border-white/20"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-text-main">
                      {opt.label}
                    </span>
                    <span
                      className={cn(
                        "size-2 rounded-full shrink-0",
                        isSelected
                          ? "bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                          : "bg-white/20"
                      )}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-text-muted leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeAuxSubTab === "plugins" && (
        <div className="space-y-4">
          <div className="flex flex-col @[680px]:flex-row @[680px]:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-bold text-text-main">
                Trung tâm Plugin Antigravity &amp; MCP
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                {pluginState.smartPackNote ||
                  "Cài đặt nhanh bộ mở rộng tối ưu ngữ cảnh IDE chỉ với 1 chạm."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="xs"
                variant="primary"
                icon="bolt"
                loading={pluginActionBusy || pluginState.installing}
                onClick={() => handlePluginAction("install-smart-pack")}
              >
                Cài trọn gói thông minh
              </Button>
              <Button
                size="xs"
                variant="outline"
                icon="health_and_safety"
                disabled={pluginActionBusy || pluginState.installing}
                onClick={() => handlePluginAction("doctor")}
              >
                Kiểm tra (Doctor)
              </Button>
            </div>
          </div>

          {pluginFeedback && (
            <div
              className={cn(
                "rounded-xl border px-3.5 py-2.5 text-xs font-mono",
                pluginFeedback.ok
                  ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-300"
                  : "border-rose-400/40 bg-rose-500/12 text-rose-300"
              )}
            >
              {pluginFeedback.message}
            </div>
          )}

          {pluginState.loading ? (
            <div className="rounded-xl glass-well p-4 text-xs text-text-muted font-mono">
              Đang quét trạng thái Plugin Antigravity…
            </div>
          ) : (
            <div className="grid grid-cols-1 @[520px]:grid-cols-2 gap-3">
              {pluginState.plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="rounded-xl border border-white/[0.10] bg-white/[0.035] hover:bg-sky-400/[0.04] p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-text-main truncate">
                        {plugin.name || plugin.id}
                      </span>
                      {plugin.installed && (
                        <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 font-semibold shrink-0">
                          Đã cài
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-muted mt-1.5 leading-snug">
                      {plugin.summary ||
                        PLUGIN_FALLBACK_DESC[plugin.id] ||
                        "Plugin tối ưu Antigravity."}
                    </p>
                  </div>
                  <div className="flex items-center justify-end pt-2 border-t border-white/[0.06]">
                    <Button
                      size="xs"
                      variant={plugin.installed ? "danger" : "outline"}
                      loading={
                        (pluginActionBusy || pluginState.installing) &&
                        pluginState.currentPluginId === plugin.id
                      }
                      onClick={() =>
                        handlePluginAction(
                          plugin.installed ? "uninstall" : "install",
                          plugin.id
                        )
                      }
                    >
                      {plugin.installed ? "Gỡ" : "Cài đặt"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowPluginLog((v) => !v)}
              className="font-mono text-xs text-sky-300 hover:underline cursor-pointer"
            >
              {showPluginLog ? "Ẩn log cài đặt" : "Xem log cài đặt"}
            </button>
            {showPluginLog && (
              <pre className="mt-2 p-3 rounded-xl bg-white/[0.045] border border-white/[0.10] font-mono text-[11px] text-slate-200 max-h-40 overflow-auto whitespace-pre-wrap">
                {pluginState.logTail || "Chưa có log."}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export const TokenSaverLiveLogPanel = memo(function TokenSaverLiveLogPanel({
  recentLogs,
  impactLoading,
  onRefresh,
  onOpenSandbox,
}) {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="size-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <h3 className="text-sm sm:text-base font-bold text-text-main truncate">
            Nhật ký nén trực tiếp
          </h3>
          <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
            ({recentLogs.length} bản ghi)
          </span>
        </div>

        <Button
          size="xs"
          variant="outline"
          icon="refresh"
          loading={impactLoading}
          onClick={onRefresh}
        >
          Làm mới
        </Button>
      </div>

      {recentLogs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.14] bg-white/[0.045] py-8 px-4 flex flex-col items-center justify-center text-center gap-3">
          <div className="size-10 rounded-xl border border-sky-400/30 bg-sky-500/12 text-sky-300 flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">science</span>
          </div>
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-semibold text-text-main">
              Chưa có yêu cầu nén thực tế trong kỳ
            </p>
            <p className="text-xs text-text-muted">
              Chạy thử mẫu git diff, mảng JSON hoặc tool output lặp lại ngay trong X-Ray Sandbox.
            </p>
          </div>
          <Button
            size="sm"
            variant="primary"
            icon="science"
            onClick={onOpenSandbox}
          >
            Mở X-Ray Sandbox
          </Button>
        </div>
      ) : (
        <div
          className="space-y-1.5 max-h-[460px] overflow-y-auto custom-scrollbar pr-0.5 overscroll-contain touch-pan-y"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {recentLogs.map((item, idx) => {
            const modelName = item.model || item.resolvedModel || "model";
            const beforeTok = Number(item.tokensBeforeEst) || 0;
            const afterTok = Number(item.tokensAfterEst) || 0;
            const savedPct =
              typeof item.savedPct === "number"
                ? Math.round(item.savedPct)
                : beforeTok > 0
                  ? Math.round(((beforeTok - afterTok) / beforeTok) * 100)
                  : 0;
            const badges = extractLayerBadges(item);
            const ms = Math.round(Number(item.compressMs) || 0);

            return (
              <div
                key={`${item.ts || idx}-${idx}`}
                className="rounded-xl glass-well hover:border-white/[0.14] px-3 py-2 flex flex-col @[600px]:flex-row @[600px]:items-center justify-between gap-2 min-w-0 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="font-mono text-[10.5px] text-text-subtle tabular-nums shrink-0">
                    {fmtTime(item.ts)}
                  </span>
                  <span
                    className="font-mono text-xs font-semibold text-text-main truncate max-w-[160px]"
                    title={modelName}
                  >
                    {modelName}
                  </span>
                  <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                    {fmtCompact(beforeTok)} → {fmtCompact(afterTok)}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] font-bold px-1.5 py-0.5 rounded border tabular-nums shrink-0 whitespace-nowrap",
                      savedPct > 0
                        ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                        : "border-white/[0.09] bg-white/[0.04] text-text-muted"
                    )}
                  >
                    -{savedPct}%
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {badges.map((b) => (
                    <span
                      key={b}
                      className="rounded border border-sky-400/30 bg-sky-500/10 px-1.5 py-[1px] font-mono text-[10px] font-semibold text-sky-200"
                    >
                      {b}
                    </span>
                  ))}
                  <span className="font-mono text-[11px] text-text-muted tabular-nums ml-1">
                    {ms}ms
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

export const TokenSaverHeadroomModal = memo(function TokenSaverHeadroomModal({
  isOpen,
  onClose,
  headroomRunning,
  headroomStarting,
  headroomStatusLabel,
  headroomPortLabel,
  headroomUrl,
  setHeadroomUrl,
  handleHeadroomUrlBlur,
  headroomTimeoutMs,
  setHeadroomTimeoutMs,
  handleHeadroomTimeoutBlur,
  headroomTargetRatio,
  setHeadroomTargetRatio,
  handleHeadroomTargetRatioBlur,
  installLog,
  onRefreshStatus,
}) {
  return (
    <Modal
      isOpen={isOpen}
      title={headroomRunning ? "Quản lý Headroom Proxy" : "Cài đặt Headroom Proxy"}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 text-text-main">
        <div className="flex items-center justify-between text-sm">
          <span>Trạng thái Proxy</span>
          <span
            className={cn(
              "font-mono font-semibold",
              headroomRunning
                ? "text-emerald-300"
                : headroomStarting
                  ? "text-amber-300"
                  : "text-text-muted"
            )}
          >
            {headroomStatusLabel}
          </span>
        </div>

        {headroomRunning && (
          <a
            href="/api/headroom/proxy/dashboard"
            target="_blank"
            rel="noreferrer"
            className="w-full rounded-xl border border-white/15 px-4 py-2 text-center text-sm hover:bg-white/[0.06] font-mono"
          >
            Mở bảng điều khiển Headroom ({headroomPortLabel})
          </a>
        )}

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">URL Proxy</p>
          <Input
            value={headroomUrl}
            onChange={(e) => setHeadroomUrl(e.target.value)}
            onBlur={handleHeadroomUrlBlur}
            placeholder="http://localhost:8787"
            inputClassName="font-mono text-sm bg-white/[0.045] border-white/10"
          />
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Thời gian chờ (ms)</p>
          <Input
            value={String(headroomTimeoutMs)}
            onChange={(e) => setHeadroomTimeoutMs(e.target.value)}
            onBlur={handleHeadroomTimeoutBlur}
            placeholder="3000"
            inputClassName="font-mono text-sm bg-white/[0.045] border-white/10"
          />
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            Tỉ lệ giữ lại Kompress (--target-ratio)
          </p>
          <Input
            value={headroomTargetRatio}
            onChange={(e) => setHeadroomTargetRatio(e.target.value)}
            onBlur={handleHeadroomTargetRatioBlur}
            placeholder="Tự động (hoặc 0.4)"
            inputClassName="font-mono text-sm bg-white/[0.045] border-white/10"
          />
        </div>

        {installLog && (
          <pre className="max-h-36 overflow-auto p-2.5 font-mono text-xs rounded-xl bg-[rgba(12,15,23,0.82)] border border-white/10 text-slate-200 whitespace-pre-wrap">
            {installLog}
          </pre>
        )}

        <div className="flex items-center gap-2 pt-2">
          <Button
            onClick={onRefreshStatus}
            variant="outline"
            fullWidth
          >
            Kiểm tra lại
          </Button>
          <Button
            onClick={onClose}
            variant="primary"
            fullWidth
          >
            Xong
          </Button>
        </div>
      </div>
    </Modal>
  );
});
