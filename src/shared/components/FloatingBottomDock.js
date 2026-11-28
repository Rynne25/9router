"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

export const WORKSPACES = [
  {
    id: "switchboard",
    label: "Switchboard",
    icon: "toggle_on",
    href: "/dashboard",
    exact: true,
    tabs: [
      { label: "Overview", href: "/dashboard", exact: true },
      { label: "Combos", href: "/dashboard/combos" },
      { label: "Quota", href: "/dashboard/quota" },
    ],
  },
  {
    id: "fleet",
    label: "Fleet",
    icon: "hub",
    href: "/dashboard/providers/antigravity",
    match: ["/dashboard/providers", "/dashboard/proxy-pools", "/dashboard/antigravity"],
    tabs: [
      { label: "Providers", href: "/dashboard/providers", exact: true },
      { label: "Antigravity", href: "/dashboard/providers/antigravity" },
      { label: "Proxy Pools", href: "/dashboard/proxy-pools" },
    ],
  },
  {
    id: "pipeline",
    label: "Pipeline",
    icon: "compress",
    href: "/dashboard/token-saver",
    match: ["/dashboard/token-saver", "/dashboard/mitm", "/dashboard/cli-tools"],
    tabs: [
      { label: "Token Saver", href: "/dashboard/token-saver" },
      { label: "MITM", href: "/dashboard/mitm" },
      { label: "CLI Tools", href: "/dashboard/cli-tools" },
    ],
  },
  {
    id: "gateway",
    label: "Gateway",
    icon: "router",
    href: "/dashboard/endpoint",
    match: ["/dashboard/endpoint"],
    tabs: [{ label: "Endpoint", href: "/dashboard/endpoint" }],
  },
  {
    id: "telemetry",
    label: "Telemetry",
    icon: "monitoring",
    href: "/dashboard/usage",
    match: ["/dashboard/usage", "/dashboard/console-log"],
    tabs: [
      { label: "Usage", href: "/dashboard/usage" },
      { label: "Console Log", href: "/dashboard/console-log" },
    ],
  },
];

export const isPathActive = (pathname, href, exact = false) => {
  if (!pathname) return false;
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
};

export function getActiveWorkspace(pathname) {
  if (!pathname) return null;
  const hit = WORKSPACES.find((w) => !w.exact && (w.match || []).some((m) => isPathActive(pathname, m)));
  if (hit) return hit;
  return pathname === "/dashboard" ? WORKSPACES[0] : null;
}

export default function FloatingBottomDock() {
  const pathname = usePathname();
  const active = getActiveWorkspace(pathname);

  return (
    <nav
      aria-label="Workspaces"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0D0F14]/95 p-1.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_-8px_rgba(0,0,0,0.85)]"
    >
      {WORKSPACES.map((w) => {
        const isActive = active?.id === w.id;
        return (
          <Link
            key={w.id}
            href={w.href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            title={w.label}
            onClick={() => playHudSound("click")}
            className={cn(
              "group relative flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium tracking-tight transition-all duration-150 active:scale-[0.96] active:translate-y-px",
              isActive
                ? "bg-white/[0.07] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.5)]"
                : "text-white/50 hover:bg-white/[0.04] hover:text-white/85"
            )}
          >
            <span className="material-symbols-outlined text-[18px]">{w.icon}</span>
            <span className="hidden sm:inline">{w.label}</span>
            <span
              aria-hidden="true"
              className={cn(
                "absolute -bottom-0.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full transition-all duration-200",
                isActive
                  ? "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.65)]"
                  : "bg-transparent"
              )}
            />
          </Link>
        );
      })}
    </nav>
  );
}
