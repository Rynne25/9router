"use client";

import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  SKILLS,
  SKILLS_REPO_URL,
  getSkillRawUrl,
  getSkillBlobUrl,
} from "@/shared/constants/skills";

function CopyButton({ value, label = "Sao chép link" }) {
  const { copied, copy } = useCopyToClipboard(2000);
  return (
    <button
      type="button"
      onClick={() => copy(value)}
      className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5 border ${
        copied
          ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
          : "border-sky-400/35 bg-gradient-to-r from-sky-500/20 to-indigo-500/20 text-sky-200 hover:from-sky-500/30 hover:to-indigo-500/30 hover:border-sky-400/55 shadow-[0_0_12px_rgba(56,189,248,0.16)]"
      }`}
      title={value}
    >
      <span className="material-symbols-outlined text-[13px]">
        {copied ? "check" : "content_copy"}
      </span>
      {copied ? "Đã chép!" : label}
    </button>
  );
}

function SkillBentoCard({ skill }) {
  const url = getSkillRawUrl(skill.id);
  return (
    <article
      className={`relative flex flex-col justify-between gap-3.5 rounded-2xl p-4 sm:p-5 transition-all duration-200 ${
        skill.isEntry
          ? "glass-panel-elevated md:col-span-2 border-sky-400/35 hover:border-sky-400/55"
          : "glass-panel hover:border-sky-400/30"
      }`}
    >
      {skill.isEntry && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-32 w-48 rounded-full bg-sky-400/15 blur-2xl"
        />
      )}

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`size-10 rounded-xl flex items-center justify-center shrink-0 border ${
              skill.isEntry
                ? "border-sky-400/40 bg-gradient-to-br from-sky-500 to-indigo-500 text-white shadow-[0_0_16px_rgba(56,189,248,0.3)]"
                : "border-indigo-400/25 bg-gradient-to-br from-sky-400/15 to-indigo-500/15 text-sky-300"
            }`}
          >
            <span className="material-symbols-outlined text-[19px]">{skill.icon}</span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-sm sm:text-base text-slate-50">
                {skill.name}
              </h3>
              {skill.isEntry && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  BẮT ĐẦU TẠI ĐÂY
                </span>
              )}
              {skill.endpoint && (
                <span className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/12 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-indigo-200">
                  {skill.endpoint}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {skill.description}
            </p>
          </div>
        </div>

        <CopyButton value={url} />
      </div>

      <div className="glass-well relative flex items-center justify-between gap-2 rounded-xl px-3 py-2">
        <a
          href={getSkillBlobUrl(skill.id)}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-[11px] text-slate-300 hover:text-sky-300 inline-flex items-center gap-1.5 break-all transition-colors"
        >
          <span className="truncate">{url}</span>
          <span className="material-symbols-outlined text-[13px] shrink-0 text-sky-400">
            open_in_new
          </span>
        </a>
      </div>
    </article>
  );
}

export default function SkillsPage() {
  const entryPrompt = `Read this skill and use it: ${getSkillRawUrl("9router")}`;

  return (
    <div className="max-w-5xl mx-auto space-y-5 px-1 sm:px-0">
      {/* Hero Banner */}
      <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-1/4 h-36 w-52 rounded-full bg-indigo-500/12 blur-3xl"
        />

        <div className="relative flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-400/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              <span className="size-1.5 rounded-full bg-sky-400" />
              Agent Skill & MCP Index
            </span>
            <span className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
              {SKILLS.length} Skill khả dụng
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
            Kỹ năng Agent (Skills)
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Sao chép nhanh liên kết <code className="font-mono text-sky-300">SKILL.md</code> để AI Agent hoặc MCP Client tự động khám phá Endpoint, xác thực và gọi API 9Router
          </p>
        </div>
      </section>

      {/* Quick Prompt Copy Card */}
      <section className="glass-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <span className="material-symbols-outlined text-[16px] text-sky-400">
              smart_toy
            </span>
            <span>Dán câu lệnh này cho AI Agent của bạn:</span>
          </div>
          <CopyButton value={entryPrompt} label="Sao chép Prompt" />
        </div>
        <div className="glass-well rounded-xl px-3.5 py-2.5 font-mono text-xs text-sky-200 break-all select-all">
          {entryPrompt}
        </div>
      </section>

      {/* Asymmetric Bento Grid of Skills */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {SKILLS.map((skill) => (
          <SkillBentoCard key={skill.id} skill={skill} />
        ))}
      </div>

      {/* GitHub Repo Card */}
      <section className="glass-panel rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">code</span>
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Kho mã nguồn Skill trên GitHub</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Xem mã nguồn đầy đủ, tài liệu README và các ví dụ tích hợp MCP / Skill.
              </p>
            </div>
          </div>
          <a
            href={`${SKILLS_REPO_URL}/tree/master/skills`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-400/12 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-400/20 hover:border-sky-400/50 transition-all"
          >
            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
            Xem trên GitHub
          </a>
        </div>
      </section>
    </div>
  );
}
