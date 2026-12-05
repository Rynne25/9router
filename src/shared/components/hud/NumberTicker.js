"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

function formatNumber(val, decimals) {
  if (decimals > 0) {
    return val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return Math.round(val).toLocaleString("en-US");
}

export function NumberTicker({
  value,
  suffix = "",
  prefix = "",
  decimals = 0,
  className = "",
}) {
  const { motionPaused } = useHudPrefs();
  const numericTarget = typeof value === "number" && Number.isFinite(value) ? value : 0;

  const valueRef = useRef(null);
  const currentRef = useRef(numericTarget);
  const [initialText] = useState(() => formatNumber(numericTarget, decimals));

  useEffect(() => {
    const node = valueRef.current;
    if (!node) return;

    if (motionPaused) {
      currentRef.current = numericTarget;
      node.textContent = formatNumber(numericTarget, decimals);
      return;
    }

    const startValue = currentRef.current;
    if (Math.abs(numericTarget - startValue) < 1e-6) {
      currentRef.current = numericTarget;
      node.textContent = formatNumber(numericTarget, decimals);
      return;
    }

    const duration = 320;
    const startTime = performance.now();
    let rafId = null;

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startValue + (numericTarget - startValue) * eased;
      currentRef.current = next;
      if (valueRef.current) {
        valueRef.current.textContent = formatNumber(next, decimals);
      }

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = numericTarget;
        if (valueRef.current) {
          valueRef.current.textContent = formatNumber(numericTarget, decimals);
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [numericTarget, motionPaused, decimals]);

  return (
    <span className={cn("hud-telemetry-num inline-flex items-baseline", className)}>
      {prefix && <span>{prefix}</span>}
      <span ref={valueRef} suppressHydrationWarning>{initialText}</span>
      {suffix && <span>{suffix}</span>}
    </span>
  );
}

export default NumberTicker;
