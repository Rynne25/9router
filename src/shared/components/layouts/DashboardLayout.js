"use client";

import { useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import { fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import CommandPalette from "../hud/CommandPalette";
import CursorEngine from "../hud/CursorEngine";
import Sidebar from "../Sidebar";
import TopHardwareRail from "../TopHardwareRail";
import BottomDock from "../BottomDock";
import LiveConsoleDrawer from "../LiveConsoleDrawer";

const IS_DEV = process.env.NODE_ENV === "development";

const CORE_PREFETCH_ROUTES = [
  "/dashboard",
  "/dashboard/mitm",
  "/dashboard/token-saver",
  "/dashboard/providers/antigravity",
  "/dashboard/providers",
  "/dashboard/combos",
  "/dashboard/quota",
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

  const handleOpenSidebar = useCallback(() => setSidebarOpen(true), []);
  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), []);

  // Prefetch core sidebar routes once after idle, plus slim summary status
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const timers = [];
    let idleId = null;

    const startPrefetch = () => {
      useSettingsStore.getState().fetchSettings().catch(() => {});
      fetchWithCache("/api/providers?summary=true", () => fetchJson("/api/providers?summary=true"), {
        ttlMs: 30000,
      }).catch(() => {});

      if (!IS_DEV) {
        CORE_PREFETCH_ROUTES.forEach((route, idx) => {
          const t = setTimeout(() => {
            try {
              router.prefetch(route);
            } catch {
              /* ignore prefetch error */
            }
          }, (idx + 1) * 180);
          timers.push(t);
        });
      }
    };

    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(startPrefetch, { timeout: 1500 });
    } else {
      timers.push(setTimeout(startPrefetch, 600));
    }

    return () => {
      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
      timers.forEach((t) => clearTimeout(t));
    };
  }, [router]);

  const isBasicChat = pathname === "/dashboard/basic-chat";
  const isConsoleLog = pathname?.startsWith("/dashboard/console-log");
  const isBoundedViewport = isBasicChat || isConsoleLog;

  return (
    <div className="flex h-screen w-full overflow-hidden liquid-aurora-canvas relative items-center justify-center p-1.5 sm:px-4 sm:py-3 gap-2.5 sm:gap-3.5">
      <CursorEngine />
      <CommandPalette />

      {/* Warm Studio Ambient Vignette (0% WebGL overhead) */}
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden [contain:strict]"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(760px 340px at 50% 4%, rgba(255, 240, 224, 0.08), transparent 72%)",
        }}
      />

      {/* Prism Glass Toast Stack */}
      <div className="fixed top-16 right-6 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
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

      {/* Detached Left Floating Capsule Pill (visionOS V25 style) */}
      <div className="hidden min-[460px]:flex min-[460px]:items-center min-[460px]:shrink-0 z-30">
        <Sidebar />
      </div>

      {/* Mobile sidebar overlay & drawer (mounted only when open to avoid duplicate Sidebar hooks/DOM) */}
      {sidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm min-[460px]:hidden"
            onClick={handleCloseSidebar}
          />
          <div className="fixed inset-y-0 left-0 z-50 transform min-[460px]:hidden transition-transform duration-200 ease-out translate-x-0">
            <Sidebar onClose={handleCloseSidebar} />
          </div>
        </>
      )}

      {/* Main Spatial Smoked Glass Window Frame (rounded-[30px]) */}
      <main className="v25-spatial-window flex flex-col flex-1 h-full min-w-0 relative z-10 overflow-hidden transition-colors duration-200">
        <TopHardwareRail onMenuClick={handleOpenSidebar} />
        <div
          className={`flex-1 min-h-0 custom-scrollbar overscroll-contain ${
            isBasicChat ? "p-3" : "px-3 sm:px-5 pt-1.5 pb-2"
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
        <BottomDock />
      </main>

      <LiveConsoleDrawer />
    </div>
  );
}
