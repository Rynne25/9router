"use client";

import { useState } from "react";
import Button from "@/shared/components/Button";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";

const SANDBOX_PRESETS = [
  {
    id: "git-log",
    label: "Git Diff & Pytest Log",
    icon: "terminal",
    sampleText: `diff --git a/src/router/handler.ts b/src/router/handler.ts
index 8a21f4c..9b33e10 100644
--- a/src/router/handler.ts
+++ b/src/router/handler.ts
@@ -42,6 +42,9 @@ export async function dispatchRequest(ctx) {
   const start = Date.now();
+  const normalized = sanitizeEnvelope(ctx.payload);
+  if (!normalized) return ctx.next();
   return await forwardUpstream(ctx);
 }
============================= test session starts =============================
platform linux -- Python 3.12.2, pytest-8.1.1, pluggy-1.4.0
collected 48 items

tests/test_router_dispatch.py ........................................ [ 83%]
tests/test_token_compression.py ........                               [100%]

============================== 48 passed in 1.94s =============================`,
  },
  {
    id: "json-array",
    label: "Mảng JSON API",
    icon: "table_chart",
    sampleText: JSON.stringify(
      [
        { id: 101, provider: "antigravity", model: "gemini-4-carbon-high", status: "healthy", latencyMs: 312, rpm: 45, quotaPct: 94 },
        { id: 102, provider: "anthropic", model: "claude-sonnet-4-5", status: "healthy", latencyMs: 428, rpm: 30, quotaPct: 88 },
        { id: 103, provider: "openai", model: "gpt-5.3-codex", status: "healthy", latencyMs: 389, rpm: 60, quotaPct: 91 },
        { id: 104, provider: "gemini", model: "gemini-3.5-flash-lite", status: "healthy", latencyMs: 145, rpm: 120, quotaPct: 99 },
        { id: 105, provider: "github", model: "claude-opus-4-5", status: "degraded", latencyMs: 910, rpm: 12, quotaPct: 42 },
        { id: 106, provider: "vertex", model: "gemini-4-neon-high", status: "healthy", latencyMs: 280, rpm: 50, quotaPct: 96 },
      ],
      null,
      2
    ),
  },
  {
    id: "repeated-tool",
    label: "Tool Output Lặp Lại",
    icon: "content_copy",
    sampleText: `// [File: open-sse/handlers/chatCore.js — 2 lượt gọi tool read_file trùng lặp]
export async function handleChatCore({
  body,
  modelInfo,
  credentials,
  log,
  onCredentialsRefreshed,
  onRequestSuccess,
  onTokenSaverEvent = null,
}) {
  const saverStart = Date.now();
  const rtkResult = await compressMessages(body.messages, { enabled: rtkEnabled });
  const toonResult = await compressToonInMessages(rtkResult.messages, { enabled: toonEnabled });
  const dedupResult = await dedupeToolResultsInMessages(toonResult.messages, { mode: toolDedupMode });
  return { messages: dedupResult.messages, elapsedMs: Date.now() - saverStart };
}`,
  },
];

export default function TokenSaverSandbox({
  rtkEnabled = true,
  toonEnabled = true,
  toolDedupEnabled = true,
  toolDedupMode = "cache-safe",
}) {
  const [inputText, setInputText] = useState(SANDBOX_PRESETS[0].sampleText);
  const [activeSampleId, setActiveSampleId] = useState(SANDBOX_PRESETS[0].id);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState(null);

  const runSimulation = async ({ sampleId = null, text = inputText } = {}) => {
    const trimmed = String(text || "").trim();
    if (!sampleId && !trimmed) {
      setErrorMsg("Vui lòng nhập nội dung hoặc chọn một mẫu thử nghiệm.");
      return;
    }

    setErrorMsg("");
    setRunning(true);
    try {
      const payload = {
        rtkEnabled,
        toonEnabled,
        toolDedupEnabled,
        toolDedupMode,
        ...(sampleId ? { sampleId } : { text: trimmed }),
      };

      const res = await fetch("/api/token-saver/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error(data?.error || `Không thể chạy mô phỏng (HTTP ${res.status})`);
      }

      setResult(data);
      playHudSound("confirm");
    } catch (err) {
      playHudSound("alert");
      setErrorMsg(err?.message || "Lỗi kết nối API mô phỏng nén.");
    } finally {
      setRunning(false);
    }
  };

  const handleSelectPreset = (preset) => {
    playHudSound("click");
    setInputText(preset.sampleText);
    setActiveSampleId(preset.id);
    runSimulation({ sampleId: preset.id, text: preset.sampleText });
  };

  const beforeTokens = Number(result?.beforeTokensEst) || 0;
  const afterTokens = Number(result?.afterTokensEst) || 0;
  const savedTokens = Number(result?.savedTokens) || 0;
  const savedPct = Math.max(0, Math.min(100, Math.round(Number(result?.savedPct) || 0)));
  const afterPct =
    beforeTokens > 0
      ? Math.max(0, Math.min(100, Math.round((afterTokens / beforeTokens) * 100)))
      : 100 - savedPct;

  const breakdown = result?.layerBreakdown || {};
  const pickSavedTokens = (val) =>
    val && typeof val === "object" ? Number(val.savedTokens) || 0 : Number(val) || 0;
  const breakdownItems = [
    { key: "RTK", value: pickSavedTokens(breakdown.rtk), active: rtkEnabled },
    { key: "TOON", value: pickSavedTokens(breakdown.toon), active: toonEnabled },
    { key: "DEDUP", value: pickSavedTokens(breakdown.dedup), active: toolDedupEnabled },
  ];

  return (
    <section
      aria-label="Phòng Thử Nghiệm X-Ray Nén Trực Tiếp"
      className="glass-panel-elevated rounded-2xl p-4 sm:p-5 space-y-4 border border-sky-400/20"
    >
      {/* Header + Active Mode Indicator Badges */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-xl border border-sky-400/35 bg-sky-500/12 text-sky-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">science</span>
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-text-main tracking-tight">
              Phòng Thử Nghiệm X-Ray Nén Trực Tiếp
            </h2>
            <p className="text-xs text-text-muted">
              Chạy thẳng qua engine RTK · TOON · Tool Dedup thực tế để xem chênh lệch từng token
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          {[
            { label: "RTK", on: rtkEnabled },
            { label: "TOON", on: toonEnabled },
            {
              label: `DEDUP (${toolDedupMode === "recency" ? "R" : "C"})`,
              on: toolDedupEnabled,
            },
          ].map((badge) => (
            <span
              key={badge.label}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold",
                badge.on
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/[0.04] text-text-muted"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  badge.on ? "bg-emerald-400 shadow-[0_0_6px_#34d399]" : "bg-white/25"
                )}
              />
              {badge.label}
            </span>
          ))}
        </div>
      </div>

      {/* 3 Preset Sample Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] font-semibold text-text-muted">
          Mẫu dữ liệu nhanh:
        </span>
        {SANDBOX_PRESETS.map((preset) => {
          const isCurrent = activeSampleId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              disabled={running}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-60",
                isCurrent
                  ? "border-sky-400/55 bg-sky-500/18 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.2)]"
                  : "glass-well border-white/10 text-text-muted hover:text-text-main hover:border-sky-400/35"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">{preset.icon}</span>
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Textarea + Run Button */}
      <div className="space-y-2.5">
        <textarea
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            if (activeSampleId !== null) setActiveSampleId(null);
          }}
          rows={5}
          aria-label="Dữ liệu đầu vào thử nghiệm nén X-Ray"
          placeholder="Dán git diff, log pytest, mảng JSON hoặc tool output vào đây..."
          className="w-full rounded-xl border border-white/12 bg-black/45 p-3 font-mono text-xs text-text-main leading-relaxed focus:outline-none focus:border-sky-400/60 resize-y"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-[11px] text-text-muted tabular-nums">
            {inputText.length.toLocaleString()} ký tự · ~
            {Math.ceil(inputText.length / 4).toLocaleString()} tokens ước tính
          </span>

          <div className="flex items-center gap-2">
            {errorMsg && (
              <span className="text-xs font-mono text-rose-300">{errorMsg}</span>
            )}
            <Button
              size="sm"
              variant="primary"
              icon={running ? "progress_activity" : "bolt"}
              loading={running}
              onClick={() =>
                runSimulation({
                  sampleId: activeSampleId,
                  text: inputText,
                })
              }
            >
              Chạy nén thật
            </Button>
          </div>
        </div>
      </div>

      {/* Visual Result Banner + Side-by-side Diff/X-Ray Preview */}
      {result && (
        <div className="space-y-3.5 pt-2 border-t border-white/[0.08]">
          {/* Result Summary Banner */}
          <div className="glass-well rounded-xl p-3.5 border border-emerald-400/30 bg-emerald-500/[0.06] space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div className="text-sm font-bold text-emerald-300 font-mono tabular-nums">
                Giảm -{savedPct}% · Tiết kiệm {savedTokens.toLocaleString()} tokens (
                {Math.round(Number(result.durationMs) || 0)}ms)
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {breakdownItems.map((item) => (
                  <span
                    key={item.key}
                    className={cn(
                      "rounded-md border px-2 py-0.5 font-bold tabular-nums",
                      item.value > 0
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.04] text-text-muted"
                    )}
                  >
                    {item.key}: -{item.value.toLocaleString()}
                  </span>
                ))}
                {Number(result.estUsdPer1kCalls) > 0 && (
                  <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 font-bold text-amber-200 tabular-nums">
                    ~${Number(result.estUsdPer1kCalls).toFixed(2)} / 1K calls
                  </span>
                )}
              </div>
            </div>

            {/* Animated Before (100%) -> After (afterPct%) Shrink Progress Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10.5px] text-text-muted">
                <span>Trước nén: 100% ({beforeTokens.toLocaleString()} tok)</span>
                <span className="text-emerald-300 font-bold">
                  Sau nén: {afterPct}% ({afterTokens.toLocaleString()} tok)
                </span>
              </div>
              <div className="relative h-3 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-cyan-300 shadow-[0_0_12px_rgba(52,211,153,0.45)] transition-all duration-500"
                  style={{ width: `${Math.max(4, afterPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Side-by-side Diff/X-Ray Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="glass-well rounded-xl border border-white/10 overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-white/[0.08] bg-black/35 flex items-center justify-between font-mono text-[11px]">
                <span className="font-bold text-text-muted">
                  Dữ liệu gốc ({beforeTokens.toLocaleString()} tok)
                </span>
                <span className="text-text-muted tabular-nums">
                  {Number(result.beforeChars || 0).toLocaleString()} chars
                </span>
              </div>
              <pre className="p-3 max-h-56 overflow-auto font-mono text-[11px] text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                {result.originalPreview || inputText}
              </pre>
            </div>

            <div className="glass-well rounded-xl border border-emerald-400/30 overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-emerald-400/20 bg-emerald-500/10 flex items-center justify-between font-mono text-[11px]">
                <span className="font-bold text-emerald-300">
                  Sau khi 9Router nén ({afterTokens.toLocaleString()} tok)
                </span>
                <span className="text-emerald-300/80 tabular-nums">
                  {Number(result.afterChars || 0).toLocaleString()} chars
                </span>
              </div>
              <pre className="p-3 max-h-56 overflow-auto font-mono text-[11px] text-emerald-100 leading-relaxed whitespace-pre-wrap break-words">
                {result.compressedPreview || ""}
              </pre>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
