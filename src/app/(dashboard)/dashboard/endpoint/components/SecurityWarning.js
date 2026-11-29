"use client";

/** Security warning banner with optional action link */
export default function SecurityWarning({ message, action }) {
  return (
    <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-amber-200 text-xs">
      <span className="material-symbols-outlined text-[16px] shrink-0">warning</span>
      <p className="flex-1 leading-snug">{message}</p>
      {action && (
        <a
          href={action.href}
          className="text-xs font-bold underline shrink-0 hover:opacity-80 text-amber-300"
          onClick={action.href.startsWith("#") ? (e) => {
            e.preventDefault();
            document.getElementById(action.href.slice(1))?.scrollIntoView({ behavior: "smooth" });
          } : undefined}
        >
          {action.label}
        </a>
      )}
    </div>
  );
}
