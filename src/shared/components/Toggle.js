"use client";

import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

export default function Toggle({
  checked = false,
  onChange,
  label,
  description,
  title,
  ariaLabel,
  "aria-label": ariaLabelProp,
  disabled = false,
  size = "md",
  className,
}) {
  const sizes = {
    sm: { track: "w-8 h-4", thumb: "size-3", translate: "translate-x-4" },
    md: { track: "w-11 h-6", thumb: "size-5", translate: "translate-x-5" },
    lg: { track: "w-14 h-7", thumb: "size-6", translate: "translate-x-7" },
  };

  const handleClick = () => {
    if (!disabled && onChange) {
      playHudSound("toggle");
      onChange(!checked);
    }
  };

  const sizeConfig = sizes[size] || sizes.md;
  const resolvedAriaLabel = ariaLabelProp || ariaLabel || label || title || "Chuyển đổi";

  return (
    <div
      className={cn(
        "flex items-center gap-3",
        disabled && "opacity-50 cursor-not-allowed",
        className
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={resolvedAriaLabel}
        title={title}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "relative inline-flex shrink-0 cursor-pointer rounded-full border",
          "transition-all duration-200 ease-out",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50",
          checked
            ? "bg-gradient-to-r from-indigo-500 to-sky-400 border-sky-300/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_0_16px_rgba(56,189,248,0.42)]"
            : "bg-[#040814]/65 border-white/[0.12] hover:border-white/[0.22] shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]",
          sizeConfig.track,
          disabled && "cursor-not-allowed"
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.45)]",
            "transform transition-transform duration-200 ease-out",
            checked ? sizeConfig.translate : "translate-x-0.5",
            sizeConfig.thumb,
            "mt-[1px]"
          )}
        />
      </button>
      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <span className="text-sm font-medium text-text-main">{label}</span>
          )}
          {description && (
            <span className="text-xs text-text-muted">{description}</span>
          )}
        </div>
      )}
    </div>
  );
}
