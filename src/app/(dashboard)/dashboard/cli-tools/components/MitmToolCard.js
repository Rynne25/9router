"use client";

import { memo, useState, useEffect, useCallback, useMemo, useRef, startTransition } from "react";
import { Button, Input, ModelSelectModal } from "@/shared/components";
import { playHudSound } from "@/shared/utils/hudAudio";
import { TOOL_HOSTS } from "@/shared/constants/mitmToolHosts";
import { getCachedData, setCachedData, fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import Image from "next/image";
import { createMappingSyncController, putMappings } from "./mitm-mapping-utils";

function safePlayHudSound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking
    }
  });
}

function getModelDisplayInfo(model) {
  const alias = (model.alias || "").toLowerCase();
  const name = model.name || model.alias || "";

  let badge = null;
  let badgeStyle = "";

  if (alias.includes("xhigh") || alias.includes("x-high") || name.toLowerCase().includes("x-high")) {
    badge = "X-High";
    badgeStyle = "bg-rose-400/[0.07] text-rose-200/85 border-rose-300/20";
  } else if (alias.includes("extra")) {
    badge = "Extra";
    badgeStyle = "bg-rose-400/[0.07] text-rose-200/85 border-rose-300/20";
  } else if (alias.includes("high") || name.toLowerCase().includes("(high)")) {
    badge = "High";
    badgeStyle = "bg-indigo-400/[0.08] text-indigo-200/85 border-indigo-300/20";
  } else if (alias.includes("medium") || name.toLowerCase().includes("(medium)")) {
    badge = "Medium";
    badgeStyle = "bg-sky-400/[0.08] text-sky-200/90 border-sky-300/20";
  } else if (alias.includes("tiered") || name.toLowerCase().includes("(tiered)")) {
    badge = "Tiered";
    badgeStyle = "bg-amber-400/[0.07] text-amber-200/80 border-amber-300/20";
  } else if (alias.includes("low") || name.toLowerCase().includes("(low)")) {
    badge = "Low";
    badgeStyle = "bg-emerald-400/[0.08] text-emerald-200/85 border-emerald-300/20";
  } else if (alias.includes("thinking") || name.toLowerCase().includes("thinking")) {
    badge = "Thinking";
    badgeStyle = "bg-indigo-400/[0.08] text-indigo-200/85 border-indigo-300/20";
  } else if (alias.includes("image") || name.toLowerCase().includes("image")) {
    badge = "Ảnh";
    badgeStyle = "bg-sky-400/[0.08] text-sky-200/90 border-sky-300/20";
  } else if (alias.includes("lite") || name.toLowerCase().includes("lite")) {
    badge = "Lite";
    badgeStyle = "bg-sky-400/[0.08] text-sky-200/90 border-sky-300/20";
  } else if (alias.includes("orchestrator") || alias.includes("g1-pro")) {
    badge = "G1 Pro";
    badgeStyle = "bg-indigo-400/[0.09] text-indigo-200/85 border-indigo-300/22";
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

const ModelSlotRow = memo(function ModelSlotRow({
  model,
  mappingValue,
  isStale,
  staleReason,
  hasActiveProviders,
  onMappingChange,
  onMappingBlur,
  onResetToPassthrough,
  onOpenSelector,
}) {
  const displayInfo = getModelDisplayInfo(model);
  const currentVal = (mappingValue || "").trim();
  const isMapped = Boolean(currentVal);
  const isPassthroughDefault = Boolean(
    model.defaultPassthrough || model.alias === "gemini-3.5-flash-lite"
  );

  return (
    <div
      className={`relative overflow-hidden rounded-xl border p-3 flex flex-col gap-2 transition-colors min-w-0 ${
        isStale
          ? "border-amber-400/35 bg-gradient-to-b from-[rgba(40,28,14,0.65)] via-[rgba(26,18,10,0.72)] to-[rgba(16,10,6,0.80)] shadow-[inset_0_1px_0_rgba(251,191,36,0.12)]"
          : isMapped
            ? "border-sky-400/25 bg-gradient-to-b from-[rgba(18,28,62,0.70)] via-[rgba(12,20,46,0.76)] to-[rgba(8,14,34,0.84)] shadow-[0_4px_16px_-4px_rgba(56,189,248,0.14),inset_0_1px_0_rgba(186,230,253,0.14)] hover:border-sky-300/40"
            : "border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,56,0.65)] via-[rgba(11,18,40,0.72)] to-[rgba(8,14,32,0.80)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-sky-300/25"
      }`}
    >
      {/* Signature optical accent hairline */}
      <span
        className={`pointer-events-none absolute inset-y-0 left-0 w-0.5 ${
          isStale
            ? "bg-gradient-to-b from-amber-300/70 via-amber-400/30 to-transparent"
            : isMapped
              ? "bg-gradient-to-b from-sky-300/90 via-indigo-400/70 to-transparent"
              : "bg-gradient-to-b from-sky-300/40 via-indigo-400/20 to-transparent"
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
                  ? "bg-amber-300"
                  : isMapped
                    ? "bg-emerald-300/85"
                    : isPassthroughDefault
                      ? "bg-sky-300/65"
                      : "bg-slate-500/70"
              }`}
            />
            <span className="text-xs font-semibold text-text-main truncate">
              {displayInfo.shortName}
            </span>
          </div>

          {isStale ? (
            <span className="shrink-0 rounded-md border border-amber-300/30 bg-amber-400/[0.09] px-1.5 py-0.5 text-[10px] font-medium text-amber-200/90">
              Lỗi thời
            </span>
          ) : isPassthroughDefault && !isMapped ? (
            <span className="shrink-0 rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              Đi thẳng mặc định
            </span>
          ) : (
            displayInfo.badge && (
              <span
                className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-none ${displayInfo.badgeStyle}`}
              >
                {displayInfo.badge}
              </span>
            )
          )}
        </div>

        <code
          className="pl-3 font-mono text-[10.5px] text-slate-400/75 truncate"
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
            className="w-full min-w-0 h-8 pl-2.5 pr-9 bg-[rgba(14,22,48,0.75)] rounded-lg border border-white/[0.14] text-xs font-mono text-sky-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-sky-300/40 focus:border-sky-300/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.40)] transition-all"
          />
          {mappingValue && (
            <button
              type="button"
              onClick={() => onResetToPassthrough(model.alias)}
              className="absolute right-2 top-1/2 -translate-y-1/2 size-5 flex items-center justify-center text-slate-400 hover:text-rose-200 rounded transition-colors cursor-pointer"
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
            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-amber-300/30 bg-amber-400/[0.09] px-2.5 text-xs font-medium text-amber-200/90 shrink-0 hover:bg-amber-400/18 transition-colors cursor-pointer"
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
              ? "border-white/[0.08] bg-white/[0.025] text-slate-300 hover:text-sky-100 hover:bg-white/[0.06] hover:border-sky-300/30 cursor-pointer"
              : "opacity-40 cursor-not-allowed border-white/[0.06] text-slate-500 bg-white/[0.02]"
          }`}
        >
          <span className="material-symbols-outlined text-[13px]">tune</span>
          <span>Chọn</span>
        </button>
      </div>
    </div>
  );
});

/**
 * Clean, Breathable Studio Model Patchbay Console for a single MITM IDE tool.
 * Harmonious Obsidian Mist palette, unified soft toggle switch, spacious rows with zero text-vs-X collision.
 */
function MitmToolCard({
  tool,
  isExpanded = true,
  onToggle,
  embedded = false,
  toolTabs = null,
  serverRunning,
  dnsActive,
  hasCachedPassword,
  needsSudoPassword,
  isWin,
  activeProviders,
  hasActiveProviders,
  modelAliases = {},
  combos = [],
  mappingHealth = null,
  onDnsChange,
  onMappingStatsChange,
}) {
  const [loading, setLoading] = useState(false);
  const [warning, setWarning] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sudoPassword, setSudoPassword] = useState("");
  const [pendingDnsAction, setPendingDnsAction] = useState(null);
  const [modalError, setModalError] = useState(null);
  const aliasCacheKey = `/api/cli-tools/antigravity-mitm/alias?tool=${tool.id}`;
  const [mappingState, setMappingState] = useState(() => {
    const initial = getCachedData(aliasCacheKey)?.aliases || {};
    return {
      mappings: initial,
      savedMappings: initial,
      ready: false,
      pending: false,
      loadError: null,
      saveError: null,
    };
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [currentEditingAlias, setCurrentEditingAlias] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedBulkCombo, setSelectedBulkCombo] = useState(() => combos?.[0]?.name || "");
  const [copiedHosts, setCopiedHosts] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const savedNoticeTimerRef = useRef(null);

  const modelMappings = mappingState.mappings;
  const activeWarning = warning || mappingState.saveError;

  const mitmHosts = useMemo(
    () => TOOL_HOSTS[tool.id] ?? (tool.mitmDomain ? [tool.mitmDomain] : []),
    [tool.id, tool.mitmDomain]
  );
  const canRunWithoutPassword = isWin || hasCachedPassword || needsSudoPassword === false;
  const activeBulkCombo = useMemo(() => {
    if (!combos?.length) return "";
    if (selectedBulkCombo && combos.some((c) => c.name === selectedBulkCombo)) {
      return selectedBulkCombo;
    }
    return combos[0].name;
  }, [combos, selectedBulkCombo]);

  const defaultModels = useMemo(() => {
    const list = [...(tool.defaultModels || [])];
    if (tool.id === "antigravity") {
      if (!list.some((m) => m.alias === "gemini-pro-orchestrator-carbon")) {
        list.push({
          id: "gemini-pro-orchestrator-carbon",
          name: "Orchestrator (Gemini 4 Carbon)",
          alias: "gemini-pro-orchestrator-carbon",
        });
      }
      if (!list.some((m) => m.alias === "gemini-4-carbon-xhigh")) {
        list.push({
          id: "gemini-4-carbon-xhigh",
          name: "Gemini 4 Carbon (X-High)",
          alias: "gemini-4-carbon-xhigh",
        });
      }
    }
    return list;
  }, [tool.defaultModels, tool.id]);

  const mappingController = useMemo(() => {
    const initial = getCachedData(aliasCacheKey)?.aliases || {};
    return createMappingSyncController({
      toolId: tool.id,
      initialMappings: initial,
      fetchAliases: ({ force = false } = {}) =>
        fetchWithCache(aliasCacheKey, () => fetchJson(aliasCacheKey), {
          ttlMs: 30000,
          force,
        }),
      putAliases: putMappings,
      setCache: (payload) => setCachedData(aliasCacheKey, payload),
    });
  }, [aliasCacheKey, tool.id]);

  useEffect(() => {
    let disposed = false;
    const unsubscribe = mappingController.subscribe({
      onStateChange: (nextState) => {
        if (!disposed) setMappingState(nextState);
      },
      onSavedNotice: () => {
        if (disposed) return;
        setWarning(null);
        setSavedNotice(true);
        safePlayHudSound("confirm");
        if (savedNoticeTimerRef.current) clearTimeout(savedNoticeTimerRef.current);
        savedNoticeTimerRef.current = setTimeout(() => {
          if (!disposed) setSavedNotice(false);
        }, 1800);
      },
    });

    queueMicrotask(() => {
      if (!disposed) {
        mappingController.load({ allowBackfill: true, defaultModels });
      }
    });

    const onFocus = () => {
      if (!disposed) mappingController.load({ force: true });
    };
    const onVisibility = () => {
      if (!disposed && typeof document !== "undefined" && document.visibilityState === "visible") {
        mappingController.load({ force: true });
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      unsubscribe();
      if (savedNoticeTimerRef.current) {
        clearTimeout(savedNoticeTimerRef.current);
        savedNoticeTimerRef.current = null;
      }
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mappingController, defaultModels]);

  const updateMappings = useCallback(
    (updater) => {
      setWarning(null);
      setSavedNotice(false);
      return mappingController.updateMappings(updater);
    },
    [mappingController]
  );

  const handleMappingBlur = useCallback(
    (alias, value) => {
      setWarning(null);
      setSavedNotice(false);
      mappingController.saveSlot(alias, value);
    },
    [mappingController]
  );

  const handleModelMappingChange = useCallback(
    (alias, value) => {
      mappingController.setDraftSlot(alias, value);
    },
    [mappingController]
  );

  const handleResetToPassthrough = useCallback(
    (alias) => {
      setWarning(null);
      setSavedNotice(false);
      mappingController.saveSlot(alias, "");
    },
    [mappingController]
  );

  const assignSingleAlias = useCallback(
    (alias, targetValue) => {
      setWarning(null);
      setSavedNotice(false);
      return mappingController.saveSlot(alias, targetValue);
    },
    [mappingController]
  );

  const openModelSelector = useCallback((alias) => {
    safePlayHudSound("click");
    setCurrentEditingAlias(alias);
    setModalOpen(true);
  }, []);

  const handleModelSelect = (model) => {
    if (!currentEditingAlias || model.isPlaceholder) return;
    assignSingleAlias(currentEditingAlias, model.value);
  };

  const doDnsAction = async (action, password) => {
    setLoading(true);
    setWarning(null);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: tool.id, action, sudoPassword: password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể bật/tắt DNS");

      safePlayHudSound("toggle");
      setShowPasswordModal(false);
      setSudoPassword("");
      onDnsChange?.(data);
    } catch (err) {
      safePlayHudSound("alert");
      if (showPasswordModal) {
        setModalError(err.message || "Không thể bật/tắt DNS");
      } else {
        setWarning(err.message || "Không thể bật/tắt DNS");
      }
    } finally {
      setLoading(false);
      setPendingDnsAction(null);
    }
  };

  const handleDnsToggle = (e) => {
    if (e) e.stopPropagation();
    if (!serverRunning) return;
    safePlayHudSound("click");
    const action = dnsActive ? "disable" : "enable";
    if (canRunWithoutPassword) {
      doDnsAction(action, "");
    } else {
      setPendingDnsAction(action);
      setShowPasswordModal(true);
      setModalError(null);
    }
  };

  const handleConfirmPassword = () => {
    if (!sudoPassword.trim()) {
      setModalError("Vui lòng nhập mật khẩu sudo");
      return;
    }
    doDnsAction(pendingDnsAction, sudoPassword);
  };

  const handleCopyHosts = () => {
    if (!mitmHosts.length || typeof navigator === "undefined") return;
    const text = mitmHosts.map((h) => `127.0.0.1 ${h}`).join("\n");
    navigator.clipboard?.writeText(text);
    safePlayHudSound("confirm");
    setCopiedHosts(true);
    setTimeout(() => setCopiedHosts(false), 2000);
  };

  const getDefaultTargetForAlias = useCallback((alias) => {
    if (tool.id === "antigravity") {
      return `ag/${alias}`;
    }
    if (tool.id === "kiro") {
      if (alias === "auto" || alias === "simple-task") return "kiro/claude-sonnet-4";
      return `kiro/${alias}`;
    }
    return `ag/${alias}`;
  }, [tool.id]);

  const fillModelsDefault = useCallback(
    (modelsList = defaultModels) => {
      updateMappings((base) => {
        const next = { ...base };
        modelsList.forEach((m) => {
          if (m.defaultPassthrough || m.alias === "gemini-3.5-flash-lite") {
            delete next[m.alias];
            return;
          }
          next[m.alias] = getDefaultTargetForAlias(m.alias);
        });
        return next;
      });
    },
    [defaultModels, getDefaultTargetForAlias, updateMappings]
  );

  const assignModelsToTarget = useCallback(
    (targetValue, modelsList = defaultModels) => {
      if (!targetValue) return;
      updateMappings((base) => {
        const next = { ...base };
        modelsList.forEach((m) => {
          if (m.defaultPassthrough || m.alias === "gemini-3.5-flash-lite") return;
          next[m.alias] = targetValue;
        });
        return next;
      });
    },
    [defaultModels, updateMappings]
  );

  const applyAIStudio2ApiPreset = useCallback(() => {
    updateMappings((base) => {
      const next = { ...base };
      const PRESET = {
        "gemini-4-hydrogen-extra": "aistudio2api/gemini-4-hydrogen(extra)",
        "gemini-4-hydrogen-high": "aistudio2api/gemini-4-hydrogen(high)",
        "gemini-4-hydrogen-xhigh": "aistudio2api/gemini-4-hydrogen(extra)",
        "gemini-4-hydrogen-medium": "aistudio2api/gemini-4-hydrogen(medium)",
        "gemini-4-hydrogen-low": "aistudio2api/gemini-4-hydrogen(low)",
        "gemini-4-hydrogen": "aistudio2api/gemini-4-hydrogen",
        "gemini-4-neon-extra": "aistudio2api/gemini-4-neon(extra)",
        "gemini-4-neon-xhigh": "aistudio2api/gemini-4-neon(extra)",
        "gemini-4-neon-high": "aistudio2api/gemini-4-neon(high)",
        "gemini-4-neon-medium": "aistudio2api/gemini-4-neon(medium)",
        "gemini-4-neon-low": "aistudio2api/gemini-4-neon(low)",
        "gemini-4-neon": "aistudio2api/gemini-4-neon",
        "gemini-4-argon-extra": "aistudio2api/gemini-4-argon(high)",
        "gemini-4-argon-high": "aistudio2api/gemini-4-argon(high)",
        "gemini-4-argon-medium": "aistudio2api/gemini-4-argon(medium)",
        "gemini-4-argon-low": "aistudio2api/gemini-4-argon(low)",
        "gemini-4-argon": "aistudio2api/gemini-4-argon",
        "gemini-4-carbon-extra": "aistudio2api/gemini-4-carbon(high)",
        "gemini-4-carbon-xhigh": "aistudio2api/gemini-4-carbon(high)",
        "gemini-4-carbon-high": "aistudio2api/gemini-4-carbon(high)",
        "gemini-4-carbon-medium": "aistudio2api/gemini-4-carbon(medium)",
        "gemini-4-carbon-low": "aistudio2api/gemini-4-carbon(low)",
        "gemini-4-carbon": "aistudio2api/gemini-4-carbon",
        "gemini-pro-orchestrator-neon": "aistudio2api/gemini-4-neon(high)",
        "gemini-pro-orchestrator-argon": "aistudio2api/gemini-4-argon(high)",
        "gemini-pro-orchestrator-carbon": "aistudio2api/gemini-4-carbon(medium)",
        "gemini-3.5-flash-lite": "aistudio2api/gemini-3.5-flash-lite",
        "gemini-3.1-flash-image": "aistudio2api/gemini-3.1-flash-image",
      };
      for (const [alias, target] of Object.entries(PRESET)) {
        next[alias] = target;
      }
      return next;
    });
  }, [updateMappings]);

  const clearModelsMappings = useCallback(
    (modelsList = defaultModels) => {
      updateMappings((base) => {
        const next = { ...base };
        modelsList.forEach((m) => {
          next[m.alias] = "";
        });
        return next;
      });
    },
    [defaultModels, updateMappings]
  );

  const staleBySlot = useMemo(() => {
    const map = {};
    const list = Array.isArray(mappingHealth?.staleTargets) ? mappingHealth.staleTargets : [];
    list.forEach((item) => {
      if (item?.slot) map[item.slot] = item;
    });
    return map;
  }, [mappingHealth]);

  const isSlotStale = useCallback(
    (alias) => {
      const staleInfo = staleBySlot[alias];
      if (!staleInfo) return false;
      const currentVal = (modelMappings[alias] || "").trim();
      return Boolean(currentVal) && currentVal === (staleInfo.target || "").trim();
    },
    [modelMappings, staleBySlot]
  );

  const totalModelsCount = defaultModels.length;
  const totalMappedCount = defaultModels.filter((m) => (modelMappings[m.alias] || "").trim()).length;
  const totalPassthroughCount = totalModelsCount - totalMappedCount;
  const staleCount = defaultModels.filter((m) => isSlotStale(m.alias)).length;

  useEffect(() => {
    onMappingStatsChange?.({
      toolId: tool.id,
      toolName: tool.name,
      domain: mitmHosts[0] || "",
      mapped: totalMappedCount,
      total: totalModelsCount,
    });
  }, [onMappingStatsChange, tool.id, tool.name, mitmHosts, totalMappedCount, totalModelsCount]);

  const effectiveStatusFilter = statusFilter === "stale" && staleCount === 0 ? "all" : statusFilter;

  const clearStaleMappings = useCallback(() => {
    updateMappings((base) => {
      const next = { ...base };
      Object.keys(staleBySlot).forEach((slot) => {
        if ((next[slot] || "").trim() === (staleBySlot[slot].target || "").trim()) next[slot] = "";
      });
      return next;
    });
  }, [staleBySlot, updateMappings]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return defaultModels.filter((m) => {
      const targetVal = (modelMappings[m.alias] || "").trim();
      const mapped = Boolean(targetVal);

      if (effectiveStatusFilter === "mapped" && !mapped) return false;
      if (effectiveStatusFilter === "passthrough" && mapped) return false;
      if (effectiveStatusFilter === "stale" && !isSlotStale(m.alias)) return false;

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.alias.toLowerCase().includes(q) ||
        targetVal.toLowerCase().includes(q)
      );
    });
  }, [defaultModels, effectiveStatusFilter, isSlotStale, modelMappings, searchQuery]);

  const modelGroups = useMemo(() => {
    if (tool.id === "antigravity") {
      const g1Pro = filteredModels.filter(
        (m) => m.alias.includes("orchestrator") || m.alias.startsWith("gemini-pro")
      );
      const g4 = filteredModels.filter((m) => m.alias.startsWith("gemini-4"));
      const g3 = filteredModels.filter((m) => m.alias.startsWith("gemini-3"));
      const claude = filteredModels.filter((m) => m.alias.startsWith("claude"));
      const used = new Set([...g1Pro, ...g4, ...g3, ...claude].map((m) => m.alias));
      const others = filteredModels.filter((m) => !used.has(m.alias));

      return [
        {
          key: "g1pro",
          label: "Gemini Pro & Orchestrator",
          icon: "hub",
          iconColor: "text-indigo-200/85",
          accentBorder: "border-l-2 border-l-indigo-300/35",
          models: g1Pro,
        },
        {
          key: "g4",
          label: "Gemini 4 (Neon, Carbon, Argon & Hydrogen)",
          icon: "auto_awesome",
          iconColor: "text-sky-200/90",
          accentBorder: "border-l-2 border-l-sky-300/35",
          models: g4,
        },
        {
          key: "g3",
          label: "Gemini 3.x (Flash, Lite & Ảnh)",
          icon: "bolt",
          iconColor: "text-sky-200/80",
          accentBorder: "border-l-2 border-l-sky-300/30",
          models: g3,
        },
        {
          key: "cl",
          label: "Claude (Opus & Sonnet)",
          icon: "psychology",
          iconColor: "text-amber-200/80",
          accentBorder: "border-l-2 border-l-amber-300/35",
          models: claude,
        },
        {
          key: "other",
          label: "Model khác",
          icon: "smart_toy",
          iconColor: "text-indigo-200/80",
          accentBorder: "border-l-2 border-l-indigo-300/30",
          models: others,
        },
      ].filter((g) => g.models.length > 0);
    }

    const agentSlots = filteredModels.filter((m) => m.alias === "auto" || m.alias === "simple-task");
    const claudeSlots = filteredModels.filter((m) => m.alias.startsWith("claude"));
    const used = new Set([...agentSlots, ...claudeSlots].map((m) => m.alias));
    const otherSlots = filteredModels.filter((m) => !used.has(m.alias));

    return [
      {
        key: "kiro-agent",
        label: "Luồng tác vụ tự động (Auto & Sub-task)",
        icon: "hub",
        iconColor: "text-indigo-200/85",
        accentBorder: "border-l-2 border-l-indigo-300/35",
        models: agentSlots,
      },
      {
        key: "kiro-claude",
        label: "Claude (Sonnet & Haiku)",
        icon: "psychology",
        iconColor: "text-amber-200/80",
        accentBorder: "border-l-2 border-l-amber-300/35",
        models: claudeSlots,
      },
      {
        key: "kiro-other",
        label: "GPT, DeepSeek & MiniMax",
        icon: "bolt",
        iconColor: "text-sky-200/85",
        accentBorder: "border-l-2 border-l-sky-300/35",
        models: otherSlots,
      },
    ].filter((g) => g.models.length > 0);
  }, [filteredModels, tool.id]);

  const handleGroupFillDefault = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const groupKey = e.currentTarget.dataset.groupKey;
      const group = modelGroups.find((g) => g.key === groupKey);
      if (group) fillModelsDefault(group.models);
    },
    [modelGroups, fillModelsDefault]
  );

  const renderPatchbaySlot = useCallback(
    (model) => (
      <ModelSlotRow
        key={model.alias}
        model={model}
        mappingValue={modelMappings[model.alias]}
        isStale={isSlotStale(model.alias)}
        staleReason={staleBySlot[model.alias]?.reason}
        hasActiveProviders={hasActiveProviders}
        onMappingChange={handleModelMappingChange}
        onMappingBlur={handleMappingBlur}
        onResetToPassthrough={handleResetToPassthrough}
        onOpenSelector={openModelSelector}
      />
    ),
    [
      modelMappings,
      isSlotStale,
      staleBySlot,
      hasActiveProviders,
      handleModelMappingChange,
      handleMappingBlur,
      handleResetToPassthrough,
      openModelSelector,
    ]
  );

  const showBody = embedded || isExpanded;

  return (
    <>
      <section
        className="relative rounded-2xl overflow-hidden border border-sky-400/20 bg-gradient-to-b from-[rgba(15,25,54,0.78)] via-[rgba(10,18,42,0.84)] to-[rgba(6,12,30,0.92)] backdrop-blur-xl transition-colors min-w-0 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_0_rgba(186,230,253,0.18)] transform-gpu isolate"
        data-i18n-skip="true"
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        {/* Unified Panel Header: Clean Minimal Underline Tool Tabs + Subtle Host Copy + Unified DNS Soft Switch */}
        <div
          className={`px-4 flex flex-wrap items-center justify-between gap-3 ${
            toolTabs ? "pt-1.5 pb-2" : "py-3"
          } ${!embedded ? "cursor-pointer select-none hover:bg-white/[0.015]" : ""}`}
          onClick={!embedded ? onToggle : undefined}
        >
          {toolTabs ? (
            <div className="flex flex-wrap items-center gap-4 min-w-0 flex-1">
              <div
                className="flex flex-wrap items-center gap-4 min-w-0"
                role="tablist"
                aria-label="Chọn công cụ IDE MITM"
              >
                {toolTabs.tools.map(([toolId, item]) => {
                  const isSelected = toolTabs.selectedToolId === toolId;
                  const itemDnsActive = Boolean(toolTabs.dnsStatus?.[toolId]);
                  const itemLive = serverRunning && itemDnsActive;
                  return (
                    <button
                      key={toolId}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={(e) => {
                        e.stopPropagation();
                        safePlayHudSound("click");
                        startTransition(() => {
                          toolTabs.onSelectTool(toolId);
                        });
                      }}
                      className={`relative inline-flex h-10 items-center gap-2 px-0.5 text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? "text-text-main font-semibold"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {isSelected && (
                        <span
                          className="pointer-events-none absolute -bottom-px inset-x-0 h-0.5 bg-gradient-to-r from-sky-300/80 via-indigo-400/60 to-transparent"
                          aria-hidden="true"
                        />
                      )}
                      <Image
                        src={item.image}
                        alt={item.name}
                        width={16}
                        height={16}
                        className="size-4 object-contain rounded shrink-0"
                        sizes="16px"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                      <span>{item.name}</span>
                      <span
                        title={
                          itemLive
                            ? "DNS đang định tuyến"
                            : itemDnsActive && !serverRunning
                              ? "Hosts mồ côi"
                              : "DNS đang tắt"
                        }
                        className={`size-1.5 rounded-full shrink-0 ${
                          itemLive
                            ? "bg-emerald-300/90"
                            : itemDnsActive && !serverRunning
                              ? "bg-rose-300"
                              : "bg-slate-600"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-400/80 min-w-0">
                <span className="font-mono tabular-nums text-slate-300/90">
                  {totalMappedCount}/{totalModelsCount} ánh xạ
                </span>
                {mitmHosts.length > 0 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <code
                      className="font-mono text-[11px] text-slate-400/75 truncate max-w-[230px]"
                      title={mitmHosts.join(", ")}
                    >
                      {mitmHosts[0]}
                    </code>
                  </>
                )}
                {savedNotice && (
                  <span role="status" className="inline-flex items-center gap-0.5 text-emerald-200/90 font-medium">
                    <span className="material-symbols-outlined text-[12px]">check</span>
                    <span>Đã lưu</span>
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="size-8 rounded-xl border border-white/[0.08] bg-white/[0.03] flex items-center justify-center shrink-0">
                <Image
                  src={tool.image}
                  alt={tool.name}
                  width={18}
                  height={18}
                  className="size-[18px] object-contain rounded"
                  sizes="18px"
                  onError={(e) => {
                    e.target.style.display = "none";
                  }}
                  loading="lazy"
                  decoding="async"
                />
              </div>

              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2 className="text-sm font-semibold text-text-main tracking-tight">
                    Bảng ánh xạ {tool.name}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {totalMappedCount}/{totalModelsCount} đã ánh xạ
                  </span>
                  {savedNotice && (
                    <span role="status" className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-200/90">
                      <span className="material-symbols-outlined text-[12px]">check</span>
                      <span>Đã lưu</span>
                    </span>
                  )}
                </div>
                {mitmHosts.length > 0 && (
                  <code
                    className="text-[11px] font-mono text-slate-400/75 truncate mt-0.5"
                    title={mitmHosts.join(", ")}
                  >
                    {mitmHosts[0]}
                    {mitmHosts.length > 1 ? ` (+${mitmHosts.length - 1})` : ""}
                  </code>
                )}
              </div>
            </div>
          )}

          {/* Right: Subtle Copy Hosts Icon + Single Quiet Chặn DNS Soft Switch */}
          <div className="flex items-center gap-2.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {mitmHosts.length > 0 && (
              <button
                type="button"
                onClick={handleCopyHosts}
                title={mitmHosts.map((h) => `127.0.0.1 ${h}`).join("\n")}
                aria-label="Chép cấu hình hosts"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-transparent px-2 text-[11px] font-medium text-slate-400 hover:text-sky-200 hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">
                  {copiedHosts ? "check" : "content_copy"}
                </span>
                <span className="hidden sm:inline">
                  {copiedHosts ? "Đã chép" : "Chép hosts"}
                </span>
              </button>
            )}

            <div className="flex items-center gap-2 pl-2 border-l border-white/[0.07]">
              <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                Chặn DNS
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={dnsActive}
                aria-label={`Bật hoặc tắt chặn DNS cho ${tool.name}`}
                onClick={handleDnsToggle}
                disabled={!serverRunning || loading}
                title={!serverRunning ? "Bật Cầu nối MITM (:443) trước khi bật chặn DNS" : undefined}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-45 ${
                  !serverRunning || loading ? "cursor-not-allowed" : "cursor-pointer"
                } ${
                  dnsActive && serverRunning
                    ? "border-sky-300/35 bg-sky-400/20"
                    : "border-white/[0.10] bg-white/[0.05]"
                }`}
              >
                <span
                  className={`inline-block size-4 transform rounded-full shadow transition-transform ${
                    dnsActive && serverRunning
                      ? "translate-x-5.5 bg-sky-100"
                      : "translate-x-1 bg-slate-400"
                  }`}
                />
              </button>
            </div>

            {!embedded && (
              <button
                type="button"
                onClick={onToggle}
                aria-label="Thu gọn hoặc mở rộng bảng ánh xạ"
                className="flex size-8 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.025] text-slate-400 hover:text-text-main transition-colors cursor-pointer"
              >
                <span
                  className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                    isExpanded ? "rotate-180" : ""
                  }`}
                >
                  expand_more
                </span>
              </button>
            )}
          </div>
        </div>

        {showBody && (
          <div className="border-t border-white/[0.06] flex flex-col">
            {/* Warning & Stale Alerts */}
            {(activeWarning || staleCount > 0) && (
              <div className="px-4 pt-3 flex flex-col gap-2">
                {activeWarning && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-400/[0.07] border border-amber-300/25 text-xs text-amber-200/90"
                  >
                    <span className="material-symbols-outlined text-[15px] shrink-0">info</span>
                    <span>{activeWarning}</span>
                  </div>
                )}

                {staleCount > 0 && (
                  <div
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-400/[0.07] border border-amber-300/25 text-xs text-amber-200/90"
                    role="alert"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="material-symbols-outlined text-[15px] shrink-0">link_off</span>
                      <span>
                        <span className="font-mono font-semibold tabular-nums">{staleCount}</span> slot
                        đang trỏ tới đích không còn tồn tại. Gỡ về gốc để tránh lỗi 404.
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={clearStaleMappings}
                      className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-lg border border-amber-300/30 bg-amber-400/15 px-2.5 text-xs font-medium text-amber-100 hover:bg-amber-400/25 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]">undo</span>
                      <span>Gỡ về gốc</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Clean 1-Row Toolbar: Quiet Search + Underline Filters + Compact Monochrome Bulk Actions */}
            <div className="px-4 py-2.5 border-b border-white/[0.08] bg-gradient-to-r from-[rgba(18,28,60,0.50)] via-[rgba(12,20,44,0.40)] to-[rgba(18,28,60,0.50)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
                <div className="relative w-full sm:w-56 min-w-0">
                  <span className="material-symbols-outlined text-[14px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm model hoặc đích..."
                    className="w-full h-8 pl-8 pr-7 rounded-xl border border-white/[0.14] bg-[rgba(14,22,48,0.75)] text-xs text-sky-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-300/40 focus:border-sky-300/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.40)] transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-text-main cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]">close</span>
                    </button>
                  )}
                </div>

                {/* Underline / Ghost Filter Toggles */}
                <div
                  className="flex flex-wrap items-center gap-1 shrink-0"
                  role="tablist"
                  aria-label="Lọc trạng thái slot"
                >
                  {[
                    { id: "all", label: "Tất cả", count: totalModelsCount },
                    { id: "mapped", label: "Đã ánh xạ", count: totalMappedCount },
                    { id: "passthrough", label: "Đi thẳng", count: totalPassthroughCount },
                    ...(staleCount > 0
                      ? [{ id: "stale", label: "Lỗi thời", count: staleCount }]
                      : []),
                  ].map((chip) => {
                    const active = effectiveStatusFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          safePlayHudSound("click");
                          startTransition(() => {
                            setStatusFilter(chip.id);
                          });
                        }}
                        className={`relative inline-flex h-8 items-center gap-1 px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "text-sky-100 font-semibold"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {active && (
                          <span
                            className="pointer-events-none absolute -bottom-px inset-x-0 h-0.5 bg-gradient-to-r from-sky-300/80 via-indigo-400/60 to-transparent"
                            aria-hidden="true"
                          />
                        )}
                        <span>{chip.label}</span>
                        <span className="font-mono text-[10.5px] opacity-70">({chip.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Monochrome Glass Bulk Actions */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {combos?.length > 0 && (
                  <div className="inline-flex items-center gap-1">
                    {combos.length > 1 && (
                      <select
                        aria-label="Chọn Combo áp dụng hàng loạt"
                        value={activeBulkCombo}
                        onChange={(e) => setSelectedBulkCombo(e.target.value)}
                        className="h-7 rounded-lg border border-white/[0.14] bg-[rgba(14,22,48,0.80)] px-2 text-xs font-mono text-sky-100 shadow-[inset_0_1px_3px_rgba(0,0,0,0.40)] focus:outline-none focus:border-sky-300/45 max-w-[130px]"
                      >
                        {combos.map((combo) => (
                          <option key={combo.id || combo.name} value={combo.name}>
                            {combo.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => assignModelsToTarget(activeBulkCombo, filteredModels)}
                      disabled={!activeBulkCombo || filteredModels.length === 0}
                      title={`Áp dụng Combo "${activeBulkCombo}" cho các model đang hiển thị`}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 text-xs font-medium text-slate-300 hover:text-text-main hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]">layers</span>
                      <span>Gán hàng loạt</span>
                    </button>
                  </div>
                )}

                {tool.id === "antigravity" && (
                  <button
                    type="button"
                    onClick={applyAIStudio2ApiPreset}
                    title="Ánh xạ 1-click toàn bộ slot Gemini & Orchestrator sang AIStudio2API (kèm mức thinking)"
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-400/10 px-2.5 text-xs font-medium text-sky-200 hover:bg-sky-400/20 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[13px]">bolt</span>
                    <span>Preset AIStudio2API</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fillModelsDefault(filteredModels)}
                  disabled={filteredModels.length === 0}
                  title={`Gán mặc định (${tool.id === "kiro" ? "kiro/*" : "ag/*"}) cho danh sách đang hiển thị`}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 text-xs font-medium text-slate-300 hover:text-text-main hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[13px]">auto_fix_high</span>
                  <span>Mặc định</span>
                </button>

                <button
                  type="button"
                  onClick={() => clearModelsMappings(filteredModels)}
                  disabled={filteredModels.length === 0}
                  title="Xóa ánh xạ của các model đang hiển thị để đi thẳng gốc"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 text-xs font-medium text-slate-400 hover:text-rose-200/90 hover:bg-rose-400/[0.08] hover:border-rose-300/20 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[13px]">delete_sweep</span>
                  <span>Đi thẳng</span>
                </button>
              </div>
            </div>

            {/* Spacious Hairline Patchbay Rows (1-col below xl, 2-col on xl+) */}
            <div className="p-4 flex flex-col gap-3 overscroll-contain touch-pan-y">
              {modelGroups.length > 0 ? (
                modelGroups.map((grp) => {
                  const mappedCount = grp.models.filter((m) =>
                    (modelMappings[m.alias] || "").trim()
                  ).length;
                  return (
                    <details
                      key={grp.key}
                      open
                      className="group rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,56,0.65)] via-[rgba(11,18,40,0.72)] to-[rgba(8,14,32,0.80)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden transition-colors"
                    >
                      <summary
                        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 cursor-pointer select-none bg-gradient-to-r from-[rgba(22,34,70,0.75)] via-[rgba(16,26,56,0.70)] to-[rgba(12,20,44,0.75)] hover:from-[rgba(26,40,82,0.85)] hover:to-[rgba(15,24,52,0.85)] transition-colors border-b border-white/[0.08] ${grp.accentBorder}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`material-symbols-outlined text-[15px] ${grp.iconColor}`}>
                            {grp.icon}
                          </span>
                          <span className="text-xs font-semibold text-text-main tracking-tight">
                            {grp.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-group-key={grp.key}
                            onClick={handleGroupFillDefault}
                            className="rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:text-text-main hover:bg-white/[0.06] transition-colors cursor-pointer"
                          >
                            Gán nhóm
                          </button>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {mappedCount}/{grp.models.length}
                          </span>
                          <span className="material-symbols-outlined text-[16px] text-slate-400 transition-transform group-open:rotate-180">
                            expand_more
                          </span>
                        </div>
                      </summary>

                      <div className="p-3 grid grid-cols-1 xl:grid-cols-2 gap-2.5 border-t border-white/[0.05] overscroll-contain touch-pan-y">
                        {grp.models.map(renderPatchbaySlot)}
                      </div>
                    </details>
                  );
                })
              ) : (
                <div className="rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,56,0.65)] via-[rgba(11,18,40,0.72)] to-[rgba(8,14,32,0.80)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] py-8 px-4 text-center flex flex-col items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-slate-500">
                    search_off
                  </span>
                  <p className="text-xs text-slate-400">
                    {searchQuery
                      ? `Không tìm thấy model nào khớp với "${searchQuery}".`
                      : "Không có slot nào trong bộ lọc hiện tại."}
                  </p>
                  {(searchQuery || effectiveStatusFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("all");
                      }}
                      className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-medium text-sky-200 hover:bg-white/[0.06] cursor-pointer"
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md">
          <div className="mx-4 flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-sky-300/30 bg-gradient-to-b from-[rgba(18,28,62,0.96)] via-[rgba(12,20,46,0.98)] to-[rgba(8,14,34,0.99)] p-5 sm:p-6 shadow-[0_16px_48px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(186,230,253,0.22)]">
            <h3 className="font-semibold text-text-main">Yêu cầu mật khẩu sudo</h3>
            <div className="flex items-start gap-3 p-3 bg-amber-400/[0.07] border border-amber-300/20 rounded-xl">
              <span className="material-symbols-outlined text-amber-200/85 text-[20px]">warning</span>
              <p className="text-xs text-slate-300">
                Cần quyền sudo để cập nhật tệp <span className="font-mono">/etc/hosts</span> và làm mới
                bộ nhớ đệm DNS
              </p>
            </div>
            <Input
              type="password"
              placeholder="Nhập mật khẩu sudo"
              value={sudoPassword}
              onChange={(e) => setSudoPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !loading) handleConfirmPassword();
              }}
            />
            {modalError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-rose-400/[0.08] border border-rose-300/25 text-rose-200">
                <span className="material-symbols-outlined text-[14px]">error</span>
                <span>{modalError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowPasswordModal(false);
                  setSudoPassword("");
                  setModalError(null);
                }}
                disabled={loading}
              >
                Hủy
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmPassword} loading={loading}>
                Xác nhận
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Model Select Modal */}
      {modalOpen && (
        <ModelSelectModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onSelect={handleModelSelect}
          selectedModel={currentEditingAlias ? modelMappings[currentEditingAlias] : null}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={`Chọn model đích cho ${currentEditingAlias}`}
        />
      )}
    </>
  );
}

export default memo(MitmToolCard);