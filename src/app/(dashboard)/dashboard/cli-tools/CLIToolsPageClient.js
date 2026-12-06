"use client";

import { useState, useEffect } from "react";
import { CardSkeleton } from "@/shared/components/Loading";
import { CLI_TOOLS, MITM_TOOLS } from "@/shared/constants/cliTools";
import { getCachedData, fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import { MitmLinkCard } from "./components";
import ToolSummaryCard from "./components/ToolSummaryCard";

const ALL_STATUSES_URL = "/api/cli-tools/all-statuses";
const ALL_STATUSES_TTL_MS = 15000;

export default function CLIToolsPageClient({ machineId: _machineId = "" }) {
  const cachedStatuses = getCachedData(ALL_STATUSES_URL);
  const [loading, setLoading] = useState(() => cachedStatuses === undefined);
  const [toolStatuses, setToolStatuses] = useState(() => cachedStatuses || {});

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await fetchWithCache(
          ALL_STATUSES_URL,
          () => fetchJson(ALL_STATUSES_URL),
          { ttlMs: ALL_STATUSES_TTL_MS }
        );
        if (data && mounted) setToolStatuses(data);
      } catch (error) {
        console.log("Error fetching tool statuses:", error);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  const regularTools = Object.entries(CLI_TOOLS);
  const mitmTools = Object.entries(MITM_TOOLS);

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Smoked Glass Header */}
      <section className="glass-surface rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="size-10 rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/15 text-purple-200 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">terminal</span>
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-main tracking-tight">
              Công cụ CLI &amp; Tích hợp IDE
            </h2>
            <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
              Cấu hình tự động kết nối Claude Code, Codex, Aider, OpenCode, Kiro và các công cụ lập trình AI vào 9Router.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs shrink-0">
          <span className="glass-well rounded-xl px-3 py-1.5 text-text-muted flex items-center gap-2">
            <span className="size-2 rounded-full bg-gradient-to-tr from-violet-400 to-fuchsia-400 shadow-[0_0_8px_rgba(168,85,247,0.8)]" />
            <span>{regularTools.length + mitmTools.length} công cụ hỗ trợ</span>
          </span>
        </div>
      </section>

      {/* MITM Proxy Tools Section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-indigo-400">security</span>
            <h2 className="text-sm font-bold text-text-main tracking-tight">Công cụ chặn Proxy MITM</h2>
          </div>
          <span className="text-xs text-text-muted">Chặn cổng :443 trực tiếp</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {mitmTools.map(([toolId, tool]) => (
            <MitmLinkCard key={toolId} tool={tool} />
          ))}
        </div>
      </div>

      {/* Standard CLI Tools Section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-sky-400">tune</span>
            <h2 className="text-sm font-bold text-text-main tracking-tight">Công cụ dòng lệnh CLI</h2>
          </div>
          <span className="text-xs text-text-muted">Ánh xạ Base URL &amp; Model</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {regularTools.map(([toolId, tool]) => (
            <ToolSummaryCard key={toolId} toolId={toolId} tool={tool} status={toolStatuses[toolId]} />
          ))}
        </div>
      </div>
    </div>
  );
}
