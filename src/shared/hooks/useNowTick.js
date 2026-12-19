"use client";

import { useState, useEffect } from "react";

// Module-level shared tickers keyed by intervalMs so 20+ cards share ONE timer
// instead of spawning N separate setInterval loops. Automatically pauses when tab is hidden.
const tickers = new Map();

function getTicker(intervalMs) {
  let ticker = tickers.get(intervalMs);
  if (ticker) return ticker;

  const listeners = new Set();
  let timer = null;

  const notifyAll = () => {
    const now = Date.now();
    for (const cb of listeners) cb(now);
  };

  const stopTimer = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const startTimer = () => {
    if (timer !== null || listeners.size === 0) return;
    if (typeof document !== "undefined" && document.hidden) return;
    timer = setInterval(notifyAll, intervalMs);
  };

  const handleVisibility = () => {
    if (typeof document === "undefined") return;
    if (document.hidden) {
      stopTimer();
    } else if (listeners.size > 0) {
      notifyAll();
      startTimer();
    }
  };

  ticker = {
    subscribe(cb) {
      const wasEmpty = listeners.size === 0;
      listeners.add(cb);
      if (wasEmpty && typeof document !== "undefined") {
        document.addEventListener("visibilitychange", handleVisibility);
      }
      startTimer();
      return () => {
        listeners.delete(cb);
        if (listeners.size === 0) {
          stopTimer();
          if (typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", handleVisibility);
          }
          tickers.delete(intervalMs);
        }
      };
    },
  };

  tickers.set(intervalMs, ticker);
  return ticker;
}

export function useNowTick(intervalMs = 1000, enabled = true) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return undefined;
    const ticker = getTicker(intervalMs);
    return ticker.subscribe(setNow);
  }, [intervalMs, enabled]);

  return now;
}
