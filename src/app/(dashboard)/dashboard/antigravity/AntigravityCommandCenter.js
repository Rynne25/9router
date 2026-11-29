"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { NumberTicker } from "@/shared/components/hud";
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
import AntigravityFlowBeam from "./AntigravityFlowBeam";
import OrbitalQuotaRing from "./OrbitalQuotaRing";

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
      return {
        label: "Hoạt động",
        dot: "emerald",
        pill: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
      };
    case "low":
      return {
        label: "Quota thấp",
        dot: "amber",
        pill: "border-amber-400/30 bg-amber-400/10 text-amber-300",
      };
    case "exhausted":
      return {
        label: "Cạn kiệt",
        dot: "rose",
        pill: "border-rose-400/30 bg-rose-400/10 text-rose-300",
      };
    case "blocked":
      return {
        label: "Xác minh 403",
        dot: "rose",
        pill: "border-rose-400/30 bg-rose-400/10 text-rose-300",
      };
    case "error":
      return {
        label: "Lỗi kết nối",
        dot: "rose",
        pill: "border-rose-400/30 bg-rose-400/10 text-rose-300",
      };
    case "disabled":
      return {
        label: "Đang tắt",
        dot: "off",
        pill: "border-white/[0.1] bg-white/[0.04] text-slate-400",
      };
    default:
      return {
        label: "Đang đồng bộ",
        dot: "cyan",
        pill: "border-sky-400/30 bg-sky-400/10 text-sky-300",
      };
  }
}

const LED_TONES = {
  emerald: "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.5)]",
  amber: "bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.45)]",
  rose: "bg-rose-400 shadow-[0_0_8px_2px_rgba(251,113,133,0.55)]",
  cyan: "bg-sky-400 shadow-[0_0_8px_2px_rgba(56,189,248,0.55)]",
  off: "bg-slate-600",
};

function StatusDot({ tone = "off", pulse = false }) {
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

function PillToggle({ checked, busy = false, disabled = false, label, onClick }) {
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
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-200",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70",
        checked
          ? "border-sky-400/60 bg-gradient-to-r from-sky-400/85 to-indigo-500/85 shadow-[0_0_14px_rgba(56,189,248,0.4)]"
          : "border-white/[0.12] bg-white/[0.06] hover:border-white/25",
        busy || disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-[22px]" : "translate-x-[3px]"
        )}
      />
    </button>
  );
}

function GlassActionButton({
  children,
  icon,
  onClick,
  busy = false,
  disabled = false,
  tone = "default",
}) {
  return (
    <button
      type="button"
      data-cursor-target
      disabled={busy || disabled}
      onClick={onClick}
      className={cn(
        "inline-flex w-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all duration-150",
        tone === "primary"
          ? "border-sky-400/45 bg-gradient-to-r from-sky-500/20 to-indigo-500/25 text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.28),0_0_18px_rgba(56,189,248,0.16)] hover:border-sky-300/60 hover:from-sky-500/30 hover:to-indigo-500/35"
          : tone === "emerald"
            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 shadow-[inset_0_1px_0_rgba(167,243,208,0.2)] hover:bg-emerald-500/25"
            : "border-white/[0.12] bg-white/[0.05] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:border-white/25 hover:bg-white/[0.09]",
        busy || disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        busy && "animate-pulse"
      )}
    >
      {icon ? (
        <span className={cn("material-symbols-outlined text-[16px]", busy && "animate-spin")}>
          {icon}
        </span>
      ) : null}
      <span className="whitespace-nowrap">{children}</span>
    </button>
  );
}

function TierChip({ label }) {
  const key = String(label).toLowerCase();
  const cls = key.includes("ultra")
    ? "border-indigo-400/40 bg-indigo-400/15 text-indigo-200"
    : key.includes("pro")
      ? "border-sky-400/35 bg-sky-400/12 text-sky-200"
      : "border-white/[0.1] bg-white/[0.04] text-slate-300";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap",
        cls
      )}
    >
      {label}
    </span>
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

  const streamTelemetry = useMemo(() => {
    const latencies = streamRows.map((r) => r.latencyMs).filter((v) => v !== null);
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : null;
    const totalSaved = streamRows.reduce((acc, r) => acc + (r.saved || 0), 0);
    return {
      count: streamRows.length,
      avgLatencyMs,
      totalSaved,
    };
  }, [streamRows]);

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
    setActionBanner({ tone: "info", text: "Đang làm mới OAuth Token & Quota Antigravity..." });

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
      label: "Bộ lọc kết quả RTK",
      code: "RTK",
      desc: "Nén kết quả CLI và log công cụ trước khi đưa vào ngữ cảnh Antigravity.",
      statusText: savers.rtkEnabled ? "Đang bật" : "Đang chờ",
    },
    {
      key: "toonEnabled",
      label: "Nén bảng dữ liệu TOON",
      code: "TOON",
      desc: "Chuyển mảng JSON đồng nhất sang định dạng bảng cô đọng.",
      statusText: savers.toonEnabled ? "Đang bật" : "Đang chờ",
    },
    {
      key: "toolDedupEnabled",
      label: "Khử lặp đầu ra trùng (Dedup)",
      code: "Dedup",
      desc: "Thay thế các lần đọc file trùng lặp bằng tham chiếu SHA-256.",
      statusText: savers.toolDedupEnabled ? "Đang bật" : "Đang chờ",
    },
    {
      key: "headroomEnabled",
      label: "Sidecar nén ngữ nghĩa Headroom",
      code: "Headroom :8787",
      desc: "Proxy nén ngữ cảnh ngữ nghĩa cổng :8787 cho các phiên làm việc dài.",
      statusText: headroomStatus?.running
        ? "Đang chạy"
        : headroomStatus?.installed
          ? "Đã cài đặt"
          : "Chưa cài",
      statusLive: Boolean(headroomStatus?.running),
    },
    {
      key: "cavemanEnabled",
      label: "Nén phản hồi Caveman",
      code: "Caveman",
      desc: "Chèn chỉ thị trả lời súc tích, giảm lượng token phản hồi thừa.",
      statusText: savers.cavemanEnabled ? "Đang tiêm" : "Đang chờ",
    },
    {
      key: "ponytailEnabled",
      label: "Tối giản phản hồi Ponytail",
      code: "Ponytail",
      desc: "Loại bỏ nhiễu dư thừa khi agent thực thi vòng lặp nhiều bước.",
      statusText: savers.ponytailEnabled ? "Đang tối ưu" : "Đang chờ",
    },
  ];

  const installedPluginsCount = pluginSummary.plugins.filter((p) => p.installed).length;
  const totalPluginsCount = pluginSummary.plugins.length;
  const smartPackDisplayIds =
    pluginSummary.smartPackIds.length > 0 ? pluginSummary.smartPackIds : ["agy-dart", "codegraph"];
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
  const flowLive = mitmRunning && dnsArmed;
  const pulse = !motionPaused;

  return (
    <div className="flex flex-col gap-5 pb-6 text-slate-100">
      {/* TOP HERO BENTO: Spatial Command Stage */}
      <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-12 h-48 w-80 rounded-full bg-sky-400/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 h-44 w-72 rounded-full bg-indigo-500/12 blur-3xl"
        />

        {/* Hero Title & Status Bar */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sky-400/35 bg-gradient-to-br from-sky-400/20 to-indigo-500/20 text-sky-300 shadow-[inset_0_1px_0_rgba(186,230,253,0.3)]">
              <span className="material-symbols-outlined text-[20px]">radar</span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap">
                  Tổng quan điều phối Antigravity
                </h1>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
                    flowLive
                      ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                      : mitmRunning
                        ? "border-sky-400/35 bg-sky-400/12 text-sky-300"
                        : "border-amber-400/35 bg-amber-400/10 text-amber-300"
                  )}
                >
                  <StatusDot tone={flowLive ? "emerald" : mitmRunning ? "cyan" : "amber"} pulse={pulse} />
                  <span>{flowLive ? "Đang chặn trực tiếp" : mitmRunning ? "Proxy sẵn sàng" : "Gateway trực tiếp"}</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Đường ray quang học điều phối kết nối IDE, nén Token thông minh và cụm tài khoản theo thời gian thực.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {machineId ? (
              <span className="glass-well rounded-full px-3 py-1 font-mono text-[11px] text-slate-300 hud-telemetry-num whitespace-nowrap">
                MÁY {machineId.slice(0, 8).toUpperCase()}
              </span>
            ) : null}
            <button
              type="button"
              data-cursor-target
              onClick={() => {
                playHudSound("click");
                loadAllTelemetry({ force: true });
              }}
              disabled={providersLoading}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/45 hover:text-sky-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <span className={cn("material-symbols-outlined text-[15px]", providersLoading && "animate-spin")}>
                refresh
              </span>
              <span>Đồng bộ</span>
            </button>
          </div>
        </div>

        {/* Optical Signal Rail Stage */}
        <div className="relative z-10">
          <AntigravityFlowBeam
            mitmStatus={mitmStatus}
            mitmLoading={mitmLoading}
            dnsBusy={dnsBusy}
            dnsError={dnsError}
            onToggleDns={handleToggleDns}
            mitmBusy={mitmBusy}
            onToggleMitm={handleToggleMitm}
            headroomStatus={headroomStatus}
            armedSaversCount={armedCount}
            agAccountsCount={poolTotal}
            activeAgCount={telemetrySummary.activeCount}
            avgQuotaPct={telemetrySummary.avgQuotaPct}
            healthyCount={telemetrySummary.healthyCount}
            exhaustedCount={telemetrySummary.exhaustedCount}
            tokenSaversCount={armedCount}
          />
        </div>

        {/* Integrated Telemetry Ribbon: 4 Crisp KPI Metrics */}
        <div className="relative z-10 mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* KPI 1: Tài khoản sẵn sàng */}
          <div className="glass-well rounded-2xl p-3.5 flex flex-col justify-between gap-2 border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                Tài khoản sẵn sàng
              </span>
              <span className="flex size-7 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-400/12 text-emerald-300">
                <span className="material-symbols-outlined text-[16px]">verified_user</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold text-slate-50 hud-telemetry-num whitespace-nowrap">
              <NumberTicker value={telemetrySummary.healthyCount} className="text-emerald-400" />
              <span className="text-sm font-medium text-slate-400">/ {poolTotal}</span>
            </div>
            <p className="text-[11px] text-slate-400 hud-telemetry-num leading-tight">
              {telemetrySummary.activeCount} đang bật · {telemetrySummary.exhaustedCount} cạn kiệt
            </p>
          </div>

          {/* KPI 2: Quota trung bình */}
          <div className="glass-well rounded-2xl p-3.5 flex flex-col justify-between gap-2 border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                Quota trung bình
              </span>
              <span className="flex size-7 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-400/12 text-sky-300">
                <span className="material-symbols-outlined text-[16px]">donut_large</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold text-sky-300 hud-telemetry-num whitespace-nowrap">
              {telemetrySummary.avgQuotaPct !== null ? (
                <NumberTicker value={telemetrySummary.avgQuotaPct} suffix="%" />
              ) : (
                <span className="text-slate-400">--</span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Khả dụng trên tài khoản đang bật
            </p>
          </div>

          {/* KPI 3: Mô-đun bật */}
          <div className="glass-well rounded-2xl p-3.5 flex flex-col justify-between gap-2 border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                Mô-đun tiết kiệm bật
              </span>
              <span className="flex size-7 items-center justify-center rounded-lg border border-indigo-400/30 bg-indigo-400/12 text-indigo-300">
                <span className="material-symbols-outlined text-[16px]">bolt</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold text-slate-50 hud-telemetry-num whitespace-nowrap">
              <NumberTicker value={armedCount} className="text-indigo-300" />
              <span className="text-sm font-medium text-slate-400">/ 6</span>
            </div>
            <p className="text-[11px] text-slate-400 hud-telemetry-num leading-tight">
              Headroom :8787 {headroomStatus?.running ? "đang chạy" : "sẵn sàng"}
            </p>
          </div>

          {/* KPI 4: Độ trễ / Requests */}
          <div className="glass-well rounded-2xl p-3.5 flex flex-col justify-between gap-2 border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                Độ trễ / Requests
              </span>
              <span className="flex size-7 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/12 text-amber-300">
                <span className="material-symbols-outlined text-[16px]">speed</span>
              </span>
            </div>
            <div className="flex items-baseline gap-2 font-mono text-2xl font-bold text-slate-50 hud-telemetry-num whitespace-nowrap">
              {streamTelemetry.avgLatencyMs !== null ? (
                <NumberTicker value={streamTelemetry.avgLatencyMs} suffix="ms" className="text-sky-200" />
              ) : (
                <span className="text-sky-200">--</span>
              )}
              <span className="text-xs font-medium text-slate-400">
                / <NumberTicker value={streamTelemetry.count} /> req
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hud-telemetry-num leading-tight">
              {streamTelemetry.totalSaved > 0
                ? `Tiết kiệm −${streamTelemetry.totalSaved.toLocaleString()} token`
                : "Theo dõi SSE thời gian thực"}
            </p>
          </div>
        </div>
      </section>

      {/* BOTTOM 12-COL BALANCED BENTO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (7 cols): Token Saver Tiles + Quick Controls & Smart Pack */}
        <div className="lg:col-span-7 flex flex-col gap-5 min-w-0">
          {/* Card 1: Mô-đun Tiết kiệm Token (6/6) */}
          <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-indigo-400/35 bg-indigo-400/12 text-indigo-300">
                  <span className="material-symbols-outlined text-[18px]">tune</span>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                    Mô-đun Tiết kiệm Token
                  </h2>
                  <p className="text-xs text-slate-400">
                    Bật hoặc tắt nhanh 6 lớp nén ngữ cảnh trên luồng định tuyến
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-300 hud-telemetry-num whitespace-nowrap">
                  {armedCount}/6 đang bật
                </span>
                <Link
                  href="/dashboard/token-saver"
                  data-cursor-target
                  onClick={() => playHudSound("click")}
                  className="text-xs font-semibold text-sky-300 hover:text-sky-200 hover:underline whitespace-nowrap"
                >
                  Chi tiết →
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {saverRows.map((item) => {
                const checked = Boolean(savers[item.key]);
                const live = item.statusLive || checked;
                const warn = item.key === "headroomEnabled" && checked && !headroomStatus?.running;
                return (
                  <div
                    key={item.key}
                    className={cn(
                      "glass-well flex flex-col justify-between gap-3 rounded-2xl p-3.5 border transition-all duration-200",
                      warn
                        ? "border-rose-400/40 shadow-[0_0_16px_rgba(251,113,133,0.12)]"
                        : live
                          ? "border-sky-400/30 shadow-[0_0_18px_rgba(56,189,248,0.1)]"
                          : "border-white/[0.07] hover:border-white/[0.14]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusDot
                          tone={warn ? "rose" : live ? "emerald" : "amber"}
                          pulse={live && !warn && pulse}
                        />
                        <span className="font-mono text-xs font-bold tracking-wide text-slate-100 whitespace-nowrap">
                          {item.code}
                        </span>
                      </div>
                      <PillToggle
                        checked={checked}
                        busy={savingSettingKey === item.key}
                        label={`Bật / Tắt ${item.label}`}
                        onClick={() => handleToggleSaver(item.key, item.label)}
                      />
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-200 whitespace-nowrap">{item.label}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {item.desc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap",
                          warn
                            ? "border-rose-400/35 bg-rose-400/12 text-rose-300"
                            : live
                              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                              : "border-white/[0.1] bg-white/[0.04] text-slate-400"
                        )}
                      >
                        {warn ? "Cần bật Sidecar" : item.statusText}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 2: Bộ điều khiển nhanh & Gói Plugin Antigravity */}
          <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/35 bg-sky-400/12 text-sky-300">
                  <span className="material-symbols-outlined text-[18px]">rocket_launch</span>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                    Bộ điều khiển nhanh & Gói Plugin Antigravity
                  </h2>
                  <p className="text-xs text-slate-400">
                    Làm nóng cụm tài khoản, làm mới OAuth Token và quản lý Plugin IDE
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/dashboard/mitm"
                  data-cursor-target
                  onClick={() => playHudSound("click")}
                  className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400/45 hover:text-sky-200 transition-colors whitespace-nowrap"
                >
                  Proxy MITM →
                </Link>
                <Link
                  href="/dashboard/token-saver#antigravity-plugins"
                  data-cursor-target
                  onClick={() => playHudSound("click")}
                  className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-indigo-400/45 hover:text-indigo-200 transition-colors whitespace-nowrap"
                >
                  Tiết kiệm Token →
                </Link>
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <GlassActionButton
                tone="primary"
                icon="local_fire_department"
                onClick={handleWarmupAll}
                busy={warmingUpAll}
                disabled={refreshingAll || agConnections.length === 0}
              >
                Warmup toàn bộ
              </GlassActionButton>
              <GlassActionButton
                icon="sync"
                onClick={() => {
                  playHudSound("click");
                  loadAllTelemetry({ force: true });
                }}
                busy={providersLoading}
              >
                Làm mới Telemetry
              </GlassActionButton>
              <GlassActionButton
                icon="key"
                onClick={handleRefreshAll}
                busy={refreshingAll}
                disabled={warmingUpAll || agConnections.length === 0}
              >
                Làm mới OAuth Token
              </GlassActionButton>
            </div>

            {/* Inline Action Feedback Banner */}
            {actionBanner ? (
              <div
                className={cn(
                  "glass-well flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs",
                  actionBanner.tone === "success" && "border-emerald-400/35 text-emerald-200",
                  actionBanner.tone === "error" && "border-rose-400/35 text-rose-200",
                  actionBanner.tone === "info" && "border-sky-400/30 text-sky-200"
                )}
              >
                <span className="truncate" title={actionBanner.text}>
                  {actionBanner.text}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {actionBanner.href ? (
                    <Link href={actionBanner.href} data-cursor-target className="font-semibold underline whitespace-nowrap">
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

            {/* Antigravity Smart Plugin Pack */}
            <div className="glass-well rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
                    Gói Plugin Antigravity
                  </span>
                  <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-slate-300 hud-telemetry-num whitespace-nowrap">
                    {pluginSummary.loading
                      ? "Đang quét..."
                      : `${installedPluginsCount}/${totalPluginsCount || 6} đã cài`}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {smartPackDisplayIds.map((id) => {
                    const found = pluginSummary.plugins.find((p) => p.id === id);
                    const isInstalled = Boolean(found?.installed);
                    return (
                      <span
                        key={id}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] whitespace-nowrap",
                          pluginSummary.loading
                            ? "border-white/[0.1] bg-white/[0.04] text-slate-400"
                            : isInstalled
                              ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                              : "border-amber-400/35 bg-amber-400/10 text-amber-300"
                        )}
                      >
                        <StatusDot
                          tone={pluginSummary.loading ? "off" : isInstalled ? "emerald" : "amber"}
                        />
                        <span>{id}</span>
                        <span className="font-sans text-[10px] opacity-85">
                          {pluginSummary.loading ? "" : isInstalled ? "· Đã cài" : "· Chưa cài"}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!pluginSummary.loading && missingSmartCount > 0 ? (
                  <GlassActionButton
                    tone="emerald"
                    icon="download"
                    onClick={handleInstallSmartPack}
                    busy={installingSmartPack || pluginSummary.installing}
                  >
                    Cài gói thông minh
                  </GlassActionButton>
                ) : (
                  <Link
                    href="/dashboard/token-saver#antigravity-plugins"
                    data-cursor-target
                    onClick={() => playHudSound("click")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-400/20 transition-colors whitespace-nowrap"
                  >
                    <span>Quản lý Plugin</span>
                    <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                  </Link>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Antigravity Accounts + Live Request Stream */}
        <div className="lg:col-span-5 flex flex-col gap-5 min-w-0">
          {/* Card 3: Tài khoản Antigravity */}
          <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-400/12 text-emerald-300">
                  <span className="material-symbols-outlined text-[18px]">group</span>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                    Tài khoản Antigravity
                  </h2>
                  <p className="text-xs text-slate-400 font-mono hud-telemetry-num whitespace-nowrap">
                    {telemetrySummary.activeCount}/{poolTotal} tài khoản đang bật
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 text-xs">
                <Link
                  href="/dashboard/providers/antigravity"
                  data-cursor-target
                  onClick={() => playHudSound("click")}
                  className="font-semibold text-sky-300 hover:text-sky-200 hover:underline whitespace-nowrap"
                >
                  Quản lý →
                </Link>
              </div>
            </div>

            <div className="max-h-[368px] overflow-y-auto pr-1 space-y-2.5 custom-scrollbar">
              {providersLoading && fleetRows.length === 0 ? (
                <div className="glass-well rounded-2xl p-6 text-center text-xs text-slate-400">
                  Đang quét danh sách tài khoản Antigravity...
                </div>
              ) : fleetRows.length === 0 ? (
                /* Rich Interactive Empty State for 0 Accounts */
                <div className="glass-well rounded-2xl p-6 text-center flex flex-col items-center justify-center gap-3 border border-white/[0.08]">
                  <div className="flex size-12 items-center justify-center rounded-2xl border border-sky-400/35 bg-sky-400/10 text-sky-300 shadow-[0_0_20px_rgba(56,189,248,0.2)]">
                    <span className="material-symbols-outlined text-[24px]">cloud_off</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">
                      Chưa có tài khoản Antigravity
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 max-w-[280px]">
                      Kết nối tài khoản Antigravity OAuth để kích hoạt cụm xoay tua và kiểm soát quota tự động.
                    </p>
                  </div>
                  <Link
                    href="/dashboard/providers/antigravity"
                    data-cursor-target
                    onClick={() => playHudSound("click")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-gradient-to-r from-sky-500/20 to-indigo-500/25 px-4 py-2 text-xs font-semibold text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.2)] hover:border-sky-300 transition-colors whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[16px]">add_circle</span>
                    <span>Kết nối tài khoản ngay</span>
                  </Link>
                </div>
              ) : (
                fleetRows.map((row) => {
                  const badge = getStatusBadgeProps(row.health);
                  const tone = !row.isActive ? "off" : badge.dot;
                  return (
                    <div
                      key={row.id}
                      className="glass-well flex items-center gap-3 rounded-2xl px-3.5 py-2.5 border border-white/[0.07] hover:border-sky-400/30 transition-colors"
                    >
                      <OrbitalQuotaRing
                        percentage={row.pct}
                        size={46}
                        strokeWidth={4.5}
                        isLoading={row.loading}
                        isBlocked={row.health === "blocked"}
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-xs font-semibold text-slate-100" title={row.label}>
                          {row.label}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap",
                              !row.isActive
                                ? "border-white/[0.1] bg-white/[0.04] text-slate-400"
                                : badge.pill
                            )}
                          >
                            <StatusDot tone={tone} pulse={tone === "emerald" && pulse} />
                            <span>{!row.isActive ? "Đã tắt" : badge.label}</span>
                          </span>
                          {row.validationUrl ? (
                            <a
                              href={row.validationUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10.5px] font-semibold text-rose-300 underline hover:text-rose-200 whitespace-nowrap"
                            >
                              Xác minh Google →
                            </a>
                          ) : null}
                        </div>
                      </div>

                      {row.tierLabel ? <TierChip label={row.tierLabel} /> : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Card 4: Luồng Request trực tiếp */}
          <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/35 bg-sky-400/12 text-sky-300">
                  <span className="material-symbols-outlined text-[18px]">monitoring</span>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                    Luồng Request trực tiếp
                  </h2>
                  <p className="text-xs text-slate-400">
                    Telemetry SSE cập nhật mỗi 8 giây
                  </p>
                </div>
              </div>

              <Link
                href="/dashboard/console-log"
                data-cursor-target
                onClick={() => playHudSound("click")}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-sky-300 hover:bg-sky-400/20 transition-colors whitespace-nowrap"
              >
                <StatusDot tone="cyan" pulse={pulse} />
                <span>SSE →</span>
              </Link>
            </div>

            <div className="glass-well rounded-2xl divide-y divide-white/[0.06] border border-white/[0.08] overflow-hidden">
              {streamRows.length === 0 ? (
                /* Rich Interactive Empty State for 0 Requests */
                <div className="p-6 text-center flex flex-col items-center justify-center gap-3">
                  <div className="flex size-12 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-400/10 text-indigo-300 shadow-[0_0_20px_rgba(99,102,241,0.2)]">
                    <span className="material-symbols-outlined text-[24px]">graphic_eq</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">
                      Chưa có request nào
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 max-w-[280px]">
                      Hệ thống đang lắng nghe luồng SSE từ Proxy MITM cổng :443. Các request từ IDE sẽ hiển thị trực tiếp tại đây.
                    </p>
                  </div>
                  <Link
                    href="/dashboard/console-log"
                    data-cursor-target
                    onClick={() => playHudSound("click")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/40 hover:text-sky-200 transition-colors whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[15px]">terminal</span>
                    <span>Mở Live Console</span>
                  </Link>
                </div>
              ) : (
                streamRows.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center gap-2.5 px-3.5 py-2.5 font-mono text-[11px] hud-telemetry-num"
                  >
                    <StatusDot tone={r.ok ? "emerald" : "rose"} />
                    <span className="min-w-0 flex-1 truncate text-slate-200" title={r.model}>
                      {r.model}
                    </span>
                    <span className="shrink-0 text-slate-400 whitespace-nowrap">
                      {r.latencyMs !== null ? `${r.latencyMs}ms` : "--"}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2 py-0.5 text-[10px] whitespace-nowrap",
                        r.saved > 0
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                          : "border-white/[0.08] bg-white/[0.03] text-slate-500"
                      )}
                    >
                      {r.saved > 0 ? `−${r.saved}t` : "0t"}
                    </span>
                  </div>
                ))
              )}
            </div>

            {streamRows.length > 0 ? (
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono hud-telemetry-num px-1">
                <span className="whitespace-nowrap">
                  Độ trễ TB:{" "}
                  <strong className="text-slate-200">
                    {streamTelemetry.avgLatencyMs !== null ? `${streamTelemetry.avgLatencyMs}ms` : "--"}
                  </strong>
                </span>
                <span className="whitespace-nowrap">
                  Tiết kiệm:{" "}
                  <strong className="text-emerald-300">
                    −{streamTelemetry.totalSaved.toLocaleString()} token
                  </strong>
                </span>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
