"use client";

import { useState, useEffect, useCallback } from "react";
import { ModelSelectModal } from "@/shared/components";
import { cn } from "@/shared/utils/cn";

const THINKING_PILLS = [
  { suffix: "low", label: "Low" },
  { suffix: "medium", label: "Medium" },
  { suffix: "high", label: "High" },
  { suffix: "xhigh", label: "Extra High" },
];

const FLAGSHIP_9ROUTER_PRESETS = [
  {
    id: "9r-gemini-helium",
    displayName: "Gemini Helium",
    targetModel: "aistudio2api/gemini-helium",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
  },
  {
    id: "9r-gemini-4-neon",
    displayName: "Gemini 4 Neon",
    targetModel: "aistudio2api/gemini-4-neon",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
  },
  {
    id: "9r-gemini-4-carbon",
    displayName: "Gemini 4 Carbon",
    targetModel: "aistudio2api/gemini-4-carbon",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high"],
  },
  {
    id: "9r-gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    targetModel: "aistudio2api/gemini-4-hydrogen",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high", "xhigh"],
  },
  {
    id: "9r-aistudio2api-gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    targetModel: "aistudio2api/gemini-3.8-flash",
    tagTitle: "9Router",
    enabled: true,
    supportsImages: true,
    supportsThinking: true,
    thinkingLevels: ["low", "medium", "high"],
  },
];

function buildDefaultId(modelValue, existingIds) {
  const baseSlug = String(modelValue || "custom-model")
    .replace(/\([^()]+\)\s*$/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const candidate = baseSlug.startsWith("9r-") ? baseSlug : `9r-${baseSlug || "model"}`;
  if (!existingIds.has(candidate)) return candidate;
  let i = 2;
  while (existingIds.has(`${candidate}-${i}`)) i++;
  return `${candidate}-${i}`;
}

function buildDefaultDisplayName(modelObj, modelValue) {
  const rawName = String(modelObj?.name || modelValue || "Custom Model")
    .replace(/\s*\((?:Low|Medium|Med|High|X-High|XHigh|Extra|Max|Ultra)\)\s*$/i, "")
    .trim();
  return rawName;
}

function inferAutoThinkingLevels(targetModel) {
  const lower = String(targetModel || "").toLowerCase();
  if (lower.includes("flash")) return ["low", "medium", "high"];
  return ["low", "medium", "high", "xhigh"];
}

export default function AntigravityInjectedModelsSection({
  toolId,
  activeProviders = [],
  modelAliases = {},
  hiddenModels = [],
  onHiddenModelsChange,
}) {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saveNotice, setSaveNotice] = useState(null);
  const [pickerState, setPickerState] = useState({ open: false, editIndex: -1 });
  const [detailsOpen, setDetailsOpen] = useState(true);

  const loadCustomModels = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(
        `/api/cli-tools/antigravity-mitm/custom-models?tool=${encodeURIComponent(toolId || "antigravity")}`
      );
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.models)) setModels(data.models);
        if (Array.isArray(data.hiddenModels) && typeof onHiddenModelsChange === "function") {
          onHiddenModelsChange(data.hiddenModels, false);
        }
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  }, [toolId, onHiddenModelsChange]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadCustomModels();
    }, 0);
    return () => clearTimeout(t);
  }, [loadCustomModels]);

  const persistModels = useCallback(
    async (nextModels) => {
      setSaving(true);
      setError(null);
      try {
        const res = await fetch("/api/cli-tools/antigravity-mitm/custom-models", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: toolId || "antigravity",
            models: nextModels,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Không thể lưu danh sách model tùy chỉnh");
        }
        if (Array.isArray(data.models)) {
          setModels(data.models);
        }
        setSaveNotice("Đã lưu! Mở lại bảng chọn model hoặc Reload Window trong Antigravity để cập nhật.");
        setTimeout(() => setSaveNotice(null), 4500);
      } catch (err) {
        setError(err.message || "Lỗi khi lưu");
      } finally {
        setSaving(false);
      }
    },
    [toolId]
  );

  const handlePickModel = useCallback(
    (selectedModel) => {
      const rawValue = selectedModel?.value || "";
      if (!rawValue) return;
      const targetValue = rawValue.replace(/\([^()]+\)\s*$/, "").trim() || rawValue;

      const existingIds = new Set(models.map((m) => m.id));
      let nextModels;

      if (pickerState.editIndex >= 0 && pickerState.editIndex < models.length) {
        nextModels = models.map((item, idx) =>
          idx === pickerState.editIndex
            ? {
                ...item,
                targetModel: targetValue,
                displayName: item.displayName || buildDefaultDisplayName(selectedModel, targetValue),
                supportsThinking: true,
                thinkingLevels: inferAutoThinkingLevels(targetValue),
              }
            : item
        );
      } else {
        const newEntry = {
          id: buildDefaultId(targetValue, existingIds),
          displayName: buildDefaultDisplayName(selectedModel, targetValue),
          targetModel: targetValue,
          tagTitle: "9Router",
          enabled: true,
          supportsImages: true,
          supportsThinking: true,
          thinkingLevels: inferAutoThinkingLevels(targetValue),
          thinkingBudget: 24576,
          maxTokens: 1048576,
          maxOutputTokens: 65535,
        };
        nextModels = [...models, newEntry];
      }

      setModels(nextModels);
      setPickerState({ open: false, editIndex: -1 });
      persistModels(nextModels);
    },
    [models, pickerState.editIndex, persistModels]
  );

  const handleAddPreset = (preset) => {
    const existingIdx = models.findIndex((m) => m.id === preset.id);
    let nextModels;
    if (existingIdx >= 0) {
      nextModels = models.map((m, idx) =>
        idx === existingIdx
          ? {
              ...m,
              enabled: true,
              supportsThinking: true,
              thinkingLevels: preset.thinkingLevels,
            }
          : m
      );
    } else {
      nextModels = [...models, { ...preset }];
    }
    setModels(nextModels);
    persistModels(nextModels);
  };

  const handleAddAllFlagshipPresets = () => {
    const byId = new Map(models.map((m) => [m.id, m]));
    for (const preset of FLAGSHIP_9ROUTER_PRESETS) {
      const cur = byId.get(preset.id);
      if (!cur) {
        byId.set(preset.id, { ...preset });
      } else {
        byId.set(preset.id, {
          ...cur,
          enabled: true,
          supportsThinking: true,
          thinkingLevels:
            Array.isArray(cur.thinkingLevels) && cur.thinkingLevels.length > 0
              ? cur.thinkingLevels
              : preset.thinkingLevels,
        });
      }
    }
    const nextModels = [...byId.values()];
    setModels(nextModels);
    persistModels(nextModels);
  };

  const handleToggleEnabled = (index) => {
    const nextModels = models.map((item, idx) =>
      idx === index ? { ...item, enabled: item.enabled === false } : item
    );
    setModels(nextModels);
    persistModels(nextModels);
  };

  const handleFieldChange = (index, field, value) => {
    setModels((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === "targetModel") {
          const cleanTarget = String(value || "").replace(/\([^()]+\)\s*$/, "").trim() || value;
          return {
            ...item,
            targetModel: cleanTarget,
            supportsThinking: true,
            thinkingLevels: inferAutoThinkingLevels(cleanTarget),
          };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const handleFieldBlur = () => {
    persistModels(models);
  };

  const handleRemove = (index) => {
    const nextModels = models.filter((_, idx) => idx !== index);
    setModels(nextModels);
    persistModels(nextModels);
  };

  const visibleCount = models.filter((m) => m.enabled !== false).length;

  return (
    <div className="mt-4 pt-3 border-t border-white/[0.08]" data-i18n-skip="true">
      <div className="rounded-3xl glass-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-white/[0.07] bg-white/[0.025]">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            aria-expanded={detailsOpen}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <span
              className={`material-symbols-outlined text-[15px] text-text-muted transition-transform duration-150 ${
                detailsOpen ? "rotate-90" : ""
              }`}
            >
              chevron_right
            </span>
            <span className="size-1.5 rounded-full shrink-0 bg-violet-400/85" />
            <span className="text-xs font-semibold tracking-tight text-text-main truncate">
              Bổ sung Model vào Menu Antigravity
            </span>
            <span className="text-[10.5px] font-mono px-2.5 py-0.5 rounded-full bg-white/[0.06] text-text-main border border-white/[0.11] shrink-0">
              {visibleCount}/{models.length} đang hiện
            </span>
            {hiddenModels.length > 0 && (
              <span className="text-[10.5px] font-mono px-2.5 py-0.5 rounded-full bg-violet-500/12 text-violet-200 border border-violet-300/22 shrink-0">
                Đã ẩn {hiddenModels.length} gốc
              </span>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAddAllFlagshipPresets}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.05] hover:bg-white/[0.09] text-text-main border border-white/[0.11] hover:border-violet-300/25 transition-all cursor-pointer disabled:opacity-50"
              title="Nạp trọn bộ Gemini 4 Neon, Argon, Hydrogen và 3.8 Flash dạng 9Router có submenu Thinking effort"
            >
              <span className="material-symbols-outlined text-[14px] text-violet-300">auto_awesome</span>
              <span>Nạp bộ Neon · Argon · Hydrogen · 3.8 Flash</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDetailsOpen(true);
                setPickerState({ open: true, editIndex: -1 });
              }}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-gradient-to-b from-[#7265db] to-[#594ec2] hover:brightness-110 text-white border border-violet-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_6px_16px_-6px_rgba(99,102,241,0.35)] transition-all cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[14px]">add_circle</span>
              <span>Thêm model vào menu</span>
            </button>
          </div>
        </div>

        {detailsOpen && (
          <div className="p-4 space-y-3">
            {/* Compact Info + Flagship Preset Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06] text-[11px] text-text-muted">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[15px] text-violet-300/80 shrink-0">
                  layers
                </span>
                <span>
                  Tự động gắn submenu <strong className="text-text-main">Thinking effort &gt;</strong> trong Antigravity IDE. Bấm <strong className="text-text-main">con mắt</strong> để ẩn/hiện tức thì mà không cần xóa.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {FLAGSHIP_9ROUTER_PRESETS.map((preset) => {
                  const exists = models.some((m) => m.id === preset.id && m.enabled !== false);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleAddPreset(preset)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-medium border transition-all cursor-pointer",
                        exists
                          ? "bg-violet-500/[0.14] border-violet-300/28 text-violet-100"
                          : "bg-white/[0.035] border-white/[0.09] text-text-muted hover:text-text-main hover:bg-white/[0.07]"
                      )}
                    >
                      <span className="material-symbols-outlined text-[12px]">
                        {exists ? "check" : "add"}
                      </span>
                      <span>{preset.displayName.replace("Gemini 4 ", "").replace("Gemini ", "")}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="px-3.5 py-2 rounded-2xl bg-rose-500/10 border border-rose-400/22 text-xs text-rose-200 flex items-center gap-2">
                <span className="material-symbols-outlined text-[15px]">error</span>
                <span>{error}</span>
              </div>
            )}

            {saveNotice && (
              <div className="px-3.5 py-2 rounded-2xl bg-violet-500/10 border border-violet-300/25 text-xs text-violet-100 flex items-center gap-2">
                <span className="material-symbols-outlined text-[15px] text-violet-300">
                  check_circle
                </span>
                <span>{saveNotice}</span>
              </div>
            )}

            {loading ? (
              <div className="py-4 text-center text-xs text-text-muted">
                Đang tải danh sách model tùy chỉnh...
              </div>
            ) : models.length === 0 ? (
              <div className="py-5 px-4 rounded-2xl border border-dashed border-white/[0.10] bg-white/[0.02] text-center space-y-2.5">
                <p className="text-xs text-text-muted">
                  Chưa có model tùy chỉnh nào được bơm thêm vào menu Antigravity.
                </p>
                <button
                  type="button"
                  onClick={handleAddAllFlagshipPresets}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-b from-[#7265db] to-[#594ec2] hover:brightness-110 text-white border border-violet-300/25 transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
                  <span>Nạp ngay bộ Neon · Argon · Hydrogen · 3.8 Flash (9Router)</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {models.map((item, idx) => {
                  const isVisible = item.enabled !== false;
                  const activeLevels = Array.isArray(item.thinkingLevels) ? item.thinkingLevels : [];
                  const resolvedLevels =
                    activeLevels.length > 0 ? activeLevels : inferAutoThinkingLevels(item.targetModel);
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className={cn(
                        "rounded-2xl glass-well px-3.5 py-2.5 border transition-all space-y-2",
                        isVisible
                          ? "border-white/[0.09] hover:border-violet-300/25"
                          : "border-white/[0.06] opacity-55 hover:opacity-85"
                      )}
                    >
                      {/* Primary Row: Spacious Display Name & Full Target Route (zero mid-word truncation) */}
                      <div className="grid grid-cols-1 lg:grid-cols-[auto_minmax(180px,0.9fr)_minmax(280px,1.5fr)_auto] items-center gap-2.5">
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleEnabled(idx)}
                            title={
                              isVisible
                                ? "Đang hiện trong menu Antigravity — bấm để ẩn tạm thời"
                                : "Đang ẩn khỏi menu Antigravity — bấm để hiện lại"
                            }
                            className={cn(
                              "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-medium border transition-all cursor-pointer shrink-0",
                              isVisible
                                ? "bg-violet-500/[0.13] border-violet-300/25 text-violet-100 hover:bg-violet-500/22"
                                : "bg-white/[0.04] border-white/[0.10] text-text-muted hover:text-text-main"
                            )}
                          >
                            <span className="material-symbols-outlined text-[14px]">
                              {isVisible ? "visibility" : "visibility_off"}
                            </span>
                            <span>{isVisible ? "Hiện" : "Ẩn"}</span>
                          </button>

                          <span className="rounded-full bg-white/[0.05] border border-white/[0.10] px-2.5 py-0.5 text-[10px] font-medium text-text-muted shrink-0">
                            {item.tagTitle || "9Router"}
                          </span>
                        </div>

                        <input
                          type="text"
                          value={item.displayName || ""}
                          onChange={(e) => handleFieldChange(idx, "displayName", e.target.value)}
                          onBlur={handleFieldBlur}
                          placeholder="Tên hiển thị (VD: Gemini 4 Neon)"
                          aria-label="Tên hiển thị trên menu Antigravity"
                          className="w-full h-8 px-3 text-xs font-medium rounded-xl bg-white/[0.03] border border-white/[0.08] focus:outline-none focus:border-violet-300/45 text-text-main"
                        />

                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="text"
                            value={item.targetModel || ""}
                            onChange={(e) => handleFieldChange(idx, "targetModel", e.target.value)}
                            onBlur={handleFieldBlur}
                            placeholder="aistudio2api/gemini-4-neon"
                            aria-label="Định tuyến tới Model 9Router"
                            className="flex-1 min-w-0 h-8 px-3 text-xs font-mono rounded-xl bg-white/[0.03] border border-white/[0.08] focus:outline-none focus:border-violet-300/45 text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => setPickerState({ open: true, editIndex: idx })}
                            className="h-8 px-3 rounded-full text-[11px] font-medium shrink-0 flex items-center gap-1 border border-white/[0.10] bg-white/[0.05] hover:bg-white/[0.10] hover:border-violet-300/30 text-text-main transition-colors cursor-pointer"
                            title="Chọn model đích từ 9Router"
                          >
                            <span className="material-symbols-outlined text-[14px] text-violet-300/90">tune</span>
                            <span>Chọn</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemove(idx)}
                          disabled={saving}
                          className="size-8 rounded-full shrink-0 flex items-center justify-center border border-rose-400/18 bg-rose-500/[0.08] hover:bg-rose-500/20 text-rose-300/90 transition-colors cursor-pointer justify-self-end"
                          title="Xóa hoàn toàn mục này"
                        >
                          <span className="material-symbols-outlined text-[15px]">delete</span>
                        </button>
                      </div>

                      {/* Secondary Strip: Full Editable Internal ID + Thinking Effort Levels */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-white/[0.05]">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-[10.5px] text-text-subtle shrink-0">ID:</span>
                          <input
                            type="text"
                            value={item.id || ""}
                            onChange={(e) => handleFieldChange(idx, "id", e.target.value)}
                            onBlur={handleFieldBlur}
                            placeholder="9r-gemini-4-neon"
                            aria-label="Mã ID nội bộ"
                            className="min-w-[180px] max-w-[300px] flex-1 h-6.5 px-2.5 text-[11px] font-mono rounded-lg bg-white/[0.025] border border-white/[0.06] focus:outline-none focus:border-violet-300/40 text-text-muted focus:text-text-main"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <span className="inline-flex items-center gap-1 text-[10.5px] text-text-subtle mr-0.5">
                            <span className="material-symbols-outlined text-[13px] text-violet-300/80">
                              psychology
                            </span>
                            <span>Thinking effort &gt;</span>
                          </span>
                          {THINKING_PILLS.filter((pill) => resolvedLevels.includes(pill.suffix)).map((pill) => (
                            <span
                              key={pill.suffix}
                              className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.05] border border-white/[0.09] text-text-main"
                            >
                              {pill.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {pickerState.open && (
        <ModelSelectModal
          isOpen={pickerState.open}
          onClose={() => setPickerState({ open: false, editIndex: -1 })}
          onSelect={handlePickModel}
          selectedModel={
            pickerState.editIndex >= 0 ? models[pickerState.editIndex]?.targetModel : null
          }
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={
            pickerState.editIndex >= 0
              ? "Đổi model đích cho mục menu Antigravity"
              : "Chọn model 9Router để tiêm vào menu Antigravity"
          }
        />
      )}
    </div>
  );
}
