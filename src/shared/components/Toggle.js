"use client";

import { cn } from "@/shared/utils/cn";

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
    md: { track: "w-10.5 h-6", thumb: "size-4.5", translate: "translate-x-5" },
    lg: { track: "w-13 h-7", thumb: "size-5.5", translate: "translate-x-6.5" },
  };

  const handleClick = () => {
    if (!disabled && onChange) {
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
          "relative inline-flex items-center shrink-0 cursor-pointer rounded-full border",
          "transition-all duration-200 ease-out",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85a6ff]/60",
          checked
            ? "bg-[#5b85ff] border-[#85a6ff]/70 shadow-[0_0_12px_rgba(91,133,255,0.40)]"
            : "bg-white/[0.08] border-white/[0.13] hover:border-white/[0.22]",
          sizeConfig.track,
          disabled && "cursor-not-allowed"
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.45)]",
            "transform transition-transform duration-200 ease-out",
            checked ? sizeConfig.translate : "translate-x-0.5",
            sizeConfig.thumb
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
