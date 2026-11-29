"use client";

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
  return null;
}
