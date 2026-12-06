"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  primary:
    "bg-gradient-to-b from-[#7265db] to-[#594ec2] hover:brightness-110 text-white border border-violet-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_18px_-6px_rgba(99,102,241,0.38)] disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
  secondary:
    "bg-white/[0.06] hover:bg-white/[0.11] text-text-main border border-white/[0.10] hover:border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] disabled:opacity-50",
  outline:
    "border border-white/[0.11] bg-white/[0.02] text-text-main hover:bg-white/[0.07] hover:border-white/[0.20]",
  ghost:
    "border border-transparent text-text-muted hover:bg-white/[0.06] hover:text-text-main",
  danger:
    "bg-gradient-to-b from-rose-500/90 to-rose-600/90 hover:brightness-110 text-white border border-rose-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_16px_-6px_rgba(225,105,130,0.38)] disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08] disabled:shadow-none",
  success:
    "bg-gradient-to-b from-[#7c6ae6] to-[#6352cc] hover:brightness-110 text-white font-semibold border border-violet-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.20)] disabled:bg-white/[0.06] disabled:text-text-muted disabled:border-white/[0.08]",
};

const sizes = {
  xs: "h-6.5 px-3 text-[11px] rounded-full gap-1",
  sm: "h-8 px-3.5 text-xs rounded-full gap-1.5",
  md: "h-9 px-4 text-sm rounded-full gap-2",
  lg: "h-10 px-5 text-sm rounded-full gap-2",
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
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all duration-150 ease-out cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85a6ff]/60",
        "active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      onClick={onClick}
      {...props}
    >
      {loading ? (
        <span
          className={cn(
            "material-symbols-outlined animate-spin",
            size === "xs" ? "text-[14px]" : "text-[17px]"
          )}
        >
          progress_activity
        </span>
      ) : icon ? (
        <span
          className={cn(
            "material-symbols-outlined",
            size === "xs" ? "text-[14px]" : "text-[17px]"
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
            size === "xs" ? "text-[14px]" : "text-[17px]"
          )}
        >
          {iconRight}
        </span>
      )}
    </button>
  );
}
