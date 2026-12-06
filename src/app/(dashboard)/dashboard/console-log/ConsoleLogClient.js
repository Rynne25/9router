"use client";

import { memo, useState, useEffect, useRef, useMemo, useCallback } from "react";
import { MagneticButton, NumberTicker } from "@/shared/components/hud";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";
import {
  parseLogLine,
  formatMetaChips,
  HTTP_LOG_RE,
  matchesCategory,
} from "./logParser";

const CATEGORY_FILTERS = [
  { id: "all", label: "Tất cả", icon: "list_alt" },
  { id: "error", label: "Lỗi & Cảnh báo", icon: "error" },
  { id: "request", label: "Request & Model", icon: "bolt" },
  { id: "mitm", label: "Proxy & MITM", icon: "security" },
  { id: "token", label: "Token & Auth", icon: "vpn_key" },
];

const LEVEL_STYLES = {
  ERROR: {
    badge: "bg-rose-500/15 text-rose-300 border-rose-400/35",
    row: "bg-rose-500/[0.06] hover:bg-rose-500/[0.11] border-l-2 border-l-rose-400",
    text: "text-rose-200",
    dot: "bg-rose-400",
  },
  WARN: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-400/35",
    row: "bg-amber-500/[0.05] hover:bg-amber-500/[0.10] border-l-2 border-l-amber-400",
    text: "text-amber-100",
    dot: "bg-amber-400",
  },
  INFO: {
    badge: "bg-sky-500/15 text-sky-300 border-sky-400/35",
    row: "hover:bg-white/[0.04] border-l-2 border-l-sky-400/70",
    text: "text-slate-200",
    dot: "bg-sky-400",
  },
  DEBUG: {
    badge: "bg-indigo-500/15 text-indigo-300 border-indigo-400/35",
    row: "hover:bg-white/[0.04] border-l-2 border-l-indigo-400/70",
    text: "text-slate-300",
    dot: "bg-indigo-400",
  },
  LOG: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/35",
    row: "hover:bg-white/[0.04] border-l-2 border-l-emerald-400/60",
    text: "text-slate-200",
    dot: "bg-emerald-400",
  },
};

const TAG_COLORS = {
  TOKEN_REFRESH: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
  BG_TOKEN_REFRESH: "bg-violet-500/15 text-violet-300 border-violet-400/30",
  TOKEN: "bg-teal-500/15 text-teal-300 border-teal-400/30",
  ProxyFetch: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  Proxy: "bg-sky-500/20 text-sky-300 border-sky-400/40 font-semibold",
  MITM: "bg-indigo-500/20 text-indigo-200 border-indigo-400/45 font-bold",
  FAILOVER: "bg-amber-500/20 text-amber-300 border-amber-400/45 font-bold",
  "Antigravity Usage": "bg-sky-500/15 text-sky-300 border-sky-400/30",
  Combo: "bg-pink-500/15 text-pink-300 border-pink-400/30",
  GEMINI_NATIVE: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  QODER: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/30",
  AutoPing: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  Tunnel: "bg-orange-500/15 text-orange-300 border-orange-400/30",
  Tailscale: "bg-sky-500/15 text-sky-300 border-sky-400/30",
};

const METHOD_COLORS = {
  GET: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  POST: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  PUT: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  PATCH: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  DELETE: "bg-rose-500/15 text-rose-300 border-rose-400/30",
};

function getHttpStatusTone(status) {
  if (!status) return "";
  if (status >= 500) return "bg-rose-500/20 text-rose-300 border-rose-400/40";
  if (status >= 400) return "bg-amber-500/20 text-amber-300 border-amber-400/40";
  if (status >= 300) return "bg-sky-500/15 text-sky-300 border-sky-400/30";
  return "bg-emerald-500/15 text-emerald-300 border-emerald-400/30";
}

const HighlightedText = memo(function HighlightedText({ text, regex, queryLower }) {
  if (!regex || !queryLower || !text) return text;
  const parts = String(text).split(regex);
  if (parts.length === 1) return text;

  return parts.map((part, idx) =>
    part.toLowerCase() === queryLower ? (
      <mark key={idx} className="rounded bg-amber-400/30 px-0.5 text-amber-100">
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
});

let cachedConsoleEntries = [];
let cachedConsoleNextId = 1;
const INITIAL_VISIBLE_ROWS = 100;
const VISIBLE_ROWS_STEP = 100;

export default function ConsoleLogClient() {
  const [entries, setEntries] = useState(() => cachedConsoleEntries);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);
  const [connected, setConnected] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [groupDuplicates, setGroupDuplicates] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrapLines, setWrapLines] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const [copiedId, setCopiedId] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const logRef = useRef(null);
  const nextIdRef = useRef(cachedConsoleNextId);
  const copyTimerRef = useRef(null);
  const copyAllTimerRef = useRef(null);
  const pendingQueueRef = useRef([]);
  const batchFlushTimeoutRef = useRef(null);

  const flushPendingLogs = useCallback(() => {
    batchFlushTimeoutRef.current = null;
    if (pendingQueueRef.current.length === 0) return;
    const incoming = pendingQueueRef.current;
    pendingQueueRef.current = [];
    setEntries((prev) => {
      const next = [...prev, ...incoming];
      return next.length > CONSOLE_LOG_CONFIG.maxLines
        ? next.slice(-CONSOLE_LOG_CONFIG.maxLines)
        : next;
    });
  }, []);

  const queueIncomingLog = useCallback((entry) => {
    pendingQueueRef.current.push(entry);
    if (!batchFlushTimeoutRef.current) {
      batchFlushTimeoutRef.current = setTimeout(flushPendingLogs, 60);
    }
  }, [flushPendingLogs]);

  const queueIncomingLogs = useCallback((entryList) => {
    pendingQueueRef.current.push(...entryList);
    if (!batchFlushTimeoutRef.current) {
      batchFlushTimeoutRef.current = setTimeout(flushPendingLogs, 60);
    }
  }, [flushPendingLogs]);

  useEffect(() => {
    return () => {
      clearTimeout(copyTimerRef.current);
      clearTimeout(copyAllTimerRef.current);
      if (batchFlushTimeoutRef.current) clearTimeout(batchFlushTimeoutRef.current);
    };
  }, []);

  const toParsedEntry = useCallback((rawLine) => {
    const id = nextIdRef.current++;
    cachedConsoleNextId = nextIdRef.current;
    return { ...parseLogLine(rawLine), id, rowKey: String(id) };
  }, []);

  useEffect(() => {
    cachedConsoleEntries = entries;
  }, [entries]);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
      setExpandedKeys(new Set());
    } catch (err) {
      console.error("Failed to clear console logs:", err);
    }
  };

  useEffect(() => {
    const es = new EventSource("/api/translator/console-logs/stream");

    es.onopen = () => setConnected(true);

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "init" && Array.isArray(msg.logs)) {
          if (batchFlushTimeoutRef.current) clearTimeout(batchFlushTimeoutRef.current);
          pendingQueueRef.current = [];
          const initial = msg.logs.slice(-CONSOLE_LOG_CONFIG.maxLines).map(toParsedEntry);
          setEntries(initial);
          setExpandedKeys(new Set());
        } else if (msg.type === "line" && typeof msg.line === "string") {
          const entry = toParsedEntry(msg.line);
          queueIncomingLog(entry);
        } else if (msg.type === "lines" && Array.isArray(msg.lines)) {
          const incoming = msg.lines.map(toParsedEntry);
          queueIncomingLogs(incoming);
        } else if (msg.type === "clear") {
          if (batchFlushTimeoutRef.current) clearTimeout(batchFlushTimeoutRef.current);
          pendingQueueRef.current = [];
          setEntries([]);
          setExpandedKeys(new Set());
        }
      } catch {
        /* ignore heartbeat or non-JSON messages */
      }
    };

    es.onerror = () => setConnected(false);

    return () => {
      es.close();
      if (batchFlushTimeoutRef.current) clearTimeout(batchFlushTimeoutRef.current);
    };
  }, [toParsedEntry, queueIncomingLog, queueIncomingLogs]);

  const counts = useMemo(() => {
    const c = { all: entries.length, error: 0, warn: 0, request: 0, mitm: 0, token: 0 };
    for (const item of entries) {
      if (item.level === "ERROR") c.error += 1;
      if (item.level === "WARN") c.warn += 1;
      if (matchesCategory(item, "request")) c.request += 1;
      if (matchesCategory(item, "mitm")) c.mitm += 1;
      if (matchesCategory(item, "token")) c.token += 1;
    }
    return { ...c, errorAndWarn: c.error + c.warn };
  }, [entries]);

  const trimmedQuery = searchQuery.trim();
  const queryLower = trimmedQuery.toLowerCase();

  const searchRegex = useMemo(() => {
    if (!trimmedQuery) return null;
    const escaped = trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(${escaped})`, "i");
  }, [trimmedQuery]);

  const filteredEntries = useMemo(() => {
    const list = entries.filter((item) => {
      if (!matchesCategory(item, categoryFilter)) return false;
      if (queryLower && !item.raw.toLowerCase().includes(queryLower)) return false;
      return true;
    });

    if (!groupDuplicates) {
      return list.map((item) => ({ ...item, count: 1 }));
    }

    const grouped = [];
    for (const item of list) {
      const prev = grouped[grouped.length - 1];
      if (prev && prev.dedupKey === item.dedupKey) {
        prev.count += 1;
        if (item.time) prev.time = item.time;
      } else {
        grouped.push({ ...item, count: 1 });
      }
    }
    return grouped;
  }, [entries, categoryFilter, queryLower, groupDuplicates]);

  const scrollToBottom = useCallback(() => {
    if (!logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, []);

  useEffect(() => {
    if (!autoScroll) return;
    scrollToBottom();
  }, [filteredEntries, autoScroll, scrollToBottom]);

  const toggleExpand = (rowKey) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) {
        next.delete(rowKey);
      } else {
        next.add(rowKey);
      }
      return next;
    });
  };

  const handleRowKeyDown = (e, rowKey) => {
    if (e.target.closest("button")) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleExpand(rowKey);
    }
  };

  const handleCopySingle = async (e, entry) => {
    e.stopPropagation();
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    const text = entry.count > 1 ? `${entry.raw} (×${entry.count})` : entry.raw;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(entry.rowKey);
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((cur) => (cur === entry.rowKey ? null : cur));
      }, 1500);
    } catch (err) {
      console.error("Failed to copy log line:", err);
    }
  };

  const handleCopyAll = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard?.writeText ||
      !filteredEntries.length
    ) {
      return;
    }
    const text = filteredEntries
      .map((item) => (item.count > 1 ? `${item.raw} (×${item.count})` : item.raw))
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      clearTimeout(copyAllTimerRef.current);
      copyAllTimerRef.current = setTimeout(() => setCopiedAll(false), 1800);
    } catch (err) {
      console.error("Failed to copy all logs:", err);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden h-[calc(100vh-140px)] max-h-[900px]">
      {/* Frosted Obsidian Glass Telemetry Controls Header */}
      <section className="glass-panel-elevated relative shrink-0 overflow-hidden rounded-2xl px-4 py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-32 w-48 rounded-full bg-sky-400/12 blur-2xl"
        />

        <div className="relative flex flex-col gap-3">
          {/* Top Row: Live Beacon + Title + Quick Metrics + Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="relative flex size-2.5 shrink-0 items-center justify-center">
                  {connected && (
                    <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                  )}
                  <span
                    className={`relative inline-flex size-2 rounded-full ${
                      connected
                        ? "bg-emerald-400 shadow-[0_0_8px_rgba(168,85,247,0.9)]"
                        : "bg-rose-400"
                    }`}
                  />
                </span>
                <span className="hidden sm:inline-flex items-center rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Console Stream
                </span>
                <h2 className="text-sm sm:text-base font-semibold text-text-main tracking-tight">
                  Luồng Console trực tiếp
                </h2>
              </div>

              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider ${
                  connected
                    ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
                    : "border-rose-400/35 bg-rose-400/12 text-rose-300"
                }`}
              >
                {connected ? "LIVE SSE" : "MẤT KẾT NỐI"}
              </span>

              {/* Level Summary Counters */}
              <div className="hidden md:flex items-center gap-1.5 pl-2.5 border-l border-white/10 font-mono text-[10.5px] tabular-nums">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-slate-300">
                  Tổng
                  <NumberTicker value={counts.all} className="font-bold text-slate-50" />
                </span>
                {counts.error > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/35 px-2.5 py-0.5 text-rose-300 font-semibold">
                    <span className="size-1.5 rounded-full bg-rose-400" />
                    <NumberTicker value={counts.error} /> Lỗi
                  </span>
                )}
                {counts.warn > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-amber-300 font-semibold">
                    <span className="size-1.5 rounded-full bg-amber-400" />
                    <NumberTicker value={counts.warn} /> Cảnh báo
                  </span>
                )}
              </div>
            </div>

            {/* Action Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              <MagneticButton strength={4}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={() => setWrapLines((v) => !v)}
                  aria-pressed={wrapLines}
                  aria-label="Ngắt dòng tự động"
                  title={wrapLines ? "Đang xuống dòng tự động" : "Đang hiển thị gọn 1 dòng"}
                  className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-semibold transition-all cursor-pointer ${
                    wrapLines
                      ? "border-sky-400/50 bg-sky-400/15 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.2)]"
                      : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-100 hover:border-sky-400/30"
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">wrap_text</span>
                  <span className="hidden sm:inline">Ngắt dòng</span>
                </button>
              </MagneticButton>

              <MagneticButton strength={4}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={() => setGroupDuplicates((v) => !v)}
                  aria-pressed={groupDuplicates}
                  aria-label="Gộp các dòng log trùng"
                  title="Tự động gộp các dòng log trùng nhau liên tiếp thành ×N"
                  className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-semibold transition-all cursor-pointer ${
                    groupDuplicates
                      ? "border-emerald-400/45 bg-emerald-400/15 text-emerald-300"
                      : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-100 hover:border-sky-400/30"
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">filter_none</span>
                  <span className="hidden sm:inline">Gộp trùng</span>
                </button>
              </MagneticButton>

              <MagneticButton strength={5}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={() => setAutoScroll((v) => !v)}
                  aria-pressed={autoScroll}
                  aria-label={autoScroll ? "Tạm dừng tự cuộn" : "Bật tự cuộn"}
                  title={autoScroll ? "Đang tự cuộn xuống dòng mới nhất" : "Đã tạm dừng tự cuộn"}
                  className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-semibold transition-all cursor-pointer ${
                    autoScroll
                      ? "border-indigo-400/50 bg-indigo-500/18 text-indigo-200 shadow-[0_0_12px_rgba(99,102,241,0.22)]"
                      : "border-amber-400/45 bg-amber-400/15 text-amber-300"
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {autoScroll ? "vertical_align_bottom" : "pause"}
                  </span>
                  <span className="hidden sm:inline">{autoScroll ? "Tự cuộn" : "Tạm dừng"}</span>
                </button>
              </MagneticButton>

              <MagneticButton strength={5}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={handleCopyAll}
                  aria-label="Sao chép toàn bộ log đang hiển thị"
                  className="inline-flex h-7.5 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 font-mono text-[11px] font-medium text-slate-300 hover:text-slate-50 hover:border-sky-400/35 transition-all cursor-pointer"
                  title="Sao chép toàn bộ log đang hiển thị"
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {copiedAll ? "check" : "content_copy"}
                  </span>
                  <span className="hidden sm:inline">{copiedAll ? "Đã chép" : "Chép"}</span>
                </button>
              </MagneticButton>

              <MagneticButton strength={5}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={handleClear}
                  aria-label="Xóa toàn bộ nhật ký"
                  className="inline-flex h-7.5 items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/12 px-3 font-mono text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 transition-all cursor-pointer"
                  title="Xóa toàn bộ nhật ký"
                >
                  <span className="material-symbols-outlined text-[13px]">delete</span>
                  <span>Xóa Log</span>
                </button>
              </MagneticButton>
            </div>
          </div>

          {/* Bottom Row: Pill Category Filters + Glass Well Search */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2.5 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_FILTERS.map((f) => {
                const active = categoryFilter === f.id;
                const count = f.id === "error" ? counts.errorAndWarn : (counts[f.id] ?? 0);
                const isErrorTab = f.id === "error" && count > 0;
                return (
                  <MagneticButton key={f.id} strength={4}>
                    <button
                      type="button"
                      data-cursor-target="true"
                      aria-pressed={active}
                      onClick={() => setCategoryFilter(f.id)}
                      className={`inline-flex h-7.5 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? isErrorTab
                            ? "border-rose-400/55 bg-rose-500/18 text-rose-200 shadow-[0_0_14px_rgba(251,113,133,0.22)]"
                            : "border-sky-400/55 bg-gradient-to-r from-sky-500/22 to-indigo-500/22 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.22)]"
                          : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-100 hover:border-white/20"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[13px]">{f.icon}</span>
                      <span>{f.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 font-mono text-[11px] tabular-nums ${
                          active
                            ? "bg-white/15 text-white"
                            : isErrorTab
                              ? "bg-rose-500/20 text-rose-300"
                              : "bg-white/[0.06] text-slate-400"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  </MagneticButton>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <span className="material-symbols-outlined text-[15px] text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Tìm kiếm trong nhật ký console"
                placeholder="Tìm email, model, endpoint, lỗi..."
                className="glass-well w-full h-8 pl-9 pr-8 rounded-full font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus:ring-2 focus:ring-sky-400/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer"
                  aria-label="Xóa từ khóa tìm kiếm"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Frosted Dark Glass Log Viewport */}
      <section className="glass-panel flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl">
        {/* Top Prismatic Status Strip */}
        <div aria-hidden="true" className="relative h-[2px] w-full shrink-0 overflow-hidden bg-white/[0.06]">
          <div
            className={`h-full w-full ${
              connected && autoScroll
                ? "bg-gradient-to-r from-sky-400 via-indigo-400 to-sky-400 animate-pulse"
                : "bg-gradient-to-r from-transparent via-sky-400/50 to-transparent"
            }`}
          />
        </div>

        {/* Table Column Header */}
        <div className="hidden md:grid md:grid-cols-[78px_62px_136px_1fr_auto] items-center gap-2 px-3.5 py-2 bg-white/[0.03] border-b border-white/10 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 select-none">
          <span>Thời gian</span>
          <span className="text-center">Mức độ</span>
          <span>Nguồn / Tag</span>
          <span>Nội dung chi tiết</span>
          <span className="text-right pr-6">Thông số</span>
        </div>

        {/* Log Stream Body */}
        <div
          ref={logRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar bg-[#040712]/75 text-[11px] font-mono divide-y divide-white/[0.05]"
        >
          {filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[220px] text-slate-400 gap-2 font-sans">
              <span className="material-symbols-outlined text-[38px] text-sky-400/40">terminal</span>
              <span className="text-xs font-mono">
                {entries.length === 0
                  ? "Chưa có Log nào được ghi nhận."
                  : "Không có dòng Log nào khớp với bộ lọc hiện tại."}
              </span>
            </div>
          ) : (
            <>
              {filteredEntries.length > visibleLimit && (
                <div className="flex items-center justify-center gap-2 py-2 bg-white/[0.02] border-b border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + VISIBLE_ROWS_STEP)}
                    className="rounded-full border border-sky-400/35 bg-sky-400/12 px-3 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-400/20 cursor-pointer transition-colors"
                  >
                    Tải thêm ({filteredEntries.length - visibleLimit} dòng cũ hơn)
                  </button>
                  {visibleLimit > INITIAL_VISIBLE_ROWS && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit(INITIAL_VISIBLE_ROWS)}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/[0.08] cursor-pointer transition-colors"
                    >
                      Thu gọn
                    </button>
                  )}
                </div>
              )}
              {filteredEntries.slice(-visibleLimit).map((entry) => {
                const lvl = LEVEL_STYLES[entry.level] || LEVEL_STYLES.LOG;
                const tagTone =
                  TAG_COLORS[entry.tag] ||
                  "bg-slate-500/15 text-slate-300 border-white/15";
                const chips = formatMetaChips(entry.meta);
                const isExpanded = expandedKeys.has(entry.rowKey);
                const hasDetails =
                  Boolean(entry.meta) ||
                  entry.subTags.length > 0 ||
                  entry.message.length > 90 ||
                  entry.raw.includes("\n");
                const extraHttpMessage = entry.http
                  ? entry.message.replace(HTTP_LOG_RE, "").trim()
                  : "";

                return (
                  <div
                    key={entry.rowKey}
                    className={`group transition-colors ${lvl.row}`}
                    style={{ contentVisibility: "auto", containIntrinsicSize: "auto 36px" }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(entry.rowKey)}
                      onKeyDown={(e) => handleRowKeyDown(e, entry.rowKey)}
                      className="flex flex-col md:grid md:grid-cols-[78px_62px_136px_1fr_auto] md:items-center gap-1 md:gap-2 px-3.5 py-2 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400/60"
                    >
                      {/* Col 1 & 2 & 3 */}
                      <div className="flex items-center gap-2 md:contents">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums shrink-0">
                          <span className={`size-1.5 rounded-full shrink-0 ${lvl.dot}`} />
                          {entry.time || "--:--:--"}
                        </span>

                        <div className="flex md:justify-center shrink-0">
                          <span
                            className={`inline-flex items-center justify-center rounded-full border px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider w-[56px] text-center leading-none ${lvl.badge}`}
                          >
                            {entry.level}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none truncate max-w-[136px] ${tagTone}`}
                            title={entry.tag}
                          >
                            {entry.tag}
                          </span>
                          {entry.subTags.length > 0 && (
                            <span className="hidden lg:inline-flex items-center rounded bg-white/[0.06] px-1 py-0.5 text-[11px] text-slate-400 truncate max-w-[70px]">
                              {entry.subTags[0]}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Col 4: Message & Structured HTTP Pill */}
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0">
                        {entry.http ? (
                          <>
                            <div className="inline-flex flex-wrap items-center gap-1 min-w-0 max-w-full">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none shrink-0 ${
                                  METHOD_COLORS[entry.http.method] ||
                                  "bg-slate-500/15 text-slate-300 border-white/15"
                                }`}
                              >
                                {entry.http.method}
                              </span>
                              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-slate-100 truncate max-w-[200px] sm:max-w-[260px]">
                                <HighlightedText
                                  text={entry.http.path}
                                  regex={searchRegex}
                                  queryLower={queryLower}
                                />
                              </code>
                              {entry.http.status && (
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums shrink-0 ${getHttpStatusTone(
                                    entry.http.status
                                  )}`}
                                >
                                  {entry.http.status}
                                </span>
                              )}
                              {entry.http.duration && (
                                <span className="rounded bg-sky-400/12 border border-sky-400/30 px-1.5 py-0.5 text-[11px] text-sky-300 leading-none tabular-nums shrink-0">
                                  {entry.http.duration}
                                </span>
                              )}
                            </div>
                            {extraHttpMessage && (
                              <span
                                className={`min-w-0 flex-1 ${
                                  wrapLines || isExpanded ? "whitespace-pre-wrap break-words" : "truncate"
                                } ${lvl.text}`}
                                title={entry.message}
                              >
                                <HighlightedText
                                  text={extraHttpMessage}
                                  regex={searchRegex}
                                  queryLower={queryLower}
                                />
                              </span>
                            )}
                          </>
                        ) : (
                          <span
                            className={`min-w-0 flex-1 ${
                              wrapLines || isExpanded ? "whitespace-pre-wrap break-words" : "truncate"
                            } ${lvl.text}`}
                            title={entry.message}
                          >
                            <HighlightedText
                              text={entry.message}
                              regex={searchRegex}
                              queryLower={queryLower}
                            />
                          </span>
                        )}

                        {entry.count > 1 && (
                          <span className="inline-flex items-center rounded-full bg-sky-400/18 border border-sky-400/40 px-1.5 py-0.5 text-[11px] font-bold text-sky-200 shrink-0 leading-none tabular-nums">
                            ×{entry.count}
                          </span>
                        )}
                      </div>

                      {/* Col 5: Metadata Chips + Hover Actions */}
                      <div className="flex items-center justify-between md:justify-end gap-1.5 min-w-0 max-w-full">
                        {chips.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 min-w-0 max-w-full">
                            {chips.map((chip) => (
                              <span
                                key={chip.key}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none truncate max-w-[170px] ${chip.tone}`}
                              >
                                <HighlightedText
                                  text={chip.label}
                                  regex={searchRegex}
                                  queryLower={queryLower}
                                />
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => handleCopySingle(e, entry)}
                            aria-label="Sao chép dòng log này"
                            title="Sao chép dòng log này"
                            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-slate-100 opacity-70 md:opacity-0 md:group-hover:opacity-100 transition-opacity cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[13px]">
                              {copiedId === entry.rowKey ? "check" : "content_copy"}
                            </span>
                          </button>
                          <span
                            className={`material-symbols-outlined text-[15px] text-slate-400 transition-transform ${
                              isExpanded ? "rotate-180 text-sky-400" : ""
                            } ${hasDetails ? "opacity-80" : "opacity-30"}`}
                          >
                            expand_more
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Detail Inspector */}
                    {isExpanded && (
                      <div className="bg-[#060B19]/90 border-t border-white/10 px-4 py-3 text-[11px] space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-sans">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-semibold text-slate-200">
                              Chi tiết dòng Log
                            </span>
                            {entry.subTags.length > 0 && (
                              <span>
                                Nhãn phụ:{" "}
                                <code className="text-sky-300 font-mono">
                                  {entry.subTags.join(" / ")}
                                </code>
                              </span>
                            )}
                            <span>
                              Phân loại:{" "}
                              <code className="text-indigo-300 font-mono">
                                {entry.category}
                              </code>
                            </span>
                          </div>
                          <button
                            type="button"
                            data-cursor-target="true"
                            onClick={(e) => handleCopySingle(e, entry)}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] text-slate-200 hover:bg-sky-400/15 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[12px]">
                              {copiedId === entry.rowKey ? "check" : "content_copy"}
                            </span>
                            <span>{copiedId === entry.rowKey ? "Đã sao chép" : "Chép Log gốc"}</span>
                          </button>
                        </div>

                        <div className="glass-well rounded-xl p-3 text-slate-200 whitespace-pre-wrap break-all select-text leading-relaxed">
                          {entry.raw}
                        </div>

                        {entry.meta && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-0.5">
                            {Object.entries(entry.meta).map(([k, v]) => (
                              <div
                                key={k}
                                className="glass-well flex items-start justify-between gap-2 rounded-lg px-2.5 py-1.5"
                              >
                                <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                                  {k}
                                </span>
                                <span className="text-[11px] text-slate-200 break-all text-right">
                                  {typeof v === "object" ? JSON.stringify(v) : String(v)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Compact Terminal Footer */}
        <div className="shrink-0 bg-white/[0.03] border-t border-white/10 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
          <div className="flex items-center gap-3 tabular-nums">
            <span>
              Hiển thị{" "}
              <strong className="text-slate-100">
                {Math.min(filteredEntries.length, visibleLimit)}
              </strong>{" "}
              / {filteredEntries.length} dòng
            </span>
            {trimmedQuery && (
              <span className="text-amber-300">
                Lọc: &ldquo;{trimmedQuery}&rdquo;
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-slate-500 hidden sm:inline font-sans">
              Nhấn vào dòng để xem chi tiết
            </span>
            {!autoScroll && (
              <MagneticButton strength={4}>
                <button
                  type="button"
                  data-cursor-target="true"
                  onClick={scrollToBottom}
                  className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-400/25 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[12px]">arrow_downward</span>
                  <span>Cuộn xuống cuối</span>
                </button>
              </MagneticButton>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
