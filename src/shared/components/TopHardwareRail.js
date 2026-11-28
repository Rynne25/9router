"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { fetchWithCache, fetchJson, subscribeCache } from "@/shared/utils/swrCache";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { useNotificationStore } from "@/store/notificationStore";
import { useConsoleDrawerStore } from "@/store/consoleDrawerStore";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";
import { getActiveWorkspace, isPathActive } from "./FloatingBottomDock";

const MITM_KEY = "/api/cli-tools/antigravity-mitm";
const HEADROOM_KEY = "/api/headroom/status";
const PROVIDERS_KEY = "/api/providers";
const POLL_MS = 15000;
const BAD_STATUS = new Set(["error", "unavailable", "expired", "failed"]);

function useCachedStatus(key, ttlMs) {
  const [data, setData] = useState(null);
  const refresh = useCallback(
    (force = false) =>
      fetchWithCache(key, () => fetchJson(key), { ttlMs, force })
        .then((d) => d && setData(d))
        .catch(() => {}),
    [key, ttlMs]
  );

  useEffect(() => {
    refresh(false);
    const unsub = subscribeCache(key, (d) => setData(d));
    const timer = setInterval(() => {
      if (!document.hidden) refresh(true);
    }, POLL_MS);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [key, refresh]);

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
            ? "bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.75)]"
            : "bg-white/25"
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
        "flex h-6 items-center gap-1.5 rounded-md border px-2 font-mono text-[10px] uppercase tracking-wider transition-all active:translate-y-px disabled:cursor-wait",
        on
          ? "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          : "border-white/[0.08] bg-white/[0.03] text-white/50 hover:text-white/80"
      )}
    >
      <Led on={on} busy={busy} />
      <span>{label}</span>
      <span className="text-white/35">{port}</span>
    </button>
  );
}

export default function TopHardwareRail({ onMenuClick }) {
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

  const connections = Array.isArray(providers?.connections) ? providers.connections : [];
  const total = connections.length;
  const healthy = connections.filter(
    (c) => c.isActive !== false && !BAD_STATUS.has(c.testStatus)
  ).length;
  const pct = total ? Math.round((healthy / total) * 100) : 0;

  const workspace = getActiveWorkspace(pathname);
  const tabs = workspace?.tabs ?? [];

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
    <header className="relative z-30 flex h-10 shrink-0 items-center gap-3 border-b border-white/[0.07] bg-[#0A0B0E]/90 px-3 backdrop-blur-md">
      {/* Left: breadcrumb + workspace sub-tabs */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="flex size-7 items-center justify-center rounded-md text-white/60 hover:bg-white/[0.06] hover:text-white lg:hidden"
        >
          <span className="material-symbols-outlined text-[18px]">menu</span>
        </button>
        <Link
          href="/dashboard"
          prefetch={false}
          className="shrink-0 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80"
        >
          9Router
        </Link>
        {workspace && (
          <>
            <span className="text-white/20">/</span>
            <span className="shrink-0 text-[11px] text-white/55">{workspace.label}</span>
          </>
        )}
        <nav aria-label="Workspace tabs" className="custom-scrollbar ml-1 hidden min-w-0 items-center gap-0.5 overflow-x-auto md:flex">
          {tabs.length > 1 &&
            tabs.map((t) => {
              const active = isPathActive(pathname, t.href, t.exact);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  prefetch={false}
                  onClick={() => playHudSound("click")}
                  className={cn(
                    "shrink-0 rounded px-2 py-1 text-[11px] transition-colors",
                    active ? "bg-white/[0.08] text-white" : "text-white/45 hover:text-white/80"
                  )}
                >
                  {t.label}
                </Link>
              );
            })}
        </nav>
      </div>

      {/* Center: Raycast-style command bar */}
      <button
        type="button"
        onClick={() => {
          playHudSound("click");
          openCommandPalette();
        }}
        aria-label="Open command palette"
        className="flex h-7 w-[min(34vw,360px)] shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-left text-white/45 transition-colors hover:border-white/[0.16] hover:text-white/75"
      >
        <span className="material-symbols-outlined text-[15px]">search</span>
        <span className="flex-1 truncate text-[11px]">Search or run a command…</span>
        <kbd className="rounded border border-white/10 bg-white/[0.05] px-1 font-mono text-[10px] text-white/50">⌘K</kbd>
      </button>

      {/* Right: tactile toggles, telemetry, console */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <RailToggle
          label="MITM"
          port=":443"
          on={mitmOn}
          busy={busy.mitm}
          onClick={toggleMitm}
          title={mitmOn ? "MITM live on :443 — click to stop" : "MITM standby — click to start"}
        />
        <RailToggle
          label="Headroom"
          port=":8787"
          on={headroomOn}
          busy={busy.headroom}
          onClick={toggleHeadroom}
          title={headroomOn ? "Headroom live on :8787 — click to stop" : "Headroom off — click to start"}
        />
        <span
          className="hidden h-6 items-center rounded-md border border-white/[0.08] px-2 font-mono text-[10px] tabular-nums text-white/60 xl:flex"
          title="Healthy connections / total · health %"
        >
          {healthy}/{total} · {pct}%
        </span>
        <button
          type="button"
          onClick={() => {
            playHudSound("toggle");
            toggleConsole();
          }}
          aria-pressed={consoleOpen}
          aria-label="Toggle live console"
          title="Live Console (Ctrl+`)"
          className={cn(
            "flex h-6 items-center rounded-md border px-2 font-mono text-[10px] transition-all active:translate-y-px",
            consoleOpen
              ? "border-emerald-400/30 bg-emerald-400/[0.08] text-emerald-200"
              : "border-white/[0.08] bg-white/[0.03] text-white/55 hover:text-white/85"
          )}
        >
          [&gt;_]
        </button>
      </div>
    </header>
  );
}
