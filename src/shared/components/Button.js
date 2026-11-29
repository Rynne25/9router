"use client";

import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

const variants = {
  primary:
    "bg-gradient-to-r from-indigo-600 via-indigo-500 to-sky-500 hover:from-indigo-500 hover:via-indigo-400 hover:to-sky-400 text-white border border-sky-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_6px_20px_-4px_rgba(56,189,248,0.42)] disabled:bg-none disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
  secondary:
    "bg-white/[0.06] hover:bg-white/[0.11] text-text-main border border-white/[0.12] hover:border-sky-400/35 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] disabled:opacity-50",
  outline:
    "border border-white/[0.14] bg-white/[0.02] text-text-main hover:bg-sky-500/12 hover:border-sky-400/45 hover:text-sky-300 backdrop-blur-md",
  ghost: "text-text-muted hover:bg-white/[0.07] hover:text-text-main",
  danger:
    "bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white border border-rose-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_6px_18px_-4px_rgba(251,113,133,0.45)] disabled:bg-none disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
  success:
    "bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-semibold border border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_6px_18px_-4px_rgba(52,211,153,0.45)] disabled:bg-none disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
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
