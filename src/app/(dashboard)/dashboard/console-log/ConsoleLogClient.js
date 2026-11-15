"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Card } from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const CATEGORY_FILTERS = [
  { id: "all", label: "Tất cả", icon: "list_alt" },
  { id: "error", label: "Lỗi & Cảnh báo", icon: "error" },
  { id: "request", label: "Request & Model", icon: "bolt" },
  { id: "mitm", label: "Proxy & MITM", icon: "security" },
  { id: "token", label: "Token & Auth", icon: "vpn_key" },
];

const LEVEL_STYLES = {
  ERROR: {
    badge: "bg-red-500/15 text-red-400 border-red-500/30",
    row: "bg-red-500/[0.05] hover:bg-red-500/[0.09] border-l-2 border-l-red-500",
    text: "text-red-200",
    dot: "bg-red-500",
  },
  WARN: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    row: "bg-amber-500/[0.04] hover:bg-amber-500/[0.08] border-l-2 border-l-amber-400",
    text: "text-amber-100",
    dot: "bg-amber-400",
  },
  INFO: {
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    row: "hover:bg-white/[0.04] border-l-2 border-l-sky-500/60",
    text: "text-slate-200",
    dot: "bg-sky-400",
  },
  DEBUG: {
    badge: "bg-purple-500/15 text-purple-300 border-purple-500/30",
    row: "hover:bg-white/[0.04] border-l-2 border-l-purple-500/60",
    text: "text-slate-300",
    dot: "bg-purple-400",
  },
  LOG: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    row: "hover:bg-white/[0.04] border-l-2 border-l-emerald-500/50",
    text: "text-slate-200",
    dot: "bg-emerald-400",
  },
};

const TAG_COLORS = {
  TOKEN_REFRESH: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  BG_TOKEN_REFRESH: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  TOKEN: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  ProxyFetch: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  MITM: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  "Antigravity Usage": "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  Combo: "bg-pink-500/15 text-pink-300 border-pink-500/30",
};

/**
 * Parse a raw console log line into structured fields:
 * time, level, tag, category, message, meta (parsed JSON), dedupKey
 */
function parseLogLine(rawLine) {
  const line = String(rawLine || "").trim();
  let rest = line;
  let time = null;
  let level = "LOG";
  let tag = "System";

  // 1. Extract leading timestamp [HH:MM:SS]
  const timeMatch = rest.match(/^\[(\d{2}:\d{2}:\d{2}(?:\.\d+)?)\]\s*/);
  if (timeMatch) {
    time = timeMatch[1];
    rest = rest.slice(timeMatch[0].length);
  }

  // 2. Strip leading emoji level indicators (ℹ️, ⚠️, ❌, etc.) or [INFO]/[WARN]/[ERROR]
  if (rest.startsWith("ℹ️") || rest.startsWith("ℹ")) {
    level = "INFO";
    rest = rest.replace(/^ℹ️?\s*/, "");
  } else if (rest.startsWith("⚠️") || rest.startsWith("⚠")) {
    level = "WARN";
    rest = rest.replace(/^⚠️?\s*/, "");
  } else if (rest.startsWith("❌") || rest.startsWith("✖")) {
    level = "ERROR";
    rest = rest.replace(/^[❌✖]\s*/, "");
  }

  const levelBracket = rest.match(/^\[(LOG|INFO|WARN|WARNING|ERROR|DEBUG)\]\s*/i);
  if (levelBracket) {
    const rawLvl = levelBracket[1].toUpperCase();
    level = rawLvl === "WARNING" ? "WARN" : rawLvl;
    rest = rest.slice(levelBracket[0].length);
  }

  // 3. Extract module tag [TAG_NAME]
  const tagMatch = rest.match(/^\[([^\]]+)\]\s*/);
  if (tagMatch) {
    tag = tagMatch[1].trim();
    rest = rest.slice(tagMatch[0].length);
  } else if (/^TOKEN\s+/i.test(rest)) {
    tag = "TOKEN";
  } else if (/^MITM\b/i.test(rest)) {
    tag = "MITM";
  }

  // 4. Extract trailing JSON object if present
  let meta = null;
  const jsonStart = rest.indexOf(" {");
  if (jsonStart !== -1 && rest.endsWith("}")) {
    const jsonCandidate = rest.slice(jsonStart + 1);
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed === "object") {
        meta = parsed;
        rest = rest.slice(0, jsonStart).trim();
      }
    } catch {
      // keep as plain text if invalid JSON
    }
  }

  // 5. Refine level from content keywords
  const lower = `${tag} ${rest}`.toLowerCase();
  if (
    level === "LOG" &&
    (/\berror\b|\bfailed\b|\betimedout\b|\beconnrefused\b|\baborted\b|\bexception\b|\bunauthorized\b/.test(lower) ||
      meta?.error)
  ) {
    level = "ERROR";
  } else if (
    level === "LOG" &&
    (/\bwarn\b|\btimeout\b|\bretry\b|\brate.?limit\b|\bcooldown\b|\bskipping\b/.test(lower))
  ) {
    level = "WARN";
  } else if (level === "LOG" && (tag.includes("TOKEN") || tag === "INFO")) {
    level = "INFO";
  }

  // 6. Categorize for quick filtering
  let category = "system";
  if (level === "ERROR" || level === "WARN") {
    category = "error";
  } else if (/token|auth|credential|oauth/i.test(tag) || /token|credential/i.test(rest)) {
    category = "token";
  } else if (/mitm|proxy|dns/i.test(tag) || /mitm|proxy/i.test(rest)) {
    category = "mitm";
  } else if (/combo|chat|model|route|sse|request|usage/i.test(tag) || /model|combo|request/i.test(rest)) {
    category = "request";
  }

  const dedupKey = `${level}|${tag}|${rest}|${meta ? JSON.stringify(meta) : ""}`;

  return {
    raw: line,
    time,
    level,
    tag,
    category,
    message: rest || line,
    meta,
    dedupKey,
  };
}

/**
 * Format metadata object into concise, readable chips
 */
function formatMetaChips(meta) {
  if (!meta || typeof meta !== "object") return [];
  const chips = [];

  if (meta.email) {
    chips.push({ key: "email", label: meta.email, tone: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" });
  }
  if (meta.provider) {
    chips.push({ key: "provider", label: meta.provider, tone: "bg-sky-500/15 text-sky-300 border-sky-500/30" });
  }
  if (meta.model) {
    chips.push({ key: "model", label: meta.model, tone: "bg-purple-500/15 text-purple-300 border-purple-500/30" });
  }
  const connId = meta.connectionId || meta.id;
  if (connId && typeof connId === "string" && !meta.email) {
    chips.push({
      key: "id",
      label: `#${connId.slice(0, 8)}`,
      tone: "bg-white/10 text-slate-300 border-white/15",
    });
  }
  if (typeof meta.expiresIn === "number") {
    const mins = Math.round(meta.expiresIn / 60);
    chips.push({
      key: "exp",
      label: mins >= 0 ? `hết hạn sau ${mins}m` : `quá hạn ${Math.abs(mins)}m`,
      tone: mins >= 0 ? "bg-teal-500/15 text-teal-300 border-teal-500/30" : "bg-amber-500/15 text-amber-300 border-amber-500/30",
    });
  }
  if (meta.success === true) {
    chips.push({ key: "ok", label: "✓ thành công", tone: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" });
  } else if (meta.success === false) {
    chips.push({ key: "fail", label: "✕ thất bại", tone: "bg-red-500/15 text-red-300 border-red-500/30" });
  }

  // Fallback for other short keys if no primary chips matched
  if (chips.length === 0) {
    Object.entries(meta).slice(0, 3).forEach(([k, v]) => {
      if (v !== null && v !== undefined && typeof v !== "object") {
        chips.push({
          key: k,
          label: `${k}: ${String(v).slice(0, 28)}`,
          tone: "bg-white/10 text-slate-300 border-white/15",
        });
      }
    });
  }

  return chips;
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [groupDuplicates, setGroupDuplicates] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const logRef = useRef(null);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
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
        if (msg.type === "init") {
          setLogs(msg.logs.slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "line") {
          setLogs((prev) => {
            const next = [...prev, msg.line];
            return next.length > CONSOLE_LOG_CONFIG.maxLines ? next.slice(-CONSOLE_LOG_CONFIG.maxLines) : next;
          });
        } else if (msg.type === "lines") {
          setLogs((prev) => {
            const next = [...prev, ...msg.lines];
            return next.length > CONSOLE_LOG_CONFIG.maxLines ? next.slice(-CONSOLE_LOG_CONFIG.maxLines) : next;
          });
        } else if (msg.type === "clear") {
          setLogs([]);
        }
      } catch {
        /* ignore heartbeat or non-JSON messages */
      }
    };

    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  const parsedEntries = useMemo(() => logs.map((line, index) => ({ ...parseLogLine(line), id: index })), [logs]);

  const counts = useMemo(() => {
    const c = { all: parsedEntries.length, error: 0, request: 0, mitm: 0, token: 0 };
    for (const item of parsedEntries) {
      if (item.level === "ERROR" || item.level === "WARN") c.error += 1;
      if (item.category === "request") c.request += 1;
      if (item.category === "mitm" || /mitm|proxy/i.test(item.tag)) c.mitm += 1;
      if (item.category === "token" || /token/i.test(item.tag)) c.token += 1;
    }
    return c;
  }, [parsedEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = parsedEntries.filter((item) => {
      if (categoryFilter === "error" && item.level !== "ERROR" && item.level !== "WARN") return false;
      if (categoryFilter === "request" && item.category !== "request") return false;
      if (categoryFilter === "mitm" && item.category !== "mitm" && !/mitm|proxy/i.test(item.tag)) return false;
      if (categoryFilter === "token" && item.category !== "token" && !/token/i.test(item.tag)) return false;

      if (q && !item.raw.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!groupDuplicates) {
      return list.map((item) => ({ ...item, count: 1 }));
    }

    // Collapse consecutive duplicate log entries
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
  }, [parsedEntries, categoryFilter, searchQuery, groupDuplicates]);

  // Auto-scroll to bottom on new logs when autoScroll is enabled
  useEffect(() => {
    if (!autoScroll || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [filteredEntries, autoScroll]);

  const handleCopyLogs = () => {
    if (typeof navigator === "undefined" || !filteredEntries.length) return;
    const text = filteredEntries
      .map((item) => (item.count > 1 ? `${item.raw} (x${item.count})` : item.raw))
      .join("\n");
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact Top Control Bar */}
      <div className="liquid-glass-panel rounded-xl px-3 py-2 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Status + Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 pr-2 mr-1 border-r border-black/10 dark:border-white/10">
            <span
              className={`size-2 rounded-full ${
                connected
                  ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse"
                  : "bg-red-500"
              }`}
            />
            <span className="text-xs font-bold text-text-main">Nhật ký Console</span>
          </div>

          {CATEGORY_FILTERS.map((f) => {
            const active = categoryFilter === f.id;
            const count = counts[f.id] ?? 0;
            const isErrorTab = f.id === "error" && count > 0;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-all cursor-pointer ${
                  active
                    ? isErrorTab
                      ? "border-red-500/45 bg-red-500/20 text-red-500 dark:text-red-300"
                      : "border-primary/40 bg-primary/15 text-primary"
                    : "border-black/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] text-text-muted hover:text-text-main"
                }`}
              >
                <span className="material-symbols-outlined text-[13px]">{f.icon}</span>
                <span>{f.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9.5px] tabular-nums ${
                    active
                      ? "bg-black/10 dark:bg-white/15 text-current"
                      : isErrorTab
                        ? "bg-red-500/20 text-red-400"
                        : "bg-black/5 dark:bg-white/5 text-text-muted"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Search + Smart Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[180px] sm:w-56">
            <span className="material-symbols-outlined text-[14px] text-text-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm email, model, lỗi..."
              className="w-full h-7 pl-7 pr-6 rounded-lg border border-black/10 dark:border-white/10 bg-white/60 dark:bg-black/25 text-[11px] text-text-main placeholder:text-text-muted/60 focus:outline-none focus:border-primary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main"
              >
                <span className="material-symbols-outlined text-[13px]">close</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setGroupDuplicates((v) => !v)}
            title="Tự động gộp các dòng log trùng nhau liên tiếp thành ×N"
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-all cursor-pointer ${
              groupDuplicates
                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                : "border-black/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] text-text-muted"
            }`}
          >
            <span className="material-symbols-outlined text-[13px]">filter_none</span>
            <span className="hidden sm:inline">Gộp trùng</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            title={autoScroll ? "Đang tự cuộn xuống dòng mới nhất" : "Đã tạm dừng tự cuộn"}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-all cursor-pointer ${
              autoScroll
                ? "border-primary/35 bg-primary/15 text-primary"
                : "border-amber-500/35 bg-amber-500/15 text-amber-500"
            }`}
          >
            <span className="material-symbols-outlined text-[13px]">
              {autoScroll ? "vertical_align_bottom" : "pause"}
            </span>
            <span className="hidden sm:inline">{autoScroll ? "Tự cuộn" : "Tạm dừng"}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLogs}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] px-2 text-[11px] font-medium text-text-muted hover:text-text-main transition-all cursor-pointer"
            title="Sao chép log đang hiển thị"
          >
            <span className="material-symbols-outlined text-[13px]">
              {copied ? "check" : "content_copy"}
            </span>
            <span className="hidden sm:inline">{copied ? "Đã chép" : "Chép"}</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-[11px] font-semibold text-red-500 hover:bg-red-500/20 transition-all cursor-pointer"
            title="Xóa toàn bộ nhật ký"
          >
            <span className="material-symbols-outlined text-[13px]">delete</span>
            <span>Xóa</span>
          </button>
        </div>
      </div>

      {/* Structured Console Log Stream */}
      <Card padding="none" className="overflow-hidden border-black/15 dark:border-white/10">
        <div
          ref={logRef}
          className="bg-[#060911]/95 text-[11.5px] font-mono h-[calc(100vh-96px)] overflow-y-auto custom-scrollbar divide-y divide-white/[0.04]"
        >
          {filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-slate-500 gap-2 font-sans">
              <span className="material-symbols-outlined text-[36px] opacity-40">terminal</span>
              <span className="text-xs">
                {logs.length === 0
                  ? "Chưa có nhật ký nào được ghi nhận."
                  : "Không có dòng nhật ký nào khớp với bộ lọc hiện tại."}
              </span>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const lvl = LEVEL_STYLES[entry.level] || LEVEL_STYLES.LOG;
              const tagTone =
                TAG_COLORS[entry.tag] || "bg-slate-500/15 text-slate-300 border-slate-500/30";
              const chips = formatMetaChips(entry.meta);

              return (
                <div
                  key={entry.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-1.5 transition-colors ${lvl.row}`}
                >
                  {/* Left: Time + Level + Module Tag + Clean Message */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 flex-1">
                    <span className="text-[10.5px] text-slate-500 tabular-nums shrink-0 w-[56px]">
                      {entry.time || "--:--:--"}
                    </span>

                    <span
                      className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider shrink-0 w-[44px] text-center leading-none ${lvl.badge}`}
                    >
                      {entry.level}
                    </span>

                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 leading-none ${tagTone}`}
                    >
                      {entry.tag}
                    </span>

                    <span className={`truncate ${lvl.text}`} title={entry.raw}>
                      {entry.message}
                    </span>

                    {entry.count > 1 && (
                      <span className="inline-flex items-center rounded-full bg-brand-500/20 border border-brand-500/40 px-2 py-0.5 text-[10px] font-bold text-brand-300 shrink-0 leading-none">
                        ×{entry.count}
                      </span>
                    )}
                  </div>

                  {/* Right: Extracted Metadata Chips (Email, Provider, Expiry, Status) */}
                  {chips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      {chips.map((chip) => (
                        <span
                          key={chip.key}
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${chip.tone}`}
                        >
                          {chip.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
