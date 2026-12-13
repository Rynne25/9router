"use client";

import { memo, useMemo } from "react";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { ALIAS_TO_ID } from "@/shared/constants/providers";
import { playHudSound } from "@/shared/utils/hudAudio";

export function safePlayHudSound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking
    }
  });
}

export function getModelDisplayInfo(model) {
  const alias = (model.alias || "").toLowerCase();
  const name = model.name || model.alias || "";

  let badge = null;
  let badgeStyle = "";

  if (alias.includes("xhigh") || alias.includes("x-high") || name.toLowerCase().includes("x-high")) {
    badge = "X-High";
    badgeStyle = "bg-rose-500/10 text-rose-600 dark:text-rose-200/85 border-rose-500/25";
  } else if (alias.includes("extra")) {
    badge = "Extra";
    badgeStyle = "bg-rose-500/10 text-rose-600 dark:text-rose-200/85 border-rose-500/25";
  } else if (alias.includes("high") || name.toLowerCase().includes("(high)")) {
    badge = "High";
    badgeStyle = "bg-indigo-500/10 text-indigo-600 dark:text-indigo-200/85 border-indigo-500/25";
  } else if (alias.includes("medium") || name.toLowerCase().includes("(medium)")) {
    badge = "Medium";
    badgeStyle = "bg-sky-500/10 text-sky-600 dark:text-sky-200/90 border-sky-500/25";
  } else if (alias.includes("tiered") || name.toLowerCase().includes("(tiered)")) {
    badge = "Tiered";
    badgeStyle = "bg-amber-500/10 text-amber-600 dark:text-amber-200/80 border-amber-500/25";
  } else if (alias.includes("low") || name.toLowerCase().includes("(low)")) {
    badge = "Low";
    badgeStyle = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-200/85 border-emerald-500/25";
  } else if (alias.includes("thinking") || name.toLowerCase().includes("thinking")) {
    badge = "Thinking";
    badgeStyle = "bg-indigo-500/10 text-indigo-600 dark:text-indigo-200/85 border-indigo-500/25";
  } else if (alias.includes("image") || name.toLowerCase().includes("image")) {
    badge = "Ảnh";
    badgeStyle = "bg-sky-500/10 text-sky-600 dark:text-sky-200/90 border-sky-500/25";
  } else if (alias.includes("lite") || name.toLowerCase().includes("lite")) {
    badge = "Lite";
    badgeStyle = "bg-sky-500/10 text-sky-600 dark:text-sky-200/90 border-sky-500/25";
  } else if (alias.includes("orchestrator") || alias.includes("g1-pro")) {
    badge = "G1 Pro";
    badgeStyle = "bg-indigo-500/12 text-indigo-600 dark:text-indigo-200/85 border-indigo-500/25";
  }

  let shortName = name;
  if (alias.includes("carbon")) {
    shortName = alias.includes("orchestrator") ? "Orchestrator Carbon" : "Gemini 4 Carbon";
  } else if (alias.includes("argon")) {
    shortName = alias.includes("orchestrator") ? "Orchestrator Argon" : "Gemini 4 Argon";
  } else if (alias.includes("neon")) {
    shortName = alias.includes("orchestrator") ? "Orchestrator Neon" : "Gemini 4 Neon";
  } else if (alias.includes("hydrogen")) {
    shortName = "Gemini 4 Hydrogen";
  } else if (alias.includes("claude-opus-5-5-orchestrator")) {
    shortName = "Orchestrator Opus 5.5";
  } else if (alias.startsWith("gemini-3.5")) {
    shortName = "Gemini 3.5 Flash";
  } else if (alias.startsWith("gemini-3.1")) {
    shortName = "Gemini 3.1 Flash";
  } else if (alias.startsWith("claude-opus-5-5")) {
    shortName = "Claude Opus 5.5";
  } else if (alias.startsWith("claude-sonnet-5-5")) {
    shortName = "Claude Sonnet 5.5";
  } else if (alias.startsWith("claude-opus-4-6")) {
    shortName = "Claude Opus 4.6";
  } else if (alias.startsWith("claude-sonnet-4-6")) {
    shortName = "Claude Sonnet 4.6";
  } else if (alias.startsWith("claude-sonnet-5")) {
    shortName = "Claude Sonnet 5";
  } else if (alias.startsWith("claude-opus-4-5")) {
    shortName = "Claude Opus 4.5";
  } else if (alias.startsWith("claude-sonnet-4-5")) {
    shortName = "Claude Sonnet 4.5";
  } else if (alias.startsWith("claude-sonnet-4")) {
    shortName = "Claude Sonnet 4";
  } else if (alias.startsWith("claude-haiku")) {
    shortName = "Claude Haiku";
  } else {
    shortName = name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s*\/\s*Default/gi, "").trim();
  }

  return { shortName, badge, badgeStyle };
}

export const SLOT_LEVEL_LABELS = {
  none: "Tắt",
  minimal: "Min",
  low: "Low",
  medium: "Med",
  high: "High",
  xhigh: "XHigh",
  extra: "Extra",
  max: "Max",
  ultra: "Ultra",
  thinking: "Think",
};

export function parseTargetThinkingInfo(targetValue) {
  const raw = String(targetValue || "").trim();
  const slashIdx = raw.indexOf("/");
  if (slashIdx <= 0) return null;
  const providerAlias = raw.slice(0, slashIdx).trim();
  const modelPart = raw.slice(slashIdx + 1).trim();
  if (!modelPart || modelPart === "*") return null;

  const sufMatch = modelPart.match(/^(.*)\(([^()]+)\)\s*$/);
  const baseModelId = sufMatch ? sufMatch[1].trim() : modelPart;
  const currentLevel = sufMatch ? sufMatch[2].trim().toLowerCase() : "";
  const providerId = ALIAS_TO_ID?.[providerAlias] || providerAlias;
  const levels = getThinkingLevels(providerId, baseModelId);
  if (!Array.isArray(levels) || levels.length === 0) return null;

  return {
    baseTarget: `${providerAlias}/${baseModelId}`,
    currentLevel,
    levels,
  };
}

export const ModelSlotRow = memo(function ModelSlotRow({
  model,
  mappingValue,
  isStale,
  staleReason,
  isHidden,
  showHideButton,
  hasActiveProviders,
  onMappingChange,
  onMappingBlur,
  onResetToPassthrough,
  onOpenSelector,
  onQuickThinkingChange,
  onToggleHidden,
}) {
  const displayInfo = getModelDisplayInfo(model);
  const currentVal = (mappingValue || "").trim();
  const isMapped = Boolean(currentVal);
  const isPassthroughDefault = Boolean(
    model.defaultPassthrough || model.alias === "gemini-3.5-flash-lite"
  );
  const thinkingInfo = useMemo(() => parseTargetThinkingInfo(currentVal), [currentVal]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-3 flex flex-col gap-2 transition-all min-w-0 ${
        isHidden
          ? "border-white/[0.06] bg-white/[0.015] opacity-45 hover:opacity-80"
          : isStale
            ? "border-amber-500/40 bg-amber-500/[0.06]"
            : isMapped
              ? "border-border bg-surface-2 shadow-xs hover:border-primary/45"
              : "border-border-subtle bg-surface hover:border-border"
      }`}
    >
      {/* Signature optical accent hairline */}
      <span
        className={`pointer-events-none absolute inset-y-0 left-0 w-0.5 ${
          isStale
            ? "bg-amber-400"
            : isMapped
              ? "bg-primary"
              : "bg-border-subtle"
        }`}
        aria-hidden="true"
      />
      {/* Top Row: Indicator + Model Name + Subtle Badge + Mono Alias */}
      <div className="flex flex-col gap-0.5 min-w-0" title={`${model.name} (${model.alias})`}>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`size-1.5 rounded-full shrink-0 ${
                isStale
                  ? "bg-amber-400"
                  : isMapped
                    ? "bg-emerald-400"
                    : isPassthroughDefault
                      ? "bg-sky-400/75"
                      : "bg-text-subtle"
              }`}
            />
            <span className="text-xs font-semibold text-text-main truncate">
              {displayInfo.shortName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {showHideButton && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleHidden?.(model.alias);
                }}
                title={
                  isHidden
                    ? "Đang ẩn khỏi menu Antigravity IDE — bấm để hiện lại"
                    : "Đang hiện trong menu Antigravity IDE — bấm để ẩn khỏi menu (không mất cấu hình)"
                }
                className={`inline-flex items-center justify-center size-6 rounded-full border transition-all cursor-pointer ${
                  isHidden
                    ? "border-rose-400/35 bg-rose-500/16 text-rose-200 hover:bg-rose-500/26"
                    : "border-white/[0.10] bg-white/[0.04] text-text-muted hover:text-emerald-200 hover:border-emerald-400/35"
                }`}
              >
                <span className="material-symbols-outlined text-[13px]">
                  {isHidden ? "visibility_off" : "visibility"}
                </span>
              </button>
            )}

            {isStale ? (
              <span className="shrink-0 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                Lỗi thời
              </span>
            ) : isPassthroughDefault && !isMapped ? (
              <span className="shrink-0 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-medium text-text-muted">
                Đi thẳng mặc định
              </span>
            ) : (
              displayInfo.badge && (
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${displayInfo.badgeStyle}`}
                >
                  {displayInfo.badge}
                </span>
              )
            )}
          </div>
        </div>

        <code
          className="pl-3 font-mono text-[10.5px] text-text-muted truncate"
          data-i18n-skip="true"
        >
          {model.alias}
        </code>
      </div>

      {/* Bottom Row: Spacious Interactive Patch Jack (ZERO text-vs-X collision) */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={mappingValue || ""}
            onChange={(e) => onMappingChange(model.alias, e.target.value)}
            onBlur={(e) => onMappingBlur(model.alias, e.target.value)}
            placeholder={
              isPassthroughDefault ? "Đi thẳng gốc (mặc định)" : "Đi thẳng gốc (Passthrough)"
            }
            className="w-full min-w-0 h-8 pl-2.5 pr-9 v25-well rounded-lg border border-border-subtle text-xs font-mono text-text-main placeholder:text-text-subtle focus:outline-none focus:border-primary/50 transition-all"
          />
          {mappingValue && (
            <button
              type="button"
              onClick={() => onResetToPassthrough(model.alias)}
              className="absolute right-2 top-1/2 -translate-y-1/2 size-5 flex items-center justify-center text-text-muted hover:text-rose-500 rounded transition-colors cursor-pointer"
              title="Đưa về đi thẳng gốc (Passthrough)"
              aria-label={`Đưa ${model.alias} về đi thẳng gốc`}
            >
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          )}
        </div>

        {isStale && (
          <button
            type="button"
            onClick={() => onResetToPassthrough(model.alias)}
            title={staleReason || "Đích ánh xạ không còn tồn tại"}
            aria-label={`Gỡ về gốc ${model.alias}`}
            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/12 px-2.5 text-xs font-medium text-amber-600 dark:text-amber-200 shrink-0 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[13px]">undo</span>
            <span>Gỡ</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenSelector(model.alias)}
          disabled={!hasActiveProviders}
          title="Chọn model đích hoặc Combo"
          aria-label={`Chọn model đích cho ${model.alias}`}
          className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-medium shrink-0 transition-colors ${
            hasActiveProviders
              ? "border-border-subtle bg-surface text-text-main hover:bg-surface-2 hover:border-primary/45 cursor-pointer"
              : "opacity-40 cursor-not-allowed border-border-subtle text-text-subtle bg-surface"
          }`}
        >
          <span className="material-symbols-outlined text-[13px]">tune</span>
          <span>Chọn</span>
        </button>
      </div>

      {/* Inline Thinking Level Picker when mapped model supports reasoning */}
      {thinkingInfo && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5 pl-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-text-muted mr-0.5">
            <span className="material-symbols-outlined text-[12px] text-violet-300/80">psychology</span>
            <span>Suy nghĩ:</span>
          </span>
          <button
            type="button"
            onClick={() => onQuickThinkingChange(model.alias, thinkingInfo.baseTarget)}
            className={`px-1.5 py-[2px] rounded-md text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
              !thinkingInfo.currentLevel
                ? "bg-violet-500/22 text-violet-100 border-violet-300/35"
                : "bg-surface border-border-subtle text-text-muted hover:text-text-main hover:border-border"
            }`}
            title="Dùng mức suy nghĩ mặc định của model"
          >
            Auto
          </button>
          {thinkingInfo.levels.map((lvl) => {
            const isCur = thinkingInfo.currentLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onQuickThinkingChange(model.alias, `${thinkingInfo.baseTarget}(${lvl})`)}
                className={`px-1.5 py-[2px] rounded-md text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
                  isCur
                    ? "bg-violet-500/24 text-violet-100 border-violet-300/38"
                    : "bg-surface border-border-subtle text-text-muted hover:text-text-main hover:border-violet-300/30"
                }`}
                title={`Đặt mức suy nghĩ ${lvl} cho ${model.alias}`}
              >
                {SLOT_LEVEL_LABELS[lvl] || lvl}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
