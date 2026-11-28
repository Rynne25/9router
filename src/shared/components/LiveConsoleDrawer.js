"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConsoleDrawerStore } from "@/store/consoleDrawerStore";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const MAX_LINES = 1000;
const MIN_VH = 15;
const MAX_VH = 85;
const DEFAULT_VH = 35;
const LOG_ENDPOINT = "/api/translator/console-logs";

const lineToText = (line) => {
  if (typeof line === "string") return line;
  if (line && typeof line === "object") {
    const text = line.text ?? line.message ?? line.line;
    return typeof text === "string" ? text : JSON.stringify(line);
  }
  return String(line ?? "");
};

const lineTone = (text) => {
  if (/\b(error|fail(ed)?|fatal|exception)\b/i.test(text)) return "text-rose-400";
  if (/\b(warn(ing)?)\b/i.test(text)) return "text-amber-300";
  return "text-white/70";
};

const isTypingTarget = (el) => {
  const tag = el?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el?.isContentEditable);
};

export default function LiveConsoleDrawer() {
  const open = useConsoleDrawerStore((s) => s.open);
  const setOpen = useConsoleDrawerStore((s) => s.setOpen);
  const toggle = useConsoleDrawerStore((s) => s.toggle);

  const [lines, setLines] = useState([]);
  const [paused, setPaused] = useState(false);
  const [heightVh, setHeightVh] = useState(DEFAULT_VH);
  const [connected, setConnected] = useState(false);

  const bufferRef = useRef([]);
  const pausedRef = useRef(false);
  const rafRef = useRef(0);
  const scrollRef = useRef(null);

  const flush = useCallback(() => {
    rafRef.current = 0;
    if (pausedRef.current) return;
    setLines(bufferRef.current.slice());
  }, []);

  const scheduleFlush = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(flush);
  }, [flush]);

  const pushLines = useCallback(
    (incoming) => {
      const merged = bufferRef.current.concat(incoming.map(lineToText));
      bufferRef.current = merged.length > MAX_LINES ? merged.slice(-MAX_LINES) : merged;
      scheduleFlush();
    },
    [scheduleFlush]
  );

  // Ctrl+` toggles drawer, Escape closes it
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "`" || e.code === "Backquote")) {
        e.preventDefault();
        playHudSound("toggle");
        toggle();
        return;
      }
      if (e.key === "Escape" && useConsoleDrawerStore.getState().open && !isTypingTarget(e.target)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle, setOpen]);

  // Stream console logs only while the drawer is open
  useEffect(() => {
    if (!open) return undefined;
    const es = new EventSource(`${LOG_ENDPOINT}/stream`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "init" && Array.isArray(msg.logs)) {
          bufferRef.current = msg.logs.slice(-MAX_LINES).map(lineToText);
          scheduleFlush();
        } else if (msg.type === "line") {
          pushLines([msg.line]);
        } else if (msg.type === "lines" && Array.isArray(msg.lines)) {
          pushLines(msg.lines);
        } else if (msg.type === "clear") {
          bufferRef.current = [];
          scheduleFlush();
        }
      } catch {
        /* ignore malformed SSE frame */
      }
    };
    return () => {
      es.close();
      setConnected(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [open, pushLines, scheduleFlush]);

  // Autoscroll while live
  useEffect(() => {
    const el = scrollRef.current;
    if (el && open && !paused) el.scrollTop = el.scrollHeight;
  }, [lines, open, paused]);

  const togglePause = () => {
    playHudSound("toggle");
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    if (!next) setLines(bufferRef.current.slice());
  };

  const clearLogs = async () => {
    playHudSound("click");
    bufferRef.current = [];
    setLines([]);
    try {
      await fetch(LOG_ENDPOINT, { method: "DELETE" });
    } catch {
      /* local clear already applied */
    }
  };

  const startResize = (e) => {
    e.preventDefault();
    const onMove = (ev) => {
      const vh = ((window.innerHeight - ev.clientY) / window.innerHeight) * 100;
      setHeightVh(Math.min(MAX_VH, Math.max(MIN_VH, vh)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const iconBtn =
    "flex size-6 items-center justify-center rounded-md text-white/55 transition-colors hover:bg-white/[0.07] hover:text-white";

  return (
    <section
      aria-label="Live console"
      aria-hidden={!open}
      style={{ height: `${heightVh}vh` }}
      className={cn(
        "fixed bottom-0 left-0 right-0 z-50 flex flex-col border-t border-white/[0.09] bg-[#0A0B0E]/95 backdrop-blur-md shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.8)] transition-transform duration-200 ease-out",
        open ? "translate-y-0" : "pointer-events-none translate-y-full"
      )}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize console"
        onPointerDown={startResize}
        className="absolute inset-x-0 -top-1 h-2 cursor-ns-resize"
      />
      <header className="flex h-8 shrink-0 items-center gap-2 border-b border-white/[0.07] px-3">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 rounded-full",
            paused
              ? "bg-amber-400"
              : connected
                ? "bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.7)]"
                : "bg-white/25"
          )}
        />
        <span className="font-mono text-[11px] uppercase tracking-wider text-white/60">
          Live Console {paused ? "· paused" : ""}
        </span>
        <span className="font-mono text-[10px] text-white/30">{lines.length} lines</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={togglePause} className={iconBtn} aria-label={paused ? "Resume" : "Pause"} title={paused ? "Resume" : "Pause"}>
            <span className="material-symbols-outlined text-[16px]">{paused ? "play_arrow" : "pause"}</span>
          </button>
          <button type="button" onClick={clearLogs} className={iconBtn} aria-label="Clear" title="Clear">
            <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playHudSound("click");
              setOpen(false);
            }}
            className={iconBtn}
            aria-label="Close console"
            title="Close (Ctrl+`)"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      </header>
      <div ref={scrollRef} className="custom-scrollbar min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[11px] leading-[1.55]">
        {lines.length === 0 ? (
          <p className="text-white/30">{connected ? "Waiting for logs…" : "Connecting…"}</p>
        ) : (
          lines.map((text, i) => (
            <div key={i} className={cn("whitespace-pre-wrap break-all", lineTone(text))}>
              {text}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
