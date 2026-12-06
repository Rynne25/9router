"use client";

import { memo } from "react";
import Link from "next/link";
import Image from "next/image";

// Derive simple connected/configured/not-installed status from API payload
function getStatus(status, tool) {
  if (tool?.configType === "guide") {
    return {
      label: "Hướng dẫn",
      cls: "border-sky-400/35 bg-sky-500/12 text-sky-300",
      dot: "bg-sky-400",
    };
  }
  if (!status) {
    return {
      label: "Không xác định",
      cls: "border-white/10 bg-white/[0.04] text-text-muted",
      dot: "bg-slate-400",
    };
  }
  if (!status.installed) {
    return {
      label: "Chưa cài đặt",
      cls: "border-white/10 bg-white/[0.04] text-text-muted",
      dot: "bg-slate-500",
    };
  }
  if (status.has9Router) {
    return {
      label: "Đã kết nối",
      cls: "border-violet-400/35 bg-violet-500/16 text-purple-100",
      dot: "bg-gradient-to-tr from-violet-400 to-fuchsia-400 shadow-[0_0_8px_rgba(168,85,247,0.8)]",
    };
  }
  return {
    label: "Chưa cấu hình",
    cls: "border-fuchsia-400/35 bg-fuchsia-500/14 text-fuchsia-200",
    dot: "bg-fuchsia-400",
  };
}

function ToolSummaryCard({ toolId, tool, status }) {
  const s = getStatus(status, tool);

  return (
    <Link href={`/dashboard/cli-tools/${toolId}`} className="block group">
      <div className="glass-panel h-full rounded-2xl p-4 overflow-hidden border border-white/10 hover:border-sky-400/45 transition-all cursor-pointer flex flex-col justify-between gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="size-10 rounded-xl glass-well flex items-center justify-center shrink-0 border border-white/10">
              {tool.image ? (
                <Image
                  src={tool.image}
                  alt={tool.name}
                  width={32}
                  height={32}
                  className="size-7 object-contain rounded-md"
                  sizes="32px"
                  onError={(e) => { e.target.style.display = "none"; }}
                  loading="lazy"
                  decoding="async"
                />
              ) : tool.icon ? (
                <span className="material-symbols-outlined text-[24px]" style={{ color: tool.color }}>
                  {tool.icon}
                </span>
              ) : (
                <span className="material-symbols-outlined text-[24px] text-sky-400">
                  terminal
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-text-main group-hover:text-sky-300 transition-colors whitespace-normal leading-snug">
                {tool.name}
              </h3>
              <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{tool.description}</p>
            </div>
          </div>
          <span className="material-symbols-outlined text-text-muted group-hover:text-sky-300 group-hover:translate-x-0.5 transition-all text-[18px] shrink-0 mt-1">
            chevron_right
          </span>
        </div>

        <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono font-bold rounded-full border ${s.cls}`}>
            <span className={`size-1.5 rounded-full ${s.dot}`} />
            <span>{s.label}</span>
          </span>
          <span className="text-[11px] font-mono text-text-muted">
            /{toolId}
          </span>
        </div>
      </div>
    </Link>
  );
}

export default memo(ToolSummaryCard);
