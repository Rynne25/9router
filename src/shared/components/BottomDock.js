"use client";

import { memo } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

const DOCK_GROUPS = [
  {
    id: "control",
    match: (p) =>
      p === "/dashboard" ||
      p?.startsWith("/dashboard/mitm") ||
      p?.startsWith("/dashboard/token-saver") ||
      p?.startsWith("/dashboard/profile"),
    tabs: [
      { href: "/dashboard", label: "Tổng quan", exact: true },
      { href: "/dashboard/mitm", label: "MITM" },
      { href: "/dashboard/token-saver", label: "Token Saver" },
      { href: "/dashboard/profile", label: "Cài đặt" },
    ],
  },
  {
    id: "fleet",
    match: (p) =>
      p?.startsWith("/dashboard/providers") ||
      p?.startsWith("/dashboard/combos") ||
      p?.startsWith("/dashboard/quota"),
    tabs: [
      { href: "/dashboard/providers", label: "Nhà cung cấp", excludePrefixes: ["/dashboard/providers/aistudio2api", "/dashboard/providers/antigravity"] },
      { href: "/dashboard/providers/antigravity", label: "Antigravity" },
      { href: "/dashboard/providers/aistudio2api", label: "AIStudio2API" },
      { href: "/dashboard/combos", label: "Combos" },
      { href: "/dashboard/quota", label: "Quota" },
    ],
  },
  {
    id: "system",
    match: (p) =>
      p?.startsWith("/dashboard/usage") ||
      p?.startsWith("/dashboard/cli-tools") ||
      p?.startsWith("/dashboard/endpoint") ||
      p?.startsWith("/dashboard/proxy-pools") ||
      p?.startsWith("/dashboard/console-log") ||
      p?.startsWith("/dashboard/skills") ||
      p?.startsWith("/dashboard/media-providers") ||
      p?.startsWith("/dashboard/pxpipe"),
    tabs: [
      { href: "/dashboard/usage", label: "Thống kê" },
      { href: "/dashboard/cli-tools", label: "CLI Tools" },
      { href: "/dashboard/endpoint", label: "Endpoint" },
      { href: "/dashboard/proxy-pools", label: "Proxy" },
      { href: "/dashboard/console-log", label: "Console" },
    ],
  },
];

function isTabActive(pathname, tab) {
  if (!pathname) return false;
  if (tab.exact) return pathname === tab.href;
  if (Array.isArray(tab.excludePrefixes) && tab.excludePrefixes.some((p) => pathname.startsWith(p))) {
    return false;
  }
  return pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

function BottomDock() {
  const pathname = usePathname();
  const router = useRouter();
  const { openCommandPalette } = useHudPrefs();

  // Hide dock inside dedicated full-screen chat view
  if (pathname === "/dashboard/basic-chat") return null;

  const group = DOCK_GROUPS.find((g) => g.match(pathname)) || DOCK_GROUPS[0];

  const handleQuickAction = () => {
    playHudSound("click");
    if (pathname?.startsWith("/dashboard/providers")) {
      router.push("/dashboard/providers/new");
      return;
    }
    if (pathname?.startsWith("/dashboard/combos")) {
      window.dispatchEvent(new CustomEvent("9r-open-create-combo"));
      return;
    }
    openCommandPalette();
  };

  return (
    <div className="hidden min-[460px]:flex shrink-0 items-center justify-center px-3 pb-2.5 pt-1 select-none">
      <nav
        aria-label="Thanh chuyển nhanh"
        data-i18n-skip="true"
        className="inline-flex items-center gap-1 rounded-full lg-chrome px-2 py-1"
      >
        {group.tabs.map((tab) => {
          const active = isTabActive(pathname, tab);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              onClick={() => playHudSound("click")}
              className={cn(
                "px-3.5 py-1 rounded-full text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] whitespace-nowrap",
                active
                  ? "v25-card-cobalt text-white"
                  : "text-text-muted hover:text-text-main hover:bg-surface-2"
              )}
            >
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={handleQuickAction}
          title="Thao tác nhanh / Tìm lệnh (⌘K)"
          aria-label="Thao tác nhanh"
          className="ml-1 flex size-7 items-center justify-center rounded-full v25-card-cobalt text-white transition-transform active:scale-95 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
        </button>
      </nav>
    </div>
  );
}

export default memo(BottomDock);
