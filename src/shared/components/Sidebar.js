"use client";

import { memo, useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import PropTypes from "prop-types";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { playHudSound } from "@/shared/utils/hudAudio";
import { fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import AutoUpdateModal from "./AutoUpdateModal";
import ThemeToggle from "./ThemeToggle";
import HeaderLanguage from "./HeaderLanguage";
import HeaderMenu from "./HeaderMenu";

const ROUTE_WARM_ENDPOINTS = {
  "/dashboard/mitm": ["/api/cli-tools/antigravity-mitm", "/api/keys", "/api/models/alias"],
  "/dashboard/providers": ["/api/providers", "/api/provider-nodes"],
  "/dashboard/providers/antigravity": ["/api/providers", "/api/provider-nodes"],
  "/dashboard/combos": ["/api/combos", "/api/providers?summary=true"],
};

function LinkPendingDot() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden="true"
      className="ml-auto size-1.5 shrink-0 rounded-full bg-sky-300 animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.9)]"
    />
  );
}

const VISIBLE_MEDIA_KINDS = ["embedding", "image", "video", "tts", "stt", "systemone"];
const IS_DEV = process.env.NODE_ENV === "development";
const COMBINED_WEB_ITEM = {
  id: "web",
  label: "Web Fetch & Search",
  icon: "travel_explore",
  href: "/dashboard/media-providers/web",
};

const CONTROL_NAV_ITEMS = [
  { href: "/dashboard", label: "Tổng quan", icon: "dashboard", exact: true },
  { href: "/dashboard/mitm", label: "Proxy MITM", icon: "security" },
  { href: "/dashboard/token-saver", label: "Tiết kiệm Token", icon: "savings" },
];

const FLEET_NAV_ITEMS = [
  { href: "/dashboard/providers/antigravity", label: "Tài khoản Antigravity", icon: "manage_accounts" },
  { href: "/dashboard/providers", label: "Nhà cung cấp", icon: "dns" },
  { href: "/dashboard/combos", label: "Kết hợp Model", icon: "layers" },
  { href: "/dashboard/quota", label: "Bảng Quota", icon: "data_usage" },
];

const SYSTEM_NAV_ITEMS = [
  { href: "/dashboard/endpoint", label: "Endpoint & API Key", icon: "api" },
  { href: "/dashboard/cli-tools", label: "Công cụ CLI", icon: "terminal" },
  { href: "/dashboard/proxy-pools", label: "Proxy Pool", icon: "lan" },
  { href: "/dashboard/usage", label: "Thống kê", icon: "bar_chart" },
  { href: "/dashboard/console-log", label: "Nhật ký Console", icon: "monitor" },
  { href: "/dashboard/skills", label: "Kỹ năng Agent", icon: "extension" },
  { href: "/dashboard/profile", label: "Cài đặt", icon: "settings" },
  { href: "/dashboard/translator", label: "Trình dịch", icon: "translate", requiresTranslator: true },
];

const SIDEBAR_COLLAPSE_KEY = "9router-sidebar-collapsed";
const SIDEBAR_COLLAPSE_EVENT = "9router-sidebar-collapse-change";

function subscribeCollapsed(callback) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(SIDEBAR_COLLAPSE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SIDEBAR_COLLAPSE_EVENT, callback);
  };
}

function getCollapsedSnapshot() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
  } catch {
    return false;
  }
}

function getCollapsedServerSnapshot() {
  return false;
}

function Sidebar({ onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const isMobileDrawer = Boolean(onClose);

  const storedCollapsed = useSyncExternalStore(
    subscribeCollapsed,
    getCollapsedSnapshot,
    getCollapsedServerSnapshot
  );
  const [mediaOpenState, setMediaOpenState] = useState(false);
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [pendingState, setPendingState] = useState(null);
  const { copied, copy } = useCopyToClipboard(2000);
  const shutdownTimerRef = useRef(null);
  const prefetchedRoutesRef = useRef(new Set());

  const pendingHref = pendingState && pendingState.from === pathname ? pendingState.href : null;

  useEffect(() => {
    return () => {
      if (shutdownTimerRef.current) {
        clearInterval(shutdownTimerRef.current);
        shutdownTimerRef.current = null;
      }
    };
  }, []);

  const INSTALL_CMD = UPDATER_CONFIG.installCmdLatest;
  const isCollapsed = !isMobileDrawer && storedCollapsed;
  const isMediaRoute = Boolean(pathname?.startsWith("/dashboard/media-providers"));
  const mediaOpen = mediaOpenState || isMediaRoute;

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then((res) => res.json())
        .then((data) => {
          if (data.hasUpdate) setUpdateInfo(data);
        })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const toggleCollapse = () => {
    playHudSound("toggle");
    try {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(!storedCollapsed));
      window.dispatchEvent(new Event(SIDEBAR_COLLAPSE_EVENT));
    } catch {
      // ignore storage errors
    }
  };

  const effectivePath = pendingHref || pathname;

  const isActive = (href, exact = false) => {
    if (!effectivePath) return false;
    if (exact || href === "/dashboard") {
      return effectivePath === "/dashboard";
    }
    if (href === "/dashboard/endpoint") {
      return effectivePath.startsWith("/dashboard/endpoint");
    }
    if (href === "/dashboard/providers") {
      return (
        effectivePath.startsWith("/dashboard/providers") &&
        !effectivePath.startsWith("/dashboard/providers/antigravity")
      );
    }
    return effectivePath === href || effectivePath.startsWith(`${href}/`);
  };

  const handleNavClick = (href) => {
    if (href && href !== pathname) {
      setPendingState({ href, from: pathname });
    }
    playHudSound("click");
    onClose?.();
  };

  const handleCopyAndShutdown = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_CMD);
    } catch {
      /* clipboard blocked */
    }
    copy(INSTALL_CMD);
    if (shutdownTimerRef.current) {
      clearInterval(shutdownTimerRef.current);
    }
    let remaining = UPDATER_CONFIG.shutdownCountdownSec;
    setShutdownCountdown(remaining);
    shutdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      setShutdownCountdown(remaining);
      if (remaining <= 0) {
        if (shutdownTimerRef.current) {
          clearInterval(shutdownTimerRef.current);
          shutdownTimerRef.current = null;
        }
        fetch("/api/version/shutdown", { method: "POST" }).catch(() => {});
        setIsDisconnected(true);
      }
    }, 1000);
  };

  const handleCancelUpdate = () => {
    if (shutdownTimerRef.current) {
      clearInterval(shutdownTimerRef.current);
      shutdownTimerRef.current = null;
    }
    setIsUpdating(false);
    setShutdownCountdown(0);
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        router.push("/login");
        router.refresh();
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  const prefetchRoute = useCallback(
    (href) => {
      if (!href) return;
      if (!IS_DEV && !prefetchedRoutesRef.current.has(href)) {
        prefetchedRoutesRef.current.add(href);
        try {
          router.prefetch(href);
        } catch {
          /* ignore prefetch error */
        }
      }
      const warmUrls = ROUTE_WARM_ENDPOINTS[href];
      if (warmUrls) {
        for (const url of warmUrls) {
          fetchWithCache(url, () => fetchJson(url), { ttlMs: 30000 }).catch(() => {});
        }
      }
    },
    [router]
  );

  const visibleSystemItems = SYSTEM_NAV_ITEMS.filter(
    (item) => !item.requiresTranslator || enableTranslator
  );

  const renderNavLink = (item) => {
    const active = isActive(item.href, item.exact);
    const optimisticActive = pendingHref === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={IS_DEV ? false : true}
        aria-current={active ? "page" : undefined}
        data-optimistic-active={optimisticActive ? "true" : undefined}
        onMouseEnter={() => prefetchRoute(item.href)}
        onFocus={() => prefetchRoute(item.href)}
        onPointerDown={() => prefetchRoute(item.href)}
        onClick={() => handleNavClick(item.href)}
        title={isCollapsed ? item.label : undefined}
        className={cn(
          "relative flex items-center rounded-xl transition-colors duration-150 group",
          isCollapsed ? "justify-center h-9 w-full px-0" : "gap-2.5 h-8.5 px-2.5",
          active
            ? "bg-gradient-to-r from-indigo-500/22 via-indigo-500/14 to-sky-400/14 text-white border border-sky-400/30 shadow-[inset_0_1px_0_rgba(186,230,253,0.20),0_6px_18px_-6px_rgba(56,189,248,0.32)] font-semibold"
            : "text-slate-300/75 hover:bg-white/[0.06] hover:text-white border border-transparent hover:border-white/[0.08]"
        )}
      >
        {active && !isCollapsed && (
          <span
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b from-sky-400 to-indigo-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
            aria-hidden="true"
          />
        )}
        <span
          className={cn(
            "material-symbols-outlined text-[17px] shrink-0 transition-colors",
            active
              ? "fill-1 text-sky-300 drop-shadow-[0_0_6px_rgba(56,189,248,0.6)]"
              : "text-slate-400 group-hover:text-sky-300"
          )}
        >
          {item.icon}
        </span>
        {!isCollapsed && (
          <>
            <span className="text-[13px] leading-tight truncate">{item.label}</span>
            <LinkPendingDot />
          </>
        )}
      </Link>
    );
  };

  return (
    <>
      <aside
        className={cn(
          "relative flex flex-col glass-panel-elevated transform-gpu isolate [contain:paint] h-full select-none overflow-hidden transition-[width] duration-200 ease-out",
          isMobileDrawer ? "rounded-r-2xl w-[264px]" : "rounded-2xl",
          !isMobileDrawer && (isCollapsed ? "w-[68px]" : "w-[264px]")
        )}
      >
        {/* Subtle prismatic right edge sheen */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />

        {/* Brand header */}
        <div
          className={cn(
            "h-13 flex items-center border-b border-white/[0.08] shrink-0",
            isCollapsed ? "justify-center px-2" : "justify-between px-3"
          )}
        >
          <Link
            href="/dashboard"
            prefetch={IS_DEV ? false : undefined}
            onClick={handleNavClick}
            title={isCollapsed ? `${APP_CONFIG.name} v${APP_CONFIG.version}` : undefined}
            className={cn("flex items-center gap-2 min-w-0", isCollapsed && "justify-center")}
          >
            <div className="relative flex items-center justify-center size-8 shrink-0 rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 border border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_0_18px_-2px_rgba(56,189,248,0.5)]">
              <span className="material-symbols-outlined text-white text-[18px]">
                radar
              </span>
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="text-[13.5px] font-bold tracking-tight text-white whitespace-nowrap">
                    {APP_CONFIG.name}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-sky-300/90 shrink-0">
                    v{APP_CONFIG.version}
                  </span>
                </div>
                <span className="text-[10.5px] text-slate-400 truncate">
                  Obsidian Prism Router
                </span>
              </div>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng điều hướng"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          ) : !isCollapsed ? (
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Thu gọn thanh bên"
              title="Thu gọn thanh bên"
              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-white/[0.08] transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_close</span>
            </button>
          ) : null}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isCollapsed && (
          <div className="flex justify-center pt-2.5 pb-1">
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Mở rộng thanh bên"
              title="Mở rộng thanh bên"
              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-white/[0.08] transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_open</span>
            </button>
          </div>
        )}

        {/* Update available banner */}
        {updateInfo && !isCollapsed && (
          <div className="mx-3 mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-2.5 shadow-[inset_0_1px_0_rgba(253,230,138,0.16)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-300 truncate">
                v{updateInfo.latestVersion} khả dụng
              </span>
              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  setShowUpdateModal(true);
                }}
                className="px-2 py-0.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold transition-colors shrink-0"
              >
                Cập nhật
              </button>
            </div>
            <button
              type="button"
              onClick={() => copy(INSTALL_CMD)}
              title="Sao chép lệnh cài đặt"
              className="mt-1 w-full text-left hover:opacity-80 transition-opacity"
            >
              <code className="block text-[10px] text-slate-300/80 font-mono truncate">
                {copied ? "✓ Đã sao chép!" : INSTALL_CMD}
              </code>
            </button>
          </div>
        )}

        {/* Navigation */}
        <nav
          aria-label="Điều hướng chính"
          className={cn(
            "flex-1 py-3 space-y-3.5 overflow-y-auto custom-scrollbar",
            isCollapsed ? "px-2" : "px-3"
          )}
        >
          {/* Group 1: Điều khiển */}
          <div className="space-y-0.5">
            {!isCollapsed && (
              <div className="flex items-center gap-2 px-2.5 pb-1">
                <span className="size-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
                <span className="text-[11px] font-semibold tracking-tight text-sky-300/90">
                  Điều khiển
                </span>
              </div>
            )}
            {CONTROL_NAV_ITEMS.map((item) => renderNavLink(item))}
          </div>

          {/* Group 2: Tài khoản & Model */}
          <div className="pt-3 border-t border-white/[0.07] space-y-0.5">
            {!isCollapsed && (
              <div className="flex items-center gap-2 px-2.5 pb-1">
                <span className="size-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.85)]" />
                <span className="text-[11px] font-semibold tracking-tight text-indigo-300/90">
                  Tài khoản &amp; Model
                </span>
              </div>
            )}
            {FLEET_NAV_ITEMS.map((item) => renderNavLink(item))}
          </div>

          {/* Group 3: Kết nối & Hệ thống */}
          <div className="pt-3 border-t border-white/[0.07] space-y-0.5">
            {!isCollapsed && (
              <div className="flex items-center gap-2 px-2.5 pb-1">
                <span className="size-1.5 rounded-full bg-slate-400/80" />
                <span className="text-[11px] font-semibold tracking-tight text-slate-300/80">
                  Kết nối &amp; Hệ thống
                </span>
              </div>
            )}
            {visibleSystemItems.map((item) => renderNavLink(item))}

            {/* Secondary Media Providers drawer */}
            {isCollapsed ? (
              <Link
                href="/dashboard/media-providers/embedding"
                prefetch={IS_DEV ? false : undefined}
                onClick={handleNavClick}
                title="Media Providers"
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-xl transition-colors duration-150",
                  isMediaRoute
                    ? "bg-indigo-500/20 text-sky-300 border border-sky-400/30"
                    : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                )}
              >
                <span className="material-symbols-outlined text-[17px]">perm_media</span>
              </Link>
            ) : (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("toggle");
                    setMediaOpenState((v) => !v);
                  }}
                  className={cn(
                    "w-full flex items-center gap-2.5 h-8.5 px-2.5 rounded-xl transition-colors duration-150 border border-transparent",
                    isMediaRoute
                      ? "bg-indigo-500/18 text-white border-sky-400/25 font-semibold"
                      : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                  )}
                >
                  <span className="material-symbols-outlined text-[17px] shrink-0">perm_media</span>
                  <span className="text-[13px] flex-1 text-left truncate">Media Providers</span>
                  <span
                    className="material-symbols-outlined text-[15px] transition-transform duration-150"
                    style={{ transform: mediaOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                  >
                    expand_more
                  </span>
                </button>
                {mediaOpen && (
                  <div className="ml-4 pl-2.5 border-l border-white/[0.10] space-y-0.5 py-1">
                    {MEDIA_PROVIDER_KINDS.filter((k) => VISIBLE_MEDIA_KINDS.includes(k.id)).map((kind) => {
                      const active = pathname?.startsWith(`/dashboard/media-providers/${kind.id}`);
                      return (
                        <Link
                          key={kind.id}
                          href={`/dashboard/media-providers/${kind.id}`}
                          prefetch={IS_DEV ? false : undefined}
                          onClick={handleNavClick}
                          className={cn(
                            "flex items-center gap-2 h-7 px-2 rounded-lg text-xs transition-colors",
                            active
                              ? "bg-sky-400/15 text-sky-300 font-medium"
                              : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
                          )}
                        >
                          <span className="material-symbols-outlined text-[14px] shrink-0">{kind.icon}</span>
                          <span className="truncate">{kind.label}</span>
                        </Link>
                      );
                    })}
                    <Link
                      key={COMBINED_WEB_ITEM.id}
                      href={COMBINED_WEB_ITEM.href}
                      prefetch={IS_DEV ? false : undefined}
                      onClick={handleNavClick}
                      className={cn(
                        "flex items-center gap-2 h-7 px-2 rounded-lg text-xs transition-colors",
                        pathname?.startsWith(COMBINED_WEB_ITEM.href)
                          ? "bg-sky-400/15 text-sky-300 font-medium"
                          : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
                      )}
                    >
                      <span className="material-symbols-outlined text-[14px] shrink-0">
                        {COMBINED_WEB_ITEM.icon}
                      </span>
                      <span className="truncate">{COMBINED_WEB_ITEM.label}</span>
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Footer: Quick utility controls */}
        <div
          className={cn(
            "border-t border-white/[0.08] bg-[#040814]/35 shrink-0 flex items-center",
            isCollapsed ? "flex-col gap-1.5 py-2.5 px-2" : "justify-between py-2.5 px-3.5"
          )}
        >
          {!isCollapsed && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)] shrink-0" />
              <span className="text-[11px] font-mono tabular-nums text-slate-400 select-none truncate">
                v{APP_CONFIG.version}
              </span>
            </div>
          )}
          <div className={cn("flex items-center", isCollapsed ? "flex-col gap-1" : "gap-1")}>
            <ThemeToggle className="size-7 rounded-lg p-1 text-slate-400 hover:text-sky-300 hover:bg-white/[0.08] transition-colors" />
            <HeaderLanguage />
            <HeaderMenu onLogout={handleLogout} direction="up" />
          </div>
        </div>
      </aside>

      {/* 1-Click Auto Update Modal */}
      <AutoUpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        latestVersion={updateInfo?.latestVersion}
        currentVersion={APP_CONFIG.version}
      />

      {/* Disconnected / Updating Overlay */}
      {(isDisconnected || isUpdating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040712]/80 backdrop-blur-md p-6">
          {isUpdating ? (
            <ManualUpdatePanel
              latestVersion={updateInfo?.latestVersion}
              installCmd={INSTALL_CMD}
              copied={copied}
              onCopyAndShutdown={handleCopyAndShutdown}
              onCancel={handleCancelUpdate}
              countdown={shutdownCountdown}
              isDisconnected={isDisconnected}
            />
          ) : (
            <div className="text-center p-8 rounded-2xl glass-panel-elevated border-rose-400/35 max-w-md">
              <div className="flex items-center justify-center size-16 rounded-full bg-rose-400/15 border border-rose-400/30 text-rose-400 mx-auto mb-4">
                <span className="material-symbols-outlined text-[32px]">power_off</span>
              </div>
              <h2 className="text-xl font-semibold text-white mb-2">Mất kết nối máy chủ</h2>
              <p className="text-slate-300 mb-6">Máy chủ proxy đã dừng hoạt động.</p>
              <Button variant="secondary" onClick={() => globalThis.location.reload()}>
                Tải lại trang
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};

function ManualUpdatePanel({
  latestVersion,
  installCmd,
  copied,
  onCopyAndShutdown,
  onCancel,
  countdown,
  isDisconnected,
}) {
  const isCountingDown = countdown > 0;
  return (
    <div className="w-full max-w-lg rounded-2xl glass-panel-elevated p-6 text-white">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center size-11 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300">
          <span className="material-symbols-outlined text-[24px]">content_copy</span>
        </div>
        <div>
          <h2 className="text-lg font-semibold">
            Cập nhật 9Router{latestVersion ? ` lên v${latestVersion}` : ""}
          </h2>
          <p className="text-xs text-slate-300/75">
            {isDisconnected
              ? "Máy chủ đã dừng. Hãy dán lệnh vào terminal để cài đặt."
              : isCountingDown
                ? `Đã sao chép lệnh. Máy chủ sẽ tắt sau ${countdown} giây...`
                : "Nhấn nút bên dưới để chép lệnh cài đặt và tắt máy chủ."}
          </p>
        </div>
      </div>

      <p className="text-sm text-slate-200 mb-2">Lệnh cài đặt:</p>
      <div className="w-full px-3 py-2 rounded-xl glass-well mb-4">
        <code className="text-xs font-mono text-amber-300 break-all">{installCmd}</code>
      </div>

      <ol className="text-xs text-slate-300/80 space-y-1 list-decimal list-inside mb-4">
        <li>
          Nhấn <strong>Sao chép &amp; Tắt</strong> bên dưới.
        </li>
        <li>Dán lệnh vào terminal của bạn rồi nhấn Enter.</li>
        <li>
          Chạy lại <code className="px-1 rounded bg-white/10 text-emerald-300 font-mono">9router</code> sau khi cài xong.
        </li>
      </ol>

      {isDisconnected ? (
        <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
          Tải lại trang
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isCountingDown}>
            Hủy
          </Button>
          <Button variant="primary" fullWidth onClick={onCopyAndShutdown} disabled={isCountingDown}>
            {copied
              ? "✓ Đã sao chép — đang tắt..."
              : isCountingDown
                ? `Tắt máy chủ sau ${countdown}s`
                : "Sao chép & Tắt"}
          </Button>
        </div>
      )}
    </div>
  );
}

ManualUpdatePanel.propTypes = {
  latestVersion: PropTypes.string,
  installCmd: PropTypes.string.isRequired,
  copied: PropTypes.bool,
  onCopyAndShutdown: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  countdown: PropTypes.number,
  isDisconnected: PropTypes.bool,
};

export default memo(Sidebar);
