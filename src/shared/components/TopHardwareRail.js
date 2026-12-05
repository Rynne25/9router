"use client";

import { memo, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { fetchWithCache, fetchJson, getCachedData, setCachedData, subscribeCache } from "@/shared/utils/swrCache";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { useTheme } from "@/shared/hooks/useTheme";
import { useNotificationStore } from "@/store/notificationStore";
import { useConsoleDrawerStore } from "@/store/consoleDrawerStore";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const MITM_KEY = "/api/cli-tools/antigravity-mitm";
const HEADROOM_KEY = "/api/headroom/status";
const PROVIDERS_KEY = "/api/providers?summary=true";
const RAIL_SESSION_PREFIX = "9r_rail_cache:";
const RAIL_LOCAL_EVENT = "9r-rail-cache-update";
const POLL_MS = 30000;
const BAD_STATUS = new Set(["error", "unavailable", "expired", "failed"]);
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
  const toStore = key === PROVIDERS_KEY && Array.isArray(data.connections)
    ? {
        connections: data.connections.map((c) => ({
          id: c.id,
          isActive: c.isActive,
          testStatus: c.testStatus,
        })),
      }
    : data;
  const serialized = JSON.stringify(toStore);
  if (railSerializedCache.get(key) === serialized) return false;
  railSerializedCache.set(key, serialized);
  railSnapshotCache.set(key, toStore);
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
  { match: (p) => p?.startsWith("/dashboard/mitm"), title: "Proxy MITM", group: "Điều khiển", icon: "security" },
  { match: (p) => p?.startsWith("/dashboard/token-saver"), title: "Tiết kiệm Token", group: "Điều khiển", icon: "savings" },
  { match: (p) => p?.startsWith("/dashboard/providers/aistudio2api"), title: "AIStudio2API", group: "Tài khoản & Model", icon: "auto_awesome" },
  { match: (p) => p?.startsWith("/dashboard/providers/antigravity"), title: "Tài khoản Antigravity", group: "Tài khoản & Model", icon: "manage_accounts" },
  { match: (p) => p?.startsWith("/dashboard/providers"), title: "Nhà cung cấp", group: "Tài khoản & Model", icon: "dns" },
  { match: (p) => p?.startsWith("/dashboard/combos"), title: "Kết hợp Model", group: "Tài khoản & Model", icon: "layers" },
  { match: (p) => p?.startsWith("/dashboard/quota"), title: "Bảng Quota", group: "Tài khoản & Model", icon: "data_usage" },
  { match: (p) => p?.startsWith("/dashboard/endpoint"), title: "Endpoint & API Key", group: "Kết nối & Hệ thống", icon: "api" },
  { match: (p) => p?.startsWith("/dashboard/cli-tools"), title: "Công cụ CLI", group: "Kết nối & Hệ thống", icon: "terminal" },
  { match: (p) => p?.startsWith("/dashboard/proxy-pools"), title: "Proxy Pool", group: "Kết nối & Hệ thống", icon: "lan" },
  { match: (p) => p?.startsWith("/dashboard/usage"), title: "Thống kê", group: "Kết nối & Hệ thống", icon: "bar_chart" },
  { match: (p) => p?.startsWith("/dashboard/console-log"), title: "Nhật ký Console", group: "Kết nối & Hệ thống", icon: "monitor" },
  { match: (p) => p?.startsWith("/dashboard/skills"), title: "Kỹ năng Agent", group: "Kết nối & Hệ thống", icon: "extension" },
  { match: (p) => p?.startsWith("/dashboard/profile"), title: "Cài đặt", group: "Kết nối & Hệ thống", icon: "settings" },
  { match: (p) => p?.startsWith("/dashboard/media-providers"), title: "Media Providers", group: "Kết nối & Hệ thống", icon: "perm_media" },
  { match: (p) => p?.startsWith("/dashboard/translator"), title: "Trình dịch", group: "Kết nối & Hệ thống", icon: "translate" },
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
    return () => {
      clearInterval(timer);
    };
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
          ? "animate-pulse bg-amber-400"
          : on
            ? "bg-emerald-400 shadow-[0_0_8px_1px_rgba(52,211,153,0.85)]"
            : "bg-slate-500/60"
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
        "flex h-7.5 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] disabled:cursor-wait cursor-pointer",
        on
          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
          : "border-border bg-surface text-text-muted hover:border-border hover:bg-surface-2 hover:text-text-main"
      )}
    >
      <Led on={on} busy={busy} />
      <span>{label}</span>
      <span className={cn("font-mono tabular-nums text-[10px] shrink-0", on ? "text-emerald-600/80 dark:text-emerald-200/80" : "text-text-subtle")}>
        {port}
      </span>
    </button>
  );
}

function TopHardwareRail({ onMenuClick }) {
  const pathname = usePathname();
  const { openCommandPalette } = useHudPrefs();
  const { isDark, toggleTheme } = useTheme();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const consoleOpen = useConsoleDrawerStore((s) => s.open);
  const toggleConsole = useConsoleDrawerStore((s) => s.toggle);

  const [mitm, refreshMitm] = useCachedStatus(MITM_KEY, 30000);
  const [headroom, refreshHeadroom] = useCachedStatus(HEADROOM_KEY, 30000);
  const [providers] = useCachedStatus(PROVIDERS_KEY, 30000);
  const [busy, setBusy] = useState({ mitm: false, headroom: false });
  const [optimisticOn, setOptimisticOn] = useState({ mitm: null, headroom: null });

  const mitmOn = optimisticOn.mitm !== null ? optimisticOn.mitm : Boolean(mitm?.running);
  const headroomOn = optimisticOn.headroom !== null ? optimisticOn.headroom : Boolean(headroom?.running);

  const providersLoaded = providers !== null && providers !== undefined;
  const connections = Array.isArray(providers?.connections) ? providers.connections : [];
  const total = connections.length;
  const healthy = connections.filter(
    (c) => c.isActive !== false && !BAD_STATUS.has(c.testStatus)
  ).length;
  const pct = total ? Math.round((healthy / total) * 100) : 0;

  const pageMeta = resolvePageMeta(pathname);

  const healthBadgeStyle =
    !providersLoaded || total === 0
      ? "border-white/[0.10] bg-white/[0.04] text-slate-300"
      : pct >= 80
        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
        : pct >= 50
          ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
          : "border-rose-400/30 bg-rose-400/10 text-rose-300";

  const runToggle = async (id, on, request, refresh) => {
    playHudSound("toggle");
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
    <header className="relative z-30 flex h-13 shrink-0 items-center justify-between gap-3 px-4 sm:px-5 pt-2 pb-1">
      {/* Left: Liquid Glass Page Icon + Clean Title */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Mở menu điều hướng"
          className="flex size-8 items-center justify-center rounded-full text-text-main hover:bg-surface-2 min-[460px]:hidden transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface-2 border border-border text-text-main shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
            <span className="material-symbols-outlined text-[16px]">{pageMeta.icon}</span>
          </div>
          <h1 className="truncate text-[15px] font-bold tracking-tight text-text-main">
            {pageMeta.title}
          </h1>
        </div>
      </div>

      {/* Center: Clean Liquid Glass Search Pill */}
      <button
        type="button"
        onClick={() => {
          playHudSound("click");
          openCommandPalette();
        }}
        aria-label="Mở bảng lệnh nhanh"
        className="flex h-8.5 min-w-[150px] flex-1 max-w-[280px] shrink items-center gap-2 rounded-full v25-well px-3.5 text-left text-text-muted transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-border hover:text-text-main cursor-pointer"
      >
        <span className="material-symbols-outlined text-[15px] text-text-subtle shrink-0">search</span>
        <span className="flex-1 truncate text-xs">Tìm nhanh…</span>
        <kbd className="rounded-md border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-muted shrink-0">
          ⌘K
        </kbd>
      </button>

      {/* Right: Functional Hardware Toggles + Theme Glass Switch + Live Console */}
      <div className="flex flex-1 shrink-0 items-center justify-end gap-2 whitespace-nowrap">
        <div className="hidden sm:flex items-center gap-1.5 shrink-0 whitespace-nowrap">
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
          onClick={() => {
            playHudSound("toggle");
            toggleTheme();
          }}
          aria-label={isDark ? "Chuyển sang Light Liquid Glass" : "Chuyển sang Dark Spatial Glass"}
          title={isDark ? "Chuyển sang kính sáng (Light Glass)" : "Chuyển sang kính tối (Dark Glass)"}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text-main transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95 cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
        >
          <span className="material-symbols-outlined text-[16px]">
            {isDark ? "light_mode" : "dark_mode"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            playHudSound("toggle");
            toggleConsole();
          }}
          aria-pressed={consoleOpen}
          aria-label="Bật tắt Live Console"
          title="Live Console (Ctrl+`)"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95 cursor-pointer",
            consoleOpen
              ? "v25-card-cobalt text-white"
              : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text-main shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
          )}
        >
          <span className="material-symbols-outlined text-[15px]">terminal</span>
        </button>
      </div>
    </header>
  );
}

export default memo(TopHardwareRail);
