"use client";

import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import { fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import CommandPalette from "../hud/CommandPalette";
import Sidebar from "../Sidebar";
import TopHardwareRail from "../TopHardwareRail";
import LiveConsoleDrawer from "../LiveConsoleDrawer";

const IS_DEV = process.env.NODE_ENV === "development";
const SIDEBAR_STORAGE_KEY = "9router-sidebar-collapsed";
const SIDEBAR_EVENT = "9r-sidebar-collapse-change";

function subscribeSidebarCollapsed(cb) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e) => {
    if (!e || e.key === SIDEBAR_STORAGE_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SIDEBAR_EVENT, cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SIDEBAR_EVENT, cb);
  };
}

function getSidebarCollapsedSnapshot() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getSidebarCollapsedServerSnapshot() {
  return false;
}

const CORE_PREFETCH_ROUTES = [
  "/dashboard",
  "/dashboard/mitm",
  "/dashboard/providers",
  "/dashboard/combos",
  "/dashboard/usage",
  "/dashboard/quota",
];

function getToastStyle(type) {
  if (type === "success") {
    return {
      wrapper: "border-violet-400/35 text-purple-100",
      rail: "bg-gradient-to-b from-violet-400 to-fuchsia-400",
      iconClass: "text-violet-300",
      icon: "check_circle",
    };
  }
  if (type === "error") {
    return {
      wrapper: "border-rose-400/35 text-rose-100",
      rail: "bg-rose-400",
      iconClass: "text-rose-400",
      icon: "error",
    };
  }
  if (type === "warning") {
    return {
      wrapper: "border-fuchsia-400/35 text-fuchsia-100",
      rail: "bg-fuchsia-400",
      iconClass: "text-fuchsia-300",
      icon: "warning",
    };
  }
  return {
    wrapper: "border-blue-400/35 text-blue-100",
    rail: "bg-blue-400",
    iconClass: "text-blue-300",
    icon: "info",
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getSidebarCollapsedServerSnapshot
  );
  const pathname = usePathname();
  const router = useRouter();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  const handleToggleCollapse = useCallback(() => {
    const next = !getSidebarCollapsedSnapshot();
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      window.dispatchEvent(new Event(SIDEBAR_EVENT));
    } catch {
      /* ignore */
    }
  }, []);

  const handleOpenSidebar = useCallback(() => setSidebarOpen(true), []);
  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), []);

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

  const underlightRef = useRef(null);
  const specularRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const underEl = underlightRef.current;
    const specEl = specularRef.current;
    if (!underEl && !specEl) return undefined;

    let rafId = null;
    let latestX = window.innerWidth * 0.5;
    let latestY = window.innerHeight * 0.32;

    const applyTransform = () => {
      if (underEl) {
        underEl.style.transform = `translate3d(${(latestX - 380).toFixed(1)}px, ${(latestY - 380).toFixed(1)}px, 0)`;
      }
      if (specEl) {
        specEl.style.transform = `translate3d(${(latestX - 270).toFixed(1)}px, ${(latestY - 270).toFixed(1)}px, 0)`;
      }
      rafId = null;
    };

    applyTransform();

    const handlePointerMove = (e) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(applyTransform);
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isBasicChat = pathname === "/dashboard/basic-chat";
  const isConsoleLog = pathname?.startsWith("/dashboard/console-log");
  const isBoundedViewport = isBasicChat || isConsoleLog;

  return (
    <div className="flex h-screen w-full overflow-hidden smoked-aurora-canvas relative text-text-main">
      {/* Layer 0A: GPU-Composited Ambient Light Orbs + Pre-Rasterized Cursor Underlight (zero root style recalc) */}
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden [contain:strict]"
        aria-hidden="true"
      >
        <div className="ambient-orb-violet absolute -top-36 -left-28 h-[640px] w-[740px] rounded-full" />
        <div className="ambient-orb-cobalt absolute top-[12%] -right-32 h-[660px] w-[760px] rounded-full" />
        <div className="ambient-orb-magenta absolute -bottom-40 left-[24%] h-[620px] w-[720px] rounded-full" />
        <div
          ref={underlightRef}
          className="ambient-cursor-underlight absolute top-0 left-0 h-[760px] w-[760px] rounded-full"
        />
      </div>

      {/* Layer 0B: GPU-Composited Cursor Surface Sheen (zero mix-blend-mode readback, zero full-screen repaint) */}
      <div
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden [contain:strict]"
        aria-hidden="true"
      >
        <div
          ref={specularRef}
          className="ambient-cursor-specular absolute top-0 left-0 h-[540px] w-[540px] rounded-full"
        />
      </div>

      <CommandPalette />

      {/* Smoked Glass Toast Stack */}
      <div
        role="region"
        aria-label="Thông báo hệ thống"
        className="fixed top-16 right-5 z-[80] flex w-[min(92vw,380px)] flex-col gap-2 pointer-events-none"
      >
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              className={`pointer-events-auto relative overflow-hidden rounded-xl glass-elevated pl-4 pr-3.5 py-2.5 animate-slideInTop ${style.wrapper}`}
            >
              <span
                className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full ${style.rail}`}
                aria-hidden="true"
              />
              <div className="flex items-start gap-2.5">
                <span className={`material-symbols-outlined text-[18px] leading-5 shrink-0 ${style.iconClass}`}>
                  {style.icon}
                </span>
                <div className="min-w-0 flex-1">
                  {n.title ? <p className="text-xs font-semibold tracking-tight mb-0.5">{n.title}</p> : null}
                  <p className="text-xs whitespace-pre-wrap break-words opacity-90">{n.message}</p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="text-text-muted hover:text-text-main transition-colors shrink-0"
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

      {/* Desktop Collapsible Smoked-Glass Sidebar */}
      <div className="hidden md:flex shrink-0 h-full z-30">
        <Sidebar collapsed={sidebarCollapsed} onToggleCollapse={handleToggleCollapse} />
      </div>

      {/* Mobile Sidebar Overlay & Drawer */}
      {sidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm md:hidden"
            onClick={handleCloseSidebar}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 z-50 md:hidden">
            <Sidebar onClose={handleCloseSidebar} />
          </div>
        </>
      )}

      {/* Main Content Shell — TopHardwareRail floats as an isolated z-40 compositor layer over the z-10 scroll surface so Chromium blurs the full scrolled bitmap */}
      <div className="flex flex-col flex-1 h-full min-w-0 relative z-10 overflow-hidden">
        <TopHardwareRail onMenuClick={handleOpenSidebar} />
        <main
          className={`relative z-10 flex-1 min-h-0 pt-14 custom-scrollbar overscroll-contain ${
            isBoundedViewport ? "flex flex-col overflow-hidden" : "overflow-y-auto"
          }`}
        >
          <div
            className={
              isBasicChat
                ? "flex-1 w-full min-h-0 flex flex-col p-3 sm:p-4"
                : isConsoleLog
                  ? "w-full max-w-[1680px] mx-auto flex-1 min-h-0 flex flex-col px-4 sm:px-6 lg:px-7 py-5"
                  : "w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-7 py-5"
            }
          >
            {children}
          </div>
        </main>
      </div>

      <LiveConsoleDrawer />
    </div>
  );
}
