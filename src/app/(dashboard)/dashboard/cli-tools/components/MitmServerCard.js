"use client";

import { useState, useEffect, useCallback, startTransition } from "react";
import { Button, Input } from "@/shared/components";
import { MagneticButton } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { getCachedData, fetchWithCache, fetchJson, invalidateCache } from "@/shared/utils/swrCache";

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

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";
const MITM_STATUS_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const MITM_STATUS_TTL_MS = 5000;

const DOCTOR_CHECK_LABELS = {
  rootCa: "Chứng chỉ Root CA",
  certTrust: "Trust Store hệ thống",
  nodeExtraCa: "Biến NODE_EXTRA_CA_CERTS",
  hostsConsistency: "Đồng bộ tệp Hosts",
  mitmListener: "Cổng HTTP/2 :443",
  upstreamDirect: "Kết nối thẳng Google CloudCode",
};

const EVENT_TYPE_META = {
  "failsafe-rescue": {
    label: "Tự cứu hộ",
    badgeClass: "border-amber-300/25 bg-amber-400/[0.08] text-amber-200/90",
  },
  "failsafe-429-fallback": {
    label: "Dự phòng 429",
    badgeClass: "border-amber-300/25 bg-amber-400/[0.08] text-amber-200/90",
  },
  "guardian-hosts-cleaned": {
    label: "Guardian 3s",
    badgeClass: "border-rose-300/25 bg-rose-400/[0.08] text-rose-200/90",
  },
  "combo-renamed": {
    label: "Đổi tên Combo",
    badgeClass: "border-sky-300/25 bg-sky-400/[0.08] text-sky-200/90",
  },
  "combo-deleted": {
    label: "Xóa Combo",
    badgeClass: "border-indigo-300/25 bg-indigo-400/[0.08] text-indigo-200/90",
  },
  "doctor-repaired": {
    label: "Doctor 1-chạm",
    badgeClass: "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-200/90",
  },
  "orphaned-hosts-cleaned": {
    label: "Dọn Hosts",
    badgeClass: "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-200/90",
  },
};

function formatEventTime(ts) {
  if (!ts) return "--:--:--";
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts);
    return d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "--:--:--";
  }
}

/**
 * Unified Soft Toggle Switch (100% consistent across MITM, Token Saver & Antigravity):
 * Active: border-sky-300/35 bg-sky-400/20 + pearl thumb bg-sky-100
 * Inactive: border-white/[0.10] bg-white/[0.05] + bg-slate-400 thumb
 */
function SoftToggleSwitch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 ${
        checked
          ? "border-sky-300/35 bg-sky-400/20"
          : "border-white/[0.10] bg-white/[0.05]"
      }`}
    >
      <span
        className={`inline-block size-4 transform rounded-full shadow transition-transform ${
          checked ? "translate-x-5.5 bg-sky-100" : "translate-x-1 bg-slate-400"
        }`}
      />
    </button>
  );
}

/**
 * Shared MITM infrastructure control bar + progressive-disclosure drawer.
 * Modes:
 * - "ribbon": Top Calm Control Bar (1 single sleek row) + Orphaned Hosts Strip + Collapsible Drawer
 * - "shield": Standalone drawer panel (backward-compatible)
 * - "full" (default): Combined ribbon + drawer
 */
export default function MitmServerCard({
  apiKeys,
  cloudEnabled,
  onStatusChange,
  mode = "full",
  status: externalStatus,
  mitmRouterBaseUrl: externalRouterBaseUrl,
  onRouterBaseUrlChange,
  selectedApiKey: externalSelectedApiKey,
  onSelectedApiKeyChange,
  drawerOpen: externalDrawerOpen,
  onToggleDrawer,
}) {
  const cachedStatus = getCachedData(MITM_STATUS_CACHE_KEY);
  const [internalStatus, setInternalStatus] = useState(() => cachedStatus || null);
  const [loading, setLoading] = useState(false);
  const [modeLoading, setModeLoading] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sudoPassword, setSudoPassword] = useState("");
  const [internalSelectedApiKey, setInternalSelectedApiKey] = useState(() => apiKeys?.[0]?.key || "");
  const [pendingAction, setPendingAction] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [internalRouterBaseUrl, setInternalRouterBaseUrl] = useState(
    () => cachedStatus?.mitmRouterBaseUrl || DEFAULT_MITM_ROUTER_BASE
  );
  const [port443Conflict, setPort443Conflict] = useState(null);
  const [failSafeLoading, setFailSafeLoading] = useState(false);
  const [fallback429Loading, setFallback429Loading] = useState(false);
  const [tlsImpersonation, setTlsImpersonation] = useState(() =>
    Boolean(getCachedData("/api/settings")?.antigravityTlsImpersonation)
  );
  const [tlsImpersonationLoading, setTlsImpersonationLoading] = useState(false);
  const [internalDrawerOpen, setInternalDrawerOpen] = useState(false);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [repairLoading, setRepairLoading] = useState(false);
  const [doctorReport, setDoctorReport] = useState(null);
  const [clearEventsLoading, setClearEventsLoading] = useState(false);

  const isDrawerOpen =
    externalDrawerOpen !== undefined ? externalDrawerOpen : internalDrawerOpen;

  const toggleDrawer = useCallback(() => {
    safePlayHudSound("click");
    startTransition(() => {
      if (onToggleDrawer) {
        onToggleDrawer();
      } else {
        setInternalDrawerOpen((prev) => !prev);
      }
    });
  }, [onToggleDrawer]);

  const status = externalStatus !== undefined ? externalStatus : internalStatus;
  const mitmRouterBaseUrl =
    externalRouterBaseUrl !== undefined ? externalRouterBaseUrl : internalRouterBaseUrl;
  const selectedApiKey =
    externalSelectedApiKey !== undefined ? externalSelectedApiKey : internalSelectedApiKey;

  const updateRouterBaseUrl = useCallback(
    (val) => {
      setInternalRouterBaseUrl(val);
      onRouterBaseUrlChange?.(val);
    },
    [onRouterBaseUrlChange]
  );

  const updateSelectedApiKey = useCallback(
    (val) => {
      setInternalSelectedApiKey(val);
      onSelectedApiKeyChange?.(val);
    },
    [onSelectedApiKeyChange]
  );

  const commitStatus = useCallback(
    (nextStatus) => {
      setInternalStatus(nextStatus);
      onStatusChange?.(nextStatus);
    },
    [onStatusChange]
  );

  const effectiveApiKey = selectedApiKey || apiKeys?.[0]?.key || "";
  const { motionPaused } = useHudPrefs();

  const serverIsWindows = status?.isWin === true;
  const canRunWithoutPassword =
    serverIsWindows || status?.hasCachedPassword || status?.needsSudoPassword === false;
  const isAdmin = status?.isAdmin !== false;
  const noPrivilege =
    !isAdmin &&
    (serverIsWindows || (!status?.hasCachedPassword && status?.needsSudoPassword !== false));

  const fetchStatus = useCallback(
    async ({ force = false } = {}) => {
      try {
        const shouldFetchMitm = mode !== "shield" || externalStatus === undefined;

        const [data, settingsData] = await Promise.all([
          shouldFetchMitm
            ? fetchWithCache(MITM_STATUS_CACHE_KEY, () => fetchJson(MITM_STATUS_CACHE_KEY), {
                ttlMs: MITM_STATUS_TTL_MS,
                force,
              })
            : Promise.resolve(null),
          fetchWithCache("/api/settings", () => fetchJson("/api/settings"), {
            ttlMs: 30_000,
            force,
          }).catch(() => null),
        ]);

        if (data) {
          commitStatus(data);
          if (data.mitmRouterBaseUrl && externalRouterBaseUrl === undefined) {
            setInternalRouterBaseUrl(data.mitmRouterBaseUrl);
          }
        }
        if (settingsData && typeof settingsData === "object") {
          setTlsImpersonation(Boolean(settingsData.antigravityTlsImpersonation));
        }
      } catch {
        if (mode !== "shield" || externalStatus === undefined) {
          commitStatus({ running: false, mode: "off", certExists: false, dnsStatus: {} });
        }
      }
    },
    [commitStatus, externalRouterBaseUrl, externalStatus, mode]
  );

  useEffect(() => {
    queueMicrotask(() => {
      fetchStatus();
    });
  }, [fetchStatus]);

  const runDoctorCheck = useCallback(async () => {
    setDoctorLoading(true);
    setActionError(null);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm/doctor");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Không thể chẩn đoán cầu nối MITM");
        safePlayHudSound("alert");
        return;
      }
      setDoctorReport(data?.report || data);
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng khi chẩn đoán");
      safePlayHudSound("alert");
    } finally {
      setDoctorLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDrawerOpen && !doctorReport && !doctorLoading) {
      queueMicrotask(() => {
        runDoctorCheck();
      });
    }
  }, [isDrawerOpen, doctorReport, doctorLoading, runDoctorCheck]);

  const doAction = async (action, password, forceKillPort443 = false) => {
    if (action === "doctor-repair") {
      setRepairLoading(true);
    } else {
      setLoading(true);
    }
    setActionError(null);
    try {
      let res;
      if (action === "trust-cert") {
        res = await fetch("/api/cli-tools/antigravity-mitm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "trust-cert", sudoPassword: password }),
        });
      } else if (action === "clean-orphaned-hosts") {
        res = await fetch("/api/cli-tools/antigravity-mitm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "clean-orphaned-hosts", sudoPassword: password }),
        });
      } else if (action === "doctor-repair") {
        res = await fetch("/api/cli-tools/antigravity-mitm/doctor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sudoPassword: password, autoStart: true }),
        });
      } else if (action === "start") {
        const keyToUse =
          selectedApiKey?.trim() ||
          (apiKeys?.length > 0 ? apiKeys[0].key : null) ||
          (!cloudEnabled ? "sk_9router" : null);
        res = await fetch("/api/cli-tools/antigravity-mitm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey: keyToUse,
            sudoPassword: password,
            mitmRouterBaseUrl: mitmRouterBaseUrl.trim() || DEFAULT_MITM_ROUTER_BASE,
            forceKillPort443,
          }),
        });
      } else {
        res = await fetch("/api/cli-tools/antigravity-mitm", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sudoPassword: password }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "PORT_443_BUSY" && data.portOwner) {
          setShowPasswordModal(false);
          setPort443Conflict({ owner: data.portOwner, password });
          safePlayHudSound("alert");
          return;
        }
        const actionLabel =
          action === "start"
            ? "bật cầu nối"
            : action === "stop"
              ? "gỡ cầu nối"
              : action === "clean-orphaned-hosts"
                ? "dọn hosts mồ côi"
                : action === "doctor-repair"
                  ? "sửa tự động"
                  : "tin cậy chứng chỉ";
        setActionError(data.error || `Không thể ${actionLabel} MITM`);
        safePlayHudSound("alert");
        return;
      }

      if (action === "doctor-repair" && data?.report) {
        setDoctorReport(data.report);
      }

      setShowPasswordModal(false);
      setSudoPassword("");
      setPort443Conflict(null);
      safePlayHudSound("confirm");
      invalidateCache(MITM_STATUS_CACHE_KEY);
      await fetchStatus({ force: true });
      if (action === "doctor-repair" && !data?.report) {
        await runDoctorCheck();
      }
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setLoading(false);
      setRepairLoading(false);
      setPendingAction(null);
    }
  };

  const handleAction = (action) => {
    setActionError(null);
    if (!status) return;
    safePlayHudSound("click");
    if (canRunWithoutPassword) {
      doAction(action, "");
    } else {
      setPendingAction(action);
      setShowPasswordModal(true);
      setModalError(null);
    }
  };

  const handleKillAndStart = () => {
    const pwd = port443Conflict?.password || "";
    doAction("start", pwd, true);
  };

  const handleConfirmPassword = () => {
    if (!sudoPassword.trim()) {
      setModalError("Vui lòng nhập mật khẩu sudo");
      return;
    }
    doAction(pendingAction, sudoPassword);
  };

  const handleSwitchMode = async (nextMode) => {
    if (modeLoading || loading) return;
    const currentMode =
      status?.mode || (status?.running ? (status?.bypass ? "bypass" : "intercept") : "off");
    if (currentMode === nextMode) return;

    setModeLoading(true);
    setActionError(null);
    safePlayHudSound("click");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-mode", mode: nextMode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Không thể chuyển chế độ cầu nối MITM");
        safePlayHudSound("alert");
        return;
      }
      const nextStatus = {
        ...(status || {}),
        mode: nextMode,
        bypass: nextMode === "bypass",
        running: data.running ?? status?.running,
      };
      commitStatus(nextStatus);
      invalidateCache(MITM_STATUS_CACHE_KEY);
      safePlayHudSound("confirm");
      await fetchStatus({ force: true });
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setModeLoading(false);
    }
  };

  const handleToggleFailSafe = async () => {
    if (failSafeLoading) return;
    const nextEnabled = !(status?.autoFailSafe !== false);
    setFailSafeLoading(true);
    setActionError(null);
    safePlayHudSound("click");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-failsafe", enabled: nextEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể cập nhật chế độ Tự cứu hộ kỹ thuật");
        safePlayHudSound("alert");
        return;
      }
      commitStatus({ ...(status || {}), autoFailSafe: nextEnabled });
      invalidateCache(MITM_STATUS_CACHE_KEY);
      safePlayHudSound(nextEnabled ? "confirm" : "alert");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setFailSafeLoading(false);
    }
  };

  const handleToggleFallback429 = async () => {
    if (fallback429Loading) return;
    const nextEnabled = !Boolean(status?.fallbackOn429);
    setFallback429Loading(true);
    setActionError(null);
    safePlayHudSound("click");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-fallback-429", enabled: nextEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể cập nhật chế độ Dự phòng 429");
        safePlayHudSound("alert");
        return;
      }
      commitStatus({ ...(status || {}), fallbackOn429: nextEnabled });
      invalidateCache(MITM_STATUS_CACHE_KEY);
      safePlayHudSound(nextEnabled ? "confirm" : "toggle");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setFallback429Loading(false);
    }
  };

  const handleToggleTlsImpersonation = async () => {
    if (tlsImpersonationLoading) return;
    const nextEnabled = !tlsImpersonation;
    setTlsImpersonationLoading(true);
    setActionError(null);
    safePlayHudSound("click");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ antigravityTlsImpersonation: nextEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể cập nhật TLS Fingerprint CloudCode");
        safePlayHudSound("alert");
        return;
      }
      setTlsImpersonation(nextEnabled);
      invalidateCache("/api/settings");
      safePlayHudSound(nextEnabled ? "confirm" : "alert");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setTlsImpersonationLoading(false);
    }
  };

  const handleClearEvents = async () => {
    if (clearEventsLoading) return;
    setClearEventsLoading(true);
    setActionError(null);
    safePlayHudSound("click");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear-events" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể xóa nhật ký cầu nối");
        safePlayHudSound("alert");
        return;
      }
      commitStatus({ ...(status || {}), recentBridgeEvents: [] });
      invalidateCache(MITM_STATUS_CACHE_KEY);
      safePlayHudSound("confirm");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      safePlayHudSound("alert");
    } finally {
      setClearEventsLoading(false);
    }
  };

  const isRunning = Boolean(status?.running);
  const currentMode = status?.mode || (isRunning ? (status?.bypass ? "bypass" : "intercept") : "off");
  const isBypass = isRunning && currentMode === "bypass";
  const isIntercept = isRunning && currentMode === "intercept";
  const certExists = Boolean(status?.certExists);
  const certTrusted = Boolean(status?.certTrusted);
  const autoFailSafe = status?.autoFailSafe !== false;
  const fallbackOn429 = Boolean(status?.fallbackOn429);
  const guardianAlive = Boolean(status?.guardianAlive);
  const routerHealthy = status?.routerHealthy !== false;
  const orphanedHosts = Boolean(status?.orphanedHosts);
  const recentBridgeEvents = Array.isArray(status?.recentBridgeEvents)
    ? status.recentBridgeEvents
    : [];
  const doctorChecks = Array.isArray(doctorReport?.checks)
    ? doctorReport.checks
    : Array.isArray(doctorReport?.items)
      ? doctorReport.items
      : [];

  const renderDrawerContents = () => (
    <section
      className="relative rounded-2xl border border-sky-400/22 bg-gradient-to-b from-[rgba(15,25,54,0.82)] via-[rgba(10,18,42,0.88)] to-[rgba(6,12,30,0.94)] backdrop-blur-xl overflow-hidden min-w-0 flex flex-col shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7),inset_0_1px_0_0_rgba(186,230,253,0.20)] transform-gpu isolate"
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
      {/* Drawer Section 1: Router URL & API Key */}
      <div className="p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-sky-200/85 shrink-0">
              settings_ethernet
            </span>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
              Kết nối cục bộ &amp; lá chắn cứu hộ
            </h2>
          </div>
          {isRunning && (
            <span className="text-[11px] text-slate-400 shrink-0">Khóa khi đang chạy</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="relative overflow-hidden rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,54,0.65)] via-[rgba(11,18,38,0.72)] to-[rgba(8,14,32,0.80)] px-3 py-2 flex flex-col gap-1 focus-within:border-sky-300/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors min-w-0">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[13px] text-sky-200/80">lan</span>
              <span>URL Router</span>
            </span>
            <input
              type="text"
              value={mitmRouterBaseUrl}
              onChange={(e) => updateRouterBaseUrl(e.target.value)}
              placeholder={DEFAULT_MITM_ROUTER_BASE}
              disabled={isRunning}
              className="w-full min-w-0 bg-transparent text-xs font-mono text-sky-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
            />
          </label>

          <label className="relative overflow-hidden rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,54,0.65)] via-[rgba(11,18,38,0.72)] to-[rgba(8,14,32,0.80)] px-3 py-2 flex flex-col gap-1 focus-within:border-sky-300/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors min-w-0">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[13px] text-indigo-200/80">vpn_key</span>
              <span>API Key</span>
            </span>
            <input
              type="text"
              list="mitm-api-keys"
              value={effectiveApiKey}
              onChange={(e) => updateSelectedApiKey(e.target.value)}
              disabled={isRunning}
              placeholder={cloudEnabled ? "Nhập hoặc chọn API key" : "sk_9router (mặc định)"}
              className="w-full min-w-0 bg-transparent text-xs font-mono text-sky-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
            />
            {apiKeys?.length > 0 && (
              <datalist id="mitm-api-keys">
                {apiKeys.map((key) => (
                  <option key={key.id} value={key.key}>
                    {key.name || key.key}
                  </option>
                ))}
              </datalist>
            )}
          </label>
        </div>
      </div>

      {/* Drawer Section 2: 3 Fail-Safe / TLS Switches (Unified Soft Switch) */}
      <div className="border-t border-white/[0.06] divide-y divide-white/[0.06]">
        <div className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.015] transition-colors">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-emerald-200/85">
              <span className="material-symbols-outlined text-[15px]">health_and_safety</span>
            </span>
            <div className="min-w-0">
              <div className="text-xs font-medium text-text-main leading-snug">
                Tự cứu hộ kỹ thuật (<span className="font-mono tabular-nums">401 / 404 / 5xx</span> / Sập{" "}
                <span className="font-mono tabular-nums">:20128</span>)
              </div>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                Tự chuyển sang đi thẳng Google khi 9Router sập hoặc lỗi kỹ thuật, giữ IDE không bị treo.
              </p>
            </div>
          </div>
          <SoftToggleSwitch
            checked={autoFailSafe}
            onChange={handleToggleFailSafe}
            disabled={failSafeLoading}
            label="Tự cứu hộ kỹ thuật"
          />
        </div>

        <div className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.015] transition-colors">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-amber-200/80">
              <span className="material-symbols-outlined text-[15px]">shield_moon</span>
            </span>
            <div className="min-w-0">
              <div className="text-xs font-medium text-text-main leading-snug">
                Dự phòng tài khoản gốc AGY khi cạn Quota (<span className="font-mono tabular-nums">429</span>)
              </div>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                Mặc định tắt để bảo vệ quota gốc AGY. Chỉ bật nếu chấp nhận rút quota gốc khi pool 9Router hết 429.
              </p>
            </div>
          </div>
          <SoftToggleSwitch
            checked={fallbackOn429}
            onChange={handleToggleFallback429}
            disabled={fallback429Loading}
            label="Dự phòng tài khoản gốc khi cạn quota 429"
          />
        </div>

        <div className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.015] transition-colors">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-sky-200/85">
              <span className="material-symbols-outlined text-[15px]">fingerprint</span>
            </span>
            <div className="min-w-0">
              <div className="text-xs font-medium text-text-main leading-snug">
                TLS Fingerprint CloudCode (<span className="font-mono">wreq-js</span>)
              </div>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                Giả lập chữ ký TLS Chromium cho CloudCode Antigravity (tùy chọn qua wreq-js).
              </p>
            </div>
          </div>
          <SoftToggleSwitch
            checked={tlsImpersonation}
            onChange={handleToggleTlsImpersonation}
            disabled={tlsImpersonationLoading}
            label="TLS Fingerprint CloudCode"
          />
        </div>
      </div>

      {/* Drawer Section 3: 6-Check AGY Doctor Diagnostic Bay */}
      <div className="border-t border-white/[0.06] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-sky-200/85 shrink-0">
              clinical_notes
            </span>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Kiểm tra sức khỏe cầu nối AGY (<span className="font-mono tabular-nums">6</span> hạng mục)
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                safePlayHudSound("click");
                runDoctorCheck();
              }}
              disabled={doctorLoading || repairLoading}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
            >
              <span className={`material-symbols-outlined text-[13px] ${doctorLoading ? "animate-spin" : ""}`}>
                refresh
              </span>
              <span>Quét lại</span>
            </button>

            <button
              type="button"
              onClick={() => handleAction("doctor-repair")}
              disabled={doctorLoading || repairLoading}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-emerald-300/25 bg-emerald-400/[0.08] px-2.5 text-xs font-medium text-emerald-200/90 hover:bg-emerald-400/15 disabled:opacity-40 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">build</span>
              <span>{repairLoading ? "Đang sửa..." : "Sửa tự động 1-chạm"}</span>
            </button>
          </div>
        </div>

        {doctorLoading && doctorChecks.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-400">
            Đang quét Root CA, Trust Store, tệp Hosts và kết nối Google CloudCode...
          </div>
        ) : doctorChecks.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {doctorChecks.map((chk) => {
              const st = chk.status || "warn";
              const pillClass =
                st === "ok"
                  ? "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-200/85"
                  : st === "error"
                    ? "border-rose-300/25 bg-rose-400/[0.08] text-rose-200/90"
                    : "border-amber-300/25 bg-amber-400/[0.07] text-amber-200/85";
              const dotClass =
                st === "ok" ? "bg-emerald-300/85" : st === "error" ? "bg-rose-300" : "bg-amber-300/85";
              const pillLabel = st === "ok" ? "Đạt" : st === "error" ? "Lỗi" : "Cảnh báo";

              return (
                <div
                  key={chk.id || chk.label}
                  className="relative overflow-hidden rounded-xl border border-white/[0.10] bg-gradient-to-b from-[rgba(16,26,54,0.65)] via-[rgba(11,18,38,0.72)] to-[rgba(8,14,32,0.80)] p-2.5 flex flex-col gap-1 min-w-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
                    aria-hidden="true"
                  />
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-text-main truncate">
                      <span className={`size-1.5 rounded-full shrink-0 ${dotClass}`} />
                      <span className="truncate">
                        {DOCTOR_CHECK_LABELS[chk.id] || chk.label || chk.id}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${pillClass}`}
                    >
                      {pillLabel}
                    </span>
                  </div>
                  {chk.detail && (
                    <p className="text-[10.5px] text-slate-400 break-words leading-snug pl-3">
                      {chk.detail}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-3 text-center text-xs text-slate-400">
            Chưa có dữ liệu kiểm tra. Nhấn &ldquo;Quét lại&rdquo; để chạy chẩn đoán 6 hạng mục.
          </div>
        )}
      </div>

      {/* Drawer Section 4: Compact Bridge Event Log */}
      <div className="border-t border-white/[0.08] flex flex-col">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-gradient-to-r from-[rgba(18,28,60,0.50)] via-[rgba(12,20,44,0.40)] to-[rgba(18,28,60,0.50)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[15px] text-slate-400 shrink-0">
              history
            </span>
            <span className="text-xs font-semibold text-text-main truncate">
              Nhật ký cứu hộ &amp; cầu nối
            </span>
            <span className="rounded-full border border-white/[0.12] bg-[rgba(14,22,48,0.80)] px-2 py-0.5 font-mono text-[10.5px] text-sky-200/90 tabular-nums">
              {recentBridgeEvents.length}
            </span>
          </div>

          {recentBridgeEvents.length > 0 && (
            <button
              type="button"
              onClick={handleClearEvents}
              disabled={clearEventsLoading}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-slate-400 hover:text-rose-200 hover:border-rose-300/25 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">delete_sweep</span>
              <span>Xóa log</span>
            </button>
          )}
        </div>

        <div className="border-t border-white/[0.08] bg-gradient-to-b from-[rgba(14,22,46,0.75)] via-[rgba(10,16,36,0.82)] to-[rgba(7,12,28,0.90)] px-4 py-2 max-h-48 overflow-y-auto divide-y divide-white/[0.06] custom-scrollbar overscroll-contain touch-pan-y [webkit-overflow-scrolling:touch]">
          {recentBridgeEvents.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-3 text-center">
              Chưa có sự kiện cứu hộ hoặc đồng bộ nào.
            </p>
          ) : (
            recentBridgeEvents.map((ev, idx) => {
              const meta = EVENT_TYPE_META[ev.type] || {
                label: ev.type || "Sự kiện",
                badgeClass: "border-white/[0.08] bg-white/[0.04] text-slate-400",
              };
              return (
                <div
                  key={ev.id || `${ev.ts}-${idx}`}
                  className="py-1.5 first:pt-1 last:pb-1 flex flex-col gap-0.5 min-w-0 text-[11px]"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-mono text-slate-500 tabular-nums shrink-0">
                      {formatEventTime(ev.ts)}
                    </span>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    {ev.model && (
                      <code className="font-mono text-sky-200/85 truncate max-w-[220px]">
                        {ev.model}
                        {ev.mappedModel ? ` → ${ev.mappedModel}` : ""}
                      </code>
                    )}
                  </div>
                  {ev.reason && (
                    <p className="text-slate-400 break-words leading-snug">{ev.reason}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );

  const renderRibbon = () => (
    <div className="flex flex-col gap-3 w-full min-w-0">
      {/* Top Calm Control Bar: 1 Single Sleek Row */}
      <section
        className="relative w-full min-w-0 rounded-2xl border border-sky-400/20 bg-gradient-to-b from-[rgba(15,25,54,0.78)] via-[rgba(10,18,42,0.84)] to-[rgba(6,12,30,0.92)] backdrop-blur-xl px-4 py-3 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_0_rgba(186,230,253,0.18)] overflow-hidden transform-gpu isolate"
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
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          {/* Left: Title + Single Quiet Live Status Pill + Quiet Inline Summary Text */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-sky-300/20 bg-sky-400/[0.08] text-sky-200/90">
                <span className="material-symbols-outlined text-[17px]">radar</span>
              </div>
              <h1 className="text-base font-semibold tracking-tight text-text-main leading-none">
                Proxy MITM
              </h1>
            </div>

            {/* Single Quiet Live Status Pill */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
                orphanedHosts
                  ? "border-rose-300/25 bg-rose-400/[0.07] text-rose-200/90"
                  : isBypass
                    ? "border-sky-300/25 bg-sky-400/[0.08] text-sky-200/90"
                    : isIntercept
                      ? "border-emerald-300/25 bg-emerald-400/[0.08] text-emerald-200/90"
                      : "border-white/[0.08] bg-white/[0.03] text-slate-400"
              }`}
            >
              <span
                className={`size-1.5 rounded-full shrink-0 ${
                  orphanedHosts
                    ? "bg-rose-300"
                    : isBypass
                      ? `bg-sky-300 ${motionPaused ? "" : "animate-pulse"}`
                      : isIntercept
                        ? `bg-emerald-300 ${motionPaused ? "" : "animate-pulse"}`
                        : "bg-slate-500"
                }`}
              />
              {orphanedHosts ? (
                <span>Hosts mồ côi</span>
              ) : isBypass ? (
                <span>
                  <span className="font-mono tabular-nums">:443</span> Đi thẳng{" "}
                  <span className="font-mono tabular-nums">0ms</span>
                </span>
              ) : isIntercept ? (
                <span>
                  <span className="font-mono tabular-nums">:443</span> Đang định tuyến
                </span>
              ) : (
                <span>
                  <span className="font-mono tabular-nums">:443</span> Đang chờ
                </span>
              )}
            </span>

            {/* Quiet Inline Summary Text (clean muted prose with tiny dots, zero boxed pills) */}
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-400/80">
              <span>H2/gRPC</span>
              <span className="text-slate-600">·</span>
              <span className={certTrusted ? "text-slate-300/90" : "text-amber-200/85"}>
                {certTrusted ? "CA Tin cậy" : "Chưa tin cậy CA"}
              </span>
              <span className="text-slate-600">·</span>
              <span>Guardian 3s</span>
              {isRunning && !routerHealthy && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-amber-200/90">Fail-Safe :20128</span>
                </>
              )}
            </span>
          </div>

          {/* Right Controls Cluster */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              aria-label="Làm mới trạng thái MITM"
              title="Làm mới trạng thái MITM"
              onClick={() => {
                safePlayHudSound("click");
                fetchStatus({ force: true });
              }}
              disabled={loading}
              className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <span className={`material-symbols-outlined text-[15px] ${loading ? "animate-spin" : ""}`}>
                refresh
              </span>
            </button>

            {certExists && !certTrusted && (
              <button
                type="button"
                onClick={() => handleAction("trust-cert")}
                disabled={loading}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-300/25 bg-amber-400/[0.07] px-3 text-xs font-medium text-amber-200/90 hover:bg-amber-400/15 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">verified_user</span>
                <span>Tin cậy CA</span>
              </button>
            )}

            {isRunning ? (
              <div
                role="radiogroup"
                aria-label="Chế độ cầu nối MITM"
                className="inline-flex items-center rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] p-0.5 gap-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isIntercept}
                  disabled={modeLoading || loading}
                  onClick={() => handleSwitchMode("intercept")}
                  className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    isIntercept
                      ? "border border-emerald-300/25 bg-emerald-400/[0.12] text-emerald-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span className="size-1.5 rounded-full bg-emerald-300/85 shrink-0" />
                  <span>Đang định tuyến</span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={isBypass}
                  disabled={modeLoading || loading}
                  onClick={() => handleSwitchMode("bypass")}
                  className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    isBypass
                      ? "border border-sky-300/25 bg-sky-400/[0.12] text-sky-100"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span className="size-1.5 rounded-full bg-sky-300/85 shrink-0" />
                  <span>Đi thẳng 0ms</span>
                </button>
              </div>
            ) : (
              <MagneticButton strength={loading || !status || noPrivilege ? 0 : 3}>
                <button
                  type="button"
                  onClick={() => handleAction("start")}
                  disabled={loading || !status || noPrivilege}
                  title={serverIsWindows && !isAdmin ? "Cần quyền Quản trị viên" : undefined}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/[0.14] px-3.5 text-xs font-semibold text-sky-100 hover:bg-sky-400/22 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">play_arrow</span>
                  <span>Bật Cầu nối MITM</span>
                </button>
              </MagneticButton>
            )}

            {/* Quiet Ghost Button: Cấu hình & Chẩn đoán */}
            <button
              type="button"
              onClick={toggleDrawer}
              aria-expanded={isDrawerOpen}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
                isDrawerOpen
                  ? "border-sky-300/30 bg-sky-400/[0.10] text-sky-100"
                  : "border-white/[0.07] bg-white/[0.025] text-slate-300 hover:text-text-main hover:bg-white/[0.06]"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">tune</span>
              <span>Cấu hình &amp; Chẩn đoán</span>
              <span
                className={`material-symbols-outlined text-[14px] transition-transform duration-200 ${
                  isDrawerOpen ? "rotate-180" : ""
                }`}
              >
                expand_more
              </span>
            </button>

            {/* Quiet Subtle Ghost 'Gỡ hẳn' (DELETE) */}
            {isRunning && (
              <button
                type="button"
                onClick={() => handleAction("stop")}
                disabled={loading}
                title="Gỡ hẳn cổng :443 và khôi phục tệp hosts"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-transparent bg-transparent px-2.5 text-xs font-medium text-slate-400/85 hover:text-rose-200/90 hover:bg-rose-400/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">power_settings_new</span>
                <span>Gỡ hẳn</span>
              </button>
            )}
          </div>
        </div>

        {/* Action Error Banner */}
        {actionError && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-rose-400/[0.07] text-rose-200/90 border border-rose-300/25">
            <span className="material-symbols-outlined text-[15px] shrink-0">error</span>
            <span className="break-words min-w-0">{actionError}</span>
          </div>
        )}

        {/* Windows Admin Warning */}
        {serverIsWindows && !isAdmin && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-amber-400/[0.07] text-amber-200/85 border border-amber-300/25">
            <span className="material-symbols-outlined text-[15px] shrink-0">shield_lock</span>
            <span>
              Cần chạy 9Router bằng quyền Quản trị viên (Run as Administrator) để bật cổng{" "}
              <span className="font-mono tabular-nums">:443</span>.
            </span>
          </div>
        )}
      </section>

      {/* Orphaned Hosts Rescue Strip (strictly only when status.orphanedHosts === true) */}
      {orphanedHosts && (
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-300/25 bg-rose-400/[0.07] px-4 py-3 min-w-0"
          role="alert"
          data-i18n-skip="true"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-[17px] text-rose-200/90 shrink-0 mt-0.5">
              warning
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rose-200 leading-snug">
                Phát hiện bản ghi Hosts mồ côi (cổng :443 đã tắt nhưng tệp hosts vẫn trỏ 127.0.0.1)
              </p>
              <p className="text-[11px] text-rose-200/75 mt-0.5 leading-snug">
                Đăng nhập hoặc chat trên Antigravity 2.0 có thể gián đoạn do tên miền vẫn trỏ về máy cục bộ.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleAction("clean-orphaned-hosts")}
            disabled={loading}
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-300/30 bg-rose-400/15 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-400/25 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px]">cleaning_services</span>
            <span>Dọn hosts mồ côi ngay</span>
          </button>
        </div>
      )}

      {/* Collapsible Drawer (Cấu hình & Chẩn đoán) */}
      {isDrawerOpen && renderDrawerContents()}
    </div>
  );

  return (
    <>
      {mode === "ribbon" && renderRibbon()}
      {mode === "shield" && renderDrawerContents()}
      {mode === "full" && (
        <div className="flex flex-col gap-3 w-full min-w-0">
          {renderRibbon()}
          {!isDrawerOpen && renderDrawerContents()}
        </div>
      )}

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md">
          <div className="mx-4 flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-sky-300/30 bg-gradient-to-b from-[rgba(18,28,62,0.96)] via-[rgba(12,20,46,0.98)] to-[rgba(8,14,34,0.99)] p-5 sm:p-6 shadow-[0_16px_48px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(186,230,253,0.22)]">
            <h3 className="font-semibold text-text-main">Yêu cầu mật khẩu sudo</h3>
            <div className="flex items-start gap-3 p-3 bg-amber-400/[0.07] border border-amber-300/20 rounded-xl">
              <span className="material-symbols-outlined text-amber-200/85 text-[20px]">warning</span>
              <p className="text-xs text-slate-300">
                Cần quyền sudo để thao tác chứng chỉ SSL, tệp hosts và cổng{" "}
                <span className="font-mono tabular-nums">:443</span>
              </p>
            </div>
            <Input
              type="password"
              placeholder="Nhập mật khẩu sudo"
              value={sudoPassword}
              onChange={(e) => setSudoPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !loading && !repairLoading) handleConfirmPassword();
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
                disabled={loading || repairLoading}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmPassword}
                loading={loading || repairLoading}
              >
                Xác nhận
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Port 443 Conflict Modal */}
      {port443Conflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md">
          <div className="mx-4 flex w-full max-w-md flex-col gap-4 rounded-2xl border border-sky-300/30 bg-gradient-to-b from-[rgba(18,28,62,0.96)] via-[rgba(12,20,46,0.98)] to-[rgba(8,14,34,0.99)] p-5 sm:p-6 shadow-[0_16px_48px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(186,230,253,0.22)]">
            <h3 className="font-semibold text-text-main">
              Cổng <span className="font-mono tabular-nums">443</span> đang bị chiếm dụng
            </h3>
            <div className="flex items-start gap-3 p-3 bg-amber-400/[0.07] border border-amber-300/20 rounded-xl">
              <span className="material-symbols-outlined text-amber-200/85 text-[20px]">warning</span>
              <div className="flex flex-col gap-1 text-xs text-slate-300">
                <p>
                  Cổng <span className="font-mono tabular-nums">443</span> hiện đang được sử dụng bởi tiến trình khác:
                </p>
                <p className="font-mono text-text-main tabular-nums" data-i18n-skip="true">
                  {port443Conflict.owner.name} (PID {port443Conflict.owner.pid})
                </p>
                <p>Bạn có muốn tắt tiến trình này để bật Cầu nối MITM không?</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPort443Conflict(null);
                  setLoading(false);
                }}
                disabled={loading}
              >
                Hủy
              </Button>
              <Button variant="primary" size="sm" onClick={handleKillAndStart} loading={loading}>
                Tắt &amp; Khởi động
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}