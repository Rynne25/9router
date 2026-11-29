"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConsoleDrawerStore } from "@/store/consoleDrawerStore";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const MAX_LINES = 1000;
const INITIAL_VISIBLE_LINES = 120;
const LOAD_MORE_STEP = 120;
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
  return "text-slate-300/85";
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
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_LINES);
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
    "flex size-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-sky-300";

  return (
    <section
      aria-label="Live console"
      aria-hidden={!open}
      style={{ height: `${heightVh}vh` }}
      className={cn(
        "!fixed bottom-0 left-0 right-0 z-50 flex flex-col glass-panel-elevated border-x-0 border-b-0 rounded-t-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85)] transition-all duration-200 ease-out",
        open ? "visible opacity-100 translate-y-0" : "invisible opacity-0 pointer-events-none translate-y-full"
      )}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Thay đổi chiều cao console"
        onPointerDown={startResize}
        className="absolute inset-x-0 -top-1.5 h-3 cursor-ns-resize flex items-center justify-center"
      >
        <span className="h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
      </div>
      <header className="flex h-10 shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 rounded-full",
            paused
              ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
              : connected
                ? "bg-emerald-400 shadow-[0_0_8px_1px_rgba(52,211,153,0.8)]"
                : "bg-slate-500"
          )}
        />
        <span className="text-xs font-semibold text-white">
          Live Console {paused ? "· Tạm dừng" : ""}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-sky-300/80">
          {lines.length} dòng
        </span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={togglePause} className={iconBtn} aria-label={paused ? "Tiếp tục" : "Tạm dừng"} title={paused ? "Tiếp tục" : "Tạm dừng"}>
            <span className="material-symbols-outlined text-[16px]">{paused ? "play_arrow" : "pause"}</span>
          </button>
          <button type="button" onClick={clearLogs} className={iconBtn} aria-label="Xóa nhật ký" title="Xóa nhật ký">
            <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playHudSound("click");
              setOpen(false);
            }}
            className={iconBtn}
            aria-label="Đóng console"
            title="Đóng (Ctrl+`)"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      </header>
      <div ref={scrollRef} className="custom-scrollbar glass-well m-2.5 mt-2 rounded-xl min-h-0 flex-1 overflow-auto px-3.5 py-2.5 font-mono text-[11px] tabular-nums leading-[1.6]">
        {!open ? null : lines.length === 0 ? (
          <p className="text-slate-400">{connected ? "Đang chờ nhật ký…" : "Đang kết nối luồng SSE…"}</p>
        ) : (
          <>
            {lines.length > visibleLimit && (
              <div className="mb-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + LOAD_MORE_STEP)}
                  className="rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-400/20 cursor-pointer"
                >
                  Tải thêm ({lines.length - visibleLimit} dòng cũ hơn)
                </button>
              </div>
            )}
            {lines.slice(-visibleLimit).map((text, i) => (
              <div
                key={i}
                style={{ contentVisibility: "auto", containIntrinsicSize: "auto 18px" }}
                className={cn("whitespace-pre-wrap break-all", lineTone(text))}
              >
                {text}
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
