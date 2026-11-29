"use client";

import { Input } from "@/shared/components";

/** Reusable endpoint row component */
export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  return (
    <div className="glass-well rounded-xl p-2.5 flex items-center gap-2">
      <span
        className={`text-xs font-mono px-2 py-1 rounded-lg shrink-0 min-w-[96px] text-center font-bold border ${
          badge === "CF" || badge === "TS"
            ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
            : "border-white/10 bg-white/[0.04] text-text-muted"
        }`}
      >
        {label}
      </span>
      <Input value={url} readOnly className="flex-1 font-mono text-xs bg-black/40 h-8" />
      <button
        type="button"
        onClick={() => onCopy(url, copyId)}
        className="size-8 flex items-center justify-center hover:bg-white/[0.06] rounded-lg text-text-muted hover:text-sky-300 transition-colors shrink-0 cursor-pointer"
        title="Sao chép URL"
        aria-label={`Sao chép URL ${label}`}
      >
        <span className="material-symbols-outlined text-[17px]">{copied === copyId ? "check" : "content_copy"}</span>
      </button>
      {actions}
    </div>
  );
}
