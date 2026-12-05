"use client";

import { memo, useMemo, useId } from "react";
import { cn } from "@/shared/utils/cn";

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180.0;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Apple V25 220° Gradient Arc Gauge with white ring knob & scale markers
 * (Matches the Quota 72% / 70% widget in V25 Screenshot 1 & 3).
 */
export const V25ArcGauge = memo(function V25ArcGauge({
  percentage = 0,
  label = "ATTAINMENT",
  sublabel = "",
  badge = "",
  minLabel = "0",
  midLabel = "50%",
  maxLabel = "100%",
  size = 204,
  className = "",
}) {
  const gradId = useId();
  const pct = Number.isFinite(percentage)
    ? Math.max(0, Math.min(100, Math.round(percentage)))
    : 0;

  const startAngle = -112;
  const endAngle = 112;
  const totalSweep = endAngle - startAngle; // 224 deg
  const activeAngle = startAngle + (Math.max(4, pct) / 100) * totalSweep;

  const strokeWidth = 8.5;
  const r = (size - 44) / 2;
  const cx = size / 2;
  const cy = size / 2 + 12;

  const fullTrackPath = describeArc(cx, cy, r, startAngle, endAngle);
  const activePath = describeArc(cx, cy, r, startAngle, activeAngle);
  const knobPos = polarToCartesian(cx, cy, r, activeAngle);
  const startPos = polarToCartesian(cx, cy, r + 14, startAngle);
  const endPos = polarToCartesian(cx, cy, r + 14, endAngle);

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center select-none",
        className
      )}
    >
      <svg
        width={size}
        height={size * 0.84}
        viewBox={`0 0 ${size} ${size * 0.84}`}
        className="overflow-visible"
        aria-label={`${label}: ${pct}%`}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="50%" x2="100%" y2="30%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="42%" stopColor="#7dd3fc" />
            <stop offset="76%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>

        {/* Top midpoint marker */}
        <text
          x={cx}
          y={cy - r - 13}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-white/55 font-mono text-[10px]"
        >
          {midLabel}
        </text>

        {/* Background full 224° track */}
        <path
          d={fullTrackPath}
          fill="none"
          className="stroke-slate-900/12 dark:stroke-white/16"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Active Cyan -> Gold gradient arc */}
        <path
          d={activePath}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* White circular ring knob on the arc */}
        <g
          transform={`translate(${knobPos.x.toFixed(2)}, ${knobPos.y.toFixed(2)})`}
        >
          <circle
            r="7.5"
            fill="#ffffff"
            style={{ filter: "drop-shadow(0 2px 6px rgba(15,23,42,0.35))" }}
          />
          <circle r="3" fill="#2563eb" />
        </g>

        {/* Bottom-left & bottom-right scale labels */}
        <text
          x={startPos.x - 2}
          y={startPos.y + 18}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-white/45 font-mono text-[10px]"
        >
          {minLabel}
        </text>
        <text
          x={endPos.x + 2}
          y={endPos.y + 18}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-white/45 font-mono text-[10px]"
        >
          {maxLabel}
        </text>
      </svg>

      {/* Center metric stack */}
      <div className="pointer-events-none absolute inset-x-0 top-[23%] flex flex-col items-center text-center">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-text-muted">
          {label}
        </span>
        <span className="mt-0.5 text-[34px] font-semibold tracking-tight text-text-main tabular-nums leading-none">
          {pct}
          <span className="text-[20px] font-medium text-text-muted">%</span>
        </span>
        {sublabel ? (
          <span className="mt-1 text-[11px] text-text-muted tabular-nums">
            {sublabel}
          </span>
        ) : null}
        {badge ? (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] max-w-[148px] truncate">
            <span>{badge}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
});

/**
 * Circular Donut Ring Gauge for Fleet / Quota cards (V25 Screenshot 2 & 4 style: 74%, 88%, 91%).
 */
export const V25RingGauge = memo(function V25RingGauge({
  percentage = 0,
  size = 76,
  strokeWidth = 6,
  color = "#4da6ff",
  label,
  className = "",
}) {
  const pct = Number.isFinite(percentage)
    ? Math.max(0, Math.min(100, Math.round(percentage)))
    : 0;
  const r = (size - strokeWidth * 2) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 select-none",
        className
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="fill-white/60 dark:fill-black/35 stroke-slate-900/12 dark:stroke-white/14"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ filter: `drop-shadow(0 0 6px ${color}66)` }}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      <span className="absolute font-sans text-sm font-bold text-text-main tabular-nums">
        {label ?? `${pct}%`}
      </span>
    </div>
  );
});

/**
 * Circular Needle Dial Gauge (Matches V25 Screenshot 1 "Lead scoring" widget).
 */
export const V25DialGauge = memo(function V25DialGauge({
  percentage = 65,
  active = false,
  size = 74,
  className = "",
}) {
  const pct = Number.isFinite(percentage)
    ? Math.max(0, Math.min(100, Math.round(percentage)))
    : 50;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 11;
  const arcPath = describeArc(cx, cy, r, -115, 70);
  const needleAngle = -110 + (pct / 100) * 180;
  const tip = polarToCartesian(cx, cy, r - 2, needleAngle);

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_20px_rgba(0,0,0,0.35)]",
        className
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <path
          d={arcPath}
          fill="none"
          stroke={active ? "#818cf8" : "#6366f1"}
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity={active ? 0.95 : 0.72}
        />
        <line
          x1={cx}
          y1={cy + 3}
          x2={tip.x}
          y2={tip.y}
          stroke="#e4e4e7"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy + 3} r="3.2" fill="#ffffff" />
      </svg>
    </div>
  );
});

/**
 * Layered Frosted 3D Envelope / Compression Stack Icon
 * (Matches the center illustration of the green "Email sequences" card in V25 Screenshot 1).
 */
export const V25Envelope3D = memo(function V25Envelope3D({ className = "" }) {
  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center select-none",
        className
      )}
      aria-hidden="true"
    >
      <svg width="88" height="76" viewBox="0 0 88 76" fill="none">
        {/* Back frosted card sheet */}
        <rect
          x="21"
          y="6"
          width="46"
          height="34"
          rx="7"
          fill="rgba(255,255,255,0.36)"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1"
        />
        <line
          x1="30"
          y1="16"
          x2="58"
          y2="16"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line
          x1="30"
          y1="23"
          x2="50"
          y2="23"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Front white 3D envelope body */}
        <rect
          x="13"
          y="24"
          width="62"
          height="44"
          rx="10"
          fill="#f7faf8"
          style={{ filter: "drop-shadow(0 10px 18px rgba(10,60,30,0.38))" }}
        />
        {/* Envelope flap fold */}
        <path
          d="M15 28 L44 49 L73 28"
          fill="none"
          stroke="#cfe5d7"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
});

/**
 * Apple iOS Pill Switch (used across V25 Bento tiles).
 */
export const V25IosSwitch = memo(function V25IosSwitch({
  checked = false,
  busy = false,
  onChange,
  variant = "blue", // "blue" | "glass" | "dark"
  ariaLabel = "Toggle",
  className = "",
}) {
  const trackCls =
    variant === "glass"
      ? checked
        ? "bg-primary/80 dark:bg-black/30 border-primary/40 dark:border-white/25"
        : "bg-slate-300/80 dark:bg-black/25 border-slate-400/35 dark:border-white/15"
      : checked
        ? "bg-[#2563eb] dark:bg-[#3355ff] border-[#6682ff]/50 shadow-[0_0_12px_rgba(51,85,255,0.40)]"
        : "bg-slate-300/85 dark:bg-black/40 border-slate-400/35 dark:border-white/15";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        onChange?.(!checked);
      }}
      className={cn(
        "relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full border p-[2px] transition-colors duration-200 cursor-pointer",
        trackCls,
        busy && "opacity-60 cursor-wait",
        className
      )}
    >
      <span
        className={cn(
          "inline-block size-[18px] rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.4)] transition-transform duration-200",
          checked ? "translate-x-[18px]" : "translate-x-0"
        )}
      />
    </button>
  );
});

/**
 * Minimalist Sparkline chart (V25 style).
 */
export const V25Sparkline = memo(function V25Sparkline({
  data = [],
  width = 96,
  height = 28,
  color = "rgba(255,255,255,0.78)",
  className = "",
}) {
  const points = useMemo(() => {
    const arr =
      Array.isArray(data) && data.length > 1
        ? data
        : [16, 26, 19, 31, 24, 37, 29, 44];
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const span = max - min || 1;
    const stepX = width / (arr.length - 1);
    return arr
      .map((val, idx) => {
        const x = (idx * stepX).toFixed(1);
        const y = (height - 4 - ((val - min) / span) * (height - 8)).toFixed(1);
        return `${x},${y}`;
      })
      .join(" ");
  }, [data, width, height]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("overflow-visible shrink-0", className)}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
});

/**
 * Quiet `?` hover/focus info button to move explanatory prose out of the Bento grid.
 */
export function V25TooltipIcon({ text, className = "" }) {
  if (!text) return null;
  return (
    <span
      className={cn("group/tip relative inline-flex items-center", className)}
    >
      <button
        type="button"
        aria-label={text}
        className="inline-flex size-4 items-center justify-center rounded-full border border-white/[0.16] bg-white/[0.06] text-[10px] font-mono text-white/60 hover:text-white hover:border-white/[0.32] cursor-help"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 w-max max-w-[230px] rounded-xl bg-[#24211f] border border-white/[0.16] px-2.5 py-1.5 text-[11px] leading-snug text-zinc-100 opacity-0 shadow-2xl transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
