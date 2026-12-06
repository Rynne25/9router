"use client";

import { memo, useId } from "react";
import { NumberTicker } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { cn } from "@/shared/utils/cn";

function getQuotaTone(percentage, isBlocked) {
  if (isBlocked) {
    return {
      stroke: "#FDA4AF",
      strokeEnd: "#FB7185",
      glow: "rgba(251, 113, 133, 0.42)",
      text: "text-rose-200",
      orbit: "rgba(251, 113, 133, 0.24)",
      track: "rgba(251, 113, 133, 0.14)",
      lensFill: "rgba(244, 63, 94, 0.08)",
      lensStroke: "rgba(253, 164, 175, 0.22)",
    };
  }
  if (percentage === null || percentage === undefined) {
    return {
      stroke: "#7DD3FC",
      strokeEnd: "#A5B4FC",
      glow: "rgba(56, 189, 248, 0.34)",
      text: "text-sky-200/90",
      orbit: "rgba(125, 211, 252, 0.22)",
      track: "rgba(125, 211, 252, 0.14)",
      lensFill: "rgba(56, 189, 248, 0.07)",
      lensStroke: "rgba(186, 230, 253, 0.18)",
    };
  }
  if (percentage >= 50) {
    return {
      stroke: "#9F8DF5",
      strokeEnd: "#7CA3F4",
      glow: "rgba(124, 106, 230, 0.22)",
      text: "text-violet-200",
      orbit: "rgba(167, 139, 250, 0.18)",
      track: "rgba(124, 106, 230, 0.12)",
      lensFill: "rgba(124, 106, 230, 0.06)",
      lensStroke: "rgba(196, 181, 253, 0.16)",
    };
  }
  if (percentage >= 20) {
    return {
      stroke: "#B4A3FA",
      strokeEnd: "#8E7CE6",
      glow: "rgba(167, 139, 250, 0.20)",
      text: "text-violet-200",
      orbit: "rgba(196, 181, 253, 0.18)",
      track: "rgba(124, 106, 230, 0.12)",
      lensFill: "rgba(167, 139, 250, 0.06)",
      lensStroke: "rgba(221, 214, 254, 0.16)",
    };
  }
  return {
    stroke: "#FDA4AF",
    strokeEnd: "#FB7185",
    glow: "rgba(251, 113, 133, 0.42)",
    text: "text-rose-200",
    orbit: "rgba(251, 113, 133, 0.24)",
    track: "rgba(129, 140, 248, 0.14)",
    lensFill: "rgba(244, 63, 94, 0.08)",
    lensStroke: "rgba(253, 164, 175, 0.22)",
  };
}

const OrbitalQuotaRing = memo(function OrbitalQuotaRing({
  percentage = null,
  size = 56,
  strokeWidth = 4.5,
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
  const innerLensRadius = Math.max(4, radius - strokeWidth * 1.15);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = hasValue
    ? circumference - (clamped / 100) * circumference
    : circumference * 0.72;

  return (
    <div className={cn("inline-flex flex-col items-center gap-1 shrink-0 transform-gpu", className)}>
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 overflow-visible transform-gpu"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={tone.stroke} />
              <stop offset="100%" stopColor={tone.strokeEnd} />
            </linearGradient>
            <filter id={filterId} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.2" floodColor={tone.glow} />
            </filter>
          </defs>

          {/* Outer sapphire crystalline orbital track */}
          <circle
            cx={center}
            cy={center}
            r={radius + strokeWidth * 0.65}
            fill="none"
            stroke={tone.orbit}
            strokeWidth={1}
            strokeDasharray="2 4"
          />

          {/* Inner translucent sapphire lens */}
          <circle
            cx={center}
            cy={center}
            r={innerLensRadius}
            fill={tone.lensFill}
            stroke={tone.lensStroke}
            strokeWidth={0.75}
          />

          {/* Luminous sapphire-indigo base track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={tone.track}
            strokeWidth={strokeWidth}
          />

          {/* Active luminescent quota arc */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={isBlocked ? circumference * 0.84 : dashOffset}
            filter={!motionPaused && (hasValue || isBlocked) ? `url(#${filterId})` : undefined}
            className={cn(
              !motionPaused && "transition-[stroke-dashoffset,stroke] duration-700 ease-out",
              isLoading && !hasValue && !motionPaused && "animate-pulse"
            )}
          />
        </svg>

        <div className="absolute inset-0 flex items-center justify-center">
          {isBlocked ? (
            <span className="font-mono text-[10.5px] font-bold tracking-tight text-rose-200 hud-telemetry-num">
              403
            </span>
          ) : hasValue ? (
            <span
              className={cn(
                "font-mono font-bold tracking-tight tabular-nums hud-telemetry-num",
                size >= 64 ? "text-sm" : size >= 46 ? "text-[11px]" : "text-[10px]",
                tone.text
              )}
            >
              <NumberTicker value={clamped} suffix="%" />
            </span>
          ) : (
            <span className="font-mono text-[10.5px] font-semibold text-sky-200/75 hud-telemetry-num">
              {isLoading ? "..." : "--"}
            </span>
          )}
        </div>
      </div>

      {label ? (
        <span className="text-[10px] font-medium tracking-wide text-slate-300/85">
          {label}
        </span>
      ) : null}
    </div>
  );
});

export default OrbitalQuotaRing;
