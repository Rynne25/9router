"use client";

import { memo, useId, useMemo } from "react";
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

const R_OUTER = 24.5;
const W_OUTER = 4.0;
const R_INNER = 18.2;
const W_INNER = 3.4;
const CX = 32;
const CY = 32;

const LEFT_OUTER_TRACK = describeArc(CX, CY, R_OUTER, LEFT_START, LEFT_END, 1);
const RIGHT_OUTER_TRACK = describeArc(CX, CY, R_OUTER, RIGHT_START, RIGHT_END, 0);
const LEFT_INNER_TRACK = describeArc(CX, CY, R_INNER, LEFT_START, LEFT_END, 1);
const RIGHT_INNER_TRACK = describeArc(CX, CY, R_INNER, RIGHT_START, RIGHT_END, 0);

// Mini single-family 270-degree arc gauge for dual-arc account tiles
const MINI_CX = 22;
const MINI_CY = 22;
const MINI_R = 16.5;
const MINI_START = 225;
const MINI_SPAN = 270;
const MINI_TRACK = describeArc(MINI_CX, MINI_CY, MINI_R, MINI_START, MINI_START + MINI_SPAN, 1);

const MiniFamilyArc = memo(function MiniFamilyArc({
  label,
  pct,
  accent = "sky",
  size = 40,
  title,
}) {
  const uid = useId().replace(/:/g, "");
  const hasPct = pct !== null && pct !== undefined && !Number.isNaN(Number(pct));
  const clamped = hasPct ? Math.max(0, Math.min(100, Number(pct))) : null;
  const tone = pctTone(clamped);

  const filledPath = useMemo(() => {
    if (!hasPct || clamped <= 0) return null;
    const end = MINI_START + (Math.max(2, clamped) / 100) * MINI_SPAN;
    return describeArc(MINI_CX, MINI_CY, MINI_R, MINI_START, end, 1);
  }, [hasPct, clamped]);

  const trackStroke =
    accent === "indigo" ? "rgba(129, 140, 248, 0.16)" : "rgba(125, 211, 252, 0.16)";
  const badgeColor = accent === "indigo" ? "#a5b4fc" : "#7dd3fc";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      title={title}
      role="img"
      aria-label={title || `${label} ${hasPct ? `${clamped}%` : "--"}`}
    >
      <svg viewBox="0 0 44 44" width={size} height={size} className="w-full h-full overflow-visible">
        <defs>
          <radialGradient id={`mini-dial-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(22,26,38,0.72)" />
            <stop offset="100%" stopColor="rgba(9,11,17,0.82)" />
          </radialGradient>
        </defs>
        <circle
          cx={MINI_CX}
          cy={MINI_CY}
          r={20}
          fill={`url(#mini-dial-${uid})`}
          stroke="rgba(186,230,253,0.14)"
          strokeWidth="0.75"
        />
        <path
          d={MINI_TRACK}
          fill="none"
          stroke={trackStroke}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        {filledPath && (
          <path
            d={filledPath}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        )}
        <text
          x={MINI_CX}
          y={MINI_CY + 2}
          textAnchor="middle"
          fill={hasPct ? tone.stroke : "#94a3b8"}
          fontSize={clamped === 100 ? "8.5" : "9.5"}
          fontWeight="700"
          fontFamily="var(--font-mono, monospace)"
          className="tabular-nums"
        >
          {hasPct ? `${clamped}%` : "--"}
        </text>
        <text
          x={MINI_CX}
          y={38.5}
          textAnchor="middle"
          fill={badgeColor}
          fontSize="7"
          fontWeight="700"
          fontFamily="var(--font-mono, monospace)"
        >
          {label}
        </text>
      </svg>
    </div>
  );
});

const ConcentricArcCore = memo(function ConcentricArcCore({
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

  // Compute filled paths
  const leftOuterPath = useMemo(() => {
    if (g5hPct === null || g5hPct === undefined || g5hPct <= 0) return null;
    const end = LEFT_START + (Math.min(100, Math.max(1, g5hPct)) / 100) * ARC_SPAN;
    return describeArc(CX, CY, R_OUTER, LEFT_START, end, 1);
  }, [g5hPct]);

  const rightOuterPath = useMemo(() => {
    if (gwPct === null || gwPct === undefined || gwPct <= 0) return null;
    const end = RIGHT_START - (Math.min(100, Math.max(1, gwPct)) / 100) * ARC_SPAN;
    return describeArc(CX, CY, R_OUTER, RIGHT_START, end, 0);
  }, [gwPct]);

  const leftInnerPath = useMemo(() => {
    if (c5hPct === null || c5hPct === undefined || c5hPct <= 0) return null;
    const end = LEFT_START + (Math.min(100, Math.max(1, c5hPct)) / 100) * ARC_SPAN;
    return describeArc(CX, CY, R_INNER, LEFT_START, end, 1);
  }, [c5hPct]);

  const rightInnerPath = useMemo(() => {
    if (cwPct === null || cwPct === undefined || cwPct <= 0) return null;
    const end = RIGHT_START - (Math.min(100, Math.max(1, cwPct)) / 100) * ARC_SPAN;
    return describeArc(CX, CY, R_INNER, RIGHT_START, end, 0);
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
        className="w-full h-full overflow-visible drop-shadow-[0_3px_10px_rgba(4,10,32,0.45)]"
      >
        <defs>
          <radialGradient id={`core-dial-grad-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(24,29,42,0.74)" />
            <stop offset="72%" stopColor="rgba(13,16,25,0.80)" />
            <stop offset="100%" stopColor="rgba(8,10,16,0.86)" />
          </radialGradient>
          <filter id={`core-glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Sapphire Optics Dial Background Plate */}
        <circle
          cx={CX}
          cy={CY}
          r={29}
          fill={`url(#core-dial-grad-${uid})`}
          stroke="rgba(186,230,253,0.16)"
          strokeWidth="0.85"
        />

        {/* 12 o'clock polar divider tick */}
        <line
          x1={CX}
          y1="5.2"
          x2={CX}
          y2="9.2"
          stroke="rgba(186,230,253,0.32)"
          strokeWidth="1"
          strokeLinecap="round"
        />

        {/* Outer Ring Background Tracks (Gemini / Slots 0,1) — Translucent Sapphire */}
        <path
          d={LEFT_OUTER_TRACK}
          fill="none"
          stroke="rgba(125, 211, 252, 0.13)"
          strokeWidth={W_OUTER}
          strokeLinecap="round"
        />
        <path
          d={RIGHT_OUTER_TRACK}
          fill="none"
          stroke="rgba(125, 211, 252, 0.13)"
          strokeWidth={W_OUTER}
          strokeLinecap="round"
        />

        {/* Outer Ring Filled Arcs */}
        {leftOuterPath && (
          <path
            d={leftOuterPath}
            fill="none"
            stroke={g5hTone.stroke}
            strokeWidth={W_OUTER}
            strokeLinecap="round"
            filter={g5hPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}
        {rightOuterPath && (
          <path
            d={rightOuterPath}
            fill="none"
            stroke={gwTone.stroke}
            strokeWidth={W_OUTER}
            strokeLinecap="round"
            filter={gwPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}

        {/* Inner Ring Background Tracks (Claude / Slots 2,3) — Translucent Indigo */}
        <path
          d={LEFT_INNER_TRACK}
          fill="none"
          stroke="rgba(129, 140, 248, 0.13)"
          strokeWidth={W_INNER}
          strokeLinecap="round"
        />
        <path
          d={RIGHT_INNER_TRACK}
          fill="none"
          stroke="rgba(129, 140, 248, 0.13)"
          strokeWidth={W_INNER}
          strokeLinecap="round"
        />

        {/* Inner Ring Filled Arcs */}
        {leftInnerPath && (
          <path
            d={leftInnerPath}
            fill="none"
            stroke={c5hTone.stroke}
            strokeWidth={W_INNER}
            strokeLinecap="round"
            filter={c5hPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}
        {rightInnerPath && (
          <path
            d={rightInnerPath}
            fill="none"
            stroke={cwTone.stroke}
            strokeWidth={W_INNER}
            strokeLinecap="round"
            filter={cwPct > 15 ? `url(#core-glow-${uid})` : undefined}
          />
        )}

        {/* Orbital Pip at 6 o'clock for Flash Image */}
        {channels?.img && (
          <circle
            cx={CX}
            cy={58}
            r={2.2}
            fill={imgTone.stroke}
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="0.6"
            className={imgPct <= 5 ? "animate-pulse" : ""}
          />
        )}

        {/* Center Digital Telemetry Readout */}
        {isLoading ? (
          <circle
            cx={CX}
            cy={CY}
            r={3.5}
            fill="#38bdf8"
            className="animate-ping"
            style={{ transformOrigin: "center" }}
          />
        ) : isError ? (
          <text
            x={CX}
            y={CY + 3.8}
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
            x={CX}
            y={CY + 3.5}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="9"
            fontWeight="600"
            fontFamily="var(--font-mono, monospace)"
          >
            OFF
          </text>
        ) : (
          <text
            x={CX}
            y={CY + 3.8}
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
});

export default ConcentricArcCore;
export { ConcentricArcCore, MiniFamilyArc };
