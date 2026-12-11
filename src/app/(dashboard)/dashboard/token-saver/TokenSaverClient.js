"use client";

import { useState, useEffect, useCallback, useRef, startTransition } from "react";
import Button from "@/shared/components/Button";
import Input from "@/shared/components/Input";
import Modal, { ConfirmModal } from "@/shared/components/Modal";
import { playHudSound } from "@/shared/utils/hudAudio";
import { getCachedData, setCachedData } from "@/shared/utils/swrCache";
import { getCurrentLocale, onLocaleChange } from "@/i18n/runtime";
import { cn } from "@/shared/utils/cn";
import TokenSaverFlowCircuit from "./TokenSaverFlowCircuit";
import TokenSaverImpactHero from "./components/TokenSaverImpactHero";
import TokenSaverSandbox from "./components/TokenSaverSandbox";
import {
  WENYAN_LOCALES,
  CAVEMAN_LEVELS,
  PONYTAIL_LEVELS,
  CLAUDE_CACHE_TTLS,
} from "../endpoint/endpointConstants";

function SoftSwitch({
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

const WORKBENCH_TABS = [
  { id: "stage-config", label: "Tinh chỉnh", icon: "tune" },
  { id: "sandbox", label: "X-Ray Sandbox", icon: "science" },
  { id: "aux-plugins", label: "Phụ trợ", icon: "extension" },
  { id: "live-log", label: "Nhật ký", icon: "receipt_long" },
];

const AUX_SUB_TABS = [
  { id: "customPrompt", label: "Prompt riêng", icon: "edit_note" },
  { id: "claudeCache", label: "Bộ đệm Claude", icon: "cached" },
  { id: "plugins", label: "Plugins Antigravity", icon: "extension" },
];

const TOOL_DEDUP_MODES = [
  {
    id: "cache-safe",
    label: "Giữ Cache (Cache-Safe)",
    desc: "Giữ nguyên lần đọc đầu tiên để bảo toàn Prompt Cache prefix; thay thế các lần lặp sau bằng tham chiếu SHA-256.",
  },
  {
    id: "recency",
    label: "Ưu tiên mới nhất (Recency)",
    desc: "Giữ kết quả mới nhất ở cuối hội thoại; thay thế các bản trùng lặp cũ hơn bằng tham chiếu.",
  },
];

const SMART_PRESETS = [
  {
    id: "balanced",
    label: "Cân bằng & Giữ Cache",
    badge: "Khuyên dùng",
    icon: "balance",
    desc: "Bật trọn bộ tầng 1 (RTK + JSON Min + TOON + Dedup Cache-Safe + Epoch Fold) + Caveman Full + Ponytail Full.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "cache-safe",
      cavemanEnabled: true,
      cavemanLevel: "full",
      ponytailEnabled: true,
      ponytailLevel: "full",
    },
  },
  {
    id: "max",
    label: "Tiết kiệm tối đa",
    badge: "Nén sâu nhất",
    icon: "local_fire_department",
    desc: "Dedup Recency + Caveman Ultra + Ponytail Full — triệt tiêu tối đa chi phí token.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "recency",
      cavemanEnabled: true,
      cavemanLevel: "ultra",
      ponytailEnabled: true,
      ponytailLevel: "full",
    },
  },
  {
    id: "lossless",
    label: "An toàn tuyệt đối",
    badge: "0% đổi văn phong",
    icon: "verified_user",
    desc: "Chỉ bật RTK + TOON + Tool Dedup (Cache-Safe), tắt hoàn toàn Caveman & Ponytail.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "cache-safe",
      cavemanEnabled: false,
      ponytailEnabled: false,
    },
  },
];

const RTK_FILTERS = [
  { id: "git", label: "Git", desc: "Nén git diff, status, log và metadata commit" },
  { id: "tests", label: "Pytest / Cargo / Go", desc: "Thu gọn trace và danh sách test pass dài" },
  { id: "types", label: "TS / Mypy / Ruff", desc: "Lọc cảnh báo lặp của typecheck và linter" },
  { id: "logs", label: "Terminal Logs", desc: "Loại bỏ mã màu ANSI và các dòng lặp thừa" },
];

const DEFAULT_RTK_FILTERS = {
  git: true,
  tests: true,
  types: true,
  logs: true,
};

const PLUGIN_FALLBACK_DESC = {
  "agy-dart": "Bộ tối ưu ngữ cảnh & token cho Antigravity trên Node >= 22.16 (thay thế agy-fast & context-mode).",
  "agy-fast": "Plugin tăng tốc & nén ngữ cảnh Antigravity tương thích Node >= 20.",
  "context-mode": "Nén và cô đọng context window cho Antigravity IDE.",
  codegraph: "MCP Server lập chỉ mục đồ thị mã nguồn giúp giảm đọc file dư thừa.",
  "codebase-memory-mcp": "MCP Server bộ nhớ codebase dạng đồ thị hiệu năng cao.",
  mcptoon: "Cổng MCP nén payload JSON sang định dạng TOON (yêu cầu Python).",
};

const CAVEMAN_SAMPLES = {
  lite: "Lỗi nằm tại `handleChatCore`: thiếu kiểm tra `body.messages`. Thêm guard `if (!Array.isArray(body.messages)) return null;` trước bước dịch.",
  full: "`handleChatCore` thiếu check `body.messages`. Thêm `if (!Array.isArray(body.messages)) return null;` trước translate.",
  ultra: "`handleChatCore`: guard `Array.isArray(body.messages)` before translate.",
};

function detectTokenSaverPreset(cfg) {
  for (const preset of SMART_PRESETS) {
    const p = preset.patch;
    const matchesCore =
      Boolean(cfg.rtkEnabled) === p.rtkEnabled &&
      Boolean(cfg.toonEnabled) === p.toonEnabled &&
      Boolean(cfg.toolDedupEnabled) === p.toolDedupEnabled &&
      cfg.toolDedupMode === p.toolDedupMode &&
      Boolean(cfg.cavemanEnabled) === p.cavemanEnabled &&
      Boolean(cfg.ponytailEnabled) === p.ponytailEnabled;
    if (!matchesCore) continue;
    if (p.cavemanEnabled && cfg.cavemanLevel !== p.cavemanLevel) continue;
    if (p.ponytailEnabled && cfg.ponytailLevel !== p.ponytailLevel) continue;
    return preset.id;
  }
  return "custom";
}

function getHeadroomPortLabel(url) {
  try {
    const parsed = new URL(url || "http://localhost:8787");
    const port = parsed.port || (parsed.protocol === "https:" ? "443" : "8787");
    return `:${port}`;
  } catch {
    return ":8787";
  }
}

function fmtCompact(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function fmtTime(ts) {
  if (!ts) return "—";
  try {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  } catch {
    return "—";
  }
}

function extractLayerBadges(entry) {
  if (Array.isArray(entry?.appliedLayers) && entry.appliedLayers.length > 0) {
    return entry.appliedLayers.map((l) => String(l).toUpperCase());
  }
  const tags = [];
  if ((entry?.compact?.tokensSaved || 0) > 0 || (entry?.compact?.hits || 0) > 0) tags.push("COMPACT");
  if ((entry?.rtk?.tokensSaved || 0) > 0 || (entry?.rtk?.hits || 0) > 0 || entry?.rtk?.applied) tags.push("RTK");
  if ((entry?.jsonMin?.tokensSaved || 0) > 0 || (entry?.jsonMin?.hits || 0) > 0) tags.push("JSON_MIN");
  if ((entry?.toolSchema?.tokensSaved || 0) > 0 || (entry?.toolSchema?.hits || 0) > 0) tags.push("TOOL_SCHEMA");
  if ((entry?.toon?.tokensSaved || 0) > 0 || (entry?.toon?.hits || 0) > 0 || entry?.toon?.applied) tags.push("TOON");
  if ((entry?.dedup?.tokensSaved || 0) > 0 || (entry?.dedup?.hits || 0) > 0 || entry?.dedup?.applied) tags.push("DEDUP");
  if ((entry?.headroom?.tokensSaved || 0) > 0 || (entry?.headroom?.hits || 0) > 0 || entry?.headroom?.applied) tags.push("HDR");
  if ((entry?.pxpipe?.tokensSaved || 0) > 0 || entry?.pxpipe?.applied) tags.push("PX");
  if (entry?.caveman?.active) tags.push("CAVEMAN");
  if (entry?.ponytail?.active) tags.push("SENIOR");
  return tags;
}

function normalizeRtkFilters(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_RTK_FILTERS };
  return {
    git: raw.git !== false,
    tests: raw.tests !== false,
    types: raw.types !== false,
    logs: raw.logs !== false,
  };
}

export default function TokenSaverClient({ initialSettings = null }) {
  const seedSettings = initialSettings ?? getCachedData("/api/settings") ?? null;

  const [rtkEnabled, setRtkEnabledState] = useState(() =>
    seedSettings ? seedSettings.rtkEnabled !== false : true
  );
  const [toolSchemaCompactEnabled, setToolSchemaCompactEnabled] = useState(() =>
    seedSettings ? seedSettings.toolSchemaCompactEnabled !== false : true
  );
  const [rtkFilters, setRtkFilters] = useState(() =>
    normalizeRtkFilters(seedSettings?.rtkFilters)
  );
  const [toonEnabled, setToonEnabled] = useState(() =>
    seedSettings ? seedSettings.toonEnabled !== false : true
  );
  const [toonMinRows, setToonMinRows] = useState(() =>
    typeof seedSettings?.toonMinRows === "number" && Number.isFinite(seedSettings.toonMinRows)
      ? seedSettings.toonMinRows
      : 3
  );
  const [toonStrict, setToonStrict] = useState(() =>
    seedSettings ? seedSettings.toonStrict !== false : true
  );
  const [toolDedupEnabled, setToolDedupEnabled] = useState(() =>
    seedSettings ? seedSettings.toolDedupEnabled !== false : true
  );
  const [toolDedupMode, setToolDedupMode] = useState(() =>
    seedSettings?.toolDedupMode === "recency" ? "recency" : "cache-safe"
  );
  const [tokenSaverPreset, setTokenSaverPreset] = useState(() =>
    ["balanced", "max", "lossless", "custom"].includes(seedSettings?.tokenSaverPreset)
      ? seedSettings.tokenSaverPreset
      : "balanced"
  );
  const [headroomEnabled, setHeadroomEnabled] = useState(() =>
    Boolean(seedSettings?.headroomEnabled)
  );
  const [headroomUrl, setHeadroomUrl] = useState(
    () => seedSettings?.headroomUrl || "http://localhost:8787"
  );
  const [headroomTimeoutMs, setHeadroomTimeoutMs] = useState(() =>
    typeof seedSettings?.headroomTimeoutMs === "number"
      ? seedSettings.headroomTimeoutMs
      : 3000
  );
  const [codeAware, setCodeAware] = useState(
    () => seedSettings?.headroomCodeAware === true
  );
  const [kompress, setKompress] = useState(() =>
    seedSettings ? seedSettings.headroomKompress !== false : true
  );
  const [headroomMode, setHeadroomMode] = useState(() =>
    seedSettings?.headroomMode === "token" ? "token" : "cache"
  );
  const [headroomTargetRatio, setHeadroomTargetRatio] = useState(() =>
    typeof seedSettings?.headroomTargetRatio === "number"
      ? String(seedSettings.headroomTargetRatio)
      : ""
  );
  const [cavemanEnabled, setCavemanEnabled] = useState(() =>
    Boolean(seedSettings?.cavemanEnabled)
  );
  const [cavemanLevel, setCavemanLevel] = useState(
    () => seedSettings?.cavemanLevel || "full"
  );
  const [ponytailEnabled, setPonytailEnabled] = useState(() =>
    Boolean(seedSettings?.ponytailEnabled)
  );
  const [ponytailLevel, setPonytailLevel] = useState(
    () => seedSettings?.ponytailLevel || "full"
  );
  const [customPromptEnabled, setCustomPromptEnabled] = useState(() =>
    Boolean(seedSettings?.customPromptEnabled)
  );
  const [customPrompt, setCustomPrompt] = useState(() =>
    typeof seedSettings?.customPrompt === "string"
      ? seedSettings.customPrompt
      : ""
  );
  const [claudeCacheTtl, setClaudeCacheTtl] = useState(() =>
    seedSettings?.claudeCacheTtl === "1h" ? "1h" : "5m"
  );
  const [shortCallSkipEnabled, setShortCallSkipEnabled] = useState(() =>
    Boolean(seedSettings?.shortCallSkipEnabled)
  );
  const [shortCallMinChars, setShortCallMinChars] = useState(() =>
    typeof seedSettings?.shortCallMinChars === "number" &&
    Number.isFinite(seedSettings.shortCallMinChars)
      ? seedSettings.shortCallMinChars
      : 1500
  );

  // Workbench Navigation State
  const [selectedStageId, setSelectedStageId] = useState("rtk");
  const [activeWorkbenchTab, setActiveWorkbenchTab] = useState("stage-config");
  const [activeAuxSubTab, setActiveAuxSubTab] = useState("customPrompt");

  const [headroomStatus, setHeadroomStatus] = useState(() => {
    const cached = getCachedData("/api/headroom/status");
    if (cached && typeof cached === "object") {
      return { ...cached, loading: false };
    }
    return {
      installed: false,
      running: false,
      python: null,
      loading: true,
    };
  });

  const [showHeadroomInstallModal, setShowHeadroomInstallModal] = useState(false);
  const [headroomActionLoading, setHeadroomActionLoading] = useState(false);
  const [headroomActionError, setHeadroomActionError] = useState("");
  const [headroomExtras, setHeadroomExtras] = useState(() => {
    const cached = getCachedData("/api/headroom/status");
    return {
      version: cached?.version ?? null,
      extras: cached?.extras || { code: false, ml: false },
      available: ["code", "ml"],
      loading: false,
    };
  });
  const [pendingExtras, setPendingExtras] = useState([]);
  const [extrasActionLoading, setExtrasActionLoading] = useState(false);
  const [extrasActionError, setExtrasActionError] = useState("");
  const [removingExtra, setRemovingExtra] = useState(null);
  const [installLog, setInstallLog] = useState("");
  const [extrasConfirm, setExtrasConfirm] = useState(null);
  const [restartingProxy, setRestartingProxy] = useState(false);
  const [promptSavedHint, setPromptSavedHint] = useState(false);

  const [pluginState, setPluginState] = useState({
    loading: true,
    env: null,
    smartPackIds: [],
    smartPackNote: "",
    plugins: [],
    installing: false,
    currentPluginId: null,
    logTail: "",
  });
  const [pluginActionBusy, setPluginActionBusy] = useState(false);
  const [pluginFeedback, setPluginFeedback] = useState(null);
  const [showPluginLog, setShowPluginLog] = useState(false);

  const logPollRef = useRef(null);
  const logRequestRef = useRef(0);
  const [locale, setLocale] = useState("vi");
  const [impactPeriod, setImpactPeriod] = useState("7d");
  const [impactStats, setImpactStats] = useState(() =>
    getCachedData("/api/token-saver/stats?period=7d") ?? null
  );
  const [impactLoading, setImpactLoading] = useState(false);

  const fetchImpactStats = useCallback(async (targetPeriod, { silent = false } = {}) => {
    const p = targetPeriod || "7d";
    const cacheKey = `/api/token-saver/stats?period=${p}`;
    if (!silent) setImpactLoading(true);
    try {
      const res = await fetch(cacheKey, {
        headers: { "Cache-Control": "no-store" },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === "object") {
        setCachedData(cacheKey, data);
        setImpactStats(data);
      }
    } catch {
      /* fail-open */
    } finally {
      if (!silent) setImpactLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const cached = getCachedData(`/api/token-saver/stats?period=${impactPeriod}`);
      if (cached) setImpactStats(cached);
      fetchImpactStats(impactPeriod, { silent: Boolean(cached) });
    });
    const timer = setInterval(() => {
      if (active && !document.hidden) {
        fetchImpactStats(impactPeriod, { silent: true });
      }
    }, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [impactPeriod, fetchImpactStats]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setLocale(getCurrentLocale());
    });
    const unsubscribe = onLocaleChange(() => setLocale(getCurrentLocale()));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const isWenyanLocale = WENYAN_LOCALES.includes(locale);
  const visibleCavemanLevels = isWenyanLocale
    ? CAVEMAN_LEVELS
    : CAVEMAN_LEVELS.filter((lvl) => !lvl.wenyan);

  const patchSetting = useCallback(
    async (patch) => {
      const existing = getCachedData("/api/settings");
      const base =
        existing && typeof existing === "object" ? existing : initialSettings;
      const hadBase = Boolean(base && typeof base === "object");
      const prevEntries = hadBase
        ? Object.keys(patch).reduce((acc, k) => {
            acc[k] = base[k];
            return acc;
          }, {})
        : null;

      if (hadBase) {
        setCachedData("/api/settings", { ...base, ...patch });
      }
      try {
        const res = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const updated = await res.json().catch(() => null);
          if (updated && typeof updated === "object") {
            setCachedData("/api/settings", updated);
          }
          return true;
        }
        if (prevEntries) {
          const latest = getCachedData("/api/settings") || {};
          setCachedData("/api/settings", { ...latest, ...prevEntries });
        }
        return false;
      } catch (error) {
        console.log("Error updating setting:", error);
        if (prevEntries) {
          const latest = getCachedData("/api/settings") || {};
          setCachedData("/api/settings", { ...latest, ...prevEntries });
        }
        return false;
      }
    },
    [initialSettings]
  );

  useEffect(() => {
    const current = CAVEMAN_LEVELS.find((lvl) => lvl.id === cavemanLevel);
    if (current?.wenyan && !isWenyanLocale) {
      queueMicrotask(() => {
        setCavemanLevel("ultra");
        patchSetting({ cavemanLevel: "ultra" });
      });
    }
  }, [isWenyanLocale, cavemanLevel, patchSetting]);

  const buildPresetPatch = useCallback(
    (overrides) => {
      const merged = {
        rtkEnabled,
        toonEnabled,
        toolDedupEnabled,
        toolDedupMode,
        cavemanEnabled,
        cavemanLevel,
        ponytailEnabled,
        ponytailLevel,
        ...overrides,
      };
      const matchedPreset = detectTokenSaverPreset(merged);
      setTokenSaverPreset(matchedPreset);
      return { ...overrides, tokenSaverPreset: matchedPreset };
    },
    [
      rtkEnabled,
      toonEnabled,
      toolDedupEnabled,
      toolDedupMode,
      cavemanEnabled,
      cavemanLevel,
      ponytailEnabled,
      ponytailLevel,
    ]
  );

  const handleSelectStage = useCallback((stageId) => {
    startTransition(() => {
      setSelectedStageId(stageId);
      setActiveWorkbenchTab("stage-config");
    });
  }, []);

  const handleWorkbenchTabClick = useCallback((tabId) => {
    playHudSound("click");
    startTransition(() => {
      setActiveWorkbenchTab(tabId);
    });
  }, []);

  const handleRtkToggle = async () => {
    playHudSound("toggle");
    const next = !rtkEnabled;
    const prev = rtkEnabled;
    const prevPreset = tokenSaverPreset;
    setRtkEnabledState(next);
    const ok = await patchSetting(buildPresetPatch({ rtkEnabled: next }));
    if (!ok) {
      setRtkEnabledState(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleRtkFilterToggle = async (filterId, nextVal) => {
    const prevFilters = rtkFilters;
    const nextFilters = { ...rtkFilters, [filterId]: nextVal };
    setRtkFilters(nextFilters);
    const ok = await patchSetting({ rtkFilters: nextFilters });
    if (!ok) {
      setRtkFilters(prevFilters);
    }
  };

  const handleToolSchemaCompactToggle = async () => {
    playHudSound("toggle");
    const next = !toolSchemaCompactEnabled;
    const prev = toolSchemaCompactEnabled;
    setToolSchemaCompactEnabled(next);
    const ok = await patchSetting({ toolSchemaCompactEnabled: next });
    if (!ok) {
      setToolSchemaCompactEnabled(prev);
    }
  };

  const handleToonToggle = async () => {
    playHudSound("toggle");
    const next = !toonEnabled;
    const prev = toonEnabled;
    const prevPreset = tokenSaverPreset;
    setToonEnabled(next);
    const ok = await patchSetting(buildPresetPatch({ toonEnabled: next }));
    if (!ok) {
      setToonEnabled(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleToonMinRowsBlur = () => {
    const clamped = Math.max(2, Math.min(50, Math.round(Number(toonMinRows) || 3)));
    setToonMinRows(clamped);
    patchSetting({ toonMinRows: clamped });
  };

  const handleToonStrictToggle = async (next) => {
    const prev = toonStrict;
    setToonStrict(next);
    const ok = await patchSetting({ toonStrict: next });
    if (!ok) {
      setToonStrict(prev);
    }
  };

  const handleToolDedupToggle = async () => {
    playHudSound("toggle");
    const next = !toolDedupEnabled;
    const prev = toolDedupEnabled;
    const prevPreset = tokenSaverPreset;
    setToolDedupEnabled(next);
    const ok = await patchSetting(buildPresetPatch({ toolDedupEnabled: next }));
    if (!ok) {
      setToolDedupEnabled(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleToolDedupMode = async (mode) => {
    const normalized = mode === "recency" ? "recency" : "cache-safe";
    playHudSound("click");
    const prevMode = toolDedupMode;
    const prevPreset = tokenSaverPreset;
    setToolDedupMode(normalized);
    const ok = await patchSetting(buildPresetPatch({ toolDedupMode: normalized }));
    if (!ok) {
      setToolDedupMode(prevMode);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleCavemanToggle = async () => {
    playHudSound("toggle");
    const next = !cavemanEnabled;
    const prev = cavemanEnabled;
    const prevPreset = tokenSaverPreset;
    setCavemanEnabled(next);
    const ok = await patchSetting(buildPresetPatch({ cavemanEnabled: next }));
    if (!ok) {
      setCavemanEnabled(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleCavemanLevel = async (level) => {
    playHudSound("click");
    const prev = cavemanLevel;
    const prevPreset = tokenSaverPreset;
    setCavemanLevel(level);
    const ok = await patchSetting(buildPresetPatch({ cavemanLevel: level }));
    if (!ok) {
      setCavemanLevel(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handlePonytailToggle = async () => {
    playHudSound("toggle");
    const next = !ponytailEnabled;
    const prev = ponytailEnabled;
    const prevPreset = tokenSaverPreset;
    setPonytailEnabled(next);
    const ok = await patchSetting(buildPresetPatch({ ponytailEnabled: next }));
    if (!ok) {
      setPonytailEnabled(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handlePonytailLevel = async (level) => {
    playHudSound("click");
    const prev = ponytailLevel;
    const prevPreset = tokenSaverPreset;
    setPonytailLevel(level);
    const ok = await patchSetting(buildPresetPatch({ ponytailLevel: level }));
    if (!ok) {
      setPonytailLevel(prev);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleApplyPreset = async (preset) => {
    playHudSound("confirm");
    const prevRtk = rtkEnabled;
    const prevToon = toonEnabled;
    const prevDedup = toolDedupEnabled;
    const prevDedupMode = toolDedupMode;
    const prevCaveman = cavemanEnabled;
    const prevCavemanLevel = cavemanLevel;
    const prevPonytail = ponytailEnabled;
    const prevPonytailLevel = ponytailLevel;
    const prevPreset = tokenSaverPreset;

    const p = preset.patch;
    setRtkEnabledState(p.rtkEnabled);
    setToonEnabled(p.toonEnabled);
    setToolDedupEnabled(p.toolDedupEnabled);
    setToolDedupMode(p.toolDedupMode);
    setCavemanEnabled(p.cavemanEnabled);
    if (p.cavemanLevel) setCavemanLevel(p.cavemanLevel);
    setPonytailEnabled(p.ponytailEnabled);
    if (p.ponytailLevel) setPonytailLevel(p.ponytailLevel);
    setTokenSaverPreset(preset.id);
    const ok = await patchSetting({ ...p, tokenSaverPreset: preset.id });
    if (!ok) {
      setRtkEnabledState(prevRtk);
      setToonEnabled(prevToon);
      setToolDedupEnabled(prevDedup);
      setToolDedupMode(prevDedupMode);
      setCavemanEnabled(prevCaveman);
      setCavemanLevel(prevCavemanLevel);
      setPonytailEnabled(prevPonytail);
      setPonytailLevel(prevPonytailLevel);
      setTokenSaverPreset(prevPreset);
    }
  };

  const handleShortCallSkipToggle = async (next) => {
    const prev = shortCallSkipEnabled;
    const clamped = Math.max(200, Math.min(50000, Math.round(Number(shortCallMinChars) || 1500)));
    setShortCallSkipEnabled(next);
    setShortCallMinChars(clamped);
    const ok = await patchSetting({ shortCallSkipEnabled: next, shortCallMinChars: clamped });
    if (!ok) {
      setShortCallSkipEnabled(prev);
    }
  };

  const handleShortCallMinCharsChange = (rawVal) => {
    const num = Number(rawVal);
    if (rawVal === "" || Number.isFinite(num)) {
      setShortCallMinChars(rawVal === "" ? "" : num);
    }
  };

  const handleShortCallMinCharsBlur = () => {
    const clamped = Math.max(200, Math.min(50000, Math.round(Number(shortCallMinChars) || 1500)));
    setShortCallMinChars(clamped);
    patchSetting({ shortCallMinChars: clamped });
  };

  const refreshHeadroomStatus = useCallback(async ({ force = false } = {}) => {
    if (force || !getCachedData("/api/headroom/status")) {
      setHeadroomStatus((s) => (s.loading ? s : { ...s, loading: true }));
    }
    try {
      const res = await fetch(`/api/headroom/status${force ? "?refresh=1" : ""}`, {
        headers: { "Cache-Control": "no-store" },
      });
      const data = await res.json();
      setCachedData("/api/headroom/status", data);
      setHeadroomStatus({ ...data, loading: false });
      if (!data?.installed) {
        setHeadroomExtras({
          version: null,
          extras: { code: false, ml: false },
          available: ["code", "ml"],
          loading: false,
        });
        setPendingExtras([]);
        return;
      }
      if (data.extras && typeof data.extras === "object") {
        setHeadroomExtras((s) => ({
          ...s,
          version: data.version ?? null,
          extras: data.extras,
          available: ["code", "ml"],
          loading: false,
        }));
        setPendingExtras([]);
        return;
      }
      try {
        const er = await fetch(`/api/headroom/extras${force ? "?refresh=1" : ""}`, {
          headers: { "Cache-Control": "no-store" },
        });
        if (!er.ok) throw new Error("extras status failed");
        const ed = await er.json();
        setHeadroomExtras((s) => ({
          ...s,
          version: ed.version ?? null,
          extras: ed.extras || { code: false, ml: false },
          available: ed.available || ["code", "ml"],
          loading: false,
        }));
        setPendingExtras([]);
      } catch {
        setHeadroomExtras({
          version: null,
          extras: { code: false, ml: false },
          available: ["code", "ml"],
          loading: false,
        });
        setPendingExtras([]);
      }
    } catch {
      setHeadroomStatus({
        installed: false,
        running: false,
        python: null,
        loading: false,
      });
      setHeadroomExtras({
        version: null,
        extras: { code: false, ml: false },
        available: ["code", "ml"],
        loading: false,
      });
      setPendingExtras([]);
    }
  }, []);

  const handleHeadroomStart = useCallback(async () => {
    setHeadroomActionError("");
    setHeadroomActionLoading(true);
    try {
      const res = await fetch("/api/headroom/start", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không thể khởi động proxy");
      playHudSound("confirm");
      await refreshHeadroomStatus({ force: true });
    } catch (e) {
      playHudSound("alert");
      setHeadroomActionError(e.message);
    } finally {
      setHeadroomActionLoading(false);
    }
  }, [refreshHeadroomStatus]);

  const handleHeadroomStop = useCallback(async () => {
    setHeadroomActionError("");
    setHeadroomActionLoading(true);
    try {
      const res = await fetch("/api/headroom/stop", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không thể dừng proxy");
      playHudSound("toggle");
      await refreshHeadroomStatus({ force: true });
    } catch (e) {
      playHudSound("alert");
      setHeadroomActionError(e.message);
    } finally {
      setHeadroomActionLoading(false);
    }
  }, [refreshHeadroomStatus]);

  const handleHeadroomToggle = async () => {
    playHudSound("toggle");
    const next = !headroomEnabled;
    const nextUrl = headroomUrl.trim() || "http://localhost:8787";
    setHeadroomUrl(nextUrl);
    setHeadroomEnabled(next);
    await patchSetting({ headroomEnabled: next, headroomUrl: nextUrl });
    const isLocal = headroomStatus.localUrl !== false;
    const canStart = Boolean(headroomStatus.canStart);
    const isRunning = Boolean(headroomStatus.running);
    if (next === true && isLocal && canStart && !isRunning && !headroomActionLoading) {
      await handleHeadroomStart();
    }
  };

  const handleHeadroomUrlBlur = async () => {
    const next = headroomUrl.trim() || "http://localhost:8787";
    setHeadroomUrl(next);
    await patchSetting({ headroomUrl: next });
    refreshHeadroomStatus();
  };

  const handleHeadroomTimeoutBlur = () => {
    const raw = Math.round(Number(headroomTimeoutMs));
    const next = Number.isFinite(raw) && raw > 0 ? raw : 3000;
    setHeadroomTimeoutMs(next);
    patchSetting({ headroomTimeoutMs: next });
  };

  const togglePendingExtra = (extra) => {
    playHudSound("click");
    setPendingExtras((cur) =>
      cur.includes(extra) ? cur.filter((e) => e !== extra) : [...cur, extra]
    );
  };

  const refreshInstallLog = useCallback(async () => {
    const requestId = ++logRequestRef.current;
    try {
      const r = await fetch("/api/headroom/extras?log=1", {
        headers: { "Cache-Control": "no-store" },
      });
      const d = await r.json().catch(() => ({}));
      if (requestId === logRequestRef.current && typeof d.log === "string") {
        setInstallLog(d.log);
      }
    } catch {
      /* ignore transient poll */
    }
  }, []);

  const startLogPolling = useCallback(() => {
    setInstallLog("");
    if (logPollRef.current) clearInterval(logPollRef.current);
    refreshInstallLog();
    logPollRef.current = setInterval(refreshInstallLog, 1500);
  }, [refreshInstallLog]);

  const stopLogPolling = useCallback(() => {
    logRequestRef.current++;
    if (logPollRef.current) {
      clearInterval(logPollRef.current);
      logPollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLogPolling(), [stopLogPolling]);

  const restartManagedProxyIfRunning = useCallback(async () => {
    if (
      !headroomStatus.running ||
      !headroomStatus.managedPid ||
      headroomStatus.localUrl === false
    ) {
      return;
    }
    setRestartingProxy(true);
    setExtrasActionError("");
    try {
      const res = await fetch("/api/headroom/restart", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Khởi động lại thất bại");
      playHudSound("confirm");
      await refreshHeadroomStatus({ force: true });
    } catch (e) {
      playHudSound("alert");
      setExtrasActionError(e.message);
    } finally {
      setRestartingProxy(false);
    }
  }, [
    headroomStatus.running,
    headroomStatus.managedPid,
    headroomStatus.localUrl,
    refreshHeadroomStatus,
  ]);

  const installExtrasConfirmed = useCallback(async () => {
    if (pendingExtras.length === 0) return;
    setExtrasActionLoading(true);
    setExtrasActionError("");
    startLogPolling();
    let readFinalLog = false;
    try {
      const res = await fetch("/api/headroom/extras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extras: pendingExtras }),
      });
      const data = await res.json().catch(() => ({}));
      readFinalLog = res.ok || data.code === "INSTALL_FAILED";
      if (!res.ok) throw new Error(data.error || "Cài đặt thất bại");
      setHeadroomExtras((s) => ({
        ...s,
        version: data.version ?? s.version,
        extras: data.extras || s.extras,
      }));
      setPendingExtras([]);
      playHudSound("confirm");
    } catch (e) {
      playHudSound("alert");
      setExtrasActionError(e.message);
    } finally {
      stopLogPolling();
      setExtrasActionLoading(false);
      if (readFinalLog) await refreshInstallLog();
      else setInstallLog("");
    }
  }, [pendingExtras, startLogPolling, stopLogPolling, refreshInstallLog]);

  const removeExtraConfirmed = useCallback(
    async (extra) => {
      setRemovingExtra(extra);
      setExtrasActionError("");
      startLogPolling();
      let readFinalLog = false;
      try {
        const res = await fetch("/api/headroom/extras", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ extras: [extra] }),
        });
        const data = await res.json().catch(() => ({}));
        readFinalLog = res.ok || data.code === "UNINSTALL_FAILED";
        if (!res.ok) throw new Error(data.error || "Gỡ cài đặt thất bại");
        setHeadroomExtras((s) => ({
          ...s,
          version: data.version ?? s.version,
          extras: data.extras || s.extras,
        }));
        playHudSound("confirm");
      } catch (e) {
        playHudSound("alert");
        setExtrasActionError(e.message);
      } finally {
        stopLogPolling();
        setRemovingExtra(null);
        if (readFinalLog) await refreshInstallLog();
        else setInstallLog("");
      }
    },
    [startLogPolling, stopLogPolling, refreshInstallLog]
  );

  const handleInstallExtras = useCallback(() => {
    if (pendingExtras.length === 0) return;
    if (pendingExtras.includes("ml")) {
      setExtrasConfirm({
        title: "Cài đặt [ml]",
        message:
          "Gói [ml] cần tải khoảng ~1 GB (torch + huggingface-hub). Tiếp tục cài đặt?",
        confirmText: "Cài đặt",
        variant: "primary",
        onConfirm: installExtrasConfirmed,
      });
      return;
    }
    installExtrasConfirmed();
  }, [pendingExtras, installExtrasConfirmed]);

  const handleRemoveExtra = useCallback(
    (extra) => {
      setExtrasConfirm({
        title: `Gỡ cài đặt [${extra}]`,
        message: `Gỡ bỏ gói [${extra}] và các thư viện đi kèm?`,
        confirmText: "Gỡ bỏ",
        variant: "danger",
        onConfirm: () => removeExtraConfirmed(extra),
      });
    },
    [removeExtraConfirmed]
  );

  const toggleExtraActive = useCallback(
    async (extra, value) => {
      setExtrasActionError("");
      if (extra === "code") setCodeAware(value);
      if (extra === "ml") setKompress(value);
      const key = extra === "code" ? "headroomCodeAware" : "headroomKompress";
      await patchSetting({ [key]: value });
      await restartManagedProxyIfRunning();
    },
    [patchSetting, restartManagedProxyIfRunning]
  );

  const handleHeadroomMode = useCallback(
    async (nextMode) => {
      const normalized = nextMode === "token" ? "token" : "cache";
      if (normalized === headroomMode) return;
      playHudSound("click");
      setExtrasActionError("");
      setHeadroomMode(normalized);
      await patchSetting({ headroomMode: normalized });
      await restartManagedProxyIfRunning();
    },
    [headroomMode, patchSetting, restartManagedProxyIfRunning]
  );

  const handleHeadroomTargetRatioBlur = useCallback(async () => {
    const trimmed = String(headroomTargetRatio).trim();
    if (!trimmed) {
      setHeadroomTargetRatio("");
      await patchSetting({ headroomTargetRatio: null });
      await restartManagedProxyIfRunning();
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0.1 || num > 0.95) {
      setHeadroomTargetRatio("");
      await patchSetting({ headroomTargetRatio: null });
      return;
    }
    const rounded = Math.round(num * 100) / 100;
    setHeadroomTargetRatio(String(rounded));
    await patchSetting({ headroomTargetRatio: rounded });
    await restartManagedProxyIfRunning();
  }, [headroomTargetRatio, patchSetting, restartManagedProxyIfRunning]);

  const handleClaudeCacheTtl = async (ttl) => {
    playHudSound("click");
    const prevTtl = claudeCacheTtl;
    setClaudeCacheTtl(ttl);
    const ok = await patchSetting({ claudeCacheTtl: ttl });
    if (!ok) {
      setClaudeCacheTtl(prevTtl);
    }
  };

  const handleCustomPromptToggle = async () => {
    playHudSound("toggle");
    const next = !customPromptEnabled;
    const prev = customPromptEnabled;
    setCustomPromptEnabled(next);
    const ok = await patchSetting({ customPromptEnabled: next });
    if (!ok) {
      setCustomPromptEnabled(prev);
    }
  };

  const handleCustomPromptSave = async () => {
    const ok = await patchSetting({ customPrompt });
    if (ok) {
      setPromptSavedHint(true);
      setTimeout(() => setPromptSavedHint(false), 1800);
    }
  };

  const refreshAntigravityPlugins = useCallback(async () => {
    try {
      const res = await fetch("/api/antigravity/plugins", {
        headers: { "Cache-Control": "no-store" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPluginState({
        loading: false,
        env: data.env || null,
        smartPackIds: Array.isArray(data.smartPackIds) ? data.smartPackIds : [],
        smartPackNote: data.smartPackNote || "",
        plugins: Array.isArray(data.plugins) ? data.plugins : [],
        installing: Boolean(data.installing),
        currentPluginId: data.currentPluginId || null,
        logTail: typeof data.logTail === "string" ? data.logTail : "",
      });
    } catch {
      setPluginState((s) => ({ ...s, loading: false }));
    }
  }, []);

  const handlePluginAction = useCallback(
    async (action, pluginId = null) => {
      if (pluginActionBusy) return;
      playHudSound("click");
      setPluginActionBusy(true);
      setPluginFeedback(null);
      setShowPluginLog(true);
      try {
        const res = await fetch("/api/antigravity/plugins/install", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            ...(pluginId ? { pluginId } : {}),
            autoResolveConflicts: true,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Thao tác thất bại (${res.status})`);
        }
        if (data.status && typeof data.status === "object") {
          setPluginState({
            loading: false,
            env: data.status.env || null,
            smartPackIds: Array.isArray(data.status.smartPackIds)
              ? data.status.smartPackIds
              : [],
            smartPackNote: data.status.smartPackNote || "",
            plugins: Array.isArray(data.status.plugins)
              ? data.status.plugins
              : [],
            installing: Boolean(data.status.installing),
            currentPluginId: data.status.currentPluginId || null,
            logTail:
              typeof data.logTail === "string"
                ? data.logTail
                : typeof data.status.logTail === "string"
                  ? data.status.logTail
                  : "",
          });
        } else {
          await refreshAntigravityPlugins();
        }
        playHudSound("confirm");
        const results = Array.isArray(data.results) ? data.results : [];
        const summaryMsg =
          action === "doctor"
            ? "Đã hoàn tất kiểm tra sức khỏe (Doctor)"
            : action === "install-smart-pack"
              ? "Đã cài đặt xong gói Plugin thông minh"
              : action === "uninstall"
                ? `Đã gỡ cài đặt ${pluginId}`
                : `Đã cài đặt ${pluginId}`;
        setPluginFeedback({
          ok: true,
          message: summaryMsg,
          results,
        });
      } catch (e) {
        playHudSound("alert");
        setPluginFeedback({
          ok: false,
          message: e?.message || "Lỗi xử lý plugin Antigravity",
          results: [],
        });
        await refreshAntigravityPlugins();
      } finally {
        setPluginActionBusy(false);
      }
    },
    [pluginActionBusy, refreshAntigravityPlugins]
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        refreshHeadroomStatus();
        refreshAntigravityPlugins();
      }
    });

    const loadSettings = async () => {
      try {
        const res = await fetch("/api/settings", {
          headers: { "Cache-Control": "no-store" },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled || !data || typeof data !== "object") return;
        setCachedData("/api/settings", data);
        setRtkEnabledState(data.rtkEnabled !== false);
        setToolSchemaCompactEnabled(data.toolSchemaCompactEnabled !== false);
        setRtkFilters(normalizeRtkFilters(data.rtkFilters));
        setToonEnabled(data.toonEnabled !== false);
        if (typeof data.toonMinRows === "number" && Number.isFinite(data.toonMinRows)) {
          setToonMinRows(data.toonMinRows);
        }
        setToonStrict(data.toonStrict !== false);
        setToolDedupEnabled(data.toolDedupEnabled !== false);
        setToolDedupMode(data.toolDedupMode === "recency" ? "recency" : "cache-safe");
        setTokenSaverPreset(
          ["balanced", "max", "lossless", "custom"].includes(data.tokenSaverPreset)
            ? data.tokenSaverPreset
            : "balanced"
        );
        setHeadroomEnabled(Boolean(data.headroomEnabled));
        setHeadroomUrl(data.headroomUrl || "http://localhost:8787");
        if (typeof data.headroomTimeoutMs === "number") {
          setHeadroomTimeoutMs(data.headroomTimeoutMs);
        }
        setCodeAware(data.headroomCodeAware === true);
        setKompress(data.headroomKompress !== false);
        setHeadroomMode(data.headroomMode === "token" ? "token" : "cache");
        setHeadroomTargetRatio(
          typeof data.headroomTargetRatio === "number"
            ? String(data.headroomTargetRatio)
            : ""
        );
        setCavemanEnabled(Boolean(data.cavemanEnabled));
        setCavemanLevel(data.cavemanLevel || "full");
        setPonytailEnabled(Boolean(data.ponytailEnabled));
        setPonytailLevel(data.ponytailLevel || "full");
        setCustomPromptEnabled(Boolean(data.customPromptEnabled));
        setCustomPrompt(
          typeof data.customPrompt === "string" ? data.customPrompt : ""
        );
        setClaudeCacheTtl(data.claudeCacheTtl === "1h" ? "1h" : "5m");
        setShortCallSkipEnabled(Boolean(data.shortCallSkipEnabled));
        if (
          typeof data.shortCallMinChars === "number" &&
          Number.isFinite(data.shortCallMinChars)
        ) {
          setShortCallMinChars(data.shortCallMinChars);
        }
      } catch {
        /* keep SSR defaults */
      }
    };

    loadSettings();
    return () => {
      cancelled = true;
    };
  }, [refreshHeadroomStatus, refreshAntigravityPlugins]);

  useEffect(() => {
    if (!pluginActionBusy && !pluginState.installing) return;
    const timer = setInterval(() => {
      if (!document.hidden) {
        refreshAntigravityPlugins();
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [pluginActionBusy, pluginState.installing, refreshAntigravityPlugins]);

  const headroomRunning = Boolean(headroomStatus.running);
  const headroomLocalUrl = headroomStatus.localUrl !== false;
  const headroomCanStart = Boolean(headroomStatus.canStart);
  const headroomManaged = headroomLocalUrl && Boolean(headroomStatus.managedPid);
  const headroomStarting =
    headroomLocalUrl && !headroomRunning && Boolean(headroomStatus.managedPid);
  const headroomPortLabel = getHeadroomPortLabel(headroomUrl);

  const headroomStatusLabel = headroomStatus.loading
    ? "Đang kiểm tra Proxy…"
    : headroomRunning
      ? headroomManaged
        ? `Proxy ${headroomPortLabel} đang chạy (9Router)`
        : `Proxy ${headroomPortLabel} đang chạy (bên ngoài)`
      : headroomStarting
        ? `Proxy ${headroomPortLabel} đang khởi động…`
        : headroomLocalUrl && !headroomStatus.installed
          ? "Chưa cài Headroom"
          : headroomLocalUrl
            ? `Proxy ${headroomPortLabel} đang tắt`
            : `Proxy ngoài (${headroomPortLabel}) chưa kết nối`;

  const activeCount = [
    rtkEnabled,
    toonEnabled,
    toolDedupEnabled,
    headroomEnabled,
    cavemanEnabled,
    ponytailEnabled,
  ].filter(Boolean).length;

  const byLayer = impactStats?.byLayer || {};
  const recentLogs = Array.isArray(impactStats?.recent) ? impactStats.recent : [];

  const renderStageConfigPanel = () => {
    switch (selectedStageId) {
      case "rtk":
        return (
          <div className="space-y-4">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-violet-300 whitespace-nowrap">
                    Tầng 01 · RTK
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      rtkEnabled
                        ? "border-violet-400/35 bg-violet-500/15 text-violet-200"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {rtkEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.rtk?.hits) || 0).toLocaleString()} hits · -
                    {fmtCompact(byLayer.rtk?.tokensSaved)} tok
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Lọc lệnh terminal &amp; đầu ra công cụ
                </h3>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {rtkEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={rtkEnabled}
                  onChange={handleRtkToggle}
                  label="Bật hoặc tắt RTK"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-text-main">
                  Bộ lọc chuyên biệt theo loại đầu ra
                </span>
                <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                  {Object.values(rtkFilters).filter(Boolean).length}/{RTK_FILTERS.length} bộ lọc bật
                </span>
              </div>

              <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2.5">
                {RTK_FILTERS.map((f) => {
                  const checked = Boolean(rtkFilters[f.id]);
                  return (
                    <div
                      key={f.id}
                      className={cn(
                        "rounded-xl border p-3 flex items-start justify-between gap-3 transition-colors glass-well",
                        checked && rtkEnabled
                          ? "border-violet-400/32 bg-violet-500/[0.10] hover:border-violet-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
                          : "border-white/[0.09] hover:bg-white/[0.04] opacity-75"
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "size-1.5 rounded-full shrink-0",
                              checked && rtkEnabled
                                ? "bg-violet-400 shadow-[0_0_6px_rgba(168,85,247,0.65)]"
                                : "bg-white/20"
                            )}
                          />
                          <span className="text-xs font-bold text-text-main truncate">
                            {f.label}
                          </span>
                        </div>
                        <p className="text-xs text-text-muted leading-snug">{f.desc}</p>
                      </div>

                      <SoftSwitch
                        size="sm"
                        checked={checked}
                        disabled={!rtkEnabled}
                        label={`Bật hoặc tắt bộ lọc ${f.label}`}
                        onChange={(next) => handleRtkFilterToggle(f.id, next)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-3.5 flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 glass-well">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-cyan-300 whitespace-nowrap">
                    TOOL_SCHEMA · Nén định nghĩa công cụ
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      toolSchemaCompactEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {toolSchemaCompactEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.toolSchema?.hits) || 0).toLocaleString()} hits · -
                    {fmtCompact(byLayer.toolSchema?.tokensSaved)} tok
                  </span>
                </div>
                <p className="text-xs text-text-muted leading-relaxed">
                  Tự động rút gọn mô tả dài và loại bỏ metadata thừa ($schema, $id, title, examples)
                  trên OpenAI, Claude, Gemini/Antigravity — giữ nguyên khóa tham số, required/enum và
                  prompt-cache prefix; tự chèn gợi ý UTCP Code Mode khi phát hiện.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {toolSchemaCompactEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={toolSchemaCompactEnabled}
                  onChange={handleToolSchemaCompactToggle}
                  label="Bật hoặc tắt nén Tool Schema"
                />
              </div>
            </div>

            <div className="rounded-xl glass-well p-3.5 text-xs text-text-muted space-y-1">
              <div className="font-semibold text-text-main">Cơ chế nén tầng RTK</div>
              <p className="leading-relaxed">
                Bộ lọc Heuristic phân tích luồng stdout/stderr từ bash, grep, git diff và test runner,
                tự động lược bỏ khung log thừa và giữ nguyên stack trace lỗi quan trọng — tiết kiệm
                trung bình 60–90% token đầu vào trước khi nạp vào ngữ cảnh mô hình.
              </p>
            </div>
          </div>
        );

      case "toon":
        return (
          <div className="space-y-4">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                    Tầng 02 · TOON
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      toonEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {toonEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.toon?.hits) || 0).toLocaleString()} hits · -
                    {fmtCompact(byLayer.toon?.tokensSaved)} tok
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Nén mảng JSON dạng bảng (Tabular TOON)
                </h3>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {toonEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={toonEnabled}
                  onChange={handleToonToggle}
                  label="Bật hoặc tắt TOON"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 @[440px]:grid-cols-2 @[620px]:grid-cols-3 gap-2.5">
              <div className="rounded-xl glass-well p-3 space-y-2">
                <label className="block text-xs font-medium text-text-muted">
                  Ngưỡng số hàng tối thiểu
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={toonMinRows}
                    disabled={!toonEnabled}
                    onChange={(e) => setToonMinRows(e.target.value)}
                    onBlur={handleToonMinRowsBlur}
                    aria-label="Số hàng JSON tối thiểu để nén TOON"
                    className="w-20 rounded-lg border border-white/[0.12] bg-white/[0.045] px-2.5 py-1 font-mono text-xs font-bold text-emerald-300 tabular-nums focus:border-sky-400/60 focus:outline-none disabled:opacity-50"
                  />
                  <span className="text-xs text-text-muted">hàng</span>
                </div>
                <p className="text-[11px] text-text-subtle">
                  Mặc định ≥ 3 đối tượng đồng nhất khóa.
                </p>
              </div>

              <div className="rounded-xl glass-well p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-text-muted">
                    Kiểm tra cấu trúc chặt
                  </span>
                  <SoftSwitch
                    size="sm"
                    checked={toonStrict}
                    disabled={!toonEnabled}
                    label="Bật chế độ kiểm tra cấu trúc TOON chặt"
                    onChange={handleToonStrictToggle}
                  />
                </div>
                <div className="font-mono text-xs font-semibold text-sky-300">
                  {toonStrict ? "Fail-Open nghiêm ngặt" : "Linh hoạt"}
                </div>
                <p className="text-[11px] text-text-subtle">
                  Giữ nguyên JSON gốc nếu khóa không đồng nhất.
                </p>
              </div>

              <div className="rounded-xl glass-well p-3 space-y-1.5">
                <span className="text-xs font-medium text-text-muted">
                  Kích thước kích hoạt
                </span>
                <div className="font-mono text-sm font-bold text-emerald-300 tabular-nums">
                  ≥ 400 ký tự
                </div>
                <p className="text-[11px] text-text-subtle">
                  Bỏ qua payload ngắn &amp; yêu cầu tiết kiệm ≥ 15%.
                </p>
              </div>
            </div>

            <div className="rounded-xl glass-well p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-text-main">
                  Định dạng nén bảng TOON mẫu
                </span>
                <span className="font-mono text-[11px] text-emerald-300 whitespace-nowrap">
                  Tiết kiệm ~45% ký tự khóa lặp
                </span>
              </div>
              <pre className="p-3 rounded-lg bg-white/[0.045] border border-white/[0.10] font-mono text-[11px] text-slate-200 leading-relaxed overflow-x-auto">
{`users[3]{id,name,role}:
 101,operator,admin
 102,verifier,auditor
 103,runner,worker`}
              </pre>
            </div>
          </div>
        );

      case "toolDedup":
        return (
          <div className="space-y-4">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-indigo-300 whitespace-nowrap">
                    Tầng 03 · Tool Dedup
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      toolDedupEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {toolDedupEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.dedup?.hits) || 0).toLocaleString()} hits · -
                    {fmtCompact(byLayer.dedup?.tokensSaved)} tok
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Khử trùng lặp kết quả đọc file &amp; tool output
                </h3>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {toolDedupEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={toolDedupEnabled}
                  onChange={handleToolDedupToggle}
                  label="Bật hoặc tắt Tool Dedup"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-main">
                Chế độ khử trùng lặp
              </div>
              <div className="grid grid-cols-1 @[520px]:grid-cols-2 gap-3">
                {TOOL_DEDUP_MODES.map((mode) => {
                  const isSelected = toolDedupMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => handleToolDedupMode(mode.id)}
                      className={cn(
                        "text-left p-3.5 rounded-xl border transition-all cursor-pointer",
                        isSelected
                          ? "border-emerald-400/50 bg-gradient-to-r from-emerald-500/18 to-sky-500/12 shadow-[0_0_18px_rgba(168,85,247,0.14)]"
                          : "border-white/[0.09] bg-white/[0.035] hover:bg-sky-400/[0.06] hover:border-white/20"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-text-main">
                          {mode.label}
                        </span>
                        <span
                          className={cn(
                            "size-2 rounded-full shrink-0",
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#a855f7]"
                              : "bg-white/20"
                          )}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-text-muted leading-relaxed">
                        {mode.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl glass-well p-3.5 text-xs text-text-muted leading-relaxed space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-text-main">
                  Dấu vân tay SHA-256 &amp; SimHash 64-bit
                </span>
                <span className="font-mono text-[11px] text-indigo-300 tabular-nums">
                  SimHash: {Number(byLayer.dedup?.simhashHits) || 0} · File Dedup:{" "}
                  {Number(byLayer.dedup?.fileDedupHits) || 0}
                </span>
              </div>
              <p>
                Thay thế nội dung file hoặc kết quả tool trùng lặp bằng mã tham chiếu gọn{" "}
                <code className="font-mono text-sky-300">[REF: #sha256-hash]</code>, giúp mô hình
                nhận biết dữ liệu không đổi mà không tốn token nạp lại.
              </p>
            </div>
          </div>
        );

      case "headroom":
        return (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 w-full">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-violet-300 whitespace-nowrap">
                    Tầng 04 · Headroom {headroomPortLabel}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2.5 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      headroomRunning
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : headroomStarting
                          ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {headroomStatusLabel}
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Proxy nén ngữ cảnh hội thoại đa tầng
                </h3>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-2 mr-1">
                  <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                    {headroomEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <SoftSwitch
                    checked={headroomEnabled}
                    onChange={handleHeadroomToggle}
                    label="Bật hoặc tắt tầng Headroom"
                  />
                </div>
                {headroomRunning && headroomManaged ? (
                  <>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="restart_alt"
                      loading={restartingProxy}
                      onClick={restartManagedProxyIfRunning}
                    >
                      Khởi động lại
                    </Button>
                    <Button
                      size="xs"
                      variant="danger"
                      icon="stop_circle"
                      loading={headroomActionLoading}
                      onClick={handleHeadroomStop}
                    >
                      {headroomActionLoading ? "Đang dừng…" : "Dừng Proxy"}
                    </Button>
                  </>
                ) : headroomStarting ? (
                  <Button
                    size="xs"
                    variant="danger"
                    icon="cancel"
                    loading={headroomActionLoading}
                    onClick={handleHeadroomStop}
                  >
                    {headroomActionLoading ? "Đang hủy…" : "Hủy khởi động"}
                  </Button>
                ) : !headroomRunning && headroomLocalUrl && headroomCanStart ? (
                  <Button
                    size="xs"
                    variant="primary"
                    icon="play_arrow"
                    loading={headroomActionLoading}
                    onClick={handleHeadroomStart}
                  >
                    {headroomActionLoading ? "Đang khởi động…" : `Khởi động ${headroomPortLabel}`}
                  </Button>
                ) : null}

                <Button
                  size="xs"
                  variant="outline"
                  icon="settings"
                  onClick={() => setShowHeadroomInstallModal(true)}
                >
                  Nâng cao
                </Button>

                {headroomRunning && (
                  <a
                    href="/api/headroom/proxy/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-sky-300 hover:text-sky-200 underline ml-1 whitespace-nowrap"
                  >
                    <span>Dashboard {headroomPortLabel}</span>
                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                  </a>
                )}
              </div>
            </div>

            {headroomRunning && !headroomManaged && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 p-3 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed">
                <span className="material-symbols-outlined text-[16px] text-amber-300 shrink-0 mt-0.5">
                  warning
                </span>
                <div>
                  <span className="font-semibold text-amber-100">
                    Proxy {headroomPortLabel} đang chạy bên ngoài phiên 9Router này.
                  </span>{" "}
                  Thay đổi Chế độ nén, <code className="font-mono text-amber-100">--target-ratio</code>{" "}
                  hoặc <code className="font-mono text-amber-100">[code]</code>/
                  <code className="font-mono text-amber-100">[ml]</code> chỉ được lưu vào cấu hình
                  chứ không tự khởi động lại tiến trình proxy đang chạy — hãy chỉnh tại phiên đang
                  quản lý {headroomPortLabel} hoặc khởi động lại proxy thủ công để áp dụng.
                </div>
              </div>
            )}

            {headroomActionError && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-3 text-xs text-rose-300 font-mono">
                {headroomActionError}
              </div>
            )}

            {/* Primary Headroom Controls Grid */}
            <div className="grid grid-cols-1 @[560px]:grid-cols-2 gap-3">
              {/* Compression Mode */}
              <div className="rounded-xl glass-well p-3 space-y-2">
                <span className="text-xs font-medium text-text-muted">
                  Chế độ nén Proxy
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-white/[0.045] p-1 border border-white/[0.10]">
                  {[
                    { id: "cache", label: "Cache (mặc định)" },
                    { id: "token", label: "Token (nén sâu)" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={restartingProxy}
                      onClick={() => handleHeadroomMode(m.id)}
                      className={cn(
                        "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer",
                        headroomMode === m.id
                          ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-xs"
                          : "text-text-muted hover:text-text-main"
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Ratio */}
              <div className="rounded-xl glass-well p-3 space-y-1.5">
                <span className="text-xs font-medium text-text-muted">
                  Tỉ lệ giữ lại (--target-ratio)
                </span>
                <Input
                  value={headroomTargetRatio}
                  onChange={(e) => setHeadroomTargetRatio(e.target.value)}
                  onBlur={handleHeadroomTargetRatioBlur}
                  placeholder="Tự động (hoặc 0.4)"
                  inputClassName="font-mono text-xs py-1.5 bg-white/[0.045]"
                />
              </div>

              {/* Proxy URL */}
              <div className="rounded-xl glass-well p-3 space-y-1.5">
                <span className="text-xs font-medium text-text-muted">
                  URL Headroom Proxy
                </span>
                <Input
                  value={headroomUrl}
                  onChange={(e) => setHeadroomUrl(e.target.value)}
                  onBlur={handleHeadroomUrlBlur}
                  placeholder="http://localhost:8787"
                  inputClassName="font-mono text-xs py-1.5 bg-white/[0.045]"
                />
              </div>

              {/* Timeout & Internal Port */}
              <div className="rounded-xl glass-well p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-text-muted">
                    Thời gian chờ (ms)
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                    Cổng {headroomPortLabel}
                  </span>
                </div>
                <Input
                  value={String(headroomTimeoutMs)}
                  onChange={(e) => setHeadroomTimeoutMs(e.target.value)}
                  onBlur={handleHeadroomTimeoutBlur}
                  placeholder="3000"
                  inputClassName="font-mono text-xs py-1.5 bg-white/[0.045]"
                />
              </div>
            </div>

            {extrasActionError && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-3 text-xs text-rose-300 font-mono">
                {extrasActionError}
              </div>
            )}

            {/* Extras Packages: [code] (codeAware) & [ml] (kompress) */}
            {headroomStatus.installed && (
              <div className="rounded-xl glass-well p-3.5 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-text-main">
                      Gói mở rộng Headroom
                    </span>
                    {headroomExtras.version && (
                      <span className="font-mono text-[11px] text-text-muted">
                        v{headroomExtras.version}
                      </span>
                    )}
                  </div>
                  {pendingExtras.length > 0 && (
                    <Button
                      size="xs"
                      variant="primary"
                      loading={extrasActionLoading}
                      onClick={handleInstallExtras}
                    >
                      Cài [{pendingExtras.join(",")}]
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {headroomExtras.available.map((extra) => {
                    const installed = Boolean(headroomExtras.extras[extra]);
                    const pending = pendingExtras.includes(extra);
                    const active = extra === "code" ? codeAware : kompress;
                    const labelHint = extra === "code" ? "Code-Aware AST" : "Kompress ML";

                    if (installed) {
                      return (
                        <div
                          key={extra}
                          className="inline-flex items-center gap-2 text-xs pl-2.5 pr-2 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-text-main"
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            disabled={restartingProxy}
                            onChange={() => toggleExtraActive(extra, !active)}
                            className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
                          />
                          <span className="font-mono font-semibold">[{extra}]</span>
                          <span className="text-[11px] text-text-muted">{labelHint}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtra(extra)}
                            disabled={removingExtra === extra}
                            className="size-4 flex items-center justify-center text-rose-400 hover:text-rose-300 ml-0.5 cursor-pointer"
                            title={`Gỡ [${extra}]`}
                          >
                            ×
                          </button>
                        </div>
                      );
                    }

                    return (
                      <label
                        key={extra}
                        className={cn(
                          "inline-flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer",
                          pending
                            ? "border-sky-400 bg-sky-500/18 text-sky-200"
                            : "border-white/[0.1] bg-white/[0.045] text-text-muted hover:text-text-main"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={pending}
                          onChange={() => togglePendingExtra(extra)}
                          className="w-3.5 h-3.5 accent-sky-400"
                        />
                        <span className="font-mono font-semibold">[{extra}]</span>
                        <span className="text-[11px]">{labelHint}</span>
                      </label>
                    );
                  })}
                </div>

                {installLog && (
                  <pre className="max-h-32 overflow-auto p-2.5 font-mono text-[11px] rounded-lg bg-white/[0.045] border border-white/[0.10] text-slate-200 whitespace-pre-wrap">
                    {installLog}
                  </pre>
                )}
              </div>
            )}
          </div>
        );

      case "caveman": {
        const previewText =
          CAVEMAN_SAMPLES[cavemanLevel] || CAVEMAN_SAMPLES.full;
        return (
          <div className="space-y-4">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                    Tầng 05 · Output Compressor (Caveman)
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      cavemanEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {cavemanEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.caveman?.requests) || 0).toLocaleString()} lượt kích hoạt
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Nén phản hồi của mô hình LLM
                </h3>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {cavemanEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={cavemanEnabled}
                  onChange={handleCavemanToggle}
                  label="Bật hoặc tắt Output Compressor (Caveman)"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-text-main">
                Mức độ cô đọng phản hồi
              </span>
              <div className="grid grid-cols-1 @[520px]:grid-cols-3 gap-2.5">
                {visibleCavemanLevels.map((lvl) => {
                  const isSelected = cavemanLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handleCavemanLevel(lvl.id)}
                      className={cn(
                        "text-left p-3.5 rounded-xl border transition-all cursor-pointer",
                        isSelected
                          ? "border-emerald-400/50 bg-gradient-to-r from-emerald-500/18 to-sky-500/12 shadow-[0_0_16px_rgba(168,85,247,0.14)]"
                          : "border-white/[0.09] bg-white/[0.035] hover:bg-sky-400/[0.06] hover:border-white/20"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-text-main">
                          {lvl.label}
                        </span>
                        <span
                          className={cn(
                            "size-2 rounded-full shrink-0",
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#a855f7]"
                              : "bg-white/20"
                          )}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-text-muted leading-snug">
                        {lvl.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Caveman Compression Style Preview */}
            <div className="rounded-xl glass-well p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-text-main">
                  Xem trước văn phong đầu ra ({cavemanLevel})
                </span>
                <span className="font-mono text-[11px] text-emerald-300 whitespace-nowrap">
                  Giảm ~65% token đầu ra
                </span>
              </div>
              <div className="rounded-lg border border-white/[0.10] bg-white/[0.045] p-2.5 font-mono text-[11.5px] text-emerald-100 leading-relaxed">
                {previewText}
              </div>
              <p className="text-xs text-text-muted leading-relaxed">
                Tự động loại bỏ lời chào, văn phong xã giao và từ nối thừa nhưng giữ nguyên 100%
                mã nguồn, đường dẫn file, câu lệnh và số liệu kỹ thuật.
              </p>
            </div>
          </div>
        );
      }

      case "ponytail":
        return (
          <div className="space-y-4">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-indigo-300 whitespace-nowrap">
                    Tầng 06 · Senior Code Opt (Ponytail)
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap",
                      ponytailEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {ponytailEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted tabular-nums whitespace-nowrap">
                    {(Number(byLayer.ponytail?.requests) || 0).toLocaleString()} lượt kích hoạt
                  </span>
                </div>
                <h3 className="text-base font-bold text-text-main mt-1">
                  Định hướng mô hình viết code tối giản chuẩn Senior
                </h3>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 whitespace-nowrap">
                  {ponytailEnabled ? "Đang bật" : "Đang tắt"}
                </span>
                <SoftSwitch
                  checked={ponytailEnabled}
                  onChange={handlePonytailToggle}
                  label="Bật hoặc tắt Senior Code Opt (Ponytail)"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-text-main">
                Mức độ tối giản mã nguồn
              </span>
              <div className="grid grid-cols-1 @[520px]:grid-cols-3 gap-2.5">
                {PONYTAIL_LEVELS.map((lvl) => {
                  const isSelected = ponytailLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handlePonytailLevel(lvl.id)}
                      className={cn(
                        "text-left p-3.5 rounded-xl border transition-all cursor-pointer",
                        isSelected
                          ? "border-emerald-400/50 bg-gradient-to-r from-teal-500/18 to-sky-500/12 shadow-[0_0_16px_rgba(168,85,247,0.14)]"
                          : "border-white/[0.09] bg-white/[0.035] hover:bg-sky-400/[0.06] hover:border-white/20"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-text-main">
                          {lvl.label}
                        </span>
                        <span
                          className={cn(
                            "size-2 rounded-full shrink-0",
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#a855f7]"
                              : "bg-white/20"
                          )}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-text-muted leading-snug">
                        {lvl.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl glass-well p-3.5 text-xs text-text-muted space-y-2 leading-relaxed">
              <div className="font-semibold text-text-main">
                Nguyên tắc tối ưu mã nguồn
              </div>
              <ul className="space-y-1 list-disc pl-4">
                <li>Áp dụng triệt để YAGNI — không tạo abstraction, factory hay wrapper thừa.</li>
                <li>Ưu tiên thư viện chuẩn (stdlib) và API gốc sẵn có của dự án.</li>
                <li>Sửa trực tiếp đúng phạm vi yêu cầu, cắt giảm boilerplate sinh token dư.</li>
              </ul>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const renderAuxPluginsPanel = () => {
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
  };

  const renderLiveLogPanel = () => {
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
            onClick={() => fetchImpactStats(impactPeriod, { silent: false })}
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
              onClick={() => setActiveWorkbenchTab("sandbox")}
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
  };

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* 1. Unified Top Refinery Telemetry & Preset Deck */}
      <TokenSaverImpactHero
        stats={impactStats}
        loading={impactLoading}
        period={impactPeriod}
        onPeriodChange={setImpactPeriod}
        onRefresh={() => fetchImpactStats(impactPeriod, { silent: false })}
        presets={SMART_PRESETS}
        activePreset={tokenSaverPreset}
        onSelectPreset={handleApplyPreset}
        shortCallSkipEnabled={shortCallSkipEnabled}
        onToggleShortCallSkip={handleShortCallSkipToggle}
        shortCallMinChars={shortCallMinChars}
        onShortCallMinCharsChange={handleShortCallMinCharsChange}
        onShortCallMinCharsBlur={handleShortCallMinCharsBlur}
        activeCount={activeCount}
      />

      {/* 2. Split 6-Stage Optical Refinery Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Rack (5 cols): Interactive Vertical 6-Stage Sequential Optical Rack */}
        <div className="xl:col-span-5 min-w-0">
          <TokenSaverFlowCircuit
            selectedStageId={selectedStageId}
            onSelectStage={handleSelectStage}
            rtkEnabled={rtkEnabled}
            onToggleRtk={handleRtkToggle}
            toonEnabled={toonEnabled}
            onToggleToon={handleToonToggle}
            toolDedupEnabled={toolDedupEnabled}
            toolDedupMode={toolDedupMode}
            onToggleToolDedup={handleToolDedupToggle}
            headroomEnabled={headroomEnabled}
            headroomRunning={headroomRunning}
            headroomStarting={headroomStarting}
            headroomPortLabel={headroomPortLabel}
            onToggleHeadroom={handleHeadroomToggle}
            cavemanEnabled={cavemanEnabled}
            cavemanLevel={cavemanLevel}
            onToggleCaveman={handleCavemanToggle}
            ponytailEnabled={ponytailEnabled}
            ponytailLevel={ponytailLevel}
            onTogglePonytail={handlePonytailToggle}
            customPromptEnabled={customPromptEnabled}
            claudeCacheTtl={claudeCacheTtl}
            realStats={impactStats}
          />
        </div>

        {/* Right Studio Workbench (7 cols): Single Precision Chassis with 4 Hairline Tabs */}
        <section
          aria-label="Bàn điều khiển tinh chỉnh Token Saver"
          className="@container relative xl:col-span-7 min-w-0 rounded-2xl glass-surface overflow-hidden transform-gpu isolate"
        >
          {/* Hairline Top Tab Bar (zero-overflow at 1280px, 1440px & 390px) */}
          <div
            role="tablist"
            aria-label="Chức năng bàn làm việc Token Saver"
            className="border-b border-white/[0.08] bg-white/[0.03] px-1.5 sm:px-2 pt-1 flex flex-wrap @[440px]:flex-nowrap items-center gap-0.5 sm:gap-1 overflow-x-hidden"
          >
            {WORKBENCH_TABS.map((tab) => {
              const active = activeWorkbenchTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleWorkbenchTabClick(tab.id)}
                  className={cn(
                    "relative inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 rounded-t-md",
                    active
                      ? "text-white bg-violet-500/[0.12]"
                      : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]"
                  )}
                >
                  <span
                    className={cn(
                      "material-symbols-outlined text-[15px]",
                      active ? "text-violet-300" : "text-slate-400"
                    )}
                  >
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                  {tab.id === "live-log" && recentLogs.length > 0 && (
                    <span className="font-mono text-[9.5px] px-1.5 py-[0.5px] rounded-full bg-violet-500/18 border border-violet-400/32 text-violet-200 tabular-nums">
                      {recentLogs.length}
                    </span>
                  )}
                  {active && (
                    <div
                      className="pointer-events-none absolute bottom-0 inset-x-0 h-0.5 bg-violet-400"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Workbench Tab Body */}
          <div className="p-4 sm:p-5 min-w-0">
            <div className={activeWorkbenchTab === "stage-config" ? "block" : "hidden"}>
              {renderStageConfigPanel()}
            </div>
            <div className={activeWorkbenchTab === "sandbox" ? "block" : "hidden"}>
              <TokenSaverSandbox
                embedded
                rtkEnabled={rtkEnabled}
                toonEnabled={toonEnabled}
                toolDedupEnabled={toolDedupEnabled}
                toolDedupMode={toolDedupMode}
                headroomEnabled={headroomEnabled}
                cavemanEnabled={cavemanEnabled}
                ponytailEnabled={ponytailEnabled}
              />
            </div>
            <div className={activeWorkbenchTab === "aux-plugins" ? "block" : "hidden"}>
              {renderAuxPluginsPanel()}
            </div>
            <div className={activeWorkbenchTab === "live-log" ? "block" : "hidden"}>
              {renderLiveLogPanel()}
            </div>
          </div>
        </section>
      </div>

      {/* Headroom Management / Advanced Setup Modal */}
      <Modal
        isOpen={showHeadroomInstallModal}
        title={headroomRunning ? "Quản lý Headroom Proxy" : "Cài đặt Headroom Proxy"}
        onClose={() => setShowHeadroomInstallModal(false)}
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
              onClick={() => refreshHeadroomStatus({ force: true })}
              variant="outline"
              fullWidth
            >
              Kiểm tra lại
            </Button>
            <Button
              onClick={() => setShowHeadroomInstallModal(false)}
              variant="primary"
              fullWidth
            >
              Xong
            </Button>
          </div>
        </div>
      </Modal>

      {/* Extras Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(extrasConfirm)}
        onClose={() => setExtrasConfirm(null)}
        onConfirm={() => {
          const fn = extrasConfirm?.onConfirm;
          setExtrasConfirm(null);
          fn?.();
        }}
        title={extrasConfirm?.title}
        message={extrasConfirm?.message}
        confirmText={extrasConfirm?.confirmText}
        cancelText="Hủy"
        variant={extrasConfirm?.variant}
      />
    </div>
  );
}
