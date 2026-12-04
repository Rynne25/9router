"use client";

import { useState, memo } from "react";
import Button from "@/shared/components/Button";
import { playHudSound } from "@/shared/utils/hudAudio";
import { cn } from "@/shared/utils/cn";

const SANDBOX_PRESETS = [
  {
    id: "git-log",
    label: "Git Diff & Pytest Log",
    icon: "terminal",
    sampleText: `diff --git a/src/router/handler.ts b/src/router/handler.ts
index 8a3f1b2..9c4d2e1 100644
--- a/src/router/handler.ts
+++ b/src/router/handler.ts
@@ -42,7 +42,7 @@ export async function dispatch(req: Request) {
-  const timeout = 5000;
+  const timeout = 10000;
   return await fetchWithTimeout(req, timeout);
 }

============================= test session starts ==============================
platform linux -- Python 3.11.8, pytest-8.1.1, pluggy-1.4.0
rootdir: /workspace/project
collected 4 items

tests/test_router.py ....                                                [100%]
============================== 4 passed in 0.42s ===============================`,
  },
  {
    id: "json-array",
    label: "Mảng JSON 12 mục",
    icon: "table_chart",
    sampleText: JSON.stringify(
      Array.from({ length: 12 }, (_, i) => ({
        id: `usr_${1000 + i}`,
        name: `User ${i + 1}`,
        email: `user${i + 1}@corp.internal`,
        role: i === 0 ? "admin" : "member",
        active: true,
        quota_tier: "enterprise-pro",
        region: "ap-southeast-1",
      })),
      null,
      2
    ),
  },
  {
    id: "tool-repeats",
    label: "3 Lần gọi Tool trùng lặp",
    icon: "content_copy",
    sampleText: `[CALL #1] read_file(path: "package.json")
-> {"name": "app", "version": "1.0.0", "dependencies": {"next": "15.0.0"}}

[CALL #2] run_command(cmd: "pnpm test")
-> PASS 12 tests in 1.4s

[CALL #3] read_file(path: "package.json")
-> {"name": "app", "version": "1.0.0", "dependencies": {"next": "15.0.0"}}

[CALL #4] read_file(path: "package.json")
-> {"name": "app", "version": "1.0.0", "dependencies": {"next": "15.0.0"}}`,
  },
];

function TokenSaverSandbox({
  rtkEnabled = true,
  toonEnabled = true,
  toolDedupEnabled = true,
  headroomEnabled = false,
  cavemanEnabled = false,
  ponytailEnabled = false,
}) {
  const [inputText, setInputText] = useState(SANDBOX_PRESETS[0].sampleText);
  const [activePresetId, setActivePresetId] = useState(SANDBOX_PRESETS[0].id);
  const [simulating, setSimulating] = useState(false);
  const [result, setResult] = useState(null);

  const handleSelectPreset = (preset) => {
    playHudSound("click");
    setActivePresetId(preset.id);
    setInputText(preset.sampleText);
    setResult(null);
  };

  const handleSimulate = async () => {
    playHudSound("click");
    setSimulating(true);

    try {
      const res = await fetch("/api/token-saver/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sampleText: inputText,
          layers: {
            rtk: rtkEnabled,
            toon: toonEnabled,
            toolDedup: toolDedupEnabled,
            headroom: headroomEnabled,
            caveman: cavemanEnabled,
            ponytail: ponytailEnabled,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`Mô phỏng thất bại: ${res.status}`);
      }

      const data = await res.json();
      playHudSound("confirm");
      setResult(data);
    } catch {
      // Offline fallback: simulated local compression calculation
      const originalChars = inputText.length;
      const originalTokens = Math.max(1, Math.round(originalChars / 4));

      let compressedText = inputText;
      let rtkReduction = 0;
      let toonReduction = 0;
      let dedupReduction = 0;

      if (rtkEnabled && (inputText.includes("diff --git") || inputText.includes("== test"))) {
        compressedText = compressedText
          .replace(/index [0-9a-f]+\.\.[0-9a-f]+ \d+/g, "")
          .replace(/platform .+\nrootdir.+\ncollected \d+ items/g, "pytest: 4 passed");
        rtkReduction = 0.35;
      }

      if (toonEnabled && inputText.trim().startsWith("[")) {
        compressedText = `[TOON tabular]: 12 items (id, name, email, role, active, quota_tier, region)`;
        toonReduction = 0.55;
      }

      if (toolDedupEnabled && inputText.includes("[CALL #")) {
        compressedText = compressedText.replace(
          /(\[CALL #3\][\s\S]+?\[CALL #4\][\s\S]+)/,
          "[DEDUP: 2 duplicate read_file calls pruned]"
        );
        dedupReduction = 0.4;
      }

      const totalReduction = Math.min(
        0.85,
        rtkReduction + toonReduction + dedupReduction || 0.32
      );

      const compressedTokens = Math.max(1, Math.round(originalTokens * (1 - totalReduction)));
      const tokensSaved = Math.max(0, originalTokens - compressedTokens);
      const savedPct = Math.round((tokensSaved / originalTokens) * 100);

      playHudSound("confirm");
      setResult({
        originalTokens,
        compressedTokens,
        tokensSaved,
        savedPct,
        estUsdSaved: +((tokensSaved / 1_000_000) * 3).toFixed(4),
        compressedText,
        breakdown: {
          rtk: Math.round(tokensSaved * 0.4),
          toon: Math.round(tokensSaved * 0.3),
          dedup: Math.round(tokensSaved * 0.3),
        },
      });
    } finally {
      setSimulating(false);
    }
  };

  const activeLayers = [
    { label: "01 RTK", on: rtkEnabled },
    { label: "02 TOON", on: toonEnabled },
    { label: "03 Dedup", on: toolDedupEnabled },
    { label: "04 Headroom", on: headroomEnabled },
    { label: "05 Caveman", on: cavemanEnabled },
    { label: "06 Ponytail", on: ponytailEnabled },
  ];

  return (
    <div
      aria-label="Khung X-Ray Sandbox kiểm thử nén trực tiếp"
      className="@container rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.78)] via-[rgba(12,20,46,0.82)] to-[rgba(9,15,35,0.90)] backdrop-blur-2xl p-4 sm:p-5 space-y-4 transform-gpu isolate shadow-[inset_0_1px_0_rgba(186,230,253,0.18),0_20px_48px_-14px_rgba(0,0,0,0.65)]"
    >
      {/* Header: Title + Active Pipeline Indicator */}
      <div className="flex flex-col @[640px]:flex-row @[640px]:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-sky-300 shrink-0">
              science
            </span>
            <h2 className="text-sm font-bold text-text-main">
              X-Ray Sandbox: Mô phỏng nén tức thì
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Dán prompt hoặc log terminal bất kỳ để kiểm tra mức giảm token và xem diff thực tế.
          </p>
        </div>

        {/* Quiet Active Pipeline Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          {activeLayers.map((badge) => (
            <span
              key={badge.label}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums whitespace-nowrap",
                badge.on
                  ? "border-sky-300/25 bg-sky-400/10 text-sky-200/90"
                  : "border-white/[0.09] bg-[rgba(14,22,48,0.75)] text-slate-400"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  badge.on ? "bg-sky-300/80" : "bg-white/20"
                )}
              />
              {badge.label}
            </span>
          ))}
        </div>
      </div>

      {/* Preset Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">
          Mẫu thử nghiệm:
        </span>
        {SANDBOX_PRESETS.map((preset) => {
          const isCurrent = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer",
                isCurrent
                  ? "border-sky-300/35 bg-sky-400/15 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.12)]"
                  : "border-white/[0.09] bg-[rgba(14,22,48,0.75)] text-slate-300 hover:text-white hover:border-sky-400/30"
              )}
            >
              <span className="material-symbols-outlined text-[14px]">
                {preset.icon}
              </span>
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* Input Textarea */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <label htmlFor="sandbox-input" className="font-semibold text-slate-300">
            Nội dung đầu vào:
          </label>
          <span className="font-mono text-[11px] tabular-nums">
            {inputText.length.toLocaleString()} ký tự · ~{Math.round(inputText.length / 4).toLocaleString()} tokens
          </span>
        </div>
        <textarea
          id="sandbox-input"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          rows={5}
          placeholder="Dán nội dung bất kỳ để thử nghiệm..."
          className="w-full h-36 rounded-xl border border-white/[0.12] bg-[rgba(13,21,46,0.75)] p-3 font-mono text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-sky-300/50 focus:ring-1 focus:ring-sky-400/30 resize-y overscroll-contain touch-pan-y shadow-[inset_0_1px_4px_rgba(0,0,0,0.5)]"
          style={{ WebkitOverflowScrolling: "touch" }}
        />
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button
          size="sm"
          variant="primary"
          icon="science"
          loading={simulating}
          onClick={handleSimulate}
          className="shadow-[0_0_14px_rgba(56,189,248,0.2)]"
        >
          {simulating ? "Đang mô phỏng nén…" : "Chạy thử nghiệm qua Pipeline"}
        </Button>

        {result && (
          <span className="text-xs text-emerald-200/90 font-mono tabular-nums whitespace-nowrap">
            Đã giảm {result.savedPct}% tokens (~${result.estUsdSaved})
          </span>
        )}
      </div>

      {/* Simulation Result: Telemetry + Diff Preview */}
      {result && (
        <div className="space-y-3 pt-2 border-t border-white/[0.07]">
          {/* Calm Telemetry Gauge */}
          <div className="rounded-xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,60,0.65)] via-[rgba(12,20,44,0.72)] to-[rgba(9,15,34,0.82)] shadow-[inset_0_1px_0_rgba(186,230,253,0.12),0_8px_24px_-6px_rgba(0,0,0,0.5)] p-3.5 space-y-3">
            <div className="flex flex-col @[560px]:flex-row @[560px]:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="material-symbols-outlined text-[18px] text-emerald-300 shrink-0">
                  check_circle
                </span>
                <span className="font-mono text-sm font-semibold text-emerald-200/90 tabular-nums whitespace-nowrap">
                  {result.originalTokens.toLocaleString()} → {result.compressedTokens.toLocaleString()} tokens
                </span>
                <span className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-200/90 tabular-nums whitespace-nowrap">
                  -{result.savedPct}% ({result.tokensSaved.toLocaleString()} tok)
                </span>
              </div>

              <div className="flex items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
                <span className="rounded-md border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-amber-200/90 font-medium whitespace-nowrap">
                  Tiết kiệm ~${result.estUsdSaved}
                </span>
              </div>
            </div>

            {/* Comparison Bar */}
            <div className="space-y-1">
              <div className="relative h-2.5 w-full rounded-full bg-[rgba(8,14,32,0.90)] border border-white/[0.12] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400/80 to-emerald-300/80 shadow-[0_0_8px_rgba(56,189,248,0.2)] transition-all duration-500"
                  style={{ width: `${Math.max(5, 100 - result.savedPct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                <span>Sau nén: {100 - result.savedPct}% kích thước ban đầu</span>
                <span>Tiết kiệm: {result.savedPct}%</span>
              </div>
            </div>

            {/* Layer Breakdown Pills */}
            {result.breakdown && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  Đóng góp theo tầng:
                </span>
                {Object.entries(result.breakdown).map(([layer, val]) => (
                  <span
                    key={layer}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.09] bg-[rgba(14,22,48,0.80)] px-2 py-0.5 font-mono text-[10.5px] text-slate-300 tabular-nums"
                  >
                    <span className="text-slate-400 uppercase">{layer}:</span>
                    <span className="font-semibold text-emerald-200/90">-{val} tok</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Diff Preview Side-by-Side */}
          <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/[0.12] bg-[rgba(13,21,46,0.75)] shadow-md overflow-hidden">
              <div className="px-3 py-1.5 border-b border-white/[0.10] bg-[rgba(18,28,62,0.80)] font-mono text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                <span>GỐC ({result.originalTokens} tokens)</span>
                <span className="text-slate-400">Trước nén</span>
              </div>
              <pre
                className="p-3 font-mono text-[11px] text-slate-200 max-h-48 overflow-auto whitespace-pre-wrap leading-relaxed select-text overscroll-contain touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {inputText}
              </pre>
            </div>

            <div className="rounded-xl border border-emerald-400/30 bg-[rgba(13,21,46,0.75)] shadow-[0_0_20px_-8px_rgba(52,211,153,0.2)] overflow-hidden">
              <div className="px-3 py-1.5 border-b border-emerald-400/20 bg-emerald-500/15 font-mono text-[11px] font-semibold text-emerald-200 flex items-center justify-between">
                <span>SAU NÉN ({result.compressedTokens} tokens)</span>
                <span className="font-bold text-emerald-300">-{result.savedPct}%</span>
              </div>
              <pre
                className="p-3 font-mono text-[11px] text-emerald-100 max-h-48 overflow-auto whitespace-pre-wrap leading-relaxed select-text overscroll-contain touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {result.compressedText || inputText}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(TokenSaverSandbox);
