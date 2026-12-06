"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/shared/utils/cn";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

const LAYER_LABELS = {
  console: { label: "Console", icon: "terminal", color: "text-cyan-200 bg-cyan-500/15 border-cyan-400/25" },
  requests: { label: "API & Lỗi", icon: "monitoring", color: "text-violet-200 bg-violet-500/15 border-violet-400/25" },
  providers: { label: "Provider", icon: "dns", color: "text-amber-200 bg-amber-500/15 border-amber-400/25" },
  sidecars: { label: "Sidecar", icon: "memory", color: "text-sky-200 bg-sky-500/15 border-sky-400/25" },
};

const QUICK_PROMPTS = [
  "Sự cố nào nghiêm trọng nhất cần xử lý trước?",
  "Hướng dẫn từng bước để khắc phục triệt để?",
  "Các lỗi này có làm gián đoạn request người dùng không?",
];

function buildDiagnosticPrompt(report) {
  const lines = [
    `# Báo cáo Giám sát AI 9Router (${report.severity?.toUpperCase()})`,
    `- Thời điểm: ${report.createdAt}`,
    `- Engine: ${report.engine} (${report.modelUsed || "local-rules"})`,
    `- Tiêu đề: ${report.title}`,
    `- Tóm tắt: ${report.summary}`,
    "",
  ];
  if (Array.isArray(report.issues) && report.issues.length > 0) {
    lines.push("## Chi tiết sự cố:");
    report.issues.forEach((issue, idx) => {
      lines.push(`${idx + 1}. [${issue.severity?.toUpperCase()}] (${issue.layer}) ${issue.title}`);
      if (issue.rootCause) lines.push(`   - Nguyên nhân gốc: ${issue.rootCause}`);
      if (issue.suggestedFix) lines.push(`   - Gợi ý xử lý: ${issue.suggestedFix}`);
      if (Array.isArray(issue.evidence) && issue.evidence.length > 0) {
        lines.push(`   - Bằng chứng: ${issue.evidence.join(" | ")}`);
      }
    });
  }
  lines.push("", "Hãy kiểm tra codebase 9Router (d:\\9router) và đề xuất bản vá an toàn cho các sự cố trên.");
  return lines.join("\n");
}

function formatDateTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return iso;
  }
}

function renderInlineMarkdown(text) {
  const tokens = String(text || "").split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[11px] text-[#b8cdff]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function renderFormattedReply(content) {
  const lines = String(content || "").split(/\r?\n/);
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <div key={idx} className="text-xs font-semibold text-white pt-1">
              {renderInlineMarkdown(headingMatch[1])}
            </div>
          );
        }
        const bulletMatch = line.match(/^[-*]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-[#85a6ff] select-none">•</span>
              <span>{renderInlineMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export default function WatchdogReportDetail({
  report,
  loadingDetail,
  asking,
  onUpdateStatus,
  onDelete,
  onAskQuestion,
}) {
  const [question, setQuestion] = useState("");
  const { copied, copy } = useCopyToClipboard(2000);

  if (!report) {
    return (
      <div
        data-i18n-skip="true"
        className="glass-surface rounded-2xl p-8 flex flex-col items-center justify-center text-center min-h-[380px] gap-3"
      >
        <div className="flex size-12 items-center justify-center rounded-2xl bg-white/[0.05] border border-white/[0.09] text-text-muted">
          <span className="material-symbols-outlined text-[24px]">fact_check</span>
        </div>
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-semibold text-text-main">Chưa có báo cáo nào được chọn</h3>
          <p className="text-xs text-text-muted">
            Nhấn <span className="text-text-main font-medium">Quét &amp; Phân tích ngay</span> để AIStudio2API (gemini-3.8-flash) kiểm tra toàn diện 4 lớp hệ thống và lập báo cáo ngay lập tức.
          </p>
        </div>
      </div>
    );
  }

  const sevStyle =
    report.severity === "critical"
      ? "bg-rose-500/18 text-rose-200 border-rose-400/35"
      : report.severity === "warning"
        ? "bg-amber-500/16 text-amber-200 border-amber-400/35"
        : "bg-emerald-500/16 text-emerald-200 border-emerald-400/30";

  const sevLabel =
    report.severity === "critical"
      ? "Nghiêm trọng"
      : report.severity === "warning"
        ? "Cảnh báo"
        : "Ổn định";

  const engineLabel =
    report.engine === "aistudio2api"
      ? `AIStudio2API · ${report.modelUsed?.replace(/^aistudio2api\//, "") || "gemini-3.8-flash"}`
      : report.engine === "fallback-model"
        ? `Dự phòng · ${report.modelUsed}`
        : "Rule-based cục bộ";

  const handleSendQuestion = async (textOverride) => {
    const q = String(textOverride ?? question).trim();
    if (!q || asking) return;
    if (textOverride === undefined) setQuestion("");
    await onAskQuestion(report.id, q);
  };

  return (
    <div data-i18n-skip="true" className="glass-surface rounded-2xl p-4 sm:p-5 space-y-5">
      {/* Header & Safe Action Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold", sevStyle)}>
              {sevLabel}
            </span>
            <span className="rounded-full border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-mono text-text-muted">
              {engineLabel}
            </span>
            {report.durationMs > 0 && (
              <span className="text-[10.5px] font-mono text-text-subtle">
                {(report.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            <span className="text-[10.5px] text-text-subtle">· {formatDateTime(report.createdAt)}</span>
          </div>
          <h3 className="text-base font-semibold text-text-main leading-snug">{report.title}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => copy(buildDiagnosticPrompt(report))}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.10] bg-white/[0.04] px-2.5 text-[11px] font-medium text-text-main hover:bg-white/[0.09] transition-colors cursor-pointer"
            title="Copy Prompt chẩn đoán có cấu trúc để dán cho Agent sửa lỗi"
          >
            <span className="material-symbols-outlined text-[14px] text-[#85a6ff]">
              {copied ? "check" : "content_copy"}
            </span>
            <span>{copied ? "Đã copy Prompt" : "Copy Prompt"}</span>
          </button>

          {report.status !== "resolved" ? (
            <button
              type="button"
              onClick={() => onUpdateStatus(report.id, "resolved")}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/14 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/22 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">check_circle</span>
              <span>Đã xử lý</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onUpdateStatus(report.id, "open")}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/[0.10] bg-white/[0.04] px-2.5 text-[11px] font-medium text-text-muted hover:text-text-main transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">undo</span>
              <span>Mở lại</span>
            </button>
          )}

          {report.status !== "muted" && report.severity !== "ok" && (
            <button
              type="button"
              onClick={() => onUpdateStatus(report.id, "muted")}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/[0.10] bg-white/[0.04] px-2.5 text-[11px] font-medium text-text-muted hover:text-amber-200 hover:border-amber-400/30 transition-colors cursor-pointer"
              title="Ẩn chữ ký lỗi này để Watchdog không lặp lại cảnh báo tương tự"
            >
              <span className="material-symbols-outlined text-[14px]">notifications_off</span>
              <span>Ẩn chữ ký</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onDelete(report.id)}
            className="flex size-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-text-subtle hover:text-rose-300 hover:border-rose-400/30 transition-colors cursor-pointer"
            title="Xóa báo cáo này"
          >
            <span className="material-symbols-outlined text-[15px]">delete</span>
          </button>
        </div>
      </div>

      {/* Executive Summary */}
      <div className="rounded-xl glass-well p-3.5 text-xs leading-relaxed text-text-main">
        {report.summary}
      </div>

      {/* Structured Issues List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Chi tiết sự cố ({(report.issues || []).length})
          </span>
          {loadingDetail && <span className="text-[11px] text-text-subtle">Đang tải snapshot...</span>}
        </div>

        {(report.issues || []).length === 0 ? (
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-3.5 text-xs text-emerald-200 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">verified</span>
            <span>Không ghi nhận lỗi tồn đọng nào tại thời điểm quét này.</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {report.issues.map((issue, idx) => {
              const layerMeta = LAYER_LABELS[issue.layer] || LAYER_LABELS.console;
              return (
                <div
                  key={`${issue.title}-${idx}`}
                  className={cn(
                    "rounded-xl border p-3.5 space-y-2.5",
                    issue.severity === "critical"
                      ? "border-rose-400/28 bg-rose-500/[0.05]"
                      : "border-white/[0.09] bg-white/[0.025]"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium shrink-0",
                          layerMeta.color
                        )}
                      >
                        <span className="material-symbols-outlined text-[12px]">{layerMeta.icon}</span>
                        <span>{layerMeta.label}</span>
                      </span>
                      <span className="text-xs font-semibold text-text-main">{issue.title}</span>
                    </div>

                    {issue.route && (
                      <Link
                        href={issue.route}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-1 text-[10.5px] font-medium text-[#b8cdff] hover:bg-white/[0.10] transition-colors shrink-0"
                      >
                        <span>Mở trang liên quan</span>
                        <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                      </Link>
                    )}
                  </div>

                  {issue.rootCause && (
                    <div className="text-xs text-text-muted leading-relaxed">
                      <span className="font-semibold text-text-main">Nguyên nhân gốc: </span>
                      {issue.rootCause}
                    </div>
                  )}

                  {Array.isArray(issue.evidence) && issue.evidence.length > 0 && (
                    <div className="rounded-lg bg-black/40 border border-white/[0.07] p-2.5 font-mono text-[10.5px] text-slate-300 space-y-1 overflow-x-auto">
                      {issue.evidence.map((line, eIdx) => (
                        <div key={eIdx} className="whitespace-pre-wrap break-all">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}

                  {issue.suggestedFix && (
                    <div className="text-xs text-emerald-200/90 leading-relaxed flex items-start gap-1.5">
                      <span className="material-symbols-outlined text-[15px] text-emerald-300 shrink-0 mt-0.5">
                        build_circle
                      </span>
                      <span>
                        <span className="font-semibold text-emerald-200">Cách xử lý: </span>
                        {issue.suggestedFix}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Q&A directly grounded in this report's snapshot */}
      <div className="border-t border-white/[0.08] pt-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-[#85a6ff]">forum</span>
            <span className="text-xs font-semibold text-text-main">
              Hỏi đáp trực tiếp với AI Watchdog trên snapshot này
            </span>
          </div>
          <span className="text-[10.5px] text-text-subtle">Lưu lịch sử trao đổi vào SQLite</span>
        </div>

        {/* Quick Question Chips */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => handleSendQuestion(q)}
              className="rounded-xl border border-white/[0.09] bg-white/[0.03] px-2.5 py-1 text-[11px] text-text-muted hover:bg-white/[0.08] hover:text-text-main transition-colors cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Chat History */}
        {Array.isArray(report.chatHistory) && report.chatHistory.length > 0 && (
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1 custom-scrollbar">
            {report.chatHistory.map((msg, idx) => (
              <div
                key={idx}
                className={cn(
                  "rounded-xl px-3 py-2.5 text-xs leading-relaxed whitespace-pre-wrap",
                  msg.role === "user"
                    ? "ml-8 bg-[#6c93ff]/16 border border-[#6c93ff]/30 text-[#e4ecff]"
                    : "mr-4 glass-well text-text-main"
                )}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wide opacity-70 mb-1">
                  {msg.role === "user" ? "Operator" : "AI Watchdog"}
                </div>
                {msg.role === "assistant" ? renderFormattedReply(msg.content) : msg.content}
              </div>
            ))}
          </div>
        )}

        {/* Input Row */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendQuestion();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={asking}
            placeholder="Hỏi thêm về nguyên nhân lỗi, provider hoặc cách sửa..."
            className="flex-1 h-9 rounded-xl glass-well px-3 text-xs text-text-main placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-[#6c93ff]/35"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#85a6ff]/35 bg-[#6c93ff]/22 px-3.5 text-xs font-semibold text-[#dbe7ff] hover:bg-[#6c93ff]/32 transition-colors cursor-pointer disabled:opacity-50"
          >
            <span className={cn("material-symbols-outlined text-[15px]", asking && "animate-spin")}>
              {asking ? "progress_activity" : "send"}
            </span>
            <span>{asking ? "Đang trả lời..." : "Hỏi AI"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
