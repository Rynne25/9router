"use client";

import { cn } from "@/shared/utils/cn";

export default function Input({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  error,
  hint,
  icon,
  disabled = false,
  required = false,
  className,
  inputClassName,
  ...props
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={props.id} className="text-xs font-medium text-text-main">
          {label}
          {required && <span className="text-rose-400 ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-text-subtle">
            <span className="material-symbols-outlined text-[18px]">{icon}</span>
          </div>
        )}
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={cn(
            "w-full py-2 px-3.5 text-sm text-text-main glass-well rounded-2xl",
            "placeholder:text-text-subtle",
            "hover:border-white/[0.15]",
            "focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/30 focus:border-[#6c93ff]/60",
            "transition-all duration-150 ease-out disabled:opacity-50 disabled:cursor-not-allowed",
            "text-[16px] sm:text-sm",
            icon && "pl-9.5",
            error &&
              "border-rose-400/70 hover:border-rose-400 focus:ring-rose-400/30 focus:border-rose-400",
            inputClassName
          )}
          {...props}
        />
      </div>
      {error && (
        <p className="text-xs text-rose-400 flex items-center gap-1">
          <span className="material-symbols-outlined text-[14px]">error</span>
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="text-xs text-text-muted">{hint}</p>
      )}
    </div>
  );
}
