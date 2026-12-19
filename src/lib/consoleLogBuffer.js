import { EventEmitter } from "events";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config.js";

const consoleLevels = ["log", "info", "warn", "error", "debug"];

if (!global._consoleLogBufferState) {
  global._consoleLogBufferState = {
    entries: [],
    patched: false,
    originals: {},
    emitter: new EventEmitter(),
  };
  global._consoleLogBufferState.emitter.setMaxListeners(50);
}

const state = global._consoleLogBufferState;

// Ensure emitter exists (handles hot reload with stale global)
if (!state.emitter) {
  state.emitter = new EventEmitter();
  state.emitter.setMaxListeners(50);
}

if (!state.pendingLines) state.pendingLines = [];
if (!state.entries) state.entries = [];
if (!state.flushTimer) state.flushTimer = null;

const FLUSH_INTERVAL_MS = 100;
const MAX_BATCH_LINES = 50;

function flushPendingLines() {
  state.flushTimer = null;
  if (!state.pendingLines.length) return;

  const lines = state.pendingLines.splice(0, state.pendingLines.length);
  state.emitter.emit("lines", lines);
}

function scheduleFlush() {
  if (state.flushTimer) return;
  state.flushTimer = setTimeout(flushPendingLines, FLUSH_INTERVAL_MS);
  state.flushTimer?.unref?.();
}

function toLogLine(level, args) {
  return args.map(formatArg).join(" ");
}

// Strip ANSI escape codes so terminal colors don't bleed into UI
const ANSI_RE = /\x1b\[[0-9;]*m/g;

function stripAnsi(str) {
  return str.replace(ANSI_RE, "");
}

const MAX_ARG_CHARS = 2048;

function truncateArg(str) {
  if (str.length <= MAX_ARG_CHARS) return str;
  return `${str.slice(0, MAX_ARG_CHARS)}... [truncated]`;
}

function formatArg(arg) {
  if (typeof arg === "string") return truncateArg(stripAnsi(arg));
  if (arg instanceof Error) return truncateArg(stripAnsi(arg.stack || arg.message || String(arg)));
  try {
    return truncateArg(stripAnsi(JSON.stringify(arg)));
  } catch {
    return truncateArg(stripAnsi(String(arg)));
  }
}

function appendLine(line, level = "log") {
  state.entries.push({
    timestamp: new Date().toISOString(),
    level: String(level || "log").toLowerCase(),
    message: line,
  });
  const maxLines = CONSOLE_LOG_CONFIG.maxLines;
  if (state.entries.length > maxLines) {
    state.entries = state.entries.slice(-maxLines);
  }
  state.pendingLines.push(line);
  if (state.pendingLines.length >= MAX_BATCH_LINES) {
    if (state.flushTimer) {
      clearTimeout(state.flushTimer);
      state.flushTimer = null;
    }
    flushPendingLines();
  } else {
    scheduleFlush();
  }
}

export function initConsoleLogCapture() {
  if (state.patched) return;

  for (const level of consoleLevels) {
    state.originals[level] = console[level];
    console[level] = (...args) => {
      appendLine(toLogLine(level, args), level);
      state.originals[level](...args);
    };
  }

  state.patched = true;
}

export function getConsoleLogs() {
  return state.entries.map((entry) => entry.message);
}

export function getConsoleLogEntries() {
  return state.entries;
}

export function clearConsoleLogs() {
  state.entries = [];
  if (state.logs) state.logs = [];
  state.emitter.emit("clear");
}

export function getConsoleEmitter() {
  return state.emitter;
}
