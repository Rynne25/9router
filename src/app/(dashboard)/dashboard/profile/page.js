"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/components";
import LanguageSwitcher from "@/shared/components/LanguageSwitcher";
import { APP_CONFIG } from "@/shared/constants/config";
import { LOCALE_COOKIE, normalizeLocale } from "@/i18n/config";

import { useProfileSettings } from "./hooks/useProfileSettings";
import { useSsoConfig } from "./hooks/useSsoConfig";
import { useDatabaseBackup } from "./hooks/useDatabaseBackup";
import { usePasswordChange } from "./hooks/usePasswordChange";

import LocalModeCard from "./components/LocalModeCard";
import SecurityCard from "./components/SecurityCard";
import SsoSettingsCard from "./components/SsoSettingsCard";
import RoutingPreferencesCard from "./components/RoutingPreferencesCard";
import ShutdownModal from "./components/ShutdownModal";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : "en";
  return normalizeLocale(value);
}

function subscribeToHost() {
  return () => {};
}

function getHostSnapshot() {
  return !["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

function getServerHostSnapshot() {
  return false;
}

const SETTINGS_SECTIONS = [
  { id: "system", label: "Hệ thống & SQLite", icon: "computer" },
  { id: "routing", label: "Định tuyến & Proxy", icon: "route" },
  { id: "security", label: "Bảo mật & SSO", icon: "shield" },
  { id: "server", label: "Điều khiển máy chủ", icon: "power_settings_new" },
];

export default function ProfilePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("system");
  const [locale, setLocale] = useState(() => getLocaleFromCookie());
  const [langOpen, setLangOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);

  const isRemoteHost = useSyncExternalStore(
    subscribeToHost,
    getHostSnapshot,
    getServerHostSnapshot
  );

  const profileSettings = useProfileSettings();
  const ssoConfig = useSsoConfig({
    settings: profileSettings.settings,
    setSettings: profileSettings.setSettings,
    loading: profileSettings.loading,
  });
  const dbBackup = useDatabaseBackup({
    onImportSuccess: profileSettings.reloadSettings,
  });
  const passwordChange = usePasswordChange();

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        router.push("/login");
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-1 sm:px-0 space-y-5">
      {/* Obsidian Prism Glass System Settings Hero */}
      <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-1/3 h-36 w-52 rounded-full bg-indigo-500/12 blur-3xl"
        />

        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isRemoteHost
                    ? "border-indigo-400/35 bg-indigo-500/12 text-indigo-300"
                    : "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    isRemoteHost ? "bg-indigo-400" : "bg-emerald-400 animate-pulse"
                  }`}
                />
                {isRemoteHost ? "Remote Mode" : "Local Mode"}
              </span>
              <span className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                {APP_CONFIG.name} v{APP_CONFIG.version}
              </span>
            </div>
            <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
              Cài đặt & Hồ sơ hệ thống
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              {isRemoteHost
                ? "Quản lý chiến lược định tuyến, bảo mật, SSO và phiên làm việc từ xa"
                : "Chế độ cục bộ — toàn bộ dữ liệu được lưu trữ an toàn ngay trên máy của bạn"}
            </p>
          </div>
        </div>
      </section>

      {/* macOS Glass Settings Split Layout */}
      <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-5 items-start">
        {/* Left macOS-style Glass Category Sidebar */}
        <nav className="glass-panel rounded-2xl p-2.5 flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-visible shrink-0 sticky top-20">
          {SETTINGS_SECTIONS.map((sec) => {
            const isActive = activeTab === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveTab(sec.id)}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap text-left w-full ${
                  isActive
                    ? "bg-gradient-to-r from-sky-500/20 to-indigo-500/20 text-sky-200 border border-sky-400/40 shadow-[0_0_14px_rgba(56,189,248,0.2)]"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <span className={`material-symbols-outlined text-[18px] ${isActive ? "text-sky-400" : "text-slate-400"}`}>
                  {sec.icon}
                </span>
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Frosted Glass Detail Panels */}
        <div className="min-w-0 space-y-5">
          {activeTab === "system" && (
            <LocalModeCard
              locale={locale}
              onOpenLanguage={() => setLangOpen(true)}
              dbLoading={dbBackup.dbLoading}
              dbStatus={dbBackup.dbStatus}
              dbAuth={dbAuthBackupState(dbBackup)}
              setDbAuth={dbBackup.setDbAuth}
              openExportAuthModal={dbBackup.openExportAuthModal}
              closeDbAuthModal={dbBackup.closeDbAuthModal}
              handleDbAuthConfirm={dbBackup.handleDbAuthConfirm}
              handleImportDatabase={dbBackup.handleImportDatabase}
              importFileRef={dbBackup.importFileRef}
            />
          )}

          {activeTab === "routing" && (
            <RoutingPreferencesCard
              settings={profileSettings.settings}
              loading={profileSettings.loading}
              updateFallbackStrategy={profileSettings.updateFallbackStrategy}
              updateComboStrategy={profileSettings.updateComboStrategy}
              updateStickyLimit={profileSettings.updateStickyLimit}
              updateComboStickyLimit={profileSettings.updateComboStickyLimit}
              proxyForm={profileSettings.proxyForm}
              setProxyForm={profileSettings.setProxyForm}
              proxyStatus={profileSettings.proxyStatus}
              proxyLoading={profileSettings.proxyLoading}
              proxyTestLoading={profileSettings.proxyTestLoading}
              updateOutboundProxy={profileSettings.updateOutboundProxy}
              testOutboundProxy={profileSettings.testOutboundProxy}
              updateOutboundProxyEnabled={profileSettings.updateOutboundProxyEnabled}
              updateObservabilityEnabled={profileSettings.updateObservabilityEnabled}
            />
          )}

          {activeTab === "security" && (
            <div className="space-y-5">
              <SecurityCard
                requireLogin={profileSettings.settings.requireLogin === true}
                hasPassword={profileSettings.settings.hasPassword}
                loading={profileSettings.loading}
                onToggleRequireLogin={() =>
                  profileSettings.updateRequireLogin(!profileSettings.settings.requireLogin)
                }
                passwords={passwordChange.passwords}
                setPasswords={passwordChange.setPasswords}
                passLoading={passwordChange.passLoading}
                passStatus={passwordChange.passStatus}
                onPasswordChange={passwordChange.handlePasswordChange}
              />

              <SsoSettingsCard
                settings={profileSettings.settings}
                loading={profileSettings.loading}
                ssoConfig={ssoConfig}
              />
            </div>
          )}

          {activeTab === "server" && (
            <section className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl border border-rose-400/30 bg-rose-500/12 text-rose-300 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">
                    power_settings_new
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-50">
                    Phiên làm việc & Điều khiển máy chủ
                  </h3>
                  <p className="text-xs text-slate-400">
                    Đăng xuất phiên hiện tại hoặc tắt tiến trình 9Router Proxy
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <Button
                  variant="outline"
                  fullWidth
                  icon="power_settings_new"
                  onClick={() => setShutdownOpen(true)}
                  className="border-rose-400/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:border-rose-400/55"
                >
                  Tắt máy chủ Proxy
                </Button>
                <Button
                  variant="outline"
                  fullWidth
                  icon="logout"
                  onClick={handleLogout}
                >
                  Đăng xuất phiên
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>

      <LanguageSwitcher
        hideTrigger
        isOpen={langOpen}
        onClose={(next) => {
          setLangOpen(false);
          setLocale(next);
        }}
      />

      <ShutdownModal
        isOpen={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
      />
    </div>
  );
}

function dbAuthBackupState(dbBackup) {
  return dbBackup.dbAuth;
}
