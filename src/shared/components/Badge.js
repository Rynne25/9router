"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default:
    "bg-white/[0.06] text-zinc-300 border border-white/[0.09]",
  primary:
    "bg-[#4f7cff]/15 text-[#9cb7ff] border border-[#4f7cff]/30",
  success:
    "bg-emerald-500/12 text-emerald-300 border border-emerald-500/25",
  warning:
    "bg-amber-500/12 text-amber-300 border border-amber-500/25",
  error:
    "bg-rose-500/12 text-rose-300 border border-rose-500/25",
  info:
    "bg-white/[0.08] text-zinc-200 border border-white/[0.14]",
};

const sizes = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
};

const dotColors = {
  success: "bg-emerald-400",
  warning: "bg-amber-400",
  error: "bg-rose-400",
  info: "bg-zinc-200",
  primary: "bg-[#4f7cff]",
  default: "bg-zinc-400",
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
