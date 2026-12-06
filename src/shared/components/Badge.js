"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default:
    "bg-white/[0.06] text-text-muted border border-white/[0.10]",
  primary:
    "bg-[#6c93ff]/14 text-[#b3c8ff] border border-[#6c93ff]/30",
  success:
    "bg-emerald-500/12 text-emerald-300 border border-emerald-400/25",
  warning:
    "bg-amber-500/12 text-amber-300 border border-amber-400/25",
  error:
    "bg-rose-500/12 text-rose-300 border border-rose-400/25",
  info:
    "bg-sky-500/12 text-sky-300 border border-sky-400/25",
};

const sizes = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-2.5 py-0.5 text-xs",
  lg: "px-3 py-1 text-xs",
};

const dotColors = {
  success: "bg-emerald-400",
  warning: "bg-amber-400",
  error: "bg-rose-400",
  info: "bg-sky-400",
  primary: "bg-[#6c93ff]",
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
        "inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight tabular-num",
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
      {icon && <span className="material-symbols-outlined text-[13px]">{icon}</span>}
      {children}
    </span>
  );
}
