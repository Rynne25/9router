"use client";

import { useState, useEffect, useCallback } from "react";
import { Button, Input } from "@/shared/components";
import { MagneticButton } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import { getCachedData, fetchWithCache, fetchJson, invalidateCache } from "@/shared/utils/swrCache";

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";
const MITM_STATUS_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const MITM_STATUS_TTL_MS = 5000;

/**
 * Shared MITM infrastructure card — manages SSL cert + server start/stop + Fail-Safe toggle.
 * DNS per-tool is handled separately in MitmToolCard.
 */
export default function MitmServerCard({ apiKeys, cloudEnabled, onStatusChange }) {
  const cachedStatus = getCachedData(MITM_STATUS_CACHE_KEY);
  const [status, setStatus] = useState(() => cachedStatus || null);
  const [loading, setLoading] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sudoPassword, setSudoPassword] = useState("");
  const [selectedApiKey, setSelectedApiKey] = useState(() => apiKeys?.[0]?.key || "");
  const [pendingAction, setPendingAction] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [mitmRouterBaseUrl, setMitmRouterBaseUrl] = useState(
    () => cachedStatus?.mitmRouterBaseUrl || DEFAULT_MITM_ROUTER_BASE
  );
  const [port443Conflict, setPort443Conflict] = useState(null);
  const [failSafeLoading, setFailSafeLoading] = useState(false);
  const [tlsImpersonation, setTlsImpersonation] = useState(() =>
    Boolean(getCachedData("/api/settings")?.antigravityTlsImpersonation)
  );
  const [tlsImpersonationLoading, setTlsImpersonationLoading] = useState(false);
  const effectiveApiKey = selectedApiKey || apiKeys?.[0]?.key || "";
  const { motionPaused } = useHudPrefs();

  const serverIsWindows = status?.isWin === true;
  const canRunWithoutPassword = serverIsWindows || status?.hasCachedPassword || status?.needsSudoPassword === false;
  const isAdmin = status?.isAdmin !== false;
  // No privilege: not admin/root AND (Win OR no cached sudo password)
  const noPrivilege = !isAdmin && (serverIsWindows || (!status?.hasCachedPassword && status?.needsSudoPassword !== false));

  const fetchStatus = useCallback(async ({ force = false } = {}) => {
    try {
      const [data, settingsData] = await Promise.all([
        fetchWithCache(
          MITM_STATUS_CACHE_KEY,
          () => fetchJson(MITM_STATUS_CACHE_KEY),
          { ttlMs: MITM_STATUS_TTL_MS, force }
        ),
        fetchWithCache("/api/settings", () => fetchJson("/api/settings"), {
          ttlMs: 30_000,
          force,
        }).catch(() => null),
      ]);
      if (data) {
        setStatus(data);
        if (data.mitmRouterBaseUrl) {
          setMitmRouterBaseUrl(data.mitmRouterBaseUrl);
        }
        onStatusChange?.(data);
      }
      if (settingsData && typeof settingsData === "object") {
        setTlsImpersonation(Boolean(settingsData.antigravityTlsImpersonation));
      }
    } catch {
      setStatus({ running: false, certExists: false, dnsStatus: {} });
    }
  }, [onStatusChange]);

  useEffect(() => {
    queueMicrotask(() => {
      fetchStatus();
    });
  }, [fetchStatus]);

  const doAction = async (action, password, forceKillPort443 = false) => {
    setLoading(true);
    setActionError(null);
    try {
      let res;
      if (action === "trust-cert") {
        res = await fetch("/api/cli-tools/antigravity-mitm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "trust-cert", sudoPassword: password }),
        });
      } else if (action === "start") {
        const keyToUse = selectedApiKey?.trim()
          || (apiKeys?.length > 0 ? apiKeys[0].key : null)
          || (!cloudEnabled ? "sk_9router" : null);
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
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.code === "PORT_443_BUSY" && data.portOwner) {
          setShowPasswordModal(false);
          setPort443Conflict({ owner: data.portOwner, password });
          playHudSound("alert");
          return;
        }
        const actionLabel =
          action === "start" ? "khởi động" : action === "stop" ? "dừng" : "tin cậy chứng chỉ";
        setActionError(data.error || `Không thể ${actionLabel} máy chủ MITM`);
        playHudSound("alert");
        return;
      }
      setShowPasswordModal(false);
      setSudoPassword("");
      setPort443Conflict(null);
      playHudSound("confirm");
      invalidateCache(MITM_STATUS_CACHE_KEY);
      await fetchStatus({ force: true });
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      playHudSound("alert");
    } finally {
      setLoading(false);
      setPendingAction(null);
    }
  };

  const handleAction = (action) => {
    setActionError(null);
    // Wait for status to load before deciding whether to show sudo modal
    if (!status) return;
    playHudSound("click");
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

  const handleToggleFailSafe = async () => {
    if (failSafeLoading) return;
    const nextEnabled = !(status?.autoFailSafe !== false);
    setFailSafeLoading(true);
    setActionError(null);
    playHudSound("click");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-failsafe", enabled: nextEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể cập nhật chế độ Tự ngắt an toàn");
        playHudSound("alert");
        return;
      }
      const nextStatus = { ...(status || {}), autoFailSafe: nextEnabled };
      setStatus(nextStatus);
      onStatusChange?.(nextStatus);
      invalidateCache(MITM_STATUS_CACHE_KEY);
      playHudSound(nextEnabled ? "confirm" : "alert");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      playHudSound("alert");
    } finally {
      setFailSafeLoading(false);
    }
  };

  const handleToggleTlsImpersonation = async () => {
    if (tlsImpersonationLoading) return;
    const nextEnabled = !tlsImpersonation;
    setTlsImpersonationLoading(true);
    setActionError(null);
    playHudSound("click");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ antigravityTlsImpersonation: nextEnabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Không thể cập nhật TLS Fingerprint CloudCode");
        playHudSound("alert");
        return;
      }
      setTlsImpersonation(nextEnabled);
      invalidateCache("/api/settings");
      playHudSound(nextEnabled ? "confirm" : "alert");
    } catch (e) {
      setActionError(e.message || "Lỗi kết nối mạng");
      playHudSound("alert");
    } finally {
      setTlsImpersonationLoading(false);
    }
  };

  const isRunning = Boolean(status?.running);
  const certExists = Boolean(status?.certExists);
  const certTrusted = Boolean(status?.certTrusted);
  const autoFailSafe = status?.autoFailSafe !== false;
  const activeDnsToolsCount = Object.values(status?.dnsStatus || {}).filter(Boolean).length;

  return (
    <>
      <section
        className={`relative w-full glass-panel-elevated rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 border ${
          isRunning ? "border-emerald-400/25" : "border-indigo-400/20"
        }`}
      >
        <div className="flex flex-col gap-3">
          {/* Top Header Row — Server Controls & Crystalline Pipeline Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] pb-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div
                className={`size-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                  isRunning
                    ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                    : "bg-indigo-500/15 border-indigo-400/30 text-indigo-300"
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">security</span>
              </div>
              <h2 className="text-sm sm:text-base font-bold text-text-main tracking-tight">
                Máy chủ Proxy MITM
              </h2>

              <div className="flex flex-wrap items-center gap-1.5" data-i18n-skip="true">
                {isRunning ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
                    <span
                      className={`size-1.5 rounded-full bg-emerald-400 ${
                        motionPaused ? "" : "animate-pulse"
                      }`}
                    />
                    <span>:443 ĐANG CHẠY</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-text-muted tabular-nums">
                    <span className="size-1.5 rounded-full bg-slate-400" />
                    <span>:443 ĐANG CHỜ</span>
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    certTrusted
                      ? "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                      : "border-amber-400/30 bg-amber-500/12 text-amber-300"
                  }`}
                >
                  <span className="material-symbols-outlined text-[12px]">
                    {certTrusted ? "verified_user" : "workspace_premium"}
                  </span>
                  <span>{certTrusted ? "CA Tin cậy" : "Chưa tin cậy CA"}</span>
                </span>
              </div>

              {/* Compact Pipeline Pill */}
              <div
                className="hidden lg:flex items-center gap-1.5 rounded-full glass-well px-2.5 py-0.5 font-mono text-[11px]"
                data-i18n-skip="true"
              >
                <span className={certTrusted ? "text-emerald-300 font-semibold" : "text-text-muted"}>
                  1.CA
                </span>
                <span className="text-sky-400/60">→</span>
                <span className={isRunning ? "text-emerald-300 font-semibold" : "text-text-muted"}>
                  2.TLS:443
                </span>
                <span className="text-sky-400/60">→</span>
                <span className={activeDnsToolsCount > 0 ? "text-sky-300 font-bold tabular-nums" : "text-text-muted tabular-nums"}>
                  3.DNS({activeDnsToolsCount})
                </span>
              </div>
            </div>

            {/* Primary Server Actions */}
            <div className="flex items-center gap-1.5 shrink-0" data-i18n-skip="true">
              <button
                type="button"
                aria-label="Làm mới trạng thái MITM"
                title="Làm mới trạng thái MITM"
                data-cursor-target="true"
                onClick={() => {
                  playHudSound("click");
                  fetchStatus({ force: true });
                }}
                disabled={loading}
                className="flex size-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-text-muted transition-all hover:border-sky-400/45 hover:text-sky-300 disabled:opacity-50 cursor-pointer"
              >
                <span className={`material-symbols-outlined text-[16px] ${loading ? "animate-spin" : ""}`}>
                  refresh
                </span>
              </button>

              {certExists && !certTrusted && (
                <MagneticButton strength={loading ? 0 : 4}>
                  <button
                    type="button"
                    data-cursor-target="true"
                    onClick={() => handleAction("trust-cert")}
                    disabled={loading}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 transition-all hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">verified_user</span>
                    <span>Tin cậy CA</span>
                  </button>
                </MagneticButton>
              )}

              {isRunning ? (
                <MagneticButton strength={loading ? 0 : 4}>
                  <button
                    type="button"
                    data-cursor-target="true"
                    onClick={() => handleAction("stop")}
                    disabled={loading}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 text-xs font-bold text-rose-200 transition-all hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">stop_circle</span>
                    <span>Dừng Server</span>
                  </button>
                </MagneticButton>
              ) : (
                <MagneticButton strength={loading || !status || noPrivilege ? 0 : 4}>
                  <button
                    type="button"
                    data-cursor-target="true"
                    onClick={() => handleAction("start")}
                    disabled={loading || !status || noPrivilege}
                    title={serverIsWindows && !isAdmin ? "Cần quyền Administrator" : undefined}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-gradient-to-r from-sky-500 to-indigo-500 text-white px-3.5 text-xs font-bold shadow-[0_0_18px_-4px_rgba(56,189,248,0.55)] transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">play_circle</span>
                    <span>Khởi động Server</span>
                  </button>
                </MagneticButton>
              )}
            </div>
          </div>

          {/* Crisp Inline DNS/Router Config Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="glass-well flex items-center gap-2 rounded-xl px-3 py-2 transition-colors focus-within:border-sky-400/50">
              <span className="material-symbols-outlined text-[15px] text-sky-400 shrink-0">lan</span>
              <span className="text-[11px] font-semibold text-text-muted shrink-0">
                URL Router
              </span>
              <input
                type="text"
                value={mitmRouterBaseUrl}
                onChange={(e) => setMitmRouterBaseUrl(e.target.value)}
                placeholder={DEFAULT_MITM_ROUTER_BASE}
                disabled={isRunning}
                className="flex-1 min-w-0 h-7 px-2.5 bg-black/35 rounded-lg border border-white/10 text-xs font-mono text-text-main focus:outline-none focus:border-sky-400/70 disabled:opacity-60"
              />
            </div>

            <div className="glass-well flex items-center gap-2 rounded-xl px-3 py-2 transition-colors focus-within:border-sky-400/50">
              <span className="material-symbols-outlined text-[15px] text-indigo-400 shrink-0">vpn_key</span>
              <span className="text-[11px] font-semibold text-text-muted shrink-0">
                API Key
              </span>
              <input
                type="text"
                list="mitm-api-keys"
                value={effectiveApiKey}
                onChange={(e) => setSelectedApiKey(e.target.value)}
                disabled={isRunning}
                placeholder={cloudEnabled ? "Nhập hoặc chọn API key" : "sk_9router (mặc định)"}
                className="flex-1 min-w-0 h-7 px-2.5 bg-black/35 rounded-lg border border-white/10 text-xs font-mono text-text-main focus:outline-none focus:border-sky-400/70 disabled:opacity-60"
              />
              {apiKeys?.length > 0 && (
                <datalist id="mitm-api-keys">
                  {apiKeys.map((key) => (
                    <option key={key.id} value={key.key}>{key.name || key.key}</option>
                  ))}
                </datalist>
              )}
            </div>
          </div>

          {/* Fail-Safe Auto-Teardown Control */}
          <div
            className="glass-well flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
            data-i18n-skip="true"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div
                className={`size-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  autoFailSafe
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-white/[0.05] text-text-muted"
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">health_and_safety</span>
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-text-main">
                    Tự ngắt an toàn (Fail-Safe)
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold border ${
                      autoFailSafe
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                        : "border-white/15 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {autoFailSafe ? "ĐANG BẬT" : "ĐANG TẮT"}
                  </span>
                </div>
                <p className="text-[11px] text-text-muted leading-snug mt-0.5">
                  Tự động chuyển tiếp thẳng (Passthrough), dọn file hosts và tắt MITM :443 khi 9Router dừng hoặc không phản hồi
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoFailSafe}
              aria-label="Tự ngắt an toàn (Fail-Safe)"
              disabled={failSafeLoading}
              onClick={handleToggleFailSafe}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all cursor-pointer disabled:opacity-50 ${
                autoFailSafe
                  ? "border-emerald-400/60 bg-emerald-500/80 shadow-[0_0_12px_rgba(52,211,153,0.35)]"
                  : "border-white/20 bg-white/10"
              }`}
            >
              <span
                className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform ${
                  autoFailSafe ? "translate-x-5.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {/* Opt-in TLS Fingerprint CloudCode (wreq-js) */}
          <div
            className="glass-well flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
            data-i18n-skip="true"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div
                className={`size-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  tlsImpersonation
                    ? "border-sky-400/35 bg-sky-500/15 text-sky-300"
                    : "border-white/10 bg-white/[0.05] text-text-muted"
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">fingerprint</span>
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-text-main">
                    TLS Fingerprint CloudCode (wreq-js)
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold border ${
                      tlsImpersonation
                        ? "border-sky-400/35 bg-sky-500/15 text-sky-300"
                        : "border-white/15 bg-white/[0.05] text-text-muted"
                    }`}
                  >
                    {tlsImpersonation ? "ĐANG BẬT" : "TÙY CHỌN"}
                  </span>
                </div>
                <p className="text-[11px] text-text-muted leading-snug mt-0.5">
                  Giả lập chữ ký TLS trình duyệt / Chromium cho CloudCode Antigravity (Opt-in qua wreq-js)
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={tlsImpersonation}
              aria-label="TLS Fingerprint CloudCode (wreq-js)"
              disabled={tlsImpersonationLoading}
              onClick={handleToggleTlsImpersonation}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all cursor-pointer disabled:opacity-50 ${
                tlsImpersonation
                  ? "border-sky-400/60 bg-sky-500/80 shadow-[0_0_12px_rgba(56,189,248,0.35)]"
                  : "border-white/20 bg-white/10"
              }`}
            >
              <span
                className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform ${
                  tlsImpersonation ? "translate-x-5.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {/* Action error */}
          {actionError && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-rose-500/12 text-rose-300 border border-rose-400/30">
              <span className="material-symbols-outlined text-[15px] shrink-0">error</span>
              <span>{actionError}</span>
            </div>
          )}

          {/* Windows admin warning */}
          {serverIsWindows && !isAdmin && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-amber-500/12 text-amber-300 border border-amber-400/30">
              <span className="material-symbols-outlined text-[15px] shrink-0">shield_lock</span>
              <span>Cần chạy 9Router bằng quyền Quản trị viên (Run as Administrator) khi muốn bật cổng 443. Bạn vẫn có thể cấu hình và lưu ánh xạ Model bình thường.</span>
            </div>
          )}
        </div>
      </section>

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md">
          <div className="mx-4 flex w-full max-w-sm flex-col gap-4 glass-panel-elevated rounded-2xl border border-sky-400/25 p-5 sm:p-6">
            <h3 className="font-semibold text-text-main">Yêu cầu mật khẩu Sudo</h3>
            <div className="flex items-start gap-3 p-3 bg-amber-500/12 border border-amber-400/30 rounded-xl">
              <span className="material-symbols-outlined text-amber-400 text-[20px]">warning</span>
              <p className="text-xs text-text-muted">Cần quyền sudo để cài chứng chỉ SSL và khởi động máy chủ</p>
            </div>
            <Input
              type="password"
              placeholder="Nhập mật khẩu sudo"
              value={sudoPassword}
              onChange={(e) => setSudoPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !loading) handleConfirmPassword(); }}
            />
            {modalError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs bg-rose-500/12 border border-rose-400/25 text-rose-300">
                <span className="material-symbols-outlined text-[14px]">error</span>
                <span>{modalError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setShowPasswordModal(false); setSudoPassword(""); setModalError(null); }} disabled={loading}>
                Hủy
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmPassword} loading={loading}>
                Xác nhận
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Port 443 Conflict Modal */}
      {port443Conflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md">
          <div className="mx-4 flex w-full max-w-md flex-col gap-4 glass-panel-elevated rounded-2xl border border-sky-400/25 p-5 sm:p-6">
            <h3 className="font-semibold text-text-main">Cổng 443 đang bị chiếm dụng</h3>
            <div className="flex items-start gap-3 p-3 bg-amber-500/12 border border-amber-400/30 rounded-xl">
              <span className="material-symbols-outlined text-amber-400 text-[20px]">warning</span>
              <div className="flex flex-col gap-1 text-xs text-text-muted">
                <p>Cổng 443 hiện đang được sử dụng bởi tiến trình khác:</p>
                <p className="font-mono text-text-main" data-i18n-skip="true">
                  {port443Conflict.owner.name} (PID {port443Conflict.owner.pid})
                </p>
                <p>Bạn có muốn tắt tiến trình này để bật MITM Server không?</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setPort443Conflict(null); setLoading(false); }} disabled={loading}>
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
