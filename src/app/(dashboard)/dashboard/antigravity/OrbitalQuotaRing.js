"use client";

import { useId } from "react";
import { NumberTicker } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { cn } from "@/shared/utils/cn";

function getQuotaTone(percentage, isBlocked) {
  if (isBlocked) {
    return {
      stroke: "#FB7185",
      strokeEnd: "#F43F5E",
      glow: "rgba(251, 113, 133, 0.48)",
      text: "text-rose-400",
      orbit: "rgba(251, 113, 133, 0.24)",
    };
  }
  if (percentage === null || percentage === undefined) {
    return {
      stroke: "#38BDF8",
      strokeEnd: "#6366F1",
      glow: "rgba(56, 189, 248, 0.36)",
      text: "text-slate-300",
      orbit: "rgba(56, 189, 248, 0.22)",
    };
  }
  if (percentage > 70) {
    return {
      stroke: "#34D399",
      strokeEnd: "#38BDF8",
      glow: "rgba(52, 211, 153, 0.46)",
      text: "text-emerald-400",
      orbit: "rgba(52, 211, 153, 0.22)",
    };
  }
  if (percentage >= 30) {
    return {
      stroke: "#FBBF24",
      strokeEnd: "#F59E0B",
      glow: "rgba(251, 191, 36, 0.44)",
      text: "text-amber-400",
      orbit: "rgba(251, 191, 36, 0.22)",
    };
  }
  return {
    stroke: "#FB7185",
    strokeEnd: "#F43F5E",
    glow: "rgba(251, 113, 133, 0.46)",
    text: "text-rose-400",
    orbit: "rgba(251, 113, 133, 0.22)",
  };
}

export default function OrbitalQuotaRing({
  percentage = null,
  size = 64,
  strokeWidth = 5,
  label = "",
  isLoading = false,
  isBlocked = false,
  className = "",
}) {
  const { motionPaused } = useHudPrefs();
  const uid = useId();
  const filterId = `${uid}-glow`;
  const gradId = `${uid}-grad`;

  const hasValue = typeof percentage === "number" && Number.isFinite(percentage);
  const clamped = hasValue ? Math.max(0, Math.min(100, Math.round(percentage))) : 0;
  const tone = getQuotaTone(hasValue ? clamped : null, isBlocked);

  const center = size / 2;
  const radius = Math.max(8, center - strokeWidth - 3);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = hasValue
    ? circumference - (clamped / 100) * circumference
    : circumference * 0.72;

  return (
    <div className={cn("inline-flex flex-col items-center gap-1 shrink-0", className)}>
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={tone.stroke} />
              <stop offset="100%" stopColor={tone.strokeEnd} />
            </linearGradient>
            <filter id={filterId} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor={tone.glow} />
            </filter>
          </defs>

          {/* Outer crystalline orbital track */}
          <circle
            cx={center}
            cy={center}
            r={radius + strokeWidth * 0.65}
            fill="none"
            stroke={tone.orbit}
            strokeWidth={1}
            strokeDasharray="2 4"
          />

          {/* Recessed glass base ring */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth={strokeWidth}
          />

          {/* Active quota arc */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={isBlocked ? circumference * 0.85 : dashOffset}
            filter={!motionPaused && (hasValue || isBlocked) ? `url(#${filterId})` : undefined}
            className={cn(
              !motionPaused && "transition-[stroke-dashoffset,stroke] duration-700 ease-out",
              isLoading && !hasValue && !motionPaused && "animate-pulse"
            )}
          />
        </svg>

        <div className="absolute inset-0 flex items-center justify-center">
          {isBlocked ? (
            <span className="font-mono text-[10.5px] font-bold tracking-tight text-rose-400 hud-telemetry-num">
              403
            </span>
          ) : hasValue ? (
            <span
              className={cn(
                "font-mono font-bold tracking-tight hud-telemetry-num",
                size >= 68 ? "text-sm" : size >= 46 ? "text-[11px]" : "text-[10px]",
                tone.text
              )}
            >
              <NumberTicker value={clamped} suffix="%" />
            </span>
          ) : (
            <span className="font-mono text-[10.5px] font-semibold text-slate-400 hud-telemetry-num">
              {isLoading ? "..." : "--"}
            </span>
          )}
        </div>
      </div>

      {label ? (
        <span className="text-[10px] font-medium tracking-wide text-slate-400">
          {label}
        </span>
      ) : null}
    </div>
  );
}
