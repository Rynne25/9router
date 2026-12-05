"use client";

import { memo, useState, useEffect, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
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
};

const IS_DEV = process.env.NODE_ENV === "development";

const PRIMARY_RAIL_ITEMS = [
  { href: "/dashboard", label: "Tổng quan", icon: "home", exact: true },
  { href: "/dashboard/mitm", label: "Proxy MITM", icon: "shield" },
  { href: "/dashboard/providers", label: "Nhà cung cấp", icon: "dns" },
  { href: "/dashboard/providers/aistudio2api", label: "AIStudio2API", icon: "auto_awesome" },
  { href: "/dashboard/quota", label: "Bảng Quota", icon: "donut_large" },
  { href: "/dashboard/combos", label: "Combos", icon: "layers" },
  { href: "/dashboard/usage", label: "Thống kê", icon: "bar_chart" },
  { href: "/dashboard/token-saver", label: "Tiết kiệm Token", icon: "bolt" },
];

const EXTRA_DRAWER_ITEMS = [
  { href: "/dashboard/providers/antigravity", label: "Antigravity", icon: "manage_accounts" },
  { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "api" },
  { href: "/dashboard/cli-tools", label: "Công cụ CLI", icon: "terminal" },
  { href: "/dashboard/proxy-pools", label: "Proxy Pool", icon: "lan" },
  { href: "/dashboard/console-log", label: "Console", icon: "monitor" },
  { href: "/dashboard/skills", label: "Kỹ năng Agent", icon: "extension" },
  { href: "/dashboard/pxpipe", label: "PXPIPE", icon: "compress" },
  { href: "/dashboard/media-providers/web", label: "Web & Media", icon: "travel_explore" },
  { href: "/dashboard/profile", label: "Cài đặt", icon: "settings" },
  { href: "/dashboard/translator", label: "Trình dịch", icon: "translate", requiresTranslator: true },
];

function Sidebar({ onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const isMobileDrawer = Boolean(onClose);

  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [pendingState, setPendingState] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const { copied, copy } = useCopyToClipboard(2000);
  const shutdownTimerRef = useRef(null);
  const prefetchedRoutesRef = useRef(new Set());
  const hoverTimerRef = useRef(null);
  const moreMenuRef = useRef(null);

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
          if (data.hasUpdate) setUpdateInfo(data);
        })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const effectivePath = pendingHref || pathname;

  const isActive = (href, exact = false) => {
    if (!effectivePath) return false;
    if (exact || href === "/dashboard") {
      return effectivePath === "/dashboard";
    }
    if (href === "/dashboard/providers") {
      return (
        effectivePath.startsWith("/dashboard/providers") &&
        !effectivePath.startsWith("/dashboard/providers/aistudio2api")
      );
    }
    return effectivePath === href || effectivePath.startsWith(`${href}/`);
  };

  const handleNavClick = (href, e) => {
    const isModified =
      e && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    if (href && typeof href === "string" && href !== pathname && !isModified) {
      setPendingState({ href, from: pathname });
    }
    setMoreOpen(false);
    playHudSound("click");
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

  const visibleExtras = EXTRA_DRAWER_ITEMS.filter(
    (item) => !item.requiresTranslator || enableTranslator
  );
  const isExtraActive = visibleExtras.some((item) => isActive(item.href));

  // Mobile drawer keeps full labels for touch ergonomics
  if (isMobileDrawer) {
    return (
      <>
        <aside className="relative flex flex-col w-[264px] h-full lg-chrome select-none overflow-hidden rounded-r-3xl">
          <div className="h-14 flex items-center justify-between px-4 border-b border-border-subtle">
            <Link href="/dashboard" onClick={(e) => handleNavClick("/dashboard", e)} className="flex items-center gap-2.5">
              <div className="flex items-center justify-center size-8 rounded-xl v25-card-cobalt text-white">
                <span className="material-symbols-outlined text-[18px]">radar</span>
              </div>
              <span className="text-sm font-semibold text-text-main">9Router</span>
              <span className="text-[10px] font-mono text-text-muted">v{APP_CONFIG.version}</span>
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng điều hướng"
              className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-2 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-3 space-y-1 custom-scrollbar">
            {[...PRIMARY_RAIL_ITEMS, ...visibleExtras].map((item) => {
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(item.href, e)}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
                    active
                      ? "v25-card-cobalt text-white"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
                >
                  <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>
        <AutoUpdateModal
          isOpen={showUpdateModal}
          onClose={() => setShowUpdateModal(false)}
          latestVersion={updateInfo?.latestVersion}
          currentVersion={APP_CONFIG.version}
        />
      </>
    );
  }

  return (
    <>
      <aside
        aria-label="Thanh điều hướng nhanh"
        className="relative flex flex-col items-center justify-between w-[54px] py-2.5 px-1.5 rounded-full lg-chrome select-none"
      >
        {/* Primary 8 Navigation Icons */}
        <nav aria-label="Điều hướng chính" className="flex flex-col items-center gap-1.5">
          {PRIMARY_RAIL_ITEMS.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={IS_DEV ? false : true}
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                onMouseEnter={() => scheduleHoverPrefetch(item.href)}
                onMouseLeave={cancelHoverPrefetch}
                onFocus={() => prefetchRoute(item.href, { warmData: true })}
                onPointerDown={() => {
                  cancelHoverPrefetch();
                  prefetchRoute(item.href, { warmData: true });
                }}
                onClick={(e) => handleNavClick(item.href, e)}
                className={cn(
                  "group relative flex size-9.5 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95",
                  active
                    ? "v25-card-cobalt text-white"
                    : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                )}
              >
                <span className={cn("material-symbols-outlined text-[18px]", active && "fill-1")}>
                  {item.icon}
                </span>
                {/* Hover Tooltip */}
                <span className="pointer-events-none absolute left-[56px] z-50 whitespace-nowrap rounded-xl lg-chrome px-2.5 py-1 text-[11px] font-medium text-text-main opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* Divider */}
          <div className="my-0.5 h-[1px] w-5 bg-border" />

          {/* Settings */}
          <Link
            href="/dashboard/profile"
            prefetch={IS_DEV ? false : true}
            onClick={(e) => handleNavClick("/dashboard/profile", e)}
            aria-label="Cài đặt hệ thống"
            className={cn(
              "group relative flex size-9.5 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95",
              isActive("/dashboard/profile")
                ? "v25-card-cobalt text-white"
                : "text-text-muted hover:bg-surface-2 hover:text-text-main"
            )}
          >
            <span className="material-symbols-outlined text-[18px]">settings</span>
            <span className="pointer-events-none absolute left-[56px] z-50 whitespace-nowrap rounded-xl lg-chrome px-2.5 py-1 text-[11px] font-medium text-text-main opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              Cài đặt
            </span>
          </Link>

          {/* More Utilities Popover Trigger */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                playHudSound("click");
                setMoreOpen((v) => !v);
              }}
              aria-expanded={moreOpen}
              aria-label="Thêm công cụ"
              className={cn(
                "group relative flex size-9.5 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95 cursor-pointer",
                moreOpen || isExtraActive
                  ? "bg-surface-3 text-text-main border border-border"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined text-[18px]">apps</span>
              {!moreOpen && (
                <span className="pointer-events-none absolute left-[56px] z-50 whitespace-nowrap rounded-xl lg-chrome px-2.5 py-1 text-[11px] font-medium text-text-main opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  Mở rộng
                </span>
              )}
            </button>

            {moreOpen && (
              <div className="absolute left-[60px] bottom-0 z-50 w-64 rounded-[24px] glass-panel-elevated p-2.5 fade-in">
                <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-subtle">
                  Công cụ &amp; Hệ thống
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {visibleExtras.map((ext) => {
                    const extActive = isActive(ext.href);
                    return (
                      <Link
                        key={ext.href}
                        href={ext.href}
                        onClick={(e) => handleNavClick(ext.href, e)}
                        className={cn(
                          "flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-all duration-200",
                          extActive
                            ? "v25-card-cobalt text-white"
                            : "text-text-main hover:bg-surface-2"
                        )}
                      >
                        <span className={cn("material-symbols-outlined text-[16px]", extActive ? "text-white" : "text-text-muted")}>
                          {ext.icon}
                        </span>
                        <span className="truncate">{ext.label}</span>
                      </Link>
                    );
                  })}
                </div>
                <div className="mt-2 pt-2 border-t border-border-subtle">
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-subtle">
                    Media API
                  </div>
                  <div className="flex flex-wrap gap-1 px-1">
                    {MEDIA_PROVIDER_KINDS.filter((k) => ["image", "tts", "stt", "video"].includes(k.id)).map((kind) => (
                      <Link
                        key={kind.id}
                        href={`/dashboard/media-providers/${kind.id}`}
                        onClick={(e) => handleNavClick(`/dashboard/media-providers/${kind.id}`, e)}
                        className="rounded-lg bg-surface hover:bg-surface-2 border border-border-subtle px-2 py-1 text-[11px] text-text-main transition-colors"
                      >
                        {kind.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </nav>

        {updateInfo ? (
          <button
            type="button"
            onClick={() => {
              playHudSound("click");
              setShowUpdateModal(true);
            }}
            aria-label={`Cập nhật v${updateInfo.latestVersion}`}
            className="mt-1 flex size-8 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">system_update</span>
          </button>
        ) : null}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-6">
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
            <div className="text-center p-8 rounded-[22px] glass-panel-elevated max-w-md">
              <div className="flex items-center justify-center size-14 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 mx-auto mb-4">
                <span className="material-symbols-outlined text-[28px]">power_off</span>
              </div>
              <h2 className="text-lg font-semibold text-white mb-2">Mất kết nối máy chủ</h2>
              <p className="text-xs text-zinc-400 mb-5">Máy chủ proxy đã dừng hoạt động.</p>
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
  return (
    <div className="text-center p-8 rounded-[22px] glass-panel-elevated max-w-md w-full">
      <div className="flex items-center justify-center size-14 rounded-full bg-white/[0.08] text-white mx-auto mb-4">
        <span className="material-symbols-outlined text-[28px]">
          {isDisconnected ? "check_circle" : "system_update"}
        </span>
      </div>
      <h2 className="text-lg font-semibold text-white mb-2">
        {isDisconnected ? "Máy chủ đã dừng" : `Đang cập nhật v${latestVersion}`}
      </h2>
      {!isDisconnected && countdown > 0 ? (
        <p className="text-xs text-zinc-400 mb-4">
          Tự dừng sau {countdown}s...
        </p>
      ) : null}
      <div className="rounded-xl bg-black/50 border border-white/[0.08] p-3 font-mono text-xs text-zinc-200 mb-4 break-all">
        {installCmd}
      </div>
      <div className="flex justify-center gap-2">
        {!isDisconnected && (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Hủy
          </Button>
        )}
        <Button size="sm" onClick={onCopyAndShutdown}>
          {copied ? "Đã chép lệnh" : "Chép lệnh & Dừng"}
        </Button>
      </div>
    </div>
  );
}

export default memo(Sidebar);
