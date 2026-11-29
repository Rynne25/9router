"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import { fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import OrbitalShaderBg from "../hud/OrbitalShaderBg";
import CommandPalette from "../hud/CommandPalette";
import CursorEngine from "../hud/CursorEngine";
import Sidebar from "../Sidebar";
import TopHardwareRail from "../TopHardwareRail";
import FloatingBottomDock from "../FloatingBottomDock";
import LiveConsoleDrawer from "../LiveConsoleDrawer";

const IS_DEV = process.env.NODE_ENV === "development";

const PREFETCH_ROUTES = [
  "/dashboard/endpoint",
  "/dashboard/providers",
  "/dashboard/providers/antigravity",
  "/dashboard/combos",
  "/dashboard/quota",
  "/dashboard/mitm",
  "/dashboard/token-saver",
  "/dashboard/console-log",
  "/dashboard/usage",
  "/dashboard/cli-tools",
];

function getToastStyle(type) {
  if (type === "success") {
    return {
      wrapper:
        "border-emerald-400/35 text-emerald-200 shadow-[0_14px_36px_-8px_rgba(52,211,153,0.28)]",
      rail: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]",
      icon: "check_circle",
    };
  }
  if (type === "error") {
    return {
      wrapper:
        "border-rose-400/35 text-rose-200 shadow-[0_14px_36px_-8px_rgba(251,113,133,0.28)]",
      rail: "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]",
      icon: "error",
    };
  }
  if (type === "warning") {
    return {
      wrapper:
        "border-amber-400/35 text-amber-200 shadow-[0_14px_36px_-8px_rgba(251,191,36,0.28)]",
      rail: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]",
      icon: "warning",
    };
  }
  return {
    wrapper:
      "border-sky-400/35 text-sky-200 shadow-[0_14px_36px_-8px_rgba(56,189,248,0.28)]",
    rail: "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]",
    icon: "info",
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  // Preload heavy usage charts, route chunks, and shared API data in background when browser is idle
  useEffect(() => {
    const preload = () => {
      // Avoid queuing 10+ synchronous Webpack compiles during dev; keep prod 0ms prefetch intact
      if (!IS_DEV) {
        for (const route of PREFETCH_ROUTES) {
          try {
            router.prefetch(route);
          } catch {
            /* ignore prefetch error */
          }
        }
        import("@/shared/components/UsageStats").catch(() => {});
        import("@/app/(dashboard)/dashboard/usage/components/UsageChart").catch(() => {});
        import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart").catch(() => {});
        import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart").catch(() => {});
        fetchWithCache("/api/settings", () => fetchJson("/api/settings"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/provider-nodes", () => fetchJson("/api/provider-nodes"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/proxy-pools?isActive=true", () => fetchJson("/api/proxy-pools?isActive=true"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/keys", () => fetchJson("/api/keys"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/combos", () => fetchJson("/api/combos"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/cli-tools/all-statuses", () => fetchJson("/api/cli-tools/all-statuses"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/proxy-pools?includeUsage=true", () => fetchJson("/api/proxy-pools?includeUsage=true"), { ttlMs: 30000 }).catch(() => {});
        fetchWithCache("/api/headroom/status", () => fetchJson("/api/headroom/status"), { ttlMs: 60000 }).catch(() => {});
      }
      useSettingsStore.getState().fetchSettings().catch(() => {});
      fetchWithCache("/api/providers", () => fetchJson("/api/providers"), { ttlMs: 30000 }).catch(() => {});
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(preload, { timeout: 2500 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(preload, 1200);
      return () => clearTimeout(timer);
    }
  }, [router]);

  const isBasicChat = pathname === "/dashboard/basic-chat";
  const isConsoleLog = pathname?.startsWith("/dashboard/console-log");
  const isBoundedViewport = isBasicChat || isConsoleLog;

  return (
    <div className="flex h-screen w-full overflow-hidden liquid-aurora-canvas relative">
      {/* Ambient Aurora Shader Background, Cursor Engine & Global Command Palette */}
      <OrbitalShaderBg />
      <CursorEngine />
      <CommandPalette />

      {/* Ambient Cobalt / Cyan / Indigo Optical Glows */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-44 left-1/2 -translate-x-1/2 h-[360px] w-[820px] rounded-full bg-blue-700/15 blur-[130px]" />
        <div className="absolute top-[18%] -left-24 h-[320px] w-[420px] rounded-full bg-cyan-500/10 blur-[120px]" />
        <div className="absolute -bottom-32 right-[10%] h-[340px] w-[520px] rounded-full bg-indigo-600/12 blur-[130px]" />
      </div>

      {/* Prism Glass Toast Stack */}
      <div className="fixed top-16 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              className={`relative overflow-hidden rounded-xl glass-panel-elevated pl-4 pr-3.5 py-2.5 transition-all ${style.wrapper}`}
            >
              <span
                className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full ${style.rail}`}
                aria-hidden="true"
              />
              <div className="flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] leading-5 shrink-0">{style.icon}</span>
                <div className="min-w-0 flex-1">
                  {n.title ? <p className="text-xs font-semibold tracking-tight mb-0.5">{n.title}</p> : null}
                  <p className="text-xs whitespace-pre-wrap break-words opacity-90">{n.message}</p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="text-current/70 hover:text-current transition-colors shrink-0"
                    aria-label="Đóng thông báo"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Persistent Floating Glass Sidebar */}
      <div className="hidden lg:flex lg:shrink-0 py-3 pl-3 z-20">
        <Sidebar />
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#040712]/70 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - Mobile slide-out drawer */}
      <div
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden transition-transform duration-200 ease-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Main content */}
      <main className="flex flex-col flex-1 h-full min-w-0 relative z-10 bg-transparent transition-colors duration-200 isolate">
        <TopHardwareRail onMenuClick={() => setSidebarOpen(true)} />
        <div
          className={`flex-1 min-h-0 custom-scrollbar ${
            isBasicChat ? "p-3" : "p-3 sm:p-4 lg:p-5 pb-6"
          } ${isBoundedViewport ? "flex flex-col overflow-hidden" : "overflow-auto"}`}
        >
          <div
            className={
              isBasicChat
                ? "flex-1 w-full h-full flex flex-col"
                : isConsoleLog
                  ? "w-full max-w-[1920px] mx-auto flex-1 min-h-0 flex flex-col"
                  : "w-full max-w-[1920px] mx-auto"
            }
          >
            {children}
          </div>
        </div>
      </main>

      <FloatingBottomDock />
      <LiveConsoleDrawer />
    </div>
  );
}
