"use client";

import { memo, useState, useEffect, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import AutoUpdateModal from "./AutoUpdateModal";
import SidebarLiquidPill from "./SidebarLiquidPill";

const ROUTE_WARM_ENDPOINTS = {
  "/dashboard": ["/api/providers?summary=true", "/api/usage/stats"],
  "/dashboard/mitm": ["/api/cli-tools/antigravity-mitm", "/api/keys", "/api/models/alias"],
  "/dashboard/providers": ["/api/providers", "/api/provider-nodes"],
  "/dashboard/providers/antigravity": ["/api/providers", "/api/provider-nodes"],
  "/dashboard/providers/aistudio2api": ["/api/aistudio2api/service"],
  "/dashboard/combos": ["/api/combos", "/api/providers?summary=true"],
  "/dashboard/cli-tools": ["/api/cli-tools/all-statuses"],
  "/dashboard/usage": ["/api/usage/stats", "/api/usage/providers"],
  "/dashboard/quota": ["/api/providers?summary=true"],
  "/dashboard/endpoint": ["/api/keys", "/api/settings"],
  "/dashboard/token-saver": ["/api/settings", "/api/token-saver/stats"],
  "/dashboard/watchdog": ["/api/watchdog/status", "/api/watchdog/reports"],
};

const IS_DEV = process.env.NODE_ENV === "development";

const NAV_SECTIONS = [
  {
    id: "control",
    label: "Điều khiển",
    items: [
      { href: "/dashboard", label: "Tổng quan", icon: "dashboard", exact: true },
      { href: "/dashboard/watchdog", label: "Giám sát AI", icon: "health_and_safety" },
      { href: "/dashboard/mitm", label: "Proxy MITM", icon: "security" },
      { href: "/dashboard/token-saver", label: "Tiết kiệm Token", icon: "bolt" },
      { href: "/dashboard/usage", label: "Thống kê", icon: "bar_chart" },
    ],
  },
  {
    id: "models",
    label: "Tài khoản & Model",
    items: [
      { href: "/dashboard/providers", label: "Nhà cung cấp", icon: "dns" },
      { href: "/dashboard/providers/antigravity", label: "Antigravity", icon: "manage_accounts" },
      { href: "/dashboard/providers/aistudio2api", label: "AIStudio2API", icon: "auto_awesome" },
      { href: "/dashboard/combos", label: "Combos", icon: "layers" },
      { href: "/dashboard/quota", label: "Bảng Quota", icon: "data_usage" },
    ],
  },
  {
    id: "system",
    label: "Hệ thống & Công cụ",
    items: [
      { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "api" },
      { href: "/dashboard/cli-tools", label: "Công cụ CLI", icon: "terminal" },
      { href: "/dashboard/proxy-pools", label: "Proxy Pool", icon: "lan" },
      { href: "/dashboard/skills", label: "Kỹ năng Agent", icon: "extension" },
      { href: "/dashboard/media-providers/web", label: "Web & Media", icon: "travel_explore" },
      { href: "/dashboard/console-log", label: "Console", icon: "monitor" },
      { href: "/dashboard/translator", label: "Trình dịch", icon: "translate", requiresTranslator: true },
      { href: "/dashboard/profile", label: "Cài đặt", icon: "settings" },
    ],
  },
];

function Sidebar({ collapsed = false, onToggleCollapse, onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const isMobileDrawer = Boolean(onClose);
  const isCompact = !isMobileDrawer && collapsed;

  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [pendingState, setPendingState] = useState(null);
  const [liquidReady, setLiquidReady] = useState(false);

  const { copied, copy } = useCopyToClipboard(2000);
  const shutdownTimerRef = useRef(null);
  const prefetchedRoutesRef = useRef(new Set());
  const hoverTimerRef = useRef(null);
  const navRef = useRef(null);
  const itemRefs = useRef(new Map());
  const handleLiquidReady = useCallback(() => setLiquidReady(true), []);

  const pendingHref = pendingState && pendingState.from === pathname ? pendingState.href : null;
  const INSTALL_CMD = UPDATER_CONFIG.installCmdLatest;

  useEffect(() => {
    return () => {
      if (shutdownTimerRef.current) {
        clearInterval(shutdownTimerRef.current);
        shutdownTimerRef.current = null;
      }
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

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
          if (data?.hasUpdate) setUpdateInfo(data);
        })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const effectivePath = pendingHref || pathname;

  const isActive = (href, exact = false) => {
    if (!effectivePath) return false;
    if (exact || href === "/dashboard") {
      return effectivePath === "/dashboard";
    }
    if (href === "/dashboard/providers") {
      return (
        effectivePath === "/dashboard/providers" ||
        (effectivePath.startsWith("/dashboard/providers/") &&
          !effectivePath.startsWith("/dashboard/providers/aistudio2api") &&
          !effectivePath.startsWith("/dashboard/providers/antigravity"))
      );
    }
    if (href === "/dashboard/media-providers/web") {
      return effectivePath.startsWith("/dashboard/media-providers");
    }
    return effectivePath === href || effectivePath.startsWith(`${href}/`);
  };

  const activeHref = (() => {
    for (const section of NAV_SECTIONS) {
      for (const item of section.items) {
        if (item.requiresTranslator && !enableTranslator) continue;
        if (isActive(item.href, item.exact)) return item.href;
      }
    }
    return null;
  })();

  const handleNavClick = (href, e) => {
    const isModified =
      e && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    if (href && typeof href === "string" && href !== pathname && !isModified) {
      setPendingState({ href, from: pathname });
    }
    onClose?.();
  };

  const prefetchRoute = useCallback(
    (href, { warmData = true } = {}) => {
      if (!href) return;
      if (!IS_DEV && !prefetchedRoutesRef.current.has(href)) {
        prefetchedRoutesRef.current.add(href);
        try {
          router.prefetch(href);
        } catch {
          /* ignore */
        }
      }
      if (!warmData) return;
      const warmUrls = ROUTE_WARM_ENDPOINTS[href];
      if (warmUrls) {
        for (const url of warmUrls) {
          fetchWithCache(url, () => fetchJson(url), { ttlMs: 30000 }).catch(() => {});
        }
      }
    },
    [router]
  );

  const scheduleHoverPrefetch = useCallback(
    (href) => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = setTimeout(() => {
        prefetchRoute(href, { warmData: true });
      }, 65);
    },
    [prefetchRoute]
  );

  const cancelHoverPrefetch = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const handleCopyAndShutdown = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_CMD);
    } catch {
      /* ignore */
    }
    copy(INSTALL_CMD);
    setIsUpdating(true);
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

  return (
    <>
      <aside
        aria-label="Điều hướng chính"
        data-i18n-skip="true"
        className={cn(
          "relative flex flex-col h-full glass-sidebar select-none transition-[width] duration-200 ease-out",
          isMobileDrawer ? "w-[264px]" : isCompact ? "w-[68px]" : "w-[232px]"
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "h-14 shrink-0 flex items-center border-b border-white/[0.07]",
            isCompact ? "justify-center px-2" : "justify-between px-4"
          )}
        >
          <Link
            href="/dashboard"
            onClick={(e) => handleNavClick("/dashboard", e)}
            className="flex items-center gap-2.5 min-w-0 group"
            title="9Router"
          >
            <div className="flex items-center justify-center size-8 shrink-0 rounded-xl bg-white/[0.08] border border-white/[0.14] text-text-main shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] group-hover:bg-white/[0.12] transition-colors">
              <span className="material-symbols-outlined text-[18px] text-[#85a6ff]">radar</span>
            </div>
            {!isCompact && (
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-[15px] font-bold tracking-tight text-text-main truncate">
                  9Router
                </span>
                <span className="text-[10px] font-mono text-text-subtle">
                  v{APP_CONFIG.version}
                </span>
              </div>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng điều hướng"
              className="flex size-8 items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-white/[0.07] transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Thu gọn thanh bên"
                title="Thu gọn thanh bên"
                className="flex size-7 items-center justify-center rounded-lg text-text-subtle hover:text-text-main hover:bg-white/[0.07] transition-colors"
              >
                <span className="material-symbols-outlined text-[17px]">left_panel_close</span>
              </button>
            )
          )}
        </div>

        {/* Navigation Sections */}
        <nav
          ref={navRef}
          className="relative flex-1 overflow-y-auto overflow-x-hidden py-3 px-2.5 custom-scrollbar"
        >
          <SidebarLiquidPill
            navRef={navRef}
            itemRefs={itemRefs}
            activeHref={activeHref}
            isCompact={isCompact}
            isMobileDrawer={isMobileDrawer}
            onReady={handleLiquidReady}
          />
          <div className="relative z-10 space-y-4">
            {NAV_SECTIONS.map((section) => {
              const visibleItems = section.items.filter(
                (item) => !item.requiresTranslator || enableTranslator
              );
              return (
                <div key={section.id} className="space-y-0.5">
                  {!isCompact && (
                    <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-text-subtle">
                      {section.label}
                    </p>
                  )}
                  {visibleItems.map((item) => {
                    const active = item.href === activeHref;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        ref={(el) => {
                          if (el) itemRefs.current.set(item.href, el);
                          else itemRefs.current.delete(item.href);
                        }}
                        aria-current={active ? "page" : undefined}
                        title={isCompact ? item.label : undefined}
                        onMouseEnter={() => scheduleHoverPrefetch(item.href)}
                        onMouseLeave={cancelHoverPrefetch}
                        onFocus={() => prefetchRoute(item.href, { warmData: true })}
                        onPointerDown={() => {
                          cancelHoverPrefetch();
                          prefetchRoute(item.href, { warmData: true });
                        }}
                        onClick={(e) => handleNavClick(item.href, e)}
                        className={cn(
                          "group relative flex items-center rounded-full text-[13px] font-medium transition-colors duration-200 outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-300/45",
                          isCompact ? "justify-center size-10 mx-auto" : "gap-2.5 px-3 py-2",
                          active
                            ? liquidReady
                              ? "border border-transparent text-text-main"
                              : "bg-gradient-to-r from-violet-500/[0.14] via-indigo-500/[0.08] to-transparent text-text-main border border-violet-300/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_18px_-8px_rgba(99,102,241,0.35)]"
                            : "border border-transparent text-text-muted hover:text-text-main hover:bg-white/[0.045] hover:border-white/[0.07]"
                        )}
                      >
                        <span
                          className={cn(
                            "material-symbols-outlined text-[18px] transition-colors duration-200 shrink-0",
                            active ? "text-violet-300" : "text-text-subtle group-hover:text-text-main"
                          )}
                        >
                          {item.icon}
                        </span>
                        {!isCompact && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </nav>

        {/* Footer: Expand Button (when collapsed) / Update & Local Port */}
        <div className="shrink-0 border-t border-white/[0.07] p-2.5 space-y-2">
          {updateInfo?.hasUpdate && (
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              title={`Có bản cập nhật v${updateInfo.latestVersion}`}
              className={cn(
                "w-full flex items-center rounded-xl border border-[#6c93ff]/30 bg-[#6c93ff]/12 text-[#b8cdff] hover:bg-[#6c93ff]/20 transition-colors",
                isCompact ? "justify-center size-10 mx-auto" : "gap-2 px-3 py-2 text-xs font-medium"
              )}
            >
              <span className="material-symbols-outlined text-[16px]">upgrade</span>
              {!isCompact && (
                <span className="truncate">Cập nhật v{updateInfo.latestVersion}</span>
              )}
            </button>
          )}

          {isCompact ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Mở rộng thanh bên"
              title="Mở rộng thanh bên"
              className="flex size-10 mx-auto items-center justify-center rounded-xl text-text-muted hover:text-text-main hover:bg-white/[0.06] transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_open</span>
            </button>
          ) : (
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl glass-well text-[11px] text-text-muted">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-1.5 rounded-full bg-violet-400/85 shadow-[0_0_6px_rgba(139,92,246,0.55)] shrink-0" />
                <span className="font-mono tabular-nums truncate">127.0.0.1:20128</span>
              </div>
              <span className="text-[10px] text-violet-300/80 font-medium shrink-0">Live</span>
            </div>
          )}
        </div>
      </aside>

      <AutoUpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        latestVersion={updateInfo?.latestVersion}
        currentVersion={APP_CONFIG.version}
      />

      {(isUpdating || isDisconnected) && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <ShutdownModal
            isDisconnected={isDisconnected}
            shutdownCountdown={shutdownCountdown}
            installCmd={INSTALL_CMD}
            copied={copied}
            onCopy={() => copy(INSTALL_CMD)}
            onCancel={handleCancelUpdate}
            onCopyAndShutdown={handleCopyAndShutdown}
          />
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  collapsed: PropTypes.bool,
  onToggleCollapse: PropTypes.func,
  onClose: PropTypes.func,
};

function ShutdownModal({
  isDisconnected,
  shutdownCountdown,
  installCmd,
  copied,
  onCopy,
  onCancel,
  onCopyAndShutdown,
}) {
  if (isDisconnected) {
    return (
      <div className="w-full max-w-md rounded-2xl glass-elevated p-6 text-center space-y-4">
        <div className="size-12 mx-auto rounded-2xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center text-purple-200">
          <span className="material-symbols-outlined text-[24px]">power_settings_new</span>
        </div>
        <h3 className="text-base font-semibold text-text-main">9Router đã dừng để cập nhật</h3>
        <p className="text-xs text-text-muted">
          Chạy lệnh sau trong terminal rồi khởi động lại 9Router:
        </p>
        <div className="flex items-center gap-2 p-2.5 rounded-xl glass-well">
          <code className="flex-1 text-left font-mono text-xs text-text-main truncate">
            {installCmd}
          </code>
          <Button size="sm" variant="secondary" onClick={onCopy}>
            {copied ? "Đã chép" : "Chép"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-2xl glass-elevated p-6 space-y-4">
      <h3 className="text-base font-semibold text-text-main">
        Đang dừng máy chủ sau {shutdownCountdown}s
      </h3>
      <p className="text-xs text-text-muted">
        Lệnh cài đặt đã được chép vào clipboard. Bạn có thể hủy nếu chưa muốn dừng ngay.
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Hủy
        </Button>
        <Button size="sm" variant="primary" onClick={onCopyAndShutdown}>
          {copied ? "Đã chép lệnh" : "Chép lệnh & Dừng"}
        </Button>
      </div>
    </div>
  );
}

export default memo(Sidebar);
