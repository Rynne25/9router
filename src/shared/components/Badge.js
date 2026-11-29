"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default:
    "bg-white/[0.06] text-slate-300 border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md",
  primary:
    "bg-sky-400/12 text-sky-300 border border-sky-400/30 shadow-[inset_0_1px_0_rgba(186,230,253,0.18)] backdrop-blur-md",
  success:
    "bg-emerald-400/12 text-emerald-300 border border-emerald-400/30 shadow-[inset_0_1px_0_rgba(167,243,208,0.18)] backdrop-blur-md",
  warning:
    "bg-amber-400/12 text-amber-300 border border-amber-400/30 shadow-[inset_0_1px_0_rgba(253,230,138,0.18)] backdrop-blur-md",
  error:
    "bg-rose-400/12 text-rose-300 border border-rose-400/30 shadow-[inset_0_1px_0_rgba(254,205,211,0.18)] backdrop-blur-md",
  info:
    "bg-indigo-400/14 text-indigo-300 border border-indigo-400/30 shadow-[inset_0_1px_0_rgba(199,210,254,0.18)] backdrop-blur-md",
};

const sizes = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
};

const dotColors = {
  success: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]",
  warning: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]",
  error: "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]",
  info: "bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.85)]",
  primary: "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]",
  default: "bg-slate-400",
};

export default function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  icon,
  className,
  ...props
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-semibold tracking-tight hud-telemetry-num",
        variants[variant] || variants.default,
        sizes[size] || sizes.md,
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn(
            "size-1.5 rounded-full shrink-0",
            dotColors[variant] || dotColors.default
          )}
          aria-hidden="true"
        />
      )}
      {icon && <span className="material-symbols-outlined text-[14px]">{icon}</span>}
      {children}
    </span>
  );
}
