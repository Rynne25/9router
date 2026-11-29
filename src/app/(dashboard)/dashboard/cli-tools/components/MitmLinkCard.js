"use client";

import Link from "next/link";
import Image from "next/image";

/**
 * Clickable card for MITM tools — navigates to /dashboard/mitm on click.
 */
export default function MitmLinkCard({ tool }) {
  return (
    <Link href="/dashboard/mitm" className="block group">
      <div className="glass-panel rounded-2xl p-3.5 overflow-hidden border border-white/10 hover:border-sky-400/45 transition-all cursor-pointer">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl glass-well flex items-center justify-center shrink-0">
              <Image
                src={tool.image}
                alt={tool.name}
                width={26}
                height={26}
                className="size-6 object-contain rounded-md"
                sizes="26px"
                onError={(e) => { e.target.style.display = "none"; }}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-text-main group-hover:text-sky-300 transition-colors whitespace-normal leading-snug">
                  {tool.name}
                </h3>
                <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-500/15 border border-indigo-400/35 text-indigo-300 rounded-full shrink-0">
                  Proxy MITM
                </span>
              </div>
              <p className="text-xs text-text-muted truncate mt-0.5">{tool.description}</p>
            </div>
          </div>
          <span className="material-symbols-outlined text-text-muted group-hover:text-sky-300 group-hover:translate-x-0.5 transition-all text-[20px] shrink-0">
            chevron_right
          </span>
        </div>
      </div>
    </Link>
  );
}
