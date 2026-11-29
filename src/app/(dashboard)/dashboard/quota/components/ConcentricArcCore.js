"use client";

import { useId, useMemo } from "react";
import { pctTone } from "./quotaTelemetry";

function polarToCartesian(cx, cy, r, angleInDegrees) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: Number((cx + r * Math.cos(angleInRadians)).toFixed(2)),
    y: Number((cy + r * Math.sin(angleInRadians)).toFixed(2)),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle, sweepFlag = 1) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const diff = Math.abs(endAngle - startAngle);
  const largeArcFlag = diff > 180 ? "1" : "0";
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x} ${end.y}`;
}

const ARC_SPAN = 148;
const LEFT_START = 196;
const LEFT_END = LEFT_START + ARC_SPAN; // 344 deg
const RIGHT_START = 164;
const RIGHT_END = RIGHT_START - ARC_SPAN; // 16 deg

export default function ConcentricArcCore({
  channels,
  status = "healthy",
  size = 56,
  showTooltips = true,
  className = "",
}) {
  const uid = useId().replace(/:/g, "");
  const minPct = channels?.minPct ?? null;
  const tone = pctTone(minPct);

  // Outer ring (Gemini / primary slots)
  const g5hPct = channels?.g5h?.pct;
  const gwPct = channels?.gw?.pct;
  const g5hTone = pctTone(g5hPct);
  const gwTone = pctTone(gwPct);

  // Inner ring (Claude / secondary slots)
  const c5hPct = channels?.c5h?.pct;
  const cwPct = channels?.cw?.pct;
  const c5hTone = pctTone(c5hPct);
  const cwTone = pctTone(cwPct);

  const imgPct = channels?.img?.pct;
  const imgTone = pctTone(imgPct);

  // Radii
  const rOuter = 24.5;
  const wOuter = 4.0;
  const rInner = 18.2;
  const wInner = 3.4;
  const cx = 32;
  const cy = 32;

  // Compute filled paths
  const leftOuterPath = useMemo(() => {
    if (g5hPct === null || g5hPct === undefined || g5hPct <= 0) return null;
    const end = LEFT_START + (Math.min(100, Math.max(1, g5hPct)) / 100) * ARC_SPAN;
    return describeArc(cx, cy, rOuter, LEFT_START, end, 1);
  }, [g5hPct]);

  const rightOuterPath = useMemo(() => {
    if (gwPct === null || gwPct === undefined || gwPct <= 0) return null;
    const end = RIGHT_START - (Math.min(100, Math.max(1, gwPct)) / 100) * ARC_SPAN;
    return describeArc(cx, cy, rOuter, RIGHT_START, end, 0);
  }, [gwPct]);

  const leftInnerPath = useMemo(() => {
    if (c5hPct === null || c5hPct === undefined || c5hPct <= 0) return null;
    const end = LEFT_START + (Math.min(100, Math.max(1, c5hPct)) / 100) * ARC_SPAN;
    return describeArc(cx, cy, rInner, LEFT_START, end, 1);
  }, [c5hPct]);

  const rightInnerPath = useMemo(() => {
    if (cwPct === null || cwPct === undefined || cwPct <= 0) return null;
    const end = RIGHT_START - (Math.min(100, Math.max(1, cwPct)) / 100) * ARC_SPAN;
    return describeArc(cx, cy, rInner, RIGHT_START, end, 0);
  }, [cwPct]);

  const tooltipText = showTooltips
    ? [
        `G 5h: ${g5hPct ?? "--"}%`,
        `G Tuần: ${gwPct ?? "--"}%`,
        `C 5h: ${c5hPct ?? "--"}%`,
        `C Tuần: ${cwPct ?? "--"}%`,
        channels?.img ? `Flash Image: ${imgPct ?? "--"}%` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  const isExhausted = minPct !== null && minPct <= 5;
  const isDisabled = status === "disabled";
  const isError = status === "error" || status === "blocked";
  const isLoading = status === "loading";

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      title={tooltipText}
      role="img"
      aria-label={tooltipText || `Dung lượng token còn lại ${minPct ?? "--"}%`}
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="w-full h-full overflow-visible drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
      >
        <defs>
          <radialGradient id={`core-dial-grad-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(15,24,48,0.85)" />
            <stop offset="85%" stopColor="rgba(4,8,20,0.95)" />
            <stop offset="100%" stopColor="rgba(2,4,12,1)" />
          </radialGradient>
          <filter id={`core-glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Dial Background Plate */}
        <circle
          cx={cx}
          cy={cy}
          r={29}
          fill={`url(#core-dial-grad-${uid})`}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.75"
        />

        {/* 12 o'clock polar divider tick */}
        <line
          x1={cx}
          y1="5.2"
          x2={cx}
          y2="9.2"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
          strokeLinecap="round"
        />

        {/* Outer Ring Background Tracks (Gemini / Slots 0,1) */}
        <path
          d={describeArc(cx, cy, rOuter, LEFT_START, LEFT_END, 1)}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth={wOuter}
          strokeLinecap="round"
        />
        <path
          d={describeArc(cx, cy, rOuter, RIGHT_START, RIGHT_END, 0)}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth={wOuter}
          strokeLinecap="round"
        />

        {/* Outer Ring Filled Arcs */}
        {leftOuterPath && (
          <path
            d={leftOuterPath}
            fill="none"
            stroke={g5hTone.stroke}
            strokeWidth={wOuter}
            strokeLinecap="round"
            filter={g5hPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}
        {rightOuterPath && (
          <path
            d={rightOuterPath}
            fill="none"
            stroke={gwTone.stroke}
            strokeWidth={wOuter}
            strokeLinecap="round"
            filter={gwPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}

        {/* Inner Ring Background Tracks (Claude / Slots 2,3) */}
        <path
          d={describeArc(cx, cy, rInner, LEFT_START, LEFT_END, 1)}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={wInner}
          strokeLinecap="round"
        />
        <path
          d={describeArc(cx, cy, rInner, RIGHT_START, RIGHT_END, 0)}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={wInner}
          strokeLinecap="round"
        />

        {/* Inner Ring Filled Arcs */}
        {leftInnerPath && (
          <path
            d={leftInnerPath}
            fill="none"
            stroke={c5hTone.stroke}
            strokeWidth={wInner}
            strokeLinecap="round"
            filter={c5hPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}
        {rightInnerPath && (
          <path
            d={rightInnerPath}
            fill="none"
            stroke={cwTone.stroke}
            strokeWidth={wInner}
            strokeLinecap="round"
            filter={cwPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}

        {/* Orbital Pip at 6 o'clock for Flash Image */}
        {channels?.img && (
          <circle
            cx={cx}
            cy={58}
            r={2.2}
            fill={imgTone.stroke}
            stroke="rgba(0,0,0,0.6)"
            strokeWidth="0.5"
            className={imgPct <= 5 ? "animate-pulse" : ""}
          />
        )}

        {/* Center Digital Telemetry Readout */}
        {isLoading ? (
          <circle
            cx={cx}
            cy={cy}
            r={3.5}
            fill="#38bdf8"
            className="animate-ping"
            style={{ transformOrigin: "center" }}
          />
        ) : isError ? (
          <text
            x={cx}
            y={cy + 3.8}
            textAnchor="middle"
            fill="#fb7185"
            fontSize="13"
            fontWeight="700"
            fontFamily="var(--font-mono, monospace)"
          >
            !
          </text>
        ) : isDisabled ? (
          <text
            x={cx}
            y={cy + 3.5}
            textAnchor="middle"
            fill="#71717a"
            fontSize="9"
            fontWeight="600"
            fontFamily="var(--font-mono, monospace)"
          >
            OFF
          </text>
        ) : (
          <text
            x={cx}
            y={cy + 3.8}
            textAnchor="middle"
            fill={tone.stroke}
            fontSize={minPct === 100 ? "10" : "11"}
            fontWeight="700"
            fontFamily="var(--font-mono, monospace)"
            className="tabular-nums"
            style={
              isExhausted
                ? { filter: "drop-shadow(0 0 4px rgba(244,63,94,0.8))" }
                : undefined
            }
          >
            {minPct === null ? "--" : `${minPct}%`}
          </text>
        )}
      </svg>
    </div>
  );
}

export { ConcentricArcCore };
