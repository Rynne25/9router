"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Button from "@/shared/components/Button";
import Input from "@/shared/components/Input";
import Modal, { ConfirmModal } from "@/shared/components/Modal";
import HudFrame from "@/shared/components/hud/HudFrame";
import NumberTicker from "@/shared/components/hud/NumberTicker";
import MagneticButton from "@/shared/components/hud/MagneticButton";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getCachedData, setCachedData } from "@/shared/utils/swrCache";
import { getCurrentLocale, onLocaleChange } from "@/i18n/runtime";
import {
  WENYAN_LOCALES,
  CAVEMAN_LEVELS,
  PONYTAIL_LEVELS,
  CLAUDE_CACHE_TTLS,
} from "../endpoint/endpointConstants";

const PEDAL_MODULES = [
  {
    id: "rtk",
    code: "RTK-01",
    name: "RTK",
    role: "Lọc lệnh & công cụ",
    tag: "-60–90% IN",
    tagSub: "Nén git/grep/log",
    icon: "terminal",
  },
  {
    id: "toon",
    code: "TOON-02",
    name: "TOON",
    role: "Nén JSON dạng bảng",
    tag: "-30–60% JSON",
    tagSub: "Mảng JSON ≥ 3 hàng",
    icon: "table_chart",
  },
  {
    id: "toolDedup",
    code: "DEDUP-03",
    name: "Tool Dedup",
    role: "Khử trùng lặp kết quả",
    tag: "-15–40% REP",
    tagSub: "Mã hóa SHA-256",
    icon: "content_copy",
  },
  {
    id: "headroom",
    code: "HEAD-04",
    name: "Headroom :8787",
    role: "Nén ngữ cảnh hội thoại",
    tag: "-20–40% CTX",
    tagSub: "Proxy qua :8787",
    icon: "compress",
  },
  {
    id: "caveman",
    code: "CAVE-05",
    name: "Output Compressor",
    role: "Nén phản hồi LLM",
    tag: "-65% OUT",
    tagSub: "Cắt lọc từ thừa",
    icon: "psychology_alt",
  },
  {
    id: "ponytail",
    code: "PONY-06",
    name: "Senior Code Opt",
    role: "Code tối giản kiểu Senior",
    tag: "SENIOR CODE",
    tagSub: "YAGNI & stdlib",
    icon: "code_blocks",
  },
];

const AUX_BAY_ITEMS = [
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
    desc: "Bật trọn bộ tầng 1 (RTK + TOON + Dedup Cache-Safe) + Caveman Full + Ponytail Full.",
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
  { id: "git", label: "Git", desc: "Nén git diff, status, log" },
  { id: "tests", label: "Pytest / Cargo / Go", desc: "Thu gọn trace & output pass" },
  { id: "types", label: "TS / Mypy / Ruff", desc: "Lọc thông báo typecheck/lint" },
  { id: "logs", label: "Terminal Logs", desc: "Loại bỏ escape ANSI & lặp dòng" },
];

const PLUGIN_FALLBACK_DESC = {
  "agy-dart": "Bộ tối ưu ngữ cảnh & token cho Antigravity trên Node >= 22.16 (thay thế agy-fast & context-mode).",
  "agy-fast": "Plugin tăng tốc & nén ngữ cảnh Antigravity tương thích Node >= 20.",
  "context-mode": "Nén và cô đọng context window cho Antigravity IDE.",
  codegraph: "MCP Server lập chỉ mục đồ thị mã nguồn giúp giảm đọc file dư thừa.",
  "codebase-memory-mcp": "MCP Server bộ nhớ codebase dạng đồ thị hiệu năng cao.",
  mcptoon: "Cổng MCP nén payload JSON sang định dạng TOON (yêu cầu Python).",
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

function PhosphorLed({ state = "gray", pulse = false }) {
  const isEmerald = state === "emerald";
  const isAmber = state === "amber";

  return (
    <div className="relative flex items-center justify-center size-4 shrink-0">
      <div className="size-3.5 rounded-full bg-gradient-to-b from-zinc-800 to-black border border-white/20 p-0.5 shadow-inner flex items-center justify-center">
        <span
          className={`size-2 rounded-full transition-all duration-300 ${
            isEmerald
              ? `bg-[#10b981] shadow-[0_0_10px_#10b981,0_0_3px_#34d399,inset_0_1px_1px_rgba(255,255,255,0.8)] ${
                  pulse ? "animate-pulse" : ""
                }`
              : isAmber
                ? `bg-[#f59e0b] shadow-[0_0_8px_#f59e0b,0_0_2px_#fbbf24,inset_0_1px_1px_rgba(255,255,255,0.8)] ${
                    pulse ? "animate-pulse" : ""
                  }`
                : "bg-zinc-700/80 border border-zinc-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]"
          }`}
        />
      </div>
      {isEmerald && (
        <span className="absolute -inset-1 rounded-full bg-emerald-500/25 blur-xs pointer-events-none" />
      )}
      {isAmber && (
        <span className="absolute -inset-1 rounded-full bg-amber-500/25 blur-xs pointer-events-none" />
      )}
    </div>
  );
}

function TactileStompswitch({ active = false, onClick }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      aria-pressed={active}
      title={active ? "Đạp công tắc để TẮT (Bypass)" : "Đạp công tắc để BẬT (Engage)"}
      className="group relative flex items-center justify-center cursor-pointer select-none focus:outline-none transition-transform active:scale-95"
    >
      {/* Outer Hex Collar */}
      <div className="relative flex items-center justify-center size-12 sm:size-13 rounded-full bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950 p-1 shadow-[0_4px_10px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.3)] border border-white/10 group-hover:border-white/20">
        {/* Threaded inner ring */}
        <div className="flex items-center justify-center size-full rounded-full bg-gradient-to-b from-zinc-800 via-zinc-900 to-black p-1 shadow-inner">
          {/* Spring Plunger */}
          <div
            className={`flex items-center justify-center size-7 sm:size-8 rounded-full transition-all duration-150 ${
              active
                ? "bg-gradient-to-b from-zinc-400 via-zinc-600 to-zinc-800 shadow-[inset_0_3px_5px_rgba(0,0,0,0.9),0_1px_2px_rgba(255,255,255,0.25)] translate-y-0.5"
                : "bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-700 shadow-[0_3px_6px_rgba(0,0,0,0.8),inset_0_1.5px_2px_rgba(255,255,255,0.6)]"
            }`}
          >
            {/* Actuator Center Dot */}
            <div className="size-3 rounded-full border border-zinc-400/50 bg-zinc-700/60 flex items-center justify-center">
              <span
                className={`size-1.5 rounded-full ${
                  active
                    ? "bg-emerald-400 shadow-[0_0_4px_#34d399]"
                    : "bg-zinc-500"
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </button>
  );
}

function VisualPatchCable({ leftActive = false, rightActive = false }) {
  const isEngaged = leftActive && rightActive;
  const isStandby = leftActive || rightActive;

  return (
    <div className="hidden xl:flex flex-col items-center justify-center w-5 shrink-0 relative select-none">
      <svg
        className="w-5 h-16 overflow-visible"
        viewBox="0 0 20 64"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M 0 32 C 6 54, 14 54, 20 32"
          stroke={
            isEngaged
              ? "#10b981"
              : isStandby
                ? "#06b6d4"
                : "rgba(255,255,255,0.12)"
          }
          strokeWidth="3.5"
          strokeLinecap="round"
          className="transition-colors duration-300"
        />
        {isEngaged && (
          <path
            d="M 0 32 C 6 54, 14 54, 20 32"
            stroke="#34d399"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="animate-pulse"
          />
        )}
      </svg>
      {/* Jack plugs */}
      <div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1 size-2 rounded-full bg-zinc-400 border border-zinc-600 shadow-2xs" />
      <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1 size-2 rounded-full bg-zinc-400 border border-zinc-600 shadow-2xs" />
    </div>
  );
}

export default function TokenSaverClient({ initialSettings = null }) {
  const seedSettings = initialSettings ?? getCachedData("/api/settings") ?? null;

  const [rtkEnabled, setRtkEnabledState] = useState(() =>
    seedSettings ? seedSettings.rtkEnabled !== false : true
  );
  const [toonEnabled, setToonEnabled] = useState(() =>
    seedSettings ? seedSettings.toonEnabled !== false : true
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

  // Active module selected into the Bottom Rack Bay
  const [selectedBayId, setSelectedBayId] = useState("headroom");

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

  const { copied, copy } = useCopyToClipboard();
  const { motionPaused } = useHudPrefs();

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
      if (base && typeof base === "object") {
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
        return false;
      } catch (error) {
        console.log("Error updating setting:", error);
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

  const handleToolDedupMode = (mode) => {
    const normalized = mode === "recency" ? "recency" : "cache-safe";
    playHudSound("click");
    setToolDedupMode(normalized);
    patchSetting(buildPresetPatch({ toolDedupMode: normalized }));
  };

  const handleCavemanToggle = () => {
    playHudSound("toggle");
    const next = !cavemanEnabled;
    setCavemanEnabled(next);
    patchSetting(buildPresetPatch({ cavemanEnabled: next }));
  };

  const handleCavemanLevel = (level) => {
    playHudSound("click");
    setCavemanLevel(level);
    patchSetting(buildPresetPatch({ cavemanLevel: level }));
  };

  const handlePonytailToggle = () => {
    playHudSound("toggle");
    const next = !ponytailEnabled;
    setPonytailEnabled(next);
    patchSetting(buildPresetPatch({ ponytailEnabled: next }));
  };

  const handlePonytailLevel = (level) => {
    playHudSound("click");
    setPonytailLevel(level);
    patchSetting(buildPresetPatch({ ponytailLevel: level }));
  };

  const handleApplyPreset = async (preset) => {
    playHudSound("confirm");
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
    await patchSetting({ ...p, tokenSaverPreset: preset.id });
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
    try {
      const res = await fetch("/api/headroom/restart", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Khởi động lại thất bại");
      await refreshHeadroomStatus();
    } catch (e) {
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

  const handleClaudeCacheTtl = (ttl) => {
    playHudSound("click");
    setClaudeCacheTtl(ttl);
    patchSetting({ claudeCacheTtl: ttl });
  };

  const handleCustomPromptToggle = () => {
    playHudSound("toggle");
    const next = !customPromptEnabled;
    setCustomPromptEnabled(next);
    patchSetting({ customPromptEnabled: next });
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
        setToonEnabled(data.toonEnabled !== false);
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

  // Module state dictionary for the 6 pedalboard units
  const moduleStates = {
    rtk: {
      active: rtkEnabled,
      led: rtkEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleRtkToggle,
      statusText: rtkEnabled ? "ĐANG LỌC" : "BYPASS",
    },
    toon: {
      active: toonEnabled,
      led: toonEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleToonToggle,
      statusText: toonEnabled ? "BẢNG TOON" : "BYPASS",
    },
    toolDedup: {
      active: toolDedupEnabled,
      led: toolDedupEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleToolDedupToggle,
      statusText: toolDedupEnabled
        ? toolDedupMode === "recency"
          ? "RECENCY"
          : "CACHE-SAFE"
        : "BYPASS",
    },
    headroom: {
      active: headroomEnabled,
      led:
        headroomEnabled && headroomRunning
          ? "emerald"
          : headroomEnabled && (headroomStarting || headroomStatus.loading)
            ? "amber"
            : headroomEnabled
              ? "amber"
              : "gray",
      pulse: headroomStarting || (headroomRunning && !motionPaused),
      toggle: handleHeadroomToggle,
      statusText: headroomRunning
        ? `:8787 ONLINE`
        : headroomStarting
          ? "STARTING…"
          : headroomEnabled
            ? "STANDBY"
            : "OFFLINE",
    },
    caveman: {
      active: cavemanEnabled,
      led: cavemanEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleCavemanToggle,
      statusText: cavemanEnabled
        ? `LVL: ${cavemanLevel.toUpperCase()}`
        : "BYPASS",
    },
    ponytail: {
      active: ponytailEnabled,
      led: ponytailEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handlePonytailToggle,
      statusText: ponytailEnabled
        ? `LVL: ${ponytailLevel.toUpperCase()}`
        : "BYPASS",
    },
  };

  const activeCount = Object.values(moduleStates).filter((m) => m.active).length;

  // Render the dynamic control panel inside the Bottom Rack Bay
  const renderRackBayContent = () => {
    switch (selectedBayId) {
      case "rtk":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 01] // RTK COMMAND & TOOL FILTER
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      rtkEnabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {rtkEnabled ? "ENGAGED" : "BYPASSED"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Nén kết quả lệnh Terminal &amp; Công cụ
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="xs"
                  variant={rtkEnabled ? "danger" : "primary"}
                  icon={rtkEnabled ? "power_settings_new" : "bolt"}
                  onClick={handleRtkToggle}
                >
                  {rtkEnabled ? "Tắt RTK (Bypass)" : "Kích hoạt RTK"}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {RTK_FILTERS.map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-white">
                      {f.label}
                    </span>
                    <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                  </div>
                  <p className="text-xs text-zinc-400 leading-snug">{f.desc}</p>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 text-xs text-zinc-400 space-y-1">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                Cơ chế hoạt động RTK
              </div>
              <p>
                Bộ lọc Heuristic phân tích luồng stdout/stderr từ bash, grep, git
                diff và test runner, tự động lược bỏ các dòng lặp và khung log
                thừa, tiết kiệm trung bình 60–90% token đầu vào trước khi nạp
                vào context LLM.
              </p>
            </div>
          </div>
        );

      case "toon":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 02] // TOON JSON TABULAR COMPRESSION
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      toonEnabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {toonEnabled ? "ENGAGED" : "BYPASSED"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Nén mảng JSON dạng bảng (Tabular TOON)
                </h4>
              </div>
              <Button
                size="xs"
                variant={toonEnabled ? "danger" : "primary"}
                icon={toonEnabled ? "power_settings_new" : "bolt"}
                onClick={handleToonToggle}
              >
                {toonEnabled ? "Tắt TOON (Bypass)" : "Kích hoạt TOON"}
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  Ngưỡng mảng
                </span>
                <div className="text-sm font-mono font-bold text-emerald-400">
                  ≥ 3 phần tử đồng nhất
                </div>
                <p className="text-xs text-zinc-500">
                  Tự động chuyển key lặp thành header bảng.
                </p>
              </div>

              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  Kích thước kích hoạt
                </span>
                <div className="text-sm font-mono font-bold text-emerald-400">
                  ≥ 400 ký tự JSON
                </div>
                <p className="text-xs text-zinc-500">
                  Bỏ qua payload nhỏ để tránh overhead.
                </p>
              </div>

              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  An toàn dữ liệu
                </span>
                <div className="text-sm font-mono font-bold text-brand-400">
                  Fail-Open Pure-JS
                </div>
                <p className="text-xs text-zinc-500">
                  Giữ JSON gốc nếu cấu trúc không đồng nhất.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 text-xs text-zinc-400 space-y-1.5 font-mono">
              <div className="text-[11px] font-bold uppercase text-zinc-300">
                Định dạng nén bảng TOON mẫu
              </div>
              <div className="p-2 rounded bg-black/50 border border-white/5 text-[11px] text-zinc-300 leading-relaxed overflow-x-auto">
                [TOON: users | id, name, role]
                <br />
                | 101 | operator | admin |
                <br />
                | 102 | verifier | auditor |
                <br />
                | 103 | runner | worker |
              </div>
            </div>
          </div>
        );

      case "toolDedup":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 03] // TOOL CALL DEDUPLICATION
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      toolDedupEnabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {toolDedupEnabled ? "ENGAGED" : "BYPASSED"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Khử trùng lặp kết quả đọc file &amp; tool output
                </h4>
              </div>
              <Button
                size="xs"
                variant={toolDedupEnabled ? "danger" : "primary"}
                icon={toolDedupEnabled ? "power_settings_new" : "bolt"}
                onClick={handleToolDedupToggle}
              >
                {toolDedupEnabled ? "Tắt Dedup (Bypass)" : "Kích hoạt Dedup"}
              </Button>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-xs font-bold uppercase text-zinc-300">
                Chế độ khử trùng lặp (Mode)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TOOL_DEDUP_MODES.map((mode) => {
                  const isSelected = toolDedupMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => handleToolDedupMode(mode.id)}
                      className={`text-left p-3.5 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-500/50 bg-emerald-500/10 shadow-[0_0_15px_rgba(16,185,129,0.15)]"
                          : "border-white/[0.07] bg-[#111319]/70 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-white">
                          {mode.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-zinc-700"
                          }`}
                        />
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                        {mode.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 text-xs text-zinc-400">
              SHA-256 fingerprint sẽ thay thế nội dung file trùng lặp
              bằng mã băm rút gọn <code>[REF: #sha256-hash]</code>, giúp model
              nhận biết file không đổi mà không tốn token nạp lại.
            </div>
          </div>
        );

      case "headroom":
        return (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 04] // HEADROOM CONTEXT PROXY :8787
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      headroomRunning
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : headroomStarting
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {headroomStatusLabel}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Proxy nén ngữ cảnh hội thoại đa tầng
                </h4>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {headroomRunning && headroomManaged ? (
                  <Button
                    size="xs"
                    variant="danger"
                    icon="stop_circle"
                    loading={headroomActionLoading}
                    onClick={handleHeadroomStop}
                  >
                    {headroomActionLoading ? "Đang dừng…" : "Dừng Proxy :8787"}
                  </Button>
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
                    {headroomActionLoading
                      ? "Đang khởi động…"
                      : "Khởi động Proxy :8787"}
                  </Button>
                ) : null}

                <Button
                  size="xs"
                  variant="outline"
                  icon="settings"
                  onClick={() => setShowHeadroomInstallModal(true)}
                >
                  Cấu hình Proxy
                </Button>

                {headroomRunning && (
                  <a
                    href="/api/headroom/proxy/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-brand-400 hover:text-brand-300 underline"
                  >
                    <span>Dashboard :8787</span>
                    <span className="material-symbols-outlined text-[13px]">
                      open_in_new
                    </span>
                  </a>
                )}
              </div>
            </div>

            {headroomActionError && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-300 font-mono">
                {headroomActionError}
              </div>
            )}

            {/* Quick Controls Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Mode switch */}
              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-2">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  Chế độ nén Proxy
                </span>
                <div className="flex items-center gap-1 rounded bg-black/40 p-1 border border-white/5">
                  {[
                    { id: "cache", label: "Cache (mặc định)" },
                    { id: "token", label: "Token (nén sâu)" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={restartingProxy}
                      onClick={() => handleHeadroomMode(m.id)}
                      className={`flex-1 py-1 rounded font-mono text-xs font-bold transition-all cursor-pointer ${
                        headroomMode === m.id
                          ? "bg-brand-600 text-white shadow-xs"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Ratio */}
              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1.5">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  Tỉ lệ giữ lại (--target-ratio)
                </span>
                <Input
                  value={headroomTargetRatio}
                  onChange={(e) => setHeadroomTargetRatio(e.target.value)}
                  onBlur={handleHeadroomTargetRatioBlur}
                  placeholder="Tự động (hoặc 0.4)"
                  className="font-mono text-xs h-8 bg-black/40"
                />
              </div>

              {/* Port & Telemetry */}
              <div className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 space-y-1.5">
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-400">
                  Cổng kết nối nội bộ
                </span>
                <div className="flex items-center justify-between pt-0.5">
                  <span className="font-mono text-sm font-bold text-white">
                    {headroomPortLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400 border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    <span className="material-symbols-outlined text-[11px]">
                      verified
                    </span>
                    Beacon: OFF
                  </span>
                </div>
              </div>
            </div>

            {/* Extras packages */}
            {headroomStatus.installed && (
              <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase text-zinc-300">
                    Gói mở rộng Headroom{" "}
                    {headroomExtras.version ? `· v${headroomExtras.version}` : ""}
                  </span>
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

                    if (installed) {
                      return (
                        <div
                          key={extra}
                          className="inline-flex items-center gap-1.5 text-xs pl-2 pr-1.5 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-white font-mono"
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            disabled={restartingProxy}
                            onChange={() => toggleExtraActive(extra, !active)}
                            className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
                          />
                          <span>[{extra}]</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtra(extra)}
                            disabled={removingExtra === extra}
                            className="size-4 flex items-center justify-center text-rose-400 hover:text-rose-300 ml-1 cursor-pointer"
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
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border cursor-pointer font-mono ${
                          pending
                            ? "border-brand-500 bg-brand-500/20 text-brand-300"
                            : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={pending}
                          onChange={() => togglePendingExtra(extra)}
                          className="w-3.5 h-3.5 accent-brand-500"
                        />
                        <span>[{extra}]</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );

      case "caveman":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 05] // LLM OUTPUT COMPRESSOR (CAVEMAN)
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      cavemanEnabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {cavemanEnabled ? "ENGAGED" : "BYPASSED"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Nén phản hồi của mô hình LLM
                </h4>
              </div>
              <Button
                size="xs"
                variant={cavemanEnabled ? "danger" : "primary"}
                icon={cavemanEnabled ? "power_settings_new" : "bolt"}
                onClick={handleCavemanToggle}
              >
                {cavemanEnabled ? "Tắt Caveman (Bypass)" : "Kích hoạt Caveman"}
              </Button>
            </div>

            <div className="space-y-2">
              <span className="font-mono text-xs font-bold uppercase text-zinc-300">
                Mức độ cô đọng (Intensity Level)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {visibleCavemanLevels.map((lvl) => {
                  const isSelected = cavemanLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handleCavemanLevel(lvl.id)}
                      className={`text-left p-3.5 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-500/50 bg-emerald-500/10 shadow-[0_0_15px_rgba(16,185,129,0.15)]"
                          : "border-white/[0.07] bg-[#111319]/70 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-white">
                          {lvl.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-zinc-700"
                          }`}
                        />
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 leading-snug">
                        {lvl.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 text-xs text-zinc-400">
              Tiêm chỉ thị hệ thống cô đọng, cắt bỏ lời chào, văn phong xã giao
              và mạo từ dư thừa, giữ nguyên toàn bộ code, file path, command và số
              liệu chính xác. Giảm ~65% token đầu ra.
            </div>
          </div>
        );

      case "ponytail":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-brand-400">
                    [BAY 06] // SENIOR CODE OPTIMIZER (PONYTAIL)
                  </span>
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${
                      ponytailEnabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                    }`}
                  >
                    {ponytailEnabled ? "ENGAGED" : "BYPASSED"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Định hướng mô hình viết code tối giản kiểu Senior
                </h4>
              </div>
              <Button
                size="xs"
                variant={ponytailEnabled ? "danger" : "primary"}
                icon={ponytailEnabled ? "power_settings_new" : "bolt"}
                onClick={handlePonytailToggle}
              >
                {ponytailEnabled ? "Tắt Ponytail (Bypass)" : "Kích hoạt Ponytail"}
              </Button>
            </div>

            <div className="space-y-2">
              <span className="font-mono text-xs font-bold uppercase text-zinc-300">
                Mức độ tối giản code (Minimalism Level)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PONYTAIL_LEVELS.map((lvl) => {
                  const isSelected = ponytailLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handlePonytailLevel(lvl.id)}
                      className={`text-left p-3.5 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-500/50 bg-emerald-500/10 shadow-[0_0_15px_rgba(16,185,129,0.15)]"
                          : "border-white/[0.07] bg-[#111319]/70 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-white">
                          {lvl.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-zinc-700"
                          }`}
                        />
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 leading-snug">
                        {lvl.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#0C0E14] p-3 text-xs text-zinc-400">
              Định hướng model tuân thủ nguyên lý YAGNI (You Aren&apos;t Gonna Need
              It), ưu tiên thư viện chuẩn (stdlib), loại bỏ boilerplate thừa và
              tránh sinh thêm wrapper không cần thiết.
            </div>
          </div>
        );

      case "customPrompt":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <span className="font-mono text-xs font-bold uppercase text-brand-400">
                  [AUX BAY] // TÙY CHỈNH CHỈ THỊ HỆ THỐNG
                </span>
                <h4 className="text-base font-bold text-white mt-0.5">
                  System Prompt tùy biến toàn cục
                </h4>
              </div>
              <div className="flex items-center gap-2">
                {promptSavedHint && (
                  <span className="font-mono text-xs text-emerald-400 font-bold">
                    Đã lưu
                  </span>
                )}
                <Button
                  size="xs"
                  variant="primary"
                  onClick={handleCustomPromptSave}
                >
                  Lưu prompt
                </Button>
                <Button
                  size="xs"
                  variant={customPromptEnabled ? "danger" : "outline"}
                  onClick={handleCustomPromptToggle}
                >
                  {customPromptEnabled ? "Tắt prompt" : "Bật prompt"}
                </Button>
              </div>
            </div>

            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              onBlur={handleCustomPromptSave}
              rows={4}
              placeholder="Ví dụ: Luôn viết code sạch, ưu tiên sửa trực tiếp thay vì sinh mã mẫu giả định..."
              className="w-full rounded-lg border border-white/[0.09] bg-[#0C0E14] p-3 font-mono text-xs text-zinc-200 focus:outline-none focus:border-brand-500"
            />
            <p className="text-xs text-zinc-500">
              Tự động chèn chỉ thị vào mọi yêu cầu độc lập với các bộ tiết kiệm khác.
            </p>
          </div>
        );

      case "claudeCache":
        return (
          <div className="space-y-4">
            <div className="pb-3 border-b border-white/[0.07]">
              <span className="font-mono text-xs font-bold uppercase text-brand-400">
                [AUX BAY] // ANTHROPIC CLAUDE CACHE TTL
              </span>
              <h4 className="text-base font-bold text-white mt-0.5">
                Thời hạn bộ nhớ đệm (Claude Prompt Cache)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CLAUDE_CACHE_TTLS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleClaudeCacheTtl(opt.id)}
                  className={`text-left p-3.5 rounded-lg border transition-all cursor-pointer ${
                    claudeCacheTtl === opt.id
                      ? "border-amber-500/50 bg-amber-500/10 shadow-[0_0_15px_rgba(245,158,11,0.15)]"
                      : "border-white/[0.07] bg-[#111319]/70 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-white">
                      {opt.label}
                    </span>
                    <span
                      className={`size-2 rounded-full ${
                        claudeCacheTtl === opt.id
                          ? "bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                          : "bg-zinc-700"
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>
        );

      case "plugins":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <span className="font-mono text-xs font-bold uppercase text-brand-400">
                  [AUX BAY] // ANTIGRAVITY PLUGINS &amp; MCP
                </span>
                <h4 className="text-base font-bold text-white mt-0.5">
                  Trung tâm Plugin Antigravity (1-Click Auto-Setup)
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="xs"
                  variant="primary"
                  loading={pluginActionBusy || pluginState.installing}
                  onClick={() => handlePluginAction("install-smart-pack")}
                >
                  ⚡ Cài trọn gói thông minh
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  icon="health_and_safety"
                  disabled={pluginActionBusy || pluginState.installing}
                  onClick={() => handlePluginAction("doctor")}
                >
                  Doctor
                </Button>
              </div>
            </div>

            {pluginFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                  pluginFeedback.ok
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                }`}
              >
                {pluginFeedback.message}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {pluginState.plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="rounded-lg border border-white/[0.07] bg-[#111319]/70 p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-white truncate">
                        {plugin.name || plugin.id}
                      </span>
                      {plugin.installed && (
                        <span className="font-mono text-[9px] px-1.5 py-0.2 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-bold uppercase">
                          Đã cài
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 leading-snug">
                      {plugin.summary ||
                        PLUGIN_FALLBACK_DESC[plugin.id] ||
                        "Plugin Antigravity."}
                    </p>
                  </div>
                  <div className="flex items-center justify-end pt-2 border-t border-white/[0.05]">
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

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPluginLog((v) => !v)}
                className="font-mono text-xs text-brand-400 hover:underline cursor-pointer"
              >
                {showPluginLog ? "Ẩn log cài đặt" : "Xem log cài đặt (logTail)"}
              </button>
              {showPluginLog && (
                <pre className="mt-2 p-2.5 rounded bg-black/60 border border-white/10 font-mono text-[10.5px] text-zinc-300 max-h-40 overflow-auto whitespace-pre-wrap">
                  {pluginState.logTail || "Chưa có log."}
                </pre>
              )}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-4 p-4 sm:p-6 text-zinc-200">
      {/* Top Telemetry & Presets Header Strip */}
      <HudFrame chamfer="md" accent="cyan" padding="sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-lg border border-white/10 bg-black/40 text-brand-400 flex items-center justify-center shrink-0 shadow-inner">
              <span className="material-symbols-outlined text-[20px]">tune</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-brand-400">
                  TOKEN SAVER HARDWARE PIPELINE
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-300">
                  6 PEDALS // PEDALBOARD
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Ma Trận Tiết Kiệm Token
              </h1>
            </div>
          </div>

          {/* Quick Telemetry Indicators */}
          <div className="flex items-center gap-2 font-mono text-xs flex-wrap">
            <div className="rounded-md border border-white/[0.08] bg-[#0A0B0E]/80 px-2.5 py-1">
              <span className="text-[10px] text-zinc-500 uppercase mr-1.5">
                KÍCH HOẠT:
              </span>
              <span className="font-bold text-emerald-400">
                <NumberTicker value={activeCount} /> / 6
              </span>
            </div>

            <div className="rounded-md border border-white/[0.08] bg-[#0A0B0E]/80 px-2.5 py-1 flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-500 uppercase">
                HEADROOM:
              </span>
              <span
                className={`size-2 rounded-full ${
                  headroomRunning
                    ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                    : headroomStarting
                      ? "bg-amber-400 animate-pulse"
                      : "bg-zinc-600"
                }`}
              />
              <span
                className={`font-bold ${
                  headroomRunning ? "text-emerald-400" : "text-zinc-400"
                }`}
              >
                {headroomRunning ? ":8787 LIVE" : ":8787 OFF"}
              </span>
            </div>

            <div className="rounded-md border border-white/[0.08] bg-[#0A0B0E]/80 px-2.5 py-1">
              <span className="text-[10px] text-zinc-500 uppercase mr-1.5">
                OUTPUT:
              </span>
              <span className="font-bold text-white">
                {cavemanEnabled ? `CAVE:${cavemanLevel.toUpperCase()}` : "STD"}
              </span>
            </div>
          </div>
        </div>
      </HudFrame>

      {/* 3 Smart Presets Strip */}
      <section aria-label="Cấu hình mẫu thông minh" className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            CẤU HÌNH NHANH (SMART PRESETS)
          </span>
          <span className="text-zinc-500 text-[11px]">
            Đồng bộ hóa 6 mô-đun trong 1 lượt nhấn
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {SMART_PRESETS.map((preset) => {
            const active = tokenSaverPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`text-left rounded-xl border p-2.5 transition-all cursor-pointer relative overflow-hidden select-none ${
                  active
                    ? "border-emerald-500/50 bg-[#11161B] shadow-[0_0_18px_rgba(16,185,129,0.14)]"
                    : "border-white/[0.08] bg-[#0A0B0E]/90 hover:border-white/20 hover:bg-[#111318]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        active ? "text-emerald-400" : "text-zinc-500"
                      }`}
                    >
                      {preset.icon}
                    </span>
                    <span className="font-bold text-xs sm:text-sm text-white truncate">
                      {preset.label}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[9px] px-1.5 py-0.5 rounded border uppercase font-bold shrink-0 ${
                      active
                        ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                        : "border-white/10 bg-white/5 text-zinc-400"
                    }`}
                  >
                    {active ? "Đang chọn" : preset.badge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400 leading-snug line-clamp-1">
                  {preset.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* SINGLE-VIEWPORT HORIZONTAL PEDALBOARD */}
      <section aria-label="Horizontal Pedalboard" className="space-y-2">
        <div className="flex items-center justify-between text-xs px-0.5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
              SIGNAL CHAIN // 6-STAGE PEDALBOARD
            </span>
          </div>
          <span className="text-zinc-500 text-[11px] font-mono">
            Đạp công tắc để Bật/Tắt · Nhấp pedal để mở Rack Bay
          </span>
        </div>

        {/* The Horizontal Chain */}
        <div className="rounded-2xl border border-white/[0.09] bg-[#08090D] p-3 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]">
          <div className="flex flex-col xl:flex-row items-stretch justify-between gap-2.5">
            {PEDAL_MODULES.map((pedal, idx) => {
              const state = moduleStates[pedal.id];
              const isSelected = selectedBayId === pedal.id;
              const nextState =
                idx < PEDAL_MODULES.length - 1
                  ? moduleStates[PEDAL_MODULES[idx + 1].id]
                  : null;

              return (
                <div
                  key={pedal.id}
                  className="flex items-stretch flex-1 min-w-0"
                >
                  {/* Single Pedal Unit */}
                  <div
                    onClick={() => {
                      playHudSound("click");
                      setSelectedBayId(pedal.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        setSelectedBayId(pedal.id);
                      }
                    }}
                    className={`flex-1 rounded-xl p-3 sm:p-3.5 flex flex-col justify-between gap-3 relative transition-all cursor-pointer select-none group border ${
                      isSelected
                        ? "border-emerald-500/70 bg-gradient-to-b from-[#181D26] via-[#12151D] to-[#0A0D13] shadow-[0_0_24px_rgba(16,185,129,0.22)] ring-1 ring-emerald-500/50"
                        : "border-white/[0.08] bg-gradient-to-b from-[#151720] via-[#101218] to-[#0A0B0E] hover:border-white/20 hover:bg-[#141620]"
                    }`}
                  >
                    {/* Corner Screw Rivets */}
                    <div className="absolute top-1.5 left-1.5 size-1.5 rounded-full bg-zinc-600 border border-zinc-800 shadow-inner" />
                    <div className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-zinc-600 border border-zinc-800 shadow-inner" />
                    <div className="absolute bottom-1.5 left-1.5 size-1.5 rounded-full bg-zinc-600 border border-zinc-800 shadow-inner" />
                    <div className="absolute bottom-1.5 right-1.5 size-1.5 rounded-full bg-zinc-600 border border-zinc-800 shadow-inner" />

                    {/* Top Pedal Face: Code, LED & Status */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[9px] font-bold text-zinc-500 tracking-wider">
                          {pedal.code}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <PhosphorLed state={state.led} pulse={state.pulse} />
                        </div>
                      </div>

                      {/* Pedal Name & Icon */}
                      <div className="flex items-center gap-2 pt-0.5">
                        <div
                          className={`size-7 rounded-lg border flex items-center justify-center shrink-0 ${
                            state.active
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                              : "border-white/10 bg-white/5 text-zinc-500"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            {pedal.icon}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-xs sm:text-[13px] text-white leading-tight truncate">
                            {pedal.name}
                          </h3>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {pedal.role}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Middle Section: Savings Badge */}
                    <div className="space-y-1.5 py-1">
                      <div
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-bold tracking-wider uppercase border ${
                          state.active
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.2)]"
                            : "border-white/10 bg-white/5 text-zinc-500"
                        }`}
                      >
                        {pedal.tag}
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                        <span className="truncate">{pedal.tagSub}</span>
                        <span
                          className={`font-bold ${
                            state.active ? "text-emerald-400" : "text-zinc-500"
                          }`}
                        >
                          {state.statusText}
                        </span>
                      </div>
                    </div>

                    {/* Bottom Section: Tactile Stompswitch & Selector pill */}
                    <div className="pt-2 border-t border-white/[0.06] flex flex-col items-center gap-2">
                      <TactileStompswitch
                        active={state.active}
                        onClick={state.toggle}
                      />

                      <div
                        className={`font-mono text-[9px] uppercase tracking-wider font-bold transition-colors ${
                          isSelected
                            ? "text-emerald-400"
                            : "text-zinc-500 group-hover:text-zinc-400"
                        }`}
                      >
                        {isSelected ? "▲ ĐANG XEM RACK" : "NHẤP ĐỂ XEM RACK"}
                      </div>
                    </div>
                  </div>

                  {/* Patch Cable link to next pedal in chain */}
                  {nextState && (
                    <VisualPatchCable
                      leftActive={state.active}
                      rightActive={nextState.active}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* BOTTOM RACK BAY: DYNAMIC SETTINGS PANEL */}
      <section aria-label="Bottom Rack Bay" className="space-y-2">
        {/* Rack Bay Enclosure */}
        <div className="rounded-2xl border border-white/[0.09] bg-[#0A0B0E] shadow-[0_16px_36px_rgba(0,0,0,0.7)] overflow-hidden">
          {/* Rack Mount Ears & Selector Tabs Bar */}
          <div className="border-b border-white/[0.08] bg-[#0E1017] px-3 sm:px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3">
              {/* Rack Screw Ear Simulation */}
              <div className="hidden sm:flex items-center gap-1.5 text-zinc-600 font-mono text-[10px]">
                <span className="size-2 rounded-full border border-zinc-600 bg-black inline-block" />
                <span>19&quot; RACK</span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                <h3 className="font-mono text-xs font-bold text-white uppercase tracking-wider">
                  BOTTOM RACK BAY // BẢNG ĐIỀU KHIỂN CHI TIẾT
                </h3>
              </div>
            </div>

            {/* Quick Rack Unit Selector Pills */}
            <div className="flex items-center gap-1 flex-wrap font-mono text-xs">
              {PEDAL_MODULES.map((m) => {
                const isSelected = selectedBayId === m.id;
                const state = moduleStates[m.id];
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      playHudSound("click");
                      setSelectedBayId(m.id);
                    }}
                    className={`px-2 py-1 rounded font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs"
                        : "text-zinc-400 hover:text-white border border-transparent hover:border-white/10"
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        state.active ? "bg-emerald-400" : "bg-zinc-600"
                      }`}
                    />
                    <span>{m.name}</span>
                  </button>
                );
              })}

              <span className="text-zinc-600 px-1">|</span>

              {AUX_BAY_ITEMS.map((aux) => {
                const isSelected = selectedBayId === aux.id;
                return (
                  <button
                    key={aux.id}
                    type="button"
                    onClick={() => {
                      playHudSound("click");
                      setSelectedBayId(aux.id);
                    }}
                    className={`px-2 py-1 rounded font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? "bg-brand-500/20 text-brand-300 border border-brand-500/40 shadow-xs"
                        : "text-zinc-400 hover:text-white border border-transparent hover:border-white/10"
                    }`}
                  >
                    <span>{aux.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Content Bay */}
          <div className="p-4 sm:p-5 bg-gradient-to-b from-[#0B0D13] to-[#08090D]">
            {renderRackBayContent()}
          </div>
        </div>
      </section>

      {/* Headroom Management / Setup Modal */}
      <Modal
        isOpen={showHeadroomInstallModal}
        title={headroomRunning ? "Quản lý Headroom Proxy" : "Cài đặt Headroom Proxy"}
        onClose={() => setShowHeadroomInstallModal(false)}
      >
        <div className="flex flex-col gap-4 text-zinc-200">
          <div className="flex items-center justify-between text-sm">
            <span>Trạng thái Proxy</span>
            <span
              className={`font-mono font-semibold ${
                headroomRunning
                  ? "text-emerald-400"
                  : headroomStarting
                    ? "text-amber-400"
                    : "text-zinc-400"
              }`}
            >
              {headroomStatusLabel}
            </span>
          </div>

          {headroomRunning && (
            <a
              href="/api/headroom/proxy/dashboard"
              target="_blank"
              rel="noreferrer"
              className="w-full rounded border border-white/15 px-4 py-2 text-center text-sm hover:bg-white/5 font-mono"
            >
              Mở bảng điều khiển Headroom (:8787)
            </a>
          )}

          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">URL Proxy</p>
            <Input
              value={headroomUrl}
              onChange={(e) => setHeadroomUrl(e.target.value)}
              onBlur={handleHeadroomUrlBlur}
              placeholder="http://localhost:8787"
              className="font-mono text-sm bg-black/40"
            />
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Thời gian chờ (ms)</p>
            <Input
              value={String(headroomTimeoutMs)}
              onChange={(e) => setHeadroomTimeoutMs(e.target.value)}
              onBlur={handleHeadroomTimeoutBlur}
              placeholder="3000"
              className="font-mono text-sm bg-black/40"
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
              className="font-mono text-sm bg-black/40"
            />
          </div>

          {installLog && (
            <pre className="max-h-36 overflow-auto p-2.5 font-mono text-xs rounded bg-black/60 border border-white/10 text-zinc-300 whitespace-pre-wrap">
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
