"use client";

import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import { CardSkeleton } from "@/shared/components/Loading";
import SegmentedControl from "@/shared/components/SegmentedControl";
import UsageStats from "@/shared/components/UsageStats";

const RequestLogger = dynamic(() => import("@/shared/components/RequestLogger"), {
  ssr: false,
  loading: () => <CardSkeleton />,
});

const RequestDetailsTab = dynamic(() => import("./components/RequestDetailsTab"), {
  ssr: false,
  loading: () => <CardSkeleton />,
});

const PERIODS = [
  { value: "today", label: "Hôm nay" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "60d", label: "60 ngày" },
  { value: "all", label: "Tất cả" },
];

export default function UsagePage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [period, setPeriod] = useState("today");

  const tabFromUrl = searchParams.get("tab");
  const activeTab =
    tabFromUrl && ["overview", "logs", "details"].includes(tabFromUrl)
      ? tabFromUrl
      : "overview";

  const handleTabChange = (value) => {
    if (value === activeTab) return;
    const params = new URLSearchParams(searchParams);
    params.set("tab", value);
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Unified Smoked Glass Telemetry Control Strip */}
      <section className="glass-surface rounded-2xl px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/12 px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Trực tiếp
            </span>
            <SegmentedControl
              options={[
                { value: "overview", label: "Tổng quan (Telemetry)" },
                { value: "details", label: "Chi tiết Request" },
              ]}
              value={activeTab}
              onChange={handleTabChange}
              size="sm"
            />
          </div>

          {activeTab === "overview" && (
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl glass-well p-1 shrink-0">
              {PERIODS.map((p) => {
                const isActive = period === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setPeriod(p.value)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                      isActive
                        ? "bg-white/[0.12] text-text-main border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "border border-transparent text-text-muted hover:bg-white/[0.05] hover:text-text-main"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Tab Panels */}
      {activeTab === "overview" && (
        <Suspense fallback={<CardSkeleton />}>
          <UsageStats period={period} setPeriod={setPeriod} hidePeriodSelector />
        </Suspense>
      )}
      {activeTab === "logs" && <RequestLogger />}
      {activeTab === "details" && <RequestDetailsTab />}
    </div>
  );
}
