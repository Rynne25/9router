"use client";

import { cn } from "@/shared/utils/cn";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    sm: "h-7 text-xs px-3",
    md: "h-8.5 text-xs px-3.5",
    lg: "h-10 text-sm px-4",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center p-1 rounded-xl overflow-x-auto gap-0.5 glass-well",
        className
      )}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              "shrink-0 rounded-lg font-medium transition-all duration-150 border inline-flex items-center justify-center",
              sizes[size] || sizes.md,
              active
                ? "bg-white/[0.12] text-text-main border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                : "border-transparent text-text-muted hover:text-text-main hover:bg-white/[0.05]"
            )}
          >
            {option.icon && (
              <span className="material-symbols-outlined text-[15px] mr-1.5">
                {option.icon}
              </span>
            )}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
