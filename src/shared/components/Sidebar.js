"use client";

import { memo, useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { playHudSound } from "@/shared/utils/hudAudio";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import AutoUpdateModal from "./AutoUpdateModal";
import ThemeToggle from "./ThemeToggle";
import HeaderLanguage from "./HeaderLanguage";
import HeaderMenu from "./HeaderMenu";

const VISIBLE_MEDIA_KINDS = ["embedding", "image", "video", "tts", "stt", "systemone"];
const IS_DEV = process.env.NODE_ENV === "development";
const COMBINED_WEB_ITEM = {
  id: "web",
  label: "Web Fetch & Search",
  icon: "travel_explore",
  href: "/dashboard/media-providers/web",
};

const ANTIGRAVITY_NAV_ITEMS = [
  { href: "/dashboard", label: "Trung tâm điều khiển", icon: "rocket_launch" },
  { href: "/dashboard/mitm", label: "Proxy MITM", icon: "security" },
  { href: "/dashboard/quota", label: "Bảng Quota", icon: "data_usage" },
  { href: "/dashboard/providers/antigravity", label: "Tài khoản AG", icon: "manage_accounts" },
  { href: "/dashboard/token-saver", label: "Tiết kiệm Token", icon: "savings" },
];

const GATEWAY_NAV_ITEMS = [
  { href: "/dashboard/endpoint", label: "Endpoint & Khóa API", icon: "api" },
  { href: "/dashboard/providers", label: "Nhà cung cấp", icon: "dns" },
  { href: "/dashboard/combos", label: "Kết hợp Model", icon: "layers" },
  { href: "/dashboard/console-log", label: "Nhật ký Console", icon: "monitor" },
  { href: "/dashboard/usage", label: "Thống kê", icon: "bar_chart" },
  { href: "/dashboard/cli-tools", label: "Công cụ CLI", icon: "terminal" },
];

const SYSTEM_NAV_ITEMS = [
  { href: "/dashboard/proxy-pools", label: "Proxy Pool", icon: "lan" },
  { href: "/dashboard/skills", label: "Kỹ năng Agent", icon: "extension" },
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
  const [systemOpenState, setSystemOpenState] = useState(false);
  const [mediaOpenState, setMediaOpenState] = useState(false);
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const { copied, copy } = useCopyToClipboard(2000);
  const shutdownTimerRef = useRef(null);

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
  const isSystemRoute =
    isMediaRoute || SYSTEM_NAV_ITEMS.some((item) => pathname?.startsWith(item.href));
  const systemOpen = systemOpenState || isSystemRoute;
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

  const isActive = (href) => {
    if (!pathname) return false;
    if (href === "/dashboard") {
      return pathname === "/dashboard";
    }
    if (href === "/dashboard/endpoint") {
      return pathname.startsWith("/dashboard/endpoint");
    }
    if (href === "/dashboard/providers") {
      return (
        pathname.startsWith("/dashboard/providers") &&
        !pathname.startsWith("/dashboard/providers/antigravity")
      );
    }
    return pathname.startsWith(href);
  };

  const handleNavClick = () => {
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
      if (IS_DEV) return;
      try {
        router.prefetch(href);
      } catch {
        /* ignore prefetch error */
      }
    },
    [router]
  );

  const visibleSystemItems = SYSTEM_NAV_ITEMS.filter(
    (item) => !item.requiresTranslator || enableTranslator
  );

  const renderNavLink = (item, textSize = "text-xs") => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={IS_DEV ? false : true}
        onMouseEnter={IS_DEV ? undefined : () => prefetchRoute(item.href)}
        onClick={handleNavClick}
        title={isCollapsed ? item.label : undefined}
        className={cn(
          "relative flex items-center rounded-lg transition-all duration-150 group",
          isCollapsed ? "justify-center h-8.5 w-full px-0" : "gap-2.5 h-8 px-2.5",
          active
            ? "bg-brand-500/12 dark:bg-brand-500/16 text-brand-700 dark:text-brand-300 border border-brand-500/25 shadow-[0_0_14px_-5px_rgba(99,116,255,0.35)] font-semibold"
            : "text-text-muted hover:bg-brand-500/[0.06] dark:hover:bg-brand-500/[0.06] hover:text-text-main border border-transparent hover:border-brand-500/15"
        )}
      >
        {active && !isCollapsed && (
          <span
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand-500 shadow-[0_0_8px_rgba(99,116,255,0.8)]"
            aria-hidden="true"
          />
        )}
        <span
          className={cn(
            "material-symbols-outlined text-[16px] shrink-0 transition-colors",
            active
              ? "fill-1 text-brand-600 dark:text-brand-400"
              : "text-text-muted group-hover:text-brand-600 dark:group-hover:text-brand-300"
          )}
        >
          {item.icon}
        </span>
        {!isCollapsed && <span className={cn(textSize, "truncate")}>{item.label}</span>}
      </Link>
    );
  };

  return (
    <>
      <aside
        className={cn(
          "relative flex flex-col lg:rounded-2xl lg:border lg:border-black/[0.08] lg:dark:border-white/[0.10] bg-vibrancy shadow-elev transition-all duration-200 ease-out min-h-full select-none overflow-hidden",
          isCollapsed ? "w-[62px]" : "w-[220px]"
        )}
      >
        {/* Subtle right rail orbital edge sheen */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-brand-400/25 via-transparent to-brand-400/15"
          aria-hidden="true"
        />

        {/* Brand header */}
        <div
          className={cn(
            "h-11 flex items-center border-b border-border-subtle shrink-0",
            isCollapsed ? "justify-center px-1.5" : "justify-between px-3"
          )}
        >
          <Link
            href="/dashboard"
            prefetch={IS_DEV ? false : undefined}
            onClick={handleNavClick}
            title={isCollapsed ? `${APP_CONFIG.name} v${APP_CONFIG.version}` : undefined}
            className={cn("flex items-center gap-2 min-w-0", isCollapsed && "justify-center")}
          >
            <div className="relative flex items-center justify-center size-7 shrink-0 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-600 border border-brand-400/40 shadow-[0_0_14px_-2px_rgba(99,116,255,0.45)]">
              <span className="material-symbols-outlined text-white text-[16px]">
                radar
              </span>
            </div>
            {!isCollapsed && (
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="text-xs font-bold tracking-tight text-text-main truncate">
                  {APP_CONFIG.name}
                </span>
                <span className="text-[10px] font-mono text-brand-600 dark:text-brand-400/85 shrink-0">
                  v{APP_CONFIG.version}
                </span>
              </div>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-2 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          ) : !isCollapsed ? (
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-text-muted hover:text-brand-600 dark:hover:text-brand-300 hover:bg-brand-500/10 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_close</span>
            </button>
          ) : null}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isCollapsed && (
          <div className="flex justify-center pt-2 pb-1">
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="p-1.5 rounded-lg text-text-muted hover:text-brand-600 dark:hover:text-brand-300 hover:bg-brand-500/10 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_open</span>
            </button>
          </div>
        )}

        {/* Update available banner */}
        {updateInfo && !isCollapsed && (
          <div className="mx-2.5 mt-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-300 truncate">
                v{updateInfo.latestVersion} SẴN SÀNG
              </span>
              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  setShowUpdateModal(true);
                }}
                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-mono font-bold uppercase tracking-wider transition-colors shrink-0"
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
              <code className="block text-[10px] text-text-muted font-mono truncate">
                {copied ? "✓ đã chép!" : INSTALL_CMD}
              </code>
            </button>
          </div>
        )}

        {/* Navigation */}
        <nav
          className={cn(
            "flex-1 py-2.5 space-y-3 overflow-y-auto custom-scrollbar",
            isCollapsed ? "px-1.5" : "px-2.5"
          )}
        >
          {/* Group 1: Antigravity */}
          <div className="space-y-0.5">
            {!isCollapsed && (
              <div className="flex items-center gap-1.5 px-2.5 pb-1">
                <span className="size-1.5 rounded-full bg-brand-500 shadow-[0_0_6px_rgba(99,116,255,0.8)]" />
                <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-brand-700 dark:text-brand-400">
                  Antigravity
                </span>
              </div>
            )}
            {ANTIGRAVITY_NAV_ITEMS.map((item) => renderNavLink(item))}
          </div>

          {/* Group 2: Gateway */}
          <div className="pt-2.5 border-t border-border-subtle space-y-0.5">
            {!isCollapsed && (
              <div className="flex items-center gap-1.5 px-2.5 pb-1">
                <span className="size-1.5 rounded-full bg-slate-400 dark:bg-slate-500" />
                <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-text-subtle">
                  Cổng Gateway
                </span>
              </div>
            )}
            {GATEWAY_NAV_ITEMS.map((item) => renderNavLink(item))}
          </div>

          {/* Group 3: Collapsible System section */}
          <div className="pt-2.5 border-t border-border-subtle space-y-0.5">
            {!isCollapsed ? (
              <button
                type="button"
                onClick={() => {
                  playHudSound("toggle");
                  setSystemOpenState((v) => !v);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-text-subtle hover:text-brand-600 dark:hover:text-brand-300 transition-colors"
              >
                <span className="truncate">Hệ thống</span>
                <span
                  className="material-symbols-outlined text-[15px] transition-transform duration-150"
                  style={{ transform: systemOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                >
                  expand_more
                </span>
              </button>
            ) : null}

            {(systemOpen || isCollapsed) && (
              <div className="space-y-0.5">
                {/* Media Providers */}
                {isCollapsed ? (
                  <Link
                    href="/dashboard/media-providers/embedding"
                    prefetch={IS_DEV ? false : undefined}
                    onClick={handleNavClick}
                    title="Media Providers"
                    className={cn(
                      "flex items-center justify-center h-8.5 w-full rounded-lg transition-colors duration-150 group",
                      pathname?.startsWith("/dashboard/media-providers")
                        ? "bg-brand-500/12 text-brand-600 dark:text-brand-300 border border-brand-500/30"
                        : "text-text-muted hover:bg-brand-500/[0.06] hover:text-text-main"
                    )}
                  >
                    <span className="material-symbols-outlined text-[17px]">perm_media</span>
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        playHudSound("toggle");
                        setMediaOpenState((v) => !v);
                      }}
                      className={cn(
                        "w-full flex items-center gap-2.5 h-8 px-2.5 rounded-lg transition-colors duration-150 group border border-transparent",
                        pathname?.startsWith("/dashboard/media-providers")
                          ? "bg-brand-500/12 text-brand-700 dark:text-brand-300 border-brand-500/25 font-semibold"
                          : "text-text-muted hover:bg-brand-500/[0.06] hover:text-text-main"
                      )}
                    >
                      <span className="material-symbols-outlined text-[16px] shrink-0">perm_media</span>
                      <span className="text-xs flex-1 text-left truncate">Media Providers</span>
                      <span
                        className="material-symbols-outlined text-[14px] transition-transform duration-150"
                        style={{ transform: mediaOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                      >
                        expand_more
                      </span>
                    </button>
                    {mediaOpen && (
                      <div className="ml-4 pl-2.5 border-l border-brand-500/20 space-y-0.5 py-0.5">
                        {MEDIA_PROVIDER_KINDS.filter((k) => VISIBLE_MEDIA_KINDS.includes(k.id)).map((kind) => {
                          const active = pathname?.startsWith(`/dashboard/media-providers/${kind.id}`);
                          return (
                            <Link
                              key={kind.id}
                              href={`/dashboard/media-providers/${kind.id}`}
                              prefetch={IS_DEV ? false : undefined}
                              onClick={handleNavClick}
                              className={cn(
                                "flex items-center gap-2 h-7 px-2 rounded-md text-xs transition-colors",
                                active
                                  ? "bg-brand-500/12 text-brand-700 dark:text-brand-300 font-medium"
                                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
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
                            "flex items-center gap-2 h-7 px-2 rounded-md text-xs transition-colors",
                            pathname?.startsWith(COMBINED_WEB_ITEM.href)
                              ? "bg-brand-500/12 text-brand-700 dark:text-brand-300 font-medium"
                              : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                          )}
                        >
                          <span className="material-symbols-outlined text-[14px] shrink-0">
                            {COMBINED_WEB_ITEM.icon}
                          </span>
                          <span className="truncate">{COMBINED_WEB_ITEM.label}</span>
                        </Link>
                      </div>
                    )}
                  </>
                )}

                {visibleSystemItems.map((item) => renderNavLink(item))}
              </div>
            )}
          </div>
        </nav>

        {/* Footer: Settings + Bottom Utility Bar */}
        <div
          className={cn(
            "border-t border-border-subtle shrink-0 flex flex-col gap-1.5",
            isCollapsed ? "py-2 px-1.5 items-center" : "py-2 px-2.5"
          )}
        >
          <Link
            href="/dashboard/profile"
            prefetch={IS_DEV ? false : true}
            onMouseEnter={IS_DEV ? undefined : () => prefetchRoute("/dashboard/profile")}
            onClick={handleNavClick}
            title={isCollapsed ? "Settings" : undefined}
            className={cn(
              "flex items-center rounded-lg transition-colors duration-150 group",
              isCollapsed ? "justify-center size-8 px-0" : "gap-2 h-7.5 px-2 w-full",
              isActive("/dashboard/profile")
                ? "bg-brand-500/12 text-brand-700 dark:text-brand-300 font-semibold border border-brand-500/25"
                : "text-text-muted hover:bg-brand-500/[0.06] hover:text-text-main border border-transparent"
            )}
          >
            <span
              className={cn(
                "material-symbols-outlined text-[16px] shrink-0",
                isActive("/dashboard/profile")
                  ? "fill-1 text-brand-600 dark:text-brand-400"
                  : "text-text-muted group-hover:text-text-main"
              )}
            >
              settings
            </span>
            {!isCollapsed && <span className="text-xs font-medium truncate">Settings</span>}
          </Link>

          {/* Quick utility controls */}
          <div
            className={cn(
              "flex items-center pt-1 border-t border-border-subtle/50",
              isCollapsed ? "flex-col gap-1 w-full" : "justify-between w-full"
            )}
          >
            {!isCollapsed && (
              <span className="text-[10px] font-mono text-text-subtle/80 pl-1 select-none">
                v{APP_CONFIG.version}
              </span>
            )}
            <div className={cn("flex items-center", isCollapsed ? "flex-col gap-1" : "gap-1")}>
              <ThemeToggle className="size-7 rounded-lg p-1 text-text-muted hover:text-brand-600 dark:hover:text-brand-300 hover:bg-brand-500/10 transition-colors" />
              <HeaderLanguage />
              <HeaderMenu onLogout={handleLogout} direction="up" />
            </div>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-6">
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
            <div className="text-center p-8 rounded-2xl border border-rose-500/30 bg-surface/95 backdrop-blur-xl max-w-md">
              <div className="flex items-center justify-center size-16 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-500 mx-auto mb-4">
                <span className="material-symbols-outlined text-[32px]">power_off</span>
              </div>
              <h2 className="text-xl font-semibold text-text-main mb-2">Mất kết nối máy chủ</h2>
              <p className="text-text-muted mb-6">Máy chủ proxy đã dừng hoạt động.</p>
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
    <div className="w-full max-w-lg rounded-2xl bg-slate-950/95 border border-brand-500/25 p-6 text-white shadow-2xl">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center size-11 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-400">
          <span className="material-symbols-outlined text-[24px]">content_copy</span>
        </div>
        <div>
          <h2 className="text-lg font-semibold">
            Cập nhật 9Router{latestVersion ? ` lên v${latestVersion}` : ""}
          </h2>
          <p className="text-xs text-white/60">
            {isDisconnected
              ? "Máy chủ đã dừng. Hãy dán lệnh vào terminal để cài đặt."
              : isCountingDown
                ? `Đã sao chép lệnh. Máy chủ sẽ tắt sau ${countdown} giây...`
                : "Nhấn nút bên dưới để chép lệnh cài đặt và tắt máy chủ."}
          </p>
        </div>
      </div>

      <p className="text-sm text-white/80 mb-2">Lệnh cài đặt:</p>
      <div className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 mb-4">
        <code className="text-xs font-mono text-amber-400 break-all">{installCmd}</code>
      </div>

      <ol className="text-xs text-white/70 space-y-1 list-decimal list-inside mb-4">
        <li>
          Nhấn <strong>Chép &amp; Tắt</strong> bên dưới.
        </li>
        <li>Dán lệnh vào terminal của bạn rồi nhấn Enter.</li>
        <li>
          Chạy lại <code className="px-1 rounded bg-white/10 text-emerald-400">9router</code> sau khi cài xong.
        </li>
      </ol>

      {isDisconnected ? (
        <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
          Tải lại trang
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isCountingDown}>
            Cancel
          </Button>
          <Button variant="primary" fullWidth onClick={onCopyAndShutdown} disabled={isCountingDown}>
            {copied
              ? "✓ Copied — shutting down..."
              : isCountingDown
                ? `Shutting down in ${countdown}s`
                : "Copy & Shutdown"}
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
