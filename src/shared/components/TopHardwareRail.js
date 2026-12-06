"use client";

import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { fetchWithCache, fetchJson, getCachedData, setCachedData, subscribeCache } from "@/shared/utils/swrCache";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { useNotificationStore } from "@/store/notificationStore";
import { useConsoleDrawerStore } from "@/store/consoleDrawerStore";
import { cn } from "@/shared/utils/cn";

const MITM_KEY = "/api/cli-tools/antigravity-mitm";
const HEADROOM_KEY = "/api/headroom/status";
const WATCHDOG_KEY = "/api/watchdog/status";
const WATCHDOG_NOTIFIED_KEY = "9r_watchdog_last_notified";
const RAIL_SESSION_PREFIX = "9r_rail_cache:";
const RAIL_LOCAL_EVENT = "9r-rail-cache-update";
const POLL_MS = 30000;
const railSnapshotCache = new Map();
const railSerializedCache = new Map();

function readRailSessionCache(key) {
  if (railSnapshotCache.has(key)) return railSnapshotCache.get(key);
  const mem = getCachedData(key);
  if (mem !== undefined) {
    railSnapshotCache.set(key, mem);
    return mem;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${RAIL_SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    railSnapshotCache.set(key, parsed);
    setCachedData(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeRailSessionCache(key, data) {
  if (!data || typeof data !== "object") return false;
  const serialized = JSON.stringify(data);
  if (railSerializedCache.get(key) === serialized) return false;
  railSerializedCache.set(key, serialized);
  railSnapshotCache.set(key, data);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(`${RAIL_SESSION_PREFIX}${key}`, serialized);
      window.dispatchEvent(new CustomEvent(RAIL_LOCAL_EVENT, { detail: key }));
    } catch {
      /* ignore storage quota errors */
    }
  }
  return true;
}

const PAGE_META = [
  { match: (p) => p === "/dashboard", title: "Tổng quan", group: "Điều khiển", icon: "dashboard" },
  { match: (p) => p?.startsWith("/dashboard/watchdog"), title: "Giám sát AI", group: "Điều khiển", icon: "health_and_safety" },
  { match: (p) => p?.startsWith("/dashboard/mitm"), title: "Proxy MITM", group: "Điều khiển", icon: "security" },
  { match: (p) => p?.startsWith("/dashboard/token-saver"), title: "Tiết kiệm Token", group: "Điều khiển", icon: "bolt" },
  { match: (p) => p?.startsWith("/dashboard/providers/aistudio2api"), title: "AIStudio2API", group: "Tài khoản & Model", icon: "auto_awesome" },
  { match: (p) => p?.startsWith("/dashboard/providers/antigravity"), title: "Antigravity", group: "Tài khoản & Model", icon: "manage_accounts" },
  { match: (p) => p?.startsWith("/dashboard/providers"), title: "Nhà cung cấp", group: "Tài khoản & Model", icon: "dns" },
  { match: (p) => p?.startsWith("/dashboard/combos"), title: "Combos", group: "Tài khoản & Model", icon: "layers" },
  { match: (p) => p?.startsWith("/dashboard/quota"), title: "Bảng Quota", group: "Tài khoản & Model", icon: "data_usage" },
  { match: (p) => p?.startsWith("/dashboard/endpoint"), title: "Endpoint & API Key", group: "Hệ thống & Công cụ", icon: "api" },
  { match: (p) => p?.startsWith("/dashboard/cli-tools"), title: "Công cụ CLI", group: "Hệ thống & Công cụ", icon: "terminal" },
  { match: (p) => p?.startsWith("/dashboard/proxy-pools"), title: "Proxy Pool", group: "Hệ thống & Công cụ", icon: "lan" },
  { match: (p) => p?.startsWith("/dashboard/usage"), title: "Thống kê", group: "Điều khiển", icon: "bar_chart" },
  { match: (p) => p?.startsWith("/dashboard/console-log"), title: "Nhật ký Console", group: "Hệ thống & Công cụ", icon: "monitor" },
  { match: (p) => p?.startsWith("/dashboard/skills"), title: "Kỹ năng Agent", group: "Hệ thống & Công cụ", icon: "extension" },
  { match: (p) => p?.startsWith("/dashboard/pxpipe"), title: "PXPIPE", group: "Hệ thống & Công cụ", icon: "compress" },
  { match: (p) => p?.startsWith("/dashboard/profile"), title: "Cài đặt", group: "Hệ thống & Công cụ", icon: "settings" },
  { match: (p) => p?.startsWith("/dashboard/media-providers"), title: "Web & Media", group: "Hệ thống & Công cụ", icon: "travel_explore" },
  { match: (p) => p?.startsWith("/dashboard/translator"), title: "Trình dịch", group: "Hệ thống & Công cụ", icon: "translate" },
  { match: (p) => p?.startsWith("/dashboard/basic-chat"), title: "Trò chuyện", group: "Điều khiển", icon: "chat" },
];

function resolvePageMeta(pathname) {
  return (
    PAGE_META.find((item) => item.match(pathname)) || {
      title: "Trung tâm 9Router",
      group: "Điều khiển",
      icon: "radar",
    }
  );
}

function useCachedStatus(key, ttlMs) {
  const subscribe = useCallback(
    (onStoreChange) => {
      const unsubSwr = subscribeCache(key, (d) => {
        if (d) {
          writeRailSessionCache(key, d);
          onStoreChange();
        }
      });
      const onLocal = (e) => {
        if (!e?.detail || e.detail === key) onStoreChange();
      };
      if (typeof window !== "undefined") {
        window.addEventListener(RAIL_LOCAL_EVENT, onLocal);
      }
      return () => {
        unsubSwr();
        if (typeof window !== "undefined") {
          window.removeEventListener(RAIL_LOCAL_EVENT, onLocal);
        }
      };
    },
    [key]
  );

  const getSnapshot = useCallback(() => readRailSessionCache(key), [key]);
  const getServerSnapshot = useCallback(() => null, []);

  const data = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const refresh = useCallback(
    (force = false) => {
      const url = force
        ? `${key}${key.includes("?") ? "&" : "?"}refresh=1`
        : key;
      const options = force ? { cache: "no-store" } : undefined;
      return fetchWithCache(key, () => fetchJson(url, options), { ttlMs, force })
        .catch(() => {});
    },
    [key, ttlMs]
  );

  useEffect(() => {
    refresh(false);
    const timer = setInterval(() => {
      if (!document.hidden) refresh(false);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return [data, refresh];
}

function Led({ on, busy }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-1.5 rounded-full transition-all",
        busy
          ? "animate-pulse bg-violet-300"
          : on
            ? "bg-violet-400 shadow-[0_0_6px_rgba(139,92,246,0.55)]"
            : "bg-slate-500/70"
      )}
    />
  );
}

function RailToggle({ label, port, on, busy, onClick, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-pressed={on}
      title={title}
      className={cn(
        "flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-3 text-[11px] font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-wait",
        on
          ? "border-violet-300/24 bg-gradient-to-r from-violet-500/[0.13] via-indigo-500/[0.08] to-transparent text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-violet-500/[0.18]"
          : "border-white/[0.08] bg-white/[0.035] text-text-muted hover:border-white/[0.15] hover:bg-white/[0.07] hover:text-text-main"
      )}
    >
      <Led on={on} busy={busy} />
      <span>{label}</span>
      <span className={cn("font-mono tabular-nums text-[10px]", on ? "text-violet-200/85" : "text-text-subtle")}>
        {port}
      </span>
    </button>
  );
}

function TopHardwareRail({ onMenuClick }) {
  const pathname = usePathname();
  const { openCommandPalette } = useHudPrefs();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const consoleOpen = useConsoleDrawerStore((s) => s.open);
  const toggleConsole = useConsoleDrawerStore((s) => s.toggle);

  const [mitm, refreshMitm] = useCachedStatus(MITM_KEY, 30000);
  const [headroom, refreshHeadroom] = useCachedStatus(HEADROOM_KEY, 30000);
  const [watchdog] = useCachedStatus(WATCHDOG_KEY, 30000);
  const [busy, setBusy] = useState({ mitm: false, headroom: false });
  const [optimisticOn, setOptimisticOn] = useState({ mitm: null, headroom: null });
  const lastNotifiedRef = useRef(null);

  const mitmOn = optimisticOn.mitm !== null ? optimisticOn.mitm : Boolean(mitm?.running);
  const headroomOn = optimisticOn.headroom !== null ? optimisticOn.headroom : Boolean(headroom?.running);

  const wdSummary = watchdog?.summary || null;
  const wdLive = watchdog?.live || null;
  const wdOpenCount = Number(wdSummary?.openCount || 0);
  const wdSeverity =
    wdSummary?.highestSeverity && wdSummary.highestSeverity !== "ok"
      ? wdSummary.highestSeverity
      : wdLive?.severity || "ok";

  useEffect(() => {
    const latestOpen = wdSummary?.latestOpen;
    if (!latestOpen?.id || latestOpen.severity === "ok") return;
    if (lastNotifiedRef.current === null && typeof window !== "undefined") {
      try {
        lastNotifiedRef.current = window.sessionStorage.getItem(WATCHDOG_NOTIFIED_KEY) || "";
      } catch {
        lastNotifiedRef.current = "";
      }
    }
    if (lastNotifiedRef.current === latestOpen.id) return;
    lastNotifiedRef.current = latestOpen.id;
    try {
      window.sessionStorage.setItem(WATCHDOG_NOTIFIED_KEY, latestOpen.id);
    } catch {
      /* ignore */
    }
    if (!pathname?.startsWith("/dashboard/watchdog")) {
      addNotification({
        type: latestOpen.severity === "critical" ? "error" : "warning",
        title: "Giám sát AI 9Router",
        message: latestOpen.title,
      });
    }
  }, [wdSummary?.latestOpen, pathname, addNotification]);

  const pageMeta = resolvePageMeta(pathname);

  const runToggle = async (id, on, request, refresh) => {
    setOptimisticOn((o) => ({ ...o, [id]: !on }));
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const res = await request(on);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      await refresh(true);
    } catch (error) {
      setOptimisticOn((o) => ({ ...o, [id]: null }));
      addNotification({ type: "error", title: id.toUpperCase(), message: error.message });
    } finally {
      setOptimisticOn((o) => ({ ...o, [id]: null }));
      setBusy((b) => ({ ...b, [id]: false }));
    }
  };

  const toggleMitm = () =>
    runToggle(
      "mitm",
      mitmOn,
      (on) =>
        fetch(MITM_KEY, {
          method: on ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }),
      refreshMitm
    );

  const toggleHeadroom = () =>
    runToggle(
      "headroom",
      headroomOn,
      (on) => fetch(`/api/headroom/${on ? "stop" : "start"}`, { method: "POST" }),
      refreshHeadroom
    );

  return (
    <header
      data-i18n-skip="true"
      className="absolute top-0 inset-x-0 z-40 flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6 glass-topbar"
    >
      {/* Left: Mobile Menu + Single Semantic H1 with Group Context */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Mở menu điều hướng"
          className="flex size-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-text-main hover:bg-white/[0.09] md:hidden transition-colors"
        >
          <span className="material-symbols-outlined text-[19px]">menu</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] border border-white/[0.12] text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <span className="material-symbols-outlined text-[16px]">{pageMeta.icon}</span>
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="hidden lg:inline text-xs text-text-subtle shrink-0">
              {pageMeta.group}
            </span>
            <span className="hidden lg:inline text-xs text-white/20 shrink-0">/</span>
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-text-main">
              {pageMeta.title}
            </h1>
          </div>
        </div>
      </div>

      {/* Center: Recessed Smoked Search Pill */}
      <button
        type="button"
        onClick={openCommandPalette}
        aria-label="Mở bảng lệnh nhanh"
        className="flex h-8.5 min-w-[140px] flex-1 max-w-[300px] items-center gap-2 rounded-xl glass-well px-3 text-left text-text-muted transition-all duration-150 hover:border-white/[0.16] hover:text-text-main"
      >
        <span className="material-symbols-outlined text-[15px] text-text-subtle shrink-0">search</span>
        <span className="flex-1 truncate text-xs">Tìm nhanh lệnh hoặc trang…</span>
        <kbd className="rounded-md border border-white/[0.10] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-text-muted shrink-0">
          ⌘K
        </kbd>
      </button>

      {/* Right: Live Watchdog Pill + Hardware Toggles + Console Drawer */}
      <div className="flex flex-1 shrink-0 items-center justify-end gap-2 whitespace-nowrap">
        <Link
          href="/dashboard/watchdog"
          title={
            wdOpenCount > 0
              ? `Giám sát AI: ${wdOpenCount} sự cố đang mở — nhấn để xem chi tiết`
              : wdSeverity === "ok"
                ? "Giám sát AI: Hệ thống ổn định"
                : "Giám sát AI: Phát hiện cảnh báo mới"
          }
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition-all duration-150",
            wdSeverity === "critical"
              ? "border-rose-400/25 bg-rose-500/[0.09] text-rose-200 shadow-[inset_0_1px_0_rgba(253,164,175,0.12)] hover:bg-rose-500/16"
              : wdSeverity === "warning"
                ? "border-violet-400/25 bg-violet-500/[0.10] text-violet-200 shadow-[inset_0_1px_0_rgba(221,214,254,0.12)] hover:bg-violet-500/16"
                : "border-white/[0.08] bg-white/[0.035] text-text-muted hover:border-violet-300/22 hover:bg-white/[0.07] hover:text-text-main"
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 rounded-full shrink-0",
              wdSeverity === "critical"
                ? "animate-pulse bg-rose-400/90"
                : wdSeverity === "warning"
                  ? "bg-violet-300"
                  : "bg-violet-400/80"
            )}
          />
          <span className="hidden xl:inline">Giám sát AI</span>
          <span className="xl:hidden">AI</span>
          {wdOpenCount > 0 && (
            <span
              className={cn(
                "rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums",
                wdSeverity === "critical"
                  ? "bg-rose-500/20 text-rose-200"
                  : "bg-violet-500/20 text-violet-200"
              )}
            >
              {wdOpenCount}
            </span>
          )}
        </Link>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <RailToggle
            label="MITM"
            port=":443"
            on={mitmOn}
            busy={busy.mitm}
            onClick={toggleMitm}
            title={mitmOn ? "MITM đang chạy trên :443 — nhấn để dừng" : "MITM đang chờ — nhấn để bật"}
          />
          <RailToggle
            label="Headroom"
            port=":8787"
            on={headroomOn}
            busy={busy.headroom}
            onClick={toggleHeadroom}
            title={headroomOn ? "Headroom đang chạy trên :8787 — nhấn để dừng" : "Headroom đang tắt — nhấn để bật"}
          />
        </div>

        <button
          type="button"
          onClick={toggleConsole}
          aria-pressed={consoleOpen}
          aria-label="Bật tắt Live Console"
          title="Live Console (Ctrl+`)"
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 active:scale-95",
            consoleOpen
              ? "border-violet-300/25 bg-violet-500/[0.15] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
              : "border-white/[0.08] bg-white/[0.035] text-text-muted hover:border-white/[0.15] hover:bg-white/[0.07] hover:text-text-main"
          )}
        >
          <span className="material-symbols-outlined text-[16px]">terminal</span>
        </button>
      </div>
    </header>
  );
}

export default memo(TopHardwareRail);
