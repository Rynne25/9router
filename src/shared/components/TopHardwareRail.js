"use client";

import { memo, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { fetchWithCache, fetchJson, getCachedData, setCachedData, subscribeCache } from "@/shared/utils/swrCache";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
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
    (force = false) =>
      fetchWithCache(key, () => fetchJson(key), { ttlMs, force })
        .catch(() => {}),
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
        "flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-all active:scale-[0.97] disabled:cursor-wait",
        on
          ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300 shadow-[inset_0_1px_0_rgba(167,243,208,0.20),0_0_16px_-4px_rgba(52,211,153,0.4)]"
          : "border-white/[0.10] bg-white/[0.04] text-slate-300/75 hover:border-sky-400/30 hover:text-white"
      )}
    >
      <Led on={on} busy={busy} />
      <span>{label}</span>
      <span className={cn("font-mono tabular-nums text-[10px] shrink-0", on ? "text-emerald-200/80" : "text-slate-400")}>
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
  const [providers] = useCachedStatus(PROVIDERS_KEY, 30000);
  const [busy, setBusy] = useState({ mitm: false, headroom: false });

  const mitmOn = Boolean(mitm?.running);
  const headroomOn = Boolean(headroom?.running);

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
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const res = await request(on);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      await refresh(true);
    } catch (error) {
      addNotification({ type: "error", title: id.toUpperCase(), message: error.message });
    } finally {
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
    <header className="relative z-30 mx-3 mt-3 mb-1 flex h-12 shrink-0 items-center gap-3 rounded-2xl glass-panel-elevated transform-gpu isolate px-3.5">
      {/* Left: mobile drawer button + active Vietnamese page title */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Mở menu điều hướng"
          className="flex size-8 items-center justify-center rounded-xl text-slate-300 hover:bg-white/[0.08] hover:text-white lg:hidden transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="hidden sm:flex size-7 items-center justify-center rounded-lg bg-sky-400/12 border border-sky-400/25 text-sky-300 shrink-0">
            <span className="material-symbols-outlined text-[16px]">{pageMeta.icon}</span>
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-white">
              {pageMeta.title}
            </h1>
            <span className="hidden xl:inline text-xs text-slate-400 truncate">
              · {pageMeta.group}
            </span>
          </div>
        </div>
      </div>

      {/* Center: Raycast-style glass command bar */}
      <button
        type="button"
        onClick={() => {
          playHudSound("click");
          openCommandPalette();
        }}
        aria-label="Mở bảng lệnh nhanh"
        className="flex h-8 min-w-[140px] flex-1 max-w-[320px] shrink items-center gap-2 rounded-xl glass-well px-3 text-left text-slate-400 transition-all hover:border-sky-400/35 hover:text-slate-200 hover:shadow-[0_0_20px_-6px_rgba(56,189,248,0.35)]"
      >
        <span className="material-symbols-outlined text-[16px] text-sky-400/80 shrink-0">search</span>
        <span className="flex-1 truncate text-xs">Tìm nhanh trang hoặc lệnh…</span>
        <kbd className="rounded-md border border-white/[0.12] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 shrink-0">
          ⌘K
        </kbd>
      </button>

      {/* Right: crystalline MITM :443, Headroom :8787, health chip, Live Console */}
      <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 whitespace-nowrap">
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

        <span
          className={cn(
            "hidden h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] tabular-nums xl:flex",
            healthBadgeStyle
          )}
          title="Kết nối khỏe mạnh / tổng số · tỷ lệ sẵn sàng"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 rounded-full shrink-0",
              total === 0
                ? "bg-slate-400"
                : pct >= 80
                  ? "bg-emerald-400"
                  : pct >= 50
                    ? "bg-amber-400"
                    : "bg-rose-400"
            )}
          />
          <span className="whitespace-nowrap">
            {providersLoaded ? `${healthy}/${total} · ${pct}%` : "—/—"}
          </span>
        </span>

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
            "flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] transition-all active:scale-[0.97]",
            consoleOpen
              ? "border-sky-400/40 bg-sky-400/15 text-sky-200 shadow-[inset_0_1px_0_rgba(186,230,253,0.22),0_0_14px_-4px_rgba(56,189,248,0.45)]"
              : "border-white/[0.10] bg-white/[0.04] text-slate-300/80 hover:border-white/[0.20] hover:text-white"
          )}
        >
          <span className="material-symbols-outlined text-[15px] shrink-0">terminal</span>
          <span className="hidden md:inline text-[11px] font-sans font-medium">Console</span>
        </button>
      </div>
    </header>
  );
}

export default memo(TopHardwareRail);
