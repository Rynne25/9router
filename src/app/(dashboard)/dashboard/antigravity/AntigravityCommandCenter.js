"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import {
  getCachedData,
  fetchWithCache,
  fetchJson,
  invalidateCache,
} from "@/shared/utils/swrCache";
import { useNotificationStore } from "@/store/notificationStore";
import { parseQuotaData } from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaParsers";
import {
  getQuotaCache,
  setQuotaCache,
  isQuotaCacheFresh,
  QUOTA_FRESH_TTL_MS,
} from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/connectionFilterUtils";
import {
  getConnectionAverageRemaining,
  getConnectionHealthStatus,
  isConnectionValidationBlocked,
  getConnectionValidationUrl,
} from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaSummaryUtils";
import {
  getAntigravityEffectiveTier,
  getTierBadgeLabel,
} from "@/shared/utils/antigravityTier";

const PROVIDERS_CACHE_KEY = "/api/providers";
const MITM_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const SETTINGS_CACHE_KEY = "/api/settings";
const HEADROOM_CACHE_KEY = "/api/headroom/status";

const DEFAULT_MITM_STATUS = {
  running: false,
  certExists: false,
  certTrusted: false,
  dnsStatus: {},
  isWin: false,
  hasCachedPassword: false,
  needsSudoPassword: true,
};

const DEFAULT_SAVERS = {
  rtkEnabled: true,
  toonEnabled: true,
  toolDedupEnabled: true,
  headroomEnabled: false,
  cavemanEnabled: false,
  ponytailEnabled: false,
};

async function runWithConcurrency(items, concurrency, worker, signal) {
  if (!Array.isArray(items) || items.length === 0) return;
  let index = 0;
  const workerCount = Math.min(concurrency, items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (index < items.length) {
      if (signal?.aborted) return;
      const current = items[index];
      index += 1;
      await worker(current);
    }
  });
  await Promise.all(runners);
}

function getStatusBadgeProps(healthStatus) {
  switch (healthStatus) {
    case "healthy":
      return { variant: "success", label: "HOẠT ĐỘNG" };
    case "low":
      return { variant: "warning", label: "QUOTA THẤP" };
    case "exhausted":
      return { variant: "error", label: "CẠN KIỆT" };
    case "blocked":
      return { variant: "error", label: "XÁC MINH 403" };
    case "error":
      return { variant: "error", label: "LỖI" };
    case "disabled":
      return { variant: "default", label: "ĐANG TẮT" };
    default:
      return { variant: "primary", label: "ĐANG ĐỒNG BỘ" };
  }
}

const LED_TONES = {
  emerald: "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.55)]",
  amber: "bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.45)]",
  rose: "bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.6)]",
  off: "bg-zinc-700",
};

function Led({ tone = "off", pulse = false }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        LED_TONES[tone] || LED_TONES.off,
        pulse && "animate-pulse"
      )}
    />
  );
}

function TactileSwitch({ checked, busy = false, disabled = false, label, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-cursor-target
      disabled={busy || disabled}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-sm border transition-colors",
        "focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/60",
        checked
          ? "border-emerald-500/40 bg-emerald-500/15"
          : "border-white/[0.07] bg-[#0A0B0E]",
        (busy || disabled) && "cursor-not-allowed opacity-50"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4.5 w-4.5 rounded-[2px] border border-white/10 transition-all duration-150",
          checked ? "left-[22px] bg-emerald-300" : "left-0.5 bg-zinc-600"
        )}
      />
    </button>
  );
}

function PanelButton({ children, onClick, busy = false, disabled = false, tone = "default" }) {
  return (
    <button
      type="button"
      data-cursor-target
      disabled={busy || disabled}
      onClick={onClick}
      className={cn(
        "w-full cursor-pointer rounded-sm border px-2.5 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider transition-colors",
        tone === "emerald"
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
          : "border-white/[0.07] bg-[#0A0B0E] text-zinc-300 hover:bg-white/[0.04]",
        (busy || disabled) && "cursor-not-allowed opacity-50",
        busy && "animate-pulse"
      )}
    >
      {children}
    </button>
  );
}

function TierChip({ label }) {
  const key = String(label).toLowerCase();
  const cls = key.includes("ultra")
    ? "border-fuchsia-500/30 text-fuchsia-300"
    : key.includes("pro")
      ? "border-sky-500/30 text-sky-300"
      : "border-white/[0.07] text-zinc-400";
  return (
    <span className={cn("shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase", cls)}>
      {label}
    </span>
  );
}

function Stage({ code, title, port, led, pulse, children }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5 rounded-sm border border-white/[0.07] bg-[#111318] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] text-zinc-600">{code}</span>
        <Led tone={led} pulse={pulse} />
      </div>
      <div>
        <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-zinc-100">{title}</p>
        <p className="font-mono text-[11px] text-zinc-400 hud-telemetry-num">{port}</p>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2">{children}</div>
    </div>
  );
}

function Cable({ live, pulse }) {
  return (
    <div className="flex shrink-0 items-center justify-center py-1 lg:w-8 lg:py-0" aria-hidden="true">
      <span
        className={cn(
          "block h-4 w-px lg:h-px lg:w-full",
          live ? "bg-emerald-400" : "bg-white/[0.12]",
          live && pulse && "animate-pulse"
        )}
      />
    </div>
  );
}

function toStreamRow(d) {
  const t = d?.tokens || {};
  const saved =
    Number(t.cached_tokens || t.cache_read_input_tokens || 0) ||
    Number(d?.pxpipe?.tokensSavedEst || 0);
  const total = Number(d?.latency?.total);
  return {
    id: d.id || `${d.timestamp}-${d.model}`,
    model: d.model || "unknown",
    ok: !d.status || /^(ok|success|2\d\d)/i.test(String(d.status)),
    latencyMs: Number.isFinite(total) && total > 0 ? Math.round(total) : null,
    saved,
  };
}

export default function AntigravityCommandCenter({ machineId = "" }) {
  const { motionPaused } = useHudPrefs();
  const notify = useNotificationStore();

  const [connections, setConnections] = useState(
    () => getCachedData(PROVIDERS_CACHE_KEY)?.connections || []
  );
  const [providersLoading, setProvidersLoading] = useState(
    () => !getCachedData(PROVIDERS_CACHE_KEY)
  );
  const [quotaData, setQuotaData] = useState({});
  const [quotaLoadingIds, setQuotaLoadingIds] = useState({});
  const [quotaErrors, setQuotaErrors] = useState({});

  const [mitmStatus, setMitmStatus] = useState(
    () => getCachedData(MITM_CACHE_KEY) || DEFAULT_MITM_STATUS
  );
  const [mitmLoading, setMitmLoading] = useState(
    () => !getCachedData(MITM_CACHE_KEY)
  );
  const [dnsBusy, setDnsBusy] = useState(false);
  const [mitmBusy, setMitmBusy] = useState(false);
  const [streamRows, setStreamRows] = useState([]);
  const [dnsError, setDnsError] = useState(null);

  const [savers, setSavers] = useState(() => {
    const cached = getCachedData(SETTINGS_CACHE_KEY);
    if (!cached) return DEFAULT_SAVERS;
    return {
      rtkEnabled: cached.rtkEnabled !== false,
      toonEnabled: cached.toonEnabled !== false,
      toolDedupEnabled: cached.toolDedupEnabled !== false,
      headroomEnabled: Boolean(cached.headroomEnabled),
      cavemanEnabled: Boolean(cached.cavemanEnabled),
      ponytailEnabled: Boolean(cached.ponytailEnabled),
    };
  });
  const [savingSettingKey, setSavingSettingKey] = useState(null);
  const [headroomStatus, setHeadroomStatus] = useState(
    () => getCachedData(HEADROOM_CACHE_KEY) || { running: false, installed: false }
  );
  const [pluginSummary, setPluginSummary] = useState({
    loading: true,
    plugins: [],
    smartPackIds: [],
    smartPackNote: "",
    installing: false,
  });
  const [installingSmartPack, setInstallingSmartPack] = useState(false);

  const [warmingUpAll, setWarmingUpAll] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [actionBanner, setActionBanner] = useState(null);

  const agConnections = useMemo(
    () => connections.filter((c) => c.provider === "antigravity"),
    [connections]
  );

  const fetchQuotasForConnections = useCallback(async (agList, { force = false, signal } = {}) => {
    const activeTargets = agList.filter((c) => c.isActive !== false);
    if (activeTargets.length === 0 || signal?.aborted) return;

    const cachedQuotaMap = getQuotaCache();
    const initialMap = {};
    const needLoading = {};
    const staleTargets = [];
    for (const conn of agList) {
      const cachedEntry = cachedQuotaMap[conn.id];
      if (cachedEntry) {
        initialMap[conn.id] = cachedEntry;
      } else if (conn.isActive !== false) {
        needLoading[conn.id] = true;
      }
      if (conn.isActive !== false && (force || !isQuotaCacheFresh(cachedEntry, QUOTA_FRESH_TTL_MS))) {
        staleTargets.push(conn);
      }
    }
    if (Object.keys(initialMap).length > 0) {
      setQuotaData((prev) => ({ ...initialMap, ...prev }));
    }
    if (staleTargets.length === 0) return;

    if (Object.keys(needLoading).length > 0 || force) {
      setQuotaLoadingIds((prev) => {
        const next = { ...prev };
        for (const t of staleTargets) {
          if (force || !cachedQuotaMap[t.id]) next[t.id] = true;
        }
        return next;
      });
    }

    await runWithConcurrency(staleTargets, 3, async (conn) => {
      try {
        const url = `/api/usage/${conn.id}${force ? "?force=1" : ""}`;
        const res = await fetch(url, { signal });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const msg = errBody.error || res.statusText;
          if (res.status === 401) {
            const entry = { quotas: [], message: msg };
            setQuotaData((prev) => ({ ...prev, [conn.id]: entry }));
            setQuotaCache(conn.id, entry);
            return;
          }
          if (res.status !== 404) {
            setQuotaErrors((prev) => ({ ...prev, [conn.id]: msg }));
          }
          return;
        }
        const data = await res.json();
        const entry = {
          quotas: parseQuotaData("antigravity", data),
          plan: data.plan || null,
          message: data.message || null,
          raw: data,
        };
        setQuotaData((prev) => ({ ...prev, [conn.id]: entry }));
        setQuotaCache(conn.id, entry);
        setQuotaErrors((prev) => {
          if (!prev[conn.id]) return prev;
          const next = { ...prev };
          delete next[conn.id];
          return next;
        });
      } catch (err) {
        if (err?.name === "AbortError") return;
        setQuotaErrors((prev) => ({ ...prev, [conn.id]: err?.message || "Không thể tải quota" }));
      } finally {
        setQuotaLoadingIds((prev) => {
          if (!prev[conn.id]) return prev;
          const next = { ...prev };
          delete next[conn.id];
          return next;
        });
      }
    }, signal);
  }, []);

  const loadAllTelemetry = useCallback(
    async ({ force = false, signal } = {}) => {
      try {
        const [providersRes, mitmRes, settingsRes, headroomRes, pluginsRes] = await Promise.allSettled([
          fetchWithCache(PROVIDERS_CACHE_KEY, () => fetchJson(PROVIDERS_CACHE_KEY), {
            ttlMs: 30000,
            force,
          }),
          fetchWithCache(MITM_CACHE_KEY, () => fetchJson(MITM_CACHE_KEY), {
            ttlMs: 15000,
            force,
          }),
          fetchWithCache(SETTINGS_CACHE_KEY, () => fetchJson(SETTINGS_CACHE_KEY), {
            ttlMs: 30000,
            force,
          }),
          fetchWithCache(HEADROOM_CACHE_KEY, () => fetchJson(HEADROOM_CACHE_KEY), {
            ttlMs: 20000,
            force,
          }),
          fetch("/api/antigravity/plugins", {
            headers: { "Cache-Control": "no-store" },
            signal,
          }).then((r) => (r.ok ? r.json() : null)),
        ]);
        if (signal?.aborted) return;

        if (providersRes.status === "fulfilled" && providersRes.value) {
          const allConns = providersRes.value.connections || [];
          setConnections(allConns);
          setProvidersLoading(false);
          const agOnly = allConns.filter((c) => c.provider === "antigravity");
          fetchQuotasForConnections(agOnly, { force, signal });
        } else {
          setProvidersLoading(false);
        }

        if (mitmRes.status === "fulfilled" && mitmRes.value) {
          setMitmStatus(mitmRes.value);
        }
        setMitmLoading(false);

        if (settingsRes.status === "fulfilled" && settingsRes.value) {
          const s = settingsRes.value;
          setSavers({
            rtkEnabled: s.rtkEnabled !== false,
            toonEnabled: s.toonEnabled !== false,
            toolDedupEnabled: s.toolDedupEnabled !== false,
            headroomEnabled: Boolean(s.headroomEnabled),
            cavemanEnabled: Boolean(s.cavemanEnabled),
            ponytailEnabled: Boolean(s.ponytailEnabled),
          });
        }

        if (headroomRes.status === "fulfilled" && headroomRes.value) {
          setHeadroomStatus(headroomRes.value);
        }

        if (pluginsRes.status === "fulfilled" && pluginsRes.value) {
          const p = pluginsRes.value;
          setPluginSummary({
            loading: false,
            plugins: Array.isArray(p.plugins) ? p.plugins : [],
            smartPackIds: Array.isArray(p.smartPackIds) ? p.smartPackIds : [],
            smartPackNote: p.smartPackNote || "",
            installing: Boolean(p.installing),
          });
        } else {
          setPluginSummary((prev) => ({ ...prev, loading: false }));
        }
      } catch {
        setProvidersLoading(false);
        setMitmLoading(false);
      }
    },
    [fetchQuotasForConnections]
  );

  useEffect(() => {
    const controller = new AbortController();
    const cachedQuotaMap = getQuotaCache();
    if (Object.keys(cachedQuotaMap).length > 0) {
      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          setQuotaData((prev) => ({ ...cachedQuotaMap, ...prev }));
        }
      });
    }
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        loadAllTelemetry({ signal: controller.signal });
      }
    });
    return () => {
      controller.abort();
    };
  }, [loadAllTelemetry]);

  useEffect(() => {
    const controller = new AbortController();
    const poll = async () => {
      try {
        const res = await fetch("/api/usage/request-details?page=1&pageSize=5", {
          headers: { "Cache-Control": "no-store" },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted && Array.isArray(data.details)) {
          setStreamRows(data.details.slice(0, 5).map(toStreamRow));
        }
      } catch (err) {
        if (err?.name !== "AbortError") setStreamRows((prev) => prev);
      }
    };
    poll();
    const timer = setInterval(poll, 8000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  const telemetrySummary = useMemo(() => {
    let activeCount = 0;
    let healthyCount = 0;
    let exhaustedCount = 0;
    let quotaSum = 0;
    let quotaSamples = 0;

    for (const conn of agConnections) {
      const isActive = conn.isActive !== false;
      if (isActive) activeCount += 1;
      const entry = quotaData[conn.id] || null;
      const err = quotaErrors[conn.id] || null;
      const health = getConnectionHealthStatus(conn, entry, err);
      if (health === "healthy") healthyCount += 1;
      if (health === "exhausted" || health === "blocked") exhaustedCount += 1;
      if (isActive) {
        const avg = getConnectionAverageRemaining(entry);
        if (avg !== null) {
          quotaSum += avg;
          quotaSamples += 1;
        }
      }
    }

    const avgQuotaPct = quotaSamples > 0 ? Math.round(quotaSum / quotaSamples) : null;
    const armedSaversCount = [
      savers.rtkEnabled,
      savers.toonEnabled,
      savers.toolDedupEnabled,
      savers.headroomEnabled,
      savers.cavemanEnabled,
      savers.ponytailEnabled,
    ].filter(Boolean).length;

    return {
      totalCount: agConnections.length,
      activeCount,
      healthyCount,
      exhaustedCount,
      avgQuotaPct,
      armedSaversCount,
    };
  }, [agConnections, quotaData, quotaErrors, savers]);

  const handleToggleDns = useCallback(async () => {
    if (dnsBusy || !mitmStatus?.running) return;
    const nextAction = mitmStatus?.dnsStatus?.antigravity ? "disable" : "enable";
    setDnsBusy(true);
    setDnsError(null);

    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "antigravity",
          action: nextAction,
          sudoPassword: "",
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg = data.error || `HTTP ${res.status}`;
        if (res.status === 400 || /sudo/i.test(msg)) {
          setDnsError("Yêu cầu mật khẩu sudo trên macOS/Linux");
        } else {
          setDnsError(msg);
        }
        playHudSound("alert");
        setActionBanner({
          tone: "error",
          text: msg,
          href: "/dashboard/mitm",
          hrefLabel: "Mở bảng MITM",
        });
        return;
      }

      invalidateCache(MITM_CACHE_KEY);
      setMitmStatus((prev) => ({
        ...prev,
        dnsStatus: data.dnsStatus ?? {
          ...(prev.dnsStatus || {}),
          antigravity: nextAction === "enable",
        },
      }));
      playHudSound("confirm");
      const msg =
        nextAction === "enable"
          ? "Đã bật chặn DNS Antigravity (Không cần khởi động lại IDE)"
          : "Đã chuyển Antigravity sang chế độ Passthrough thông minh";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể bật/tắt DNS Antigravity";
      setDnsError(msg);
      playHudSound("alert");
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setDnsBusy(false);
    }
  }, [dnsBusy, mitmStatus, notify]);

  const handleToggleMitm = useCallback(async () => {
    if (mitmBusy) return;
    const starting = !mitmStatus?.running;
    setMitmBusy(true);
    playHudSound("toggle");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: starting ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      invalidateCache(MITM_CACHE_KEY);
      const fresh = await fetchJson(MITM_CACHE_KEY).catch(() => null);
      setMitmStatus(fresh || ((prev) => ({ ...prev, running: starting })));
      const msg = starting ? "MITM Proxy :443 đã khởi động" : "MITM Proxy :443 đã dừng";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể bật/tắt MITM";
      playHudSound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg, href: "/dashboard/mitm", hrefLabel: "Mở bảng MITM" });
    } finally {
      setMitmBusy(false);
    }
  }, [mitmBusy, mitmStatus, notify]);

  const handleWarmupAll = useCallback(async () => {
    if (warmingUpAll) return;
    playHudSound("click");
    setWarmingUpAll(true);
    setActionBanner({ tone: "info", text: "Đang làm nóng toàn bộ tài khoản Antigravity..." });

    try {
      const res = await fetch("/api/oauth/antigravity/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Làm nóng thất bại (${res.status})`);
      }
      const results = Array.isArray(data.results) ? data.results : [];
      const okCount = results.filter((r) => r.ok).length;
      const msg =
        results.length > 0
          ? `Hoàn tất làm nóng: ${okCount}/${results.length} tài khoản hoạt động`
          : data.message || "Đã hoàn tất làm nóng";
      playHudSound("confirm");
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
      invalidateCache(PROVIDERS_CACHE_KEY);
      await loadAllTelemetry({ force: true });
    } catch (err) {
      const msg = err?.message || "Làm nóng thất bại";
      playHudSound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setWarmingUpAll(false);
    }
  }, [loadAllTelemetry, notify, warmingUpAll]);

  const handleRefreshAll = useCallback(async () => {
    if (refreshingAll) return;
    playHudSound("click");
    setRefreshingAll(true);
    setActionBanner({ tone: "info", text: "Đang làm mới OAuth token & quota Antigravity..." });

    try {
      const res = await fetch("/api/oauth/antigravity/refresh-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Làm mới thất bại (${res.status})`);
      }
      const msg = data.message || `Đã làm mới ${data.refreshedCount ?? 0}/${data.total ?? 0} token`;
      playHudSound("confirm");
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
      invalidateCache(PROVIDERS_CACHE_KEY);
      await loadAllTelemetry({ force: true });
    } catch (err) {
      const msg = err?.message || "Làm mới token thất bại";
      playHudSound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setRefreshingAll(false);
    }
  }, [loadAllTelemetry, notify, refreshingAll]);

  const handleToggleSaver = useCallback(
    async (key, label) => {
      if (savingSettingKey) return;
      const prevVal = savers[key];
      const nextVal = !prevVal;
      playHudSound("toggle");
      setSavers((prev) => ({ ...prev, [key]: nextVal }));
      setSavingSettingKey(key);

      try {
        const res = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [key]: nextVal }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        invalidateCache(SETTINGS_CACHE_KEY);
        setActionBanner({
          tone: "success",
          text: `${label}: ${nextVal ? "Đã bật" : "Đã tắt"}`,
        });
      } catch (err) {
        setSavers((prev) => ({ ...prev, [key]: prevVal }));
        playHudSound("alert");
        notify.error(`Lỗi cập nhật ${label}: ${err?.message || "Lỗi mạng"}`);
      } finally {
        setSavingSettingKey(null);
      }
    },
    [notify, savers, savingSettingKey]
  );

  const handleInstallSmartPack = useCallback(async () => {
    if (installingSmartPack) return;
    playHudSound("click");
    setInstallingSmartPack(true);
    setActionBanner({
      tone: "info",
      text: "Đang cài trọn gói Plugin Antigravity thông minh...",
    });
    try {
      const res = await fetch("/api/antigravity/plugins/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "install-smart-pack",
          autoResolveConflicts: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `Cài đặt thất bại (${res.status})`);
      }
      if (data.status && typeof data.status === "object") {
        setPluginSummary({
          loading: false,
          plugins: Array.isArray(data.status.plugins) ? data.status.plugins : [],
          smartPackIds: Array.isArray(data.status.smartPackIds) ? data.status.smartPackIds : [],
          smartPackNote: data.status.smartPackNote || "",
          installing: Boolean(data.status.installing),
        });
      }
      playHudSound("confirm");
      const msg = "Đã cài đặt xong gói Plugin Antigravity thông minh";
      notify.success(msg);
      setActionBanner({ tone: "success", text: msg });
    } catch (err) {
      const msg = err?.message || "Không thể cài gói Plugin Antigravity";
      playHudSound("alert");
      notify.error(msg);
      setActionBanner({ tone: "error", text: msg });
    } finally {
      setInstallingSmartPack(false);
    }
  }, [installingSmartPack, notify]);

  const saverRows = [
    {
      key: "rtkEnabled",
      label: "Bộ lọc RTK",
      code: "RTK",
      desc: "Nén kết quả CLI/công cụ trước khi đưa vào ngữ cảnh Antigravity.",
      statusText: savers.rtkEnabled ? "ĐANG BẬT" : "ĐANG CHỜ",
    },
    {
      key: "toonEnabled",
      label: "Nén bảng TOON",
      code: "TOON",
      desc: "Chuyển mảng JSON đồng nhất trong tool output sang bảng cô đọng.",
      statusText: savers.toonEnabled ? "ĐANG BẬT" : "ĐANG CHỜ",
    },
    {
      key: "toolDedupEnabled",
      label: "Khử lặp Tool (Dedup)",
      code: "DEDUP",
      desc: "Thay thế các lần đọc file / output trùng lặp bằng tham chiếu SHA-256.",
      statusText: savers.toolDedupEnabled ? "ĐANG BẬT" : "ĐANG CHỜ",
    },
    {
      key: "headroomEnabled",
      label: "Headroom Sidecar",
      code: "HEADROOM",
      desc: "Proxy nén ngữ cảnh ngữ nghĩa cho các phiên IDE dài.",
      statusText: headroomStatus?.running
        ? "ĐANG CHẠY"
        : headroomStatus?.installed
          ? "ĐÃ CÀI ĐẶT"
          : "CHƯA CÀI",
      statusLive: Boolean(headroomStatus?.running),
    },
    {
      key: "cavemanEnabled",
      label: "Nén đầu ra Caveman",
      code: "CAVEMAN",
      desc: "Chèn chỉ thị trả lời ngắn gọn, giảm lượng token phản hồi thừa.",
      statusText: savers.cavemanEnabled ? "ĐANG TIÊM" : "ĐANG CHỜ",
    },
    {
      key: "ponytailEnabled",
      label: "Tối giản Ponytail",
      code: "PONYTAIL",
      desc: "Loại bỏ nhiễu dư thừa khi agent chạy vòng lặp nhiều bước.",
      statusText: savers.ponytailEnabled ? "ĐANG TỐI ƯU" : "ĐANG CHỜ",
    },
  ];

  const installedPluginsCount = pluginSummary.plugins.filter((p) => p.installed).length;
  const totalPluginsCount = pluginSummary.plugins.length;
  const missingSmartCount = pluginSummary.smartPackIds.filter(
    (id) => !pluginSummary.plugins.some((p) => p.id === id && p.installed)
  ).length;

  const fleetRows = agConnections.map((conn) => {
    const entry = quotaData[conn.id] || null;
    const err = quotaErrors[conn.id] || null;
    const health = getConnectionHealthStatus(conn, entry, err);
    const blocked = isConnectionValidationBlocked(conn);
    const tierLabel = getTierBadgeLabel(getAntigravityEffectiveTier(conn, entry));
    return {
      id: conn.id,
      label: conn.email || conn.displayName || conn.name || conn.id.slice(0, 10),
      isActive: conn.isActive !== false,
      pct: getConnectionAverageRemaining(entry),
      health: blocked ? "blocked" : health,
      tierLabel,
      loading: Boolean(quotaLoadingIds[conn.id]),
      validationUrl: blocked ? getConnectionValidationUrl(conn) : null,
    };
  });

  const mitmRunning = Boolean(mitmStatus?.running);
  const dnsArmed = Boolean(mitmStatus?.dnsStatus?.antigravity);
  const armedCount = telemetrySummary.armedSaversCount;
  const poolTotal = telemetrySummary.totalCount;

  const dnsLed = dnsError ? "rose" : dnsArmed ? "emerald" : "amber";
  const mitmLed =
    mitmRunning && mitmStatus?.certExists === false ? "rose" : mitmRunning ? "emerald" : "amber";
  const pipelineLed =
    savers.headroomEnabled && !headroomStatus?.running
      ? "rose"
      : armedCount > 0
        ? "emerald"
        : "amber";
  const poolLed =
    poolTotal > 0 && telemetrySummary.healthyCount === 0
      ? "rose"
      : telemetrySummary.exhaustedCount > 0 || poolTotal === 0
        ? "amber"
        : "emerald";

  const flowLive = mitmRunning && dnsArmed;
  const pulse = !motionPaused;

  return (
    <div className="flex flex-col gap-3 pb-6 text-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-3">
          <Led tone={flowLive ? "emerald" : "amber"} pulse={flowLive && pulse} />
          <h1 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-100">
            Switchboard · Antigravity
          </h1>
          {machineId ? (
            <span className="hidden sm:inline font-mono text-[10px] text-zinc-500">
              MÁY {machineId.slice(0, 8).toUpperCase()}
            </span>
          ) : null}
        </div>
        <div className="font-mono text-[11px] text-zinc-400 hud-telemetry-num">
          <span className="text-zinc-100">
            {telemetrySummary.activeCount}/{poolTotal}
          </span>{" "}
          tài khoản ·{" "}
          <span className="text-zinc-100">
            {telemetrySummary.avgQuotaPct !== null ? `${telemetrySummary.avgQuotaPct}%` : "--"}
          </span>{" "}
          quota TB · <span className="text-zinc-100">{armedCount}/6</span> saver
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[7fr_3fr] overflow-hidden rounded-md border border-white/[0.07] bg-[#0A0B0E]">
        {/* LEFT 70%: PATCHBAY */}
        <section className="flex min-w-0 flex-col gap-5 p-4 lg:p-5">
          <header className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
              Live Patchbay · Định tuyến phần cứng
            </span>
            <span className="font-mono text-[10px] text-zinc-600">IDE ➔ DNS ➔ MITM ➔ SAVER ➔ POOL</span>
          </header>

          <div className="flex flex-col lg:flex-row lg:items-stretch">
            <Stage code="01" title="IDE DNS" port=":53" led={dnsLed} pulse={dnsArmed && pulse}>
              <p className="font-mono text-[10.5px] text-zinc-500">
                {dnsArmed ? "Hosts chặn → 127.0.0.1" : mitmRunning ? "Passthrough" : "Chờ MITM"}
              </p>
              <TactileSwitch
                checked={dnsArmed}
                busy={dnsBusy}
                disabled={!mitmRunning}
                label="Bật / Tắt chặn DNS Antigravity"
                onClick={handleToggleDns}
              />
            </Stage>
            <Cable live={flowLive} pulse={pulse} />
            <Stage code="02" title="MITM Proxy" port=":443" led={mitmLed} pulse={mitmRunning && pulse}>
              <p className="font-mono text-[10.5px] text-zinc-500">
                {mitmLoading
                  ? "Đang quét…"
                  : mitmRunning
                    ? mitmStatus?.certTrusted
                      ? "Cert tin cậy · nghe :443"
                      : "Cert chưa tin cậy"
                    : "Đang tắt"}
              </p>
              <TactileSwitch
                checked={mitmRunning}
                busy={mitmBusy}
                label="Bật / Tắt MITM Proxy :443"
                onClick={handleToggleMitm}
              />
            </Stage>
            <Cable live={flowLive && armedCount > 0} pulse={pulse} />
            <Stage
              code="03"
              title="Token Saver"
              port={`${armedCount}/6`}
              led={pipelineLed}
              pulse={armedCount > 0 && pulse}
            >
              <p className="font-mono text-[10.5px] text-zinc-500">
                {savers.headroomEnabled
                  ? headroomStatus?.running
                    ? "Headroom :8787 chạy"
                    : "Headroom chưa chạy"
                  : "6 module nén"}
              </p>
            </Stage>
            <Cable live={flowLive} pulse={pulse} />
            <Stage code="04" title="Account Pool" port={`${poolTotal} AG`} led={poolLed} pulse={poolLed === "emerald" && pulse}>
              <p className="font-mono text-[10.5px] text-zinc-500 hud-telemetry-num">
                {telemetrySummary.healthyCount} sẵn sàng · {telemetrySummary.exhaustedCount} cạn
              </p>
            </Stage>
          </div>

          {dnsError ? (
            <p className="font-mono text-[10.5px] text-rose-400">DNS: {dnsError}</p>
          ) : null}

          {/* Saver rack */}
          <div>
            <div className="mb-2 flex items-center justify-between border-b border-white/[0.07] pb-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                Pipeline rack · 6 module
              </span>
              <Link
                href="/dashboard/token-saver"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
              >
                /token-saver →
              </Link>
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-white/[0.07] border border-white/[0.07] rounded-sm overflow-hidden">
              {saverRows.map((item) => {
                const checked = Boolean(savers[item.key]);
                const live = item.statusLive || checked;
                const warn = item.key === "headroomEnabled" && checked && !headroomStatus?.running;
                return (
                  <li
                    key={item.key}
                    title={item.desc}
                    className="flex items-center justify-between gap-3 bg-[#111318] px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Led tone={warn ? "rose" : live ? "emerald" : "amber"} pulse={live && !warn && pulse} />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-bold text-zinc-200">{item.code}</p>
                        <p className="truncate font-mono text-[9.5px] uppercase text-zinc-500">
                          {item.statusText}
                        </p>
                      </div>
                    </div>
                    <TactileSwitch
                      checked={checked}
                      busy={savingSettingKey === item.key}
                      label={`Bật / Tắt ${item.label}`}
                      onClick={() => handleToggleSaver(item.key, item.label)}
                    />
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Smart pack strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-bold text-zinc-200">
                Gói Plugin Antigravity{" "}
                <span className="text-zinc-500">
                  {pluginSummary.loading
                    ? "ĐANG QUÉT…"
                    : `${installedPluginsCount}/${totalPluginsCount || 6} ĐÃ CÀI`}
                </span>
              </p>
              <p className="truncate font-mono text-[10px] text-zinc-500">
                {pluginSummary.loading
                  ? "Đang kiểm tra plugin tầng 2 (agy-dart / codegraph)…"
                  : missingSmartCount === 0 && pluginSummary.smartPackIds.length > 0
                    ? `Đã đủ Smart Pack (${pluginSummary.smartPackIds.join(" + ")})`
                    : pluginSummary.smartPackIds.length > 0
                      ? `Gợi ý: ${pluginSummary.smartPackIds.join(" + ")}`
                      : "Cài đặt plugin tiết kiệm token cho Antigravity IDE"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!pluginSummary.loading && missingSmartCount > 0 && (
                <PanelButton
                  onClick={handleInstallSmartPack}
                  busy={installingSmartPack || pluginSummary.installing}
                  tone="emerald"
                >
                  Cài gói thông minh
                </PanelButton>
              )}
              <Link
                href="/dashboard/token-saver#antigravity-plugins"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
              >
                Chi tiết →
              </Link>
              <Link
                href="/dashboard/mitm"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
              >
                /mitm →
              </Link>
            </div>
          </div>
        </section>

        {/* RIGHT 30%: FLEET PULSE */}
        <aside className="flex min-w-0 flex-col border-t border-white/[0.07] bg-[#111318] lg:border-l lg:border-t-0">
          <header className="flex flex-col gap-2.5 border-b border-white/[0.07] p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                Fleet Pulse
              </span>
              <span className="font-mono text-[10px] text-zinc-500 hud-telemetry-num">
                {telemetrySummary.activeCount}/{poolTotal} bật
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <PanelButton
                onClick={handleWarmupAll}
                busy={warmingUpAll}
                disabled={refreshingAll || agConnections.length === 0}
                tone="emerald"
              >
                Warmup All
              </PanelButton>
              <PanelButton
                onClick={() => {
                  playHudSound("click");
                  loadAllTelemetry({ force: true });
                }}
                busy={providersLoading}
              >
                Refresh Telemetry
              </PanelButton>
            </div>
            <PanelButton
              onClick={handleRefreshAll}
              busy={refreshingAll}
              disabled={warmingUpAll || agConnections.length === 0}
            >
              Làm mới OAuth Token
            </PanelButton>
            {actionBanner ? (
              <div
                className={cn(
                  "flex items-center justify-between gap-2 border px-2 py-1.5 font-mono text-[10px]",
                  actionBanner.tone === "success" && "border-emerald-500/30 text-emerald-300",
                  actionBanner.tone === "error" && "border-rose-500/30 text-rose-300",
                  actionBanner.tone === "info" && "border-white/[0.07] text-zinc-400"
                )}
              >
                <span className="truncate" title={actionBanner.text}>
                  {actionBanner.text}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {actionBanner.href ? (
                    <Link href={actionBanner.href} data-cursor-target className="underline">
                      {actionBanner.hrefLabel || "Mở"}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    data-cursor-target
                    onClick={() => setActionBanner(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label="Đóng thông báo"
                  >
                    ✕
                  </button>
                </span>
              </div>
            ) : null}
          </header>

          <ul className="max-h-[360px] min-h-[180px] flex-1 divide-y divide-white/[0.07] overflow-y-auto">
            {providersLoading && fleetRows.length === 0 ? (
              <li className="p-4 font-mono text-[11px] text-zinc-500">Đang quét tài khoản…</li>
            ) : fleetRows.length === 0 ? (
              <li className="p-4 font-mono text-[11px] text-zinc-500">
                Chưa có tài khoản Antigravity.{" "}
                <Link href="/dashboard/providers/antigravity" className="underline text-zinc-300">
                  Kết nối
                </Link>
              </li>
            ) : (
              fleetRows.map((row) => {
                const badge = getStatusBadgeProps(row.health);
                const tone = !row.isActive
                  ? "off"
                  : row.health === "healthy"
                    ? "emerald"
                    : row.health === "low"
                      ? "amber"
                      : row.health === "exhausted" || row.health === "blocked" || row.health === "error"
                        ? "rose"
                        : "amber";
                const pctTone =
                  row.pct === null
                    ? "text-zinc-500"
                    : row.pct > 70
                      ? "text-emerald-400"
                      : row.pct >= 30
                        ? "text-amber-400"
                        : "text-rose-400";
                return (
                  <li key={row.id} className="flex items-center gap-2.5 px-3.5 py-2" title={badge.label}>
                    <Led tone={tone} pulse={tone === "emerald" && pulse} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-[11px] text-zinc-200" title={row.label}>
                        {row.label}
                      </p>
                      {row.validationUrl ? (
                        <a
                          href={row.validationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[9.5px] text-rose-400 underline"
                        >
                          Xác minh Google →
                        </a>
                      ) : (
                        <p className="font-mono text-[9.5px] uppercase text-zinc-500">{badge.label}</p>
                      )}
                    </div>
                    {row.tierLabel ? <TierChip label={row.tierLabel} /> : null}
                    <span
                      className={cn(
                        "w-11 shrink-0 rounded-sm border border-white/[0.07] bg-[#0A0B0E] px-1 py-0.5 text-center font-mono text-[10.5px] font-bold hud-telemetry-num",
                        pctTone,
                        row.loading && "animate-pulse"
                      )}
                    >
                      {row.pct === null ? "--" : `${Math.round(row.pct)}%`}
                    </span>
                  </li>
                );
              })
            )}
          </ul>

          <div className="border-t border-white/[0.07]">
            <div className="flex items-center justify-between px-3.5 pt-2.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                Live stream
              </span>
              <Link
                href="/dashboard/console-log"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
              >
                SSE →
              </Link>
            </div>
            <ul className="px-3.5 pb-3 pt-1.5 font-mono text-[10.5px] hud-telemetry-num">
              {streamRows.length === 0 ? (
                <li className="py-1 text-zinc-600">Chưa có request nào.</li>
              ) : (
                streamRows.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-0.5">
                    <Led tone={r.ok ? "emerald" : "rose"} />
                    <span className="min-w-0 flex-1 truncate text-zinc-300" title={r.model}>
                      {r.model}
                    </span>
                    <span className="text-zinc-400">{r.latencyMs !== null ? `${r.latencyMs}ms` : "--"}</span>
                    <span className={r.saved > 0 ? "text-emerald-400" : "text-zinc-600"}>
                      {r.saved > 0 ? `−${r.saved}t` : "0t"}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
