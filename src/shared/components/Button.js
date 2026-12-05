"use client";

import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

const variants = {
  primary:
    "bg-[#4f7cff] hover:bg-[#628bff] text-white border border-white/15 shadow-[0_6px_18px_-6px_rgba(79,124,255,0.55)] disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
  secondary:
    "bg-white/[0.06] hover:bg-white/[0.11] text-text-main border border-white/[0.10] hover:border-white/[0.20] disabled:opacity-50",
  outline:
    "border border-white/[0.12] bg-transparent text-text-main hover:bg-white/[0.06] hover:border-white/[0.24]",
  ghost: "text-text-muted hover:bg-white/[0.07] hover:text-text-main",
  danger:
    "bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-400/25 disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08]",
  success:
    "bg-emerald-500/90 hover:bg-emerald-400 text-slate-950 font-semibold border border-emerald-300/30 disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08]",
};

const sizes = {
  xs: "h-6 px-2.5 text-[11px] rounded-md gap-1.5",
  sm: "h-7 px-3 text-xs rounded-lg",
  md: "h-9 px-4 text-sm rounded-xl",
  lg: "h-10 px-5 text-sm rounded-xl",
};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  onClick,
  ...props
}) {
  const handleClick = (e) => {
    if (!disabled && !loading) {
      playHudSound(variant === "danger" ? "confirm" : "click");
    }
    onClick?.(e);
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 ease-out cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50",
        "active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      onClick={handleClick}
      {...props}
    >
      {loading ? (
        <span
          className={cn(
            "material-symbols-outlined animate-spin",
            size === "xs" ? "text-[14px]" : "text-[18px]"
          )}
        >
          progress_activity
        </span>
      ) : icon ? (
        <span
          className={cn(
            "material-symbols-outlined",
            size === "xs" ? "text-[14px]" : "text-[18px]"
          )}
        >
          {icon}
        </span>
      ) : null}
      {children}
      {iconRight && !loading && (
        <span
          className={cn(
            "material-symbols-outlined",
            size === "xs" ? "text-[14px]" : "text-[18px]"
          )}
        >
          {iconRight}
        </span>
      )}
    </button>
  );
}
