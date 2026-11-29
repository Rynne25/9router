"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Button from "@/shared/components/Button";
import Input from "@/shared/components/Input";
import Toggle from "@/shared/components/Toggle";
import Modal, { ConfirmModal } from "@/shared/components/Modal";
import NumberTicker from "@/shared/components/hud/NumberTicker";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { getCachedData, setCachedData } from "@/shared/utils/swrCache";
import { getCurrentLocale, onLocaleChange } from "@/i18n/runtime";
import TokenSaverFlowCircuit from "./TokenSaverFlowCircuit";
import TokenSaverImpactHero from "./components/TokenSaverImpactHero";
import TokenSaverSandbox from "./components/TokenSaverSandbox";
import {
  WENYAN_LOCALES,
  CAVEMAN_LEVELS,
  PONYTAIL_LEVELS,
  CLAUDE_CACHE_TTLS,
} from "../endpoint/endpointConstants";

const PIPELINE_MODULES = [
  {
    id: "rtk",
    code: "01",
    name: "RTK",
    role: "Lọc lệnh & công cụ",
    tag: "-60–90% IN",
    tagSub: "Nén git/grep/log",
    icon: "terminal",
  },
  {
    id: "toon",
    code: "02",
    name: "TOON",
    role: "Nén JSON dạng bảng",
    tag: "-30–60% JSON",
    tagSub: "Mảng JSON ≥ 3 hàng",
    icon: "table_chart",
  },
  {
    id: "toolDedup",
    code: "03",
    name: "Tool Dedup",
    role: "Khử trùng lặp kết quả",
    tag: "-15–40% REP",
    tagSub: "Mã hóa SHA-256",
    icon: "content_copy",
  },
  {
    id: "headroom",
    code: "04",
    name: "Headroom :8787",
    role: "Nén ngữ cảnh hội thoại",
    tag: "-20–40% CTX",
    tagSub: "Proxy qua :8787",
    icon: "compress",
  },
  {
    id: "caveman",
    code: "05",
    name: "Output Compressor",
    role: "Nén phản hồi LLM",
    tag: "-65% OUT",
    tagSub: "Cắt lọc từ thừa",
    icon: "psychology_alt",
  },
  {
    id: "ponytail",
    code: "06",
    name: "Senior Code Opt",
    role: "Code tối giản kiểu Senior",
    tag: "Code chuẩn",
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

function GlassSwitch({ active = false, onClick, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all cursor-pointer ${
        active
          ? "border-emerald-400/60 bg-emerald-500/80 shadow-[0_0_12px_rgba(52,211,153,0.35)]"
          : "border-white/20 bg-white/10 hover:border-white/30"
      }`}
      title={active ? "Nhấp để tắt" : "Nhấp để bật"}
    >
      <span
        className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform ${
          active ? "translate-x-5.5" : "translate-x-1"
        }`}
      />
    </button>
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
  const [shortCallSkipEnabled, setShortCallSkipEnabled] = useState(() =>
    Boolean(seedSettings?.shortCallSkipEnabled)
  );
  const [shortCallMinChars, setShortCallMinChars] = useState(() =>
    typeof seedSettings?.shortCallMinChars === "number" &&
    Number.isFinite(seedSettings.shortCallMinChars)
      ? seedSettings.shortCallMinChars
      : 1500
  );

  // Active module selected into the Detail Panel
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
  const sandboxRef = useRef(null);
  const [locale, setLocale] = useState("vi");
  const [impactPeriod, setImpactPeriod] = useState("7d");
  const [impactStats, setImpactStats] = useState(() =>
    getCachedData("/api/token-saver/stats?period=7d") ?? null
  );
  const [impactLoading, setImpactLoading] = useState(false);

  const { motionPaused } = useHudPrefs();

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

  const scrollToSandbox = useCallback(() => {
    const el = sandboxRef.current || document.getElementById("token-saver-sandbox");
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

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

  const moduleStates = {
    rtk: {
      active: rtkEnabled,
      led: rtkEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleRtkToggle,
      statusText: rtkEnabled ? "Đang lọc" : "Tắt",
    },
    toon: {
      active: toonEnabled,
      led: toonEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleToonToggle,
      statusText: toonEnabled ? "Bảng TOON" : "Tắt",
    },
    toolDedup: {
      active: toolDedupEnabled,
      led: toolDedupEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleToolDedupToggle,
      statusText: toolDedupEnabled
        ? toolDedupMode === "recency"
          ? "Recency"
          : "Cache-Safe"
        : "Tắt",
    },
    headroom: {
      active: headroomEnabled,
      led:
        headroomEnabled && headroomRunning
          ? "emerald"
          : headroomEnabled
            ? "amber"
            : "gray",
      pulse: headroomStarting || (headroomRunning && !motionPaused),
      toggle: handleHeadroomToggle,
      statusText: headroomRunning
        ? ":8787 Online"
        : headroomStarting
          ? "Đang bật…"
          : headroomEnabled
            ? "Chờ Proxy"
            : "Tắt",
    },
    caveman: {
      active: cavemanEnabled,
      led: cavemanEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handleCavemanToggle,
      statusText: cavemanEnabled ? `Mức: ${cavemanLevel.toUpperCase()}` : "Tắt",
    },
    ponytail: {
      active: ponytailEnabled,
      led: ponytailEnabled ? "emerald" : "gray",
      pulse: false,
      toggle: handlePonytailToggle,
      statusText: ponytailEnabled ? `Mức: ${ponytailLevel.toUpperCase()}` : "Tắt",
    },
  };

  const activeCount = Object.values(moduleStates).filter((m) => m.active).length;

  const renderDetailContent = () => {
    switch (selectedBayId) {
      case "rtk":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 01 · RTK
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                      rtkEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {rtkEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Nén kết quả lệnh Terminal &amp; Công cụ
                </h4>
              </div>
              <Button
                size="xs"
                variant={rtkEnabled ? "danger" : "primary"}
                icon={rtkEnabled ? "power_settings_new" : "bolt"}
                onClick={handleRtkToggle}
              >
                {rtkEnabled ? "Tắt RTK" : "Kích hoạt RTK"}
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {RTK_FILTERS.map((f) => (
                <div
                  key={f.id}
                  className="glass-well rounded-xl p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-text-main">
                      {f.label}
                    </span>
                    <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                  </div>
                  <p className="text-xs text-text-muted leading-snug">{f.desc}</p>
                </div>
              ))}
            </div>

            <div className="glass-well rounded-xl p-3.5 text-xs text-text-muted space-y-1">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-text-main">
                Cơ chế hoạt động RTK
              </div>
              <p className="leading-relaxed">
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 02 · TOON
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                      toonEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {toonEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Nén mảng JSON dạng bảng (Tabular TOON)
                </h4>
              </div>
              <Button
                size="xs"
                variant={toonEnabled ? "danger" : "primary"}
                icon={toonEnabled ? "power_settings_new" : "bolt"}
                onClick={handleToonToggle}
              >
                {toonEnabled ? "Tắt TOON" : "Kích hoạt TOON"}
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="glass-well rounded-xl p-3 space-y-1">
                <span className="text-[11px] font-semibold text-text-muted">
                  Ngưỡng mảng
                </span>
                <div className="text-sm font-mono font-bold text-emerald-300">
                  ≥ 3 phần tử đồng nhất
                </div>
                <p className="text-xs text-text-muted">
                  Tự động chuyển key lặp thành header bảng.
                </p>
              </div>

              <div className="glass-well rounded-xl p-3 space-y-1">
                <span className="text-[11px] font-semibold text-text-muted">
                  Kích thước kích hoạt
                </span>
                <div className="text-sm font-mono font-bold text-emerald-300">
                  ≥ 400 ký tự JSON
                </div>
                <p className="text-xs text-text-muted">
                  Bỏ qua payload nhỏ để tránh overhead.
                </p>
              </div>

              <div className="glass-well rounded-xl p-3 space-y-1">
                <span className="text-[11px] font-semibold text-text-muted">
                  An toàn dữ liệu
                </span>
                <div className="text-sm font-mono font-bold text-sky-300">
                  Fail-Open Pure-JS
                </div>
                <p className="text-xs text-text-muted">
                  Giữ JSON gốc nếu cấu trúc không đồng nhất.
                </p>
              </div>
            </div>

            <div className="glass-well rounded-xl p-3.5 text-xs text-text-muted space-y-2 font-mono">
              <div className="text-[11px] font-bold uppercase text-text-main">
                Định dạng nén bảng TOON mẫu
              </div>
              <div className="p-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] text-slate-200 leading-relaxed overflow-x-auto">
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 03 · Tool Dedup
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                      toolDedupEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {toolDedupEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Khử trùng lặp kết quả đọc file &amp; tool output
                </h4>
              </div>
              <Button
                size="xs"
                variant={toolDedupEnabled ? "danger" : "primary"}
                icon={toolDedupEnabled ? "power_settings_new" : "bolt"}
                onClick={handleToolDedupToggle}
              >
                {toolDedupEnabled ? "Tắt Dedup" : "Kích hoạt Dedup"}
              </Button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-main">
                Chế độ khử trùng lặp
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TOOL_DEDUP_MODES.map((mode) => {
                  const isSelected = toolDedupMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => handleToolDedupMode(mode.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-400/50 bg-emerald-500/12 shadow-[0_0_18px_rgba(52,211,153,0.16)]"
                          : "glass-well hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-main">
                          {mode.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-white/20"
                          }`}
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

            <div className="glass-well rounded-xl p-3.5 text-xs text-text-muted leading-relaxed">
              SHA-256 fingerprint sẽ thay thế nội dung file trùng lặp
              bằng mã băm rút gọn <code className="text-sky-300">[REF: #sha256-hash]</code>, giúp model
              nhận biết file không đổi mà không tốn token nạp lại.
            </div>
          </div>
        );

      case "headroom":
        return (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 04 · Headroom Proxy :8787
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2.5 py-0.5 rounded-full border font-bold ${
                      headroomRunning
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : headroomStarting
                          ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                          : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {headroomStatusLabel}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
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
                    className="inline-flex items-center gap-1 font-mono text-xs text-sky-300 hover:text-sky-200 underline"
                  >
                    <span>Dashboard :8787</span>
                    <span className="material-symbols-outlined text-[13px]">
                      open_in_new
                    </span>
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
                  hoặc <code className="font-mono text-amber-100">[code]</code>/<code className="font-mono text-amber-100">[ml]</code>{" "}
                  chỉ được lưu vào cấu hình chứ không tự khởi động lại tiến trình proxy đang chạy — hãy chỉnh tại phiên đang quản lý {headroomPortLabel} hoặc khởi động lại proxy thủ công để áp dụng.
                </div>
              </div>
            )}

            {headroomActionError && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-3 text-xs text-rose-300 font-mono">
                {headroomActionError}
              </div>
            )}

            {/* Quick Controls Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Mode switch */}
              <div className="glass-well rounded-xl p-3 space-y-2">
                <span className="text-[11px] font-semibold text-text-muted">
                  Chế độ nén Proxy
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-black/40 p-1 border border-white/10">
                  {[
                    { id: "cache", label: "Cache (mặc định)" },
                    { id: "token", label: "Token (nén sâu)" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={restartingProxy}
                      onClick={() => handleHeadroomMode(m.id)}
                      className={`flex-1 py-1.5 rounded-md font-mono text-xs font-bold transition-all cursor-pointer ${
                        headroomMode === m.id
                          ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-xs"
                          : "text-text-muted hover:text-text-main"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Ratio */}
              <div className="glass-well rounded-xl p-3 space-y-1.5">
                <span className="text-[11px] font-semibold text-text-muted">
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
              <div className="glass-well rounded-xl p-3 space-y-1.5">
                <span className="text-[11px] font-semibold text-text-muted">
                  Cổng kết nối nội bộ
                </span>
                <div className="flex items-center justify-between pt-0.5">
                  <span className="font-mono text-sm font-bold text-text-main tabular-nums">
                    {headroomPortLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 rounded-full">
                    <span className="material-symbols-outlined text-[11px]">
                      verified
                    </span>
                    Nội bộ an toàn
                  </span>
                </div>
              </div>
            </div>

            {extrasActionError && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-3 text-xs text-rose-300 font-mono">
                {extrasActionError}
              </div>
            )}

            {/* Extras packages */}
            {headroomStatus.installed && (
              <div className="glass-well rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase text-text-main">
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
                          className="inline-flex items-center gap-1.5 text-xs pl-2.5 pr-2 py-1 rounded-lg border border-emerald-400/40 bg-emerald-500/12 text-text-main font-mono"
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
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border cursor-pointer font-mono ${
                          pending
                            ? "border-sky-400 bg-sky-500/20 text-sky-200"
                            : "border-white/12 bg-white/[0.04] text-text-muted hover:text-text-main"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={pending}
                          onChange={() => togglePendingExtra(extra)}
                          className="w-3.5 h-3.5 accent-sky-400"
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 05 · Output Compressor (Caveman)
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                      cavemanEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {cavemanEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Nén phản hồi của mô hình LLM
                </h4>
              </div>
              <Button
                size="xs"
                variant={cavemanEnabled ? "danger" : "primary"}
                icon={cavemanEnabled ? "power_settings_new" : "bolt"}
                onClick={handleCavemanToggle}
              >
                {cavemanEnabled ? "Tắt Caveman" : "Kích hoạt Caveman"}
              </Button>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-text-main">
                Mức độ cô đọng
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {visibleCavemanLevels.map((lvl) => {
                  const isSelected = cavemanLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handleCavemanLevel(lvl.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-400/50 bg-emerald-500/12 shadow-[0_0_16px_rgba(52,211,153,0.16)]"
                          : "glass-well hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-main">
                          {lvl.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-white/20"
                          }`}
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

            <div className="glass-well rounded-xl p-3.5 text-xs text-text-muted leading-relaxed">
              Tiêm chỉ thị hệ thống cô đọng, cắt bỏ lời chào, văn phong xã giao
              và mạo từ dư thừa, giữ nguyên toàn bộ code, đường dẫn file, lệnh và số
              liệu chính xác. Giảm ~65% token đầu ra.
            </div>
          </div>
        );

      case "ponytail":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Tầng 06 · Senior Code Opt (Ponytail)
                  </span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                      ponytailEnabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {ponytailEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                </div>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Định hướng mô hình viết code tối giản kiểu Senior
                </h4>
              </div>
              <Button
                size="xs"
                variant={ponytailEnabled ? "danger" : "primary"}
                icon={ponytailEnabled ? "power_settings_new" : "bolt"}
                onClick={handlePonytailToggle}
              >
                {ponytailEnabled ? "Tắt Ponytail" : "Kích hoạt Ponytail"}
              </Button>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-text-main">
                Mức độ tối giản code
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {PONYTAIL_LEVELS.map((lvl) => {
                  const isSelected = ponytailLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => handlePonytailLevel(lvl.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? "border-emerald-400/50 bg-emerald-500/12 shadow-[0_0_16px_rgba(52,211,153,0.16)]"
                          : "glass-well hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-text-main">
                          {lvl.label}
                        </span>
                        <span
                          className={`size-2 rounded-full ${
                            isSelected
                              ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                              : "bg-white/20"
                          }`}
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

            <div className="glass-well rounded-xl p-3.5 text-xs text-text-muted leading-relaxed">
              Định hướng model tuân thủ nguyên lý YAGNI (You Aren&apos;t Gonna Need
              It), ưu tiên thư viện chuẩn (stdlib), loại bỏ boilerplate thừa và
              tránh sinh thêm wrapper không cần thiết.
            </div>
          </div>
        );

      case "customPrompt":
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  Tiện ích · Chỉ thị hệ thống riêng
                </span>
                <h4 className="text-base font-bold text-text-main mt-1">
                  System Prompt tùy biến toàn cục
                </h4>
              </div>
              <div className="flex items-center gap-2">
                {promptSavedHint && (
                  <span className="font-mono text-xs text-emerald-300 font-bold">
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
              className="w-full rounded-xl border border-white/12 bg-black/40 p-3 font-mono text-xs text-text-main focus:outline-none focus:border-sky-400"
            />
            <p className="text-xs text-text-muted">
              Tự động chèn chỉ thị vào mọi yêu cầu độc lập với các bộ tiết kiệm khác.
            </p>
          </div>
        );

      case "claudeCache":
        return (
          <div className="space-y-4">
            <div className="pb-3 border-b border-white/[0.08]">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                Tiện ích · Anthropic Claude Cache TTL
              </span>
              <h4 className="text-base font-bold text-text-main mt-1">
                Thời hạn bộ nhớ đệm (Claude Prompt Cache)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CLAUDE_CACHE_TTLS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleClaudeCacheTtl(opt.id)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    claudeCacheTtl === opt.id
                      ? "border-amber-400/50 bg-amber-500/12 shadow-[0_0_16px_rgba(251,191,36,0.16)]"
                      : "glass-well hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-text-main">
                      {opt.label}
                    </span>
                    <span
                      className={`size-2 rounded-full ${
                        claudeCacheTtl === opt.id
                          ? "bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                          : "bg-white/20"
                      }`}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-text-muted leading-snug">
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  Tiện ích · Antigravity Plugins &amp; MCP
                </span>
                <h4 className="text-base font-bold text-text-main mt-1">
                  Trung tâm Plugin Antigravity (Cài đặt 1 chạm)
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
                  Kiểm tra (Doctor)
                </Button>
              </div>
            </div>

            {pluginFeedback && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-mono ${
                  pluginFeedback.ok
                    ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-300"
                    : "border-rose-400/40 bg-rose-500/12 text-rose-300"
                }`}
              >
                {pluginFeedback.message}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {pluginState.plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="glass-well rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-text-main truncate">
                        {plugin.name || plugin.id}
                      </span>
                      {plugin.installed && (
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 font-bold shrink-0">
                          Đã cài
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-muted mt-1.5 leading-snug">
                      {plugin.summary ||
                        PLUGIN_FALLBACK_DESC[plugin.id] ||
                        "Plugin Antigravity."}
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

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPluginLog((v) => !v)}
                className="font-mono text-xs text-sky-300 hover:underline cursor-pointer"
              >
                {showPluginLog ? "Ẩn log cài đặt" : "Xem log cài đặt"}
              </button>
              {showPluginLog && (
                <pre className="mt-2 p-3 rounded-xl bg-black/55 border border-white/10 font-mono text-[11px] text-slate-200 max-h-40 overflow-auto whitespace-pre-wrap">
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
    <div className="flex flex-col gap-4">
      {/* Asymmetric Bento Top Row: Hero Summary (5 cols) + Smart Presets (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-5 glass-panel-elevated rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border border-sky-400/20">
          <div className="flex items-start gap-3">
            <div className="size-10 rounded-xl border border-sky-400/35 bg-sky-500/12 text-sky-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">tune</span>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-text-main tracking-tight">
                Tiết kiệm Token
              </h1>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                Chuỗi nén 6 tầng từ lọc lệnh RTK, bảng TOON, khử trùng lặp đến Headroom :8787 và nén đầu ra.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="glass-well rounded-xl px-2.5 py-2 flex flex-col gap-0.5">
              <span className="text-[11px] text-text-muted">Đang bật</span>
              <span className="font-bold text-emerald-300 tabular-nums">
                <NumberTicker value={activeCount} /> / 6
              </span>
            </div>

            <div className="glass-well rounded-xl px-2.5 py-2 flex flex-col gap-0.5">
              <span className="text-[11px] text-text-muted">Headroom</span>
              <span
                className={`font-bold tabular-nums flex items-center gap-1.5 ${
                  headroomRunning ? "text-emerald-300" : "text-text-muted"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    headroomRunning
                      ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                      : headroomStarting
                        ? "bg-amber-400 animate-pulse"
                        : "bg-slate-500"
                  }`}
                />
                {headroomRunning ? ":8787" : "Tắt"}
              </span>
            </div>

            <div className="glass-well rounded-xl px-2.5 py-2 flex flex-col gap-0.5">
              <span className="text-[11px] text-text-muted">Đầu ra</span>
              <span className="font-bold text-sky-300 truncate">
                {cavemanEnabled ? cavemanLevel.toUpperCase() : "Chuẩn"}
              </span>
            </div>
          </div>
        </section>

        {/* Smart Presets Panel */}
        <section
          aria-label="Cấu hình mẫu thông minh"
          className="xl:col-span-7 glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 border border-white/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[17px] text-indigo-400">auto_awesome</span>
              <h2 className="text-sm font-bold text-text-main">Cấu hình nhanh</h2>
            </div>
            <span className="text-xs text-text-muted">
              Đồng bộ 6 mô-đun chỉ với 1 lần nhấn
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
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer relative overflow-hidden select-none ${
                    active
                      ? "border-emerald-400/50 bg-emerald-500/12 shadow-[0_0_20px_rgba(52,211,153,0.16)]"
                      : "glass-well hover:border-sky-400/35"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`material-symbols-outlined text-[17px] shrink-0 ${
                          active ? "text-emerald-300" : "text-sky-400"
                        }`}
                      >
                        {preset.icon}
                      </span>
                      <span className="font-bold text-xs text-text-main truncate">
                        {preset.label}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-text-muted leading-snug line-clamp-2">
                    {preset.desc}
                  </p>
                  <div className="mt-2">
                    <span
                      className={`inline-flex font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                        active
                          ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted"
                      }`}
                    >
                      {active ? "Đang chọn" : preset.badge}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Short-Call Skip Opt-in Threshold Control */}
      <section
        aria-label="Ngưỡng bỏ qua cuộc gọi ngắn"
        className="glass-panel rounded-2xl p-3.5 sm:p-4 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`size-9 rounded-xl border flex items-center justify-center shrink-0 ${
              shortCallSkipEnabled
                ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                : "border-white/10 bg-white/[0.04] text-text-muted"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">bolt</span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs sm:text-sm font-bold text-text-main">
                Ngưỡng bỏ qua cuộc gọi ngắn
              </h2>
              <span
                className={`font-mono text-[11px] px-2 py-0.5 rounded-full border font-bold ${
                  shortCallSkipEnabled
                    ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                    : "border-white/10 bg-white/[0.05] text-text-muted"
                }`}
              >
                {shortCallSkipEnabled ? "Đang bật" : "Tùy chọn"}
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5 leading-snug">
              Bỏ qua các tầng nén nặng cho prompt ngắn hơn ngưỡng nhằm giảm độ trễ phản hồi (Opt-in).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-text-muted">
            <span>Ngưỡng (ký tự):</span>
            <input
              type="number"
              min={200}
              max={50000}
              step={100}
              value={shortCallMinChars}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (Number.isFinite(raw)) {
                  setShortCallMinChars(raw);
                }
              }}
              onBlur={() => {
                const clamped = Math.max(200, Math.min(50000, Math.round(shortCallMinChars || 1500)));
                setShortCallMinChars(clamped);
                patchSetting({ shortCallMinChars: clamped });
              }}
              aria-label="Số ký tự tối thiểu để kích hoạt nén"
              className="glass-well w-24 rounded-lg px-2.5 py-1 font-mono text-xs tabular-nums text-text-main focus:border-sky-400/50 focus:outline-none"
            />
          </label>
          <Toggle
            checked={shortCallSkipEnabled}
            ariaLabel="Bật ngưỡng bỏ qua cuộc gọi ngắn"
            onChange={(next) => {
              playHudSound("click");
              setShortCallSkipEnabled(next);
              const clamped = Math.max(200, Math.min(50000, Math.round(shortCallMinChars || 1500)));
              patchSetting({ shortCallSkipEnabled: next, shortCallMinChars: clamped });
            }}
          />
        </div>
      </section>

      {/* Real Token-Saver Impact Cockpit */}
      <TokenSaverImpactHero
        stats={impactStats}
        loading={impactLoading}
        period={impactPeriod}
        onPeriodChange={setImpactPeriod}
        onRefresh={() => fetchImpactStats(impactPeriod, { silent: false })}
        onScrollToSandbox={scrollToSandbox}
      />

      {/* Live Token Compression Flow Circuit */}
      <TokenSaverFlowCircuit
        rtkEnabled={rtkEnabled}
        onToggleRtk={handleRtkToggle}
        toonEnabled={toonEnabled}
        onToggleToon={handleToonToggle}
        toolDedupEnabled={toolDedupEnabled}
        toolDedupMode={toolDedupMode}
        onToggleToolDedup={handleToolDedupToggle}
        headroomEnabled={headroomEnabled}
        headroomRunning={headroomRunning}
        onToggleHeadroom={handleHeadroomToggle}
        cavemanEnabled={cavemanEnabled}
        cavemanLevel={cavemanLevel}
        onToggleCaveman={handleCavemanToggle}
        ponytailEnabled={ponytailEnabled}
        ponytailLevel={ponytailLevel}
        customPromptEnabled={customPromptEnabled}
        claudeCacheTtl={claudeCacheTtl}
        motionPaused={motionPaused}
        realStats={impactStats}
      />

      {/* Interactive X-Ray Nén Trực Tiếp Sandbox */}
      <div id="token-saver-sandbox" ref={sandboxRef} className="scroll-mt-4">
        <TokenSaverSandbox
          rtkEnabled={rtkEnabled}
          toonEnabled={toonEnabled}
          toolDedupEnabled={toolDedupEnabled}
          toolDedupMode={toolDedupMode}
        />
      </div>

      {/* 6-Stage Bento Glass Pipeline Grid */}
      <section aria-label="Chuỗi nén 6 tầng" className="glass-panel rounded-2xl p-3.5 sm:p-4 space-y-3 border border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38BDF8]" />
            <h2 className="text-xs sm:text-sm font-bold text-text-main">
              6 tầng xử lý Token
            </h2>
          </div>
          <span className="text-xs text-text-muted">
            Bật công tắc để kích hoạt · Nhấp thẻ để xem cấu hình chi tiết
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {PIPELINE_MODULES.map((mod) => {
            const state = moduleStates[mod.id];
            const isSelected = selectedBayId === mod.id;

            return (
              <div
                key={mod.id}
                onClick={() => {
                  playHudSound("click");
                  setSelectedBayId(mod.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedBayId(mod.id);
                  }
                }}
                className={`rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition-all cursor-pointer select-none border ${
                  isSelected
                    ? "glass-panel-elevated border-sky-400/55 ring-1 ring-sky-400/35 shadow-[0_0_24px_-6px_rgba(56,189,248,0.35)]"
                    : "glass-well border-white/10 hover:border-sky-400/35"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-text-muted tabular-nums">
                      Tầng {mod.code}
                    </span>
                    <span
                      className={`size-2.5 rounded-full ${
                        state.led === "emerald"
                          ? `bg-emerald-400 shadow-[0_0_8px_#34d399] ${state.pulse ? "animate-pulse" : ""}`
                          : state.led === "amber"
                            ? `bg-amber-400 shadow-[0_0_8px_#fbbf24] ${state.pulse ? "animate-pulse" : ""}`
                            : "bg-white/20"
                      }`}
                    />
                  </div>

                  <div className="flex items-start gap-3">
                    <div
                      className={`size-9 rounded-xl border flex items-center justify-center shrink-0 ${
                        state.active
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {mod.icon}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-sm text-text-main leading-tight whitespace-normal">
                        {mod.name}
                      </h3>
                      <p className="text-xs text-text-muted mt-1 leading-snug whitespace-normal">
                        {mod.role}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-mono text-[10.5px] font-bold border ${
                        state.active
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                          : "border-white/10 bg-white/[0.04] text-text-muted"
                      }`}
                    >
                      {mod.tag}
                    </span>
                    <span className="text-xs font-mono text-text-muted">
                      {mod.tagSub}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-xs font-bold ${
                      state.active ? "text-emerald-300" : "text-text-muted"
                    }`}
                  >
                    {state.statusText}
                  </span>
                  <GlassSwitch
                    active={state.active}
                    onClick={state.toggle}
                    label={`Bật/tắt ${mod.name}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Asymmetric Bottom Detail Bento: Selector Rail (3 cols) + Active Configuration Panel (9 cols) */}
      <section aria-label="Cấu hình chi tiết mô-đun" className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <aside className="xl:col-span-3 glass-panel rounded-2xl p-3 space-y-3 border border-white/10">
          <div className="px-1.5 pt-0.5">
            <h3 className="text-xs font-bold text-text-main">Chọn mô-đun cấu hình</h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-1 gap-1.5 font-mono text-xs">
            {PIPELINE_MODULES.map((m) => {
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
                  className={`px-3 py-2 rounded-xl font-semibold transition-all cursor-pointer flex items-center justify-between gap-2 text-left border ${
                    isSelected
                      ? "bg-sky-500/15 text-sky-200 border-sky-400/45 shadow-[0_0_14px_-4px_rgba(56,189,248,0.35)]"
                      : "text-text-muted hover:text-text-main border-transparent hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`size-1.5 rounded-full shrink-0 ${
                        state.active ? "bg-emerald-400 shadow-[0_0_6px_#34d399]" : "bg-white/25"
                      }`}
                    />
                    <span className="truncate">{m.name}</span>
                  </span>
                  <span className="text-[11px] opacity-70">{m.code}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
            <span className="px-1.5 text-[10.5px] font-semibold text-text-muted block">
              Tiện ích mở rộng
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-1.5 text-xs">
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
                    className={`px-3 py-2 rounded-xl font-semibold transition-all cursor-pointer flex items-center gap-2 text-left border ${
                      isSelected
                        ? "bg-indigo-500/18 text-indigo-200 border-indigo-400/45 shadow-[0_0_14px_-4px_rgba(99,102,241,0.35)]"
                        : "text-text-muted hover:text-text-main border-transparent hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">{aux.icon}</span>
                    <span className="truncate">{aux.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="xl:col-span-9 glass-panel-elevated rounded-2xl p-4 sm:p-5 border border-white/10">
          {renderDetailContent()}
        </div>
      </section>

      {/* Headroom Management / Setup Modal */}
      <Modal
        isOpen={showHeadroomInstallModal}
        title={headroomRunning ? "Quản lý Headroom Proxy" : "Cài đặt Headroom Proxy"}
        onClose={() => setShowHeadroomInstallModal(false)}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <div className="flex items-center justify-between text-sm">
            <span>Trạng thái Proxy</span>
            <span
              className={`font-mono font-semibold ${
                headroomRunning
                  ? "text-emerald-300"
                  : headroomStarting
                    ? "text-amber-300"
                    : "text-text-muted"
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
              className="w-full rounded-xl border border-white/15 px-4 py-2 text-center text-sm hover:bg-white/[0.06] font-mono"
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
            <pre className="max-h-36 overflow-auto p-2.5 font-mono text-xs rounded-xl bg-black/60 border border-white/10 text-slate-200 whitespace-pre-wrap">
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
