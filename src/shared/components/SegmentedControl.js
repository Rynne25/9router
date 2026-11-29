"use client";

import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    sm: "h-7 text-xs",
    md: "h-9 text-sm",
    lg: "h-11 text-base",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center p-1 rounded-xl overflow-x-auto gap-0.5",
        "glass-well",
        className
      )}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              if (!active) playHudSound("toggle");
              onChange(option.value);
            }}
            className={cn(
              "shrink-0 px-4 rounded-lg font-medium transition-all border inline-flex items-center justify-center",
              sizes[size] || sizes.md,
              active
                ? "bg-gradient-to-r from-indigo-500/25 to-sky-400/20 text-sky-200 border-sky-400/35 shadow-[inset_0_1px_0_rgba(186,230,253,0.22),0_4px_14px_-4px_rgba(56,189,248,0.28)]"
                : "border-transparent text-text-muted hover:text-text-main hover:bg-white/[0.05]"
            )}
          >
            {option.icon && (
              <span className="material-symbols-outlined text-[16px] mr-1.5">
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
