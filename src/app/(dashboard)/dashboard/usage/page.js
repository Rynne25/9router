"use client";

import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import { CardSkeleton } from "@/shared/components/Loading";
import SegmentedControl from "@/shared/components/SegmentedControl";
import MagneticButton from "@/shared/components/hud/MagneticButton";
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
    <div className="flex min-w-0 flex-col gap-5 px-1 sm:px-0">
      {/* V25 Obsidian Carbon Telemetry Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#16171d] p-4 sm:p-5">
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Trực tiếp
              </span>
            </div>

            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
              Thống kê Lưu lượng
            </h1>
          </div>

          {/* Global Period Selector when in Overview tab */}
          {activeTab === "overview" && (
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#1c1d24] p-1 self-start sm:self-auto shrink-0">
              {PERIODS.map((p) => {
                const isActive = period === p.value;
                return (
                  <MagneticButton key={p.value} strength={4}>
                    <button
                      type="button"
                      data-cursor-target="true"
                      aria-pressed={isActive}
                      onClick={() => setPeriod(p.value)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#4f7cff] text-white"
                          : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  </MagneticButton>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Main Tab Navigation */}
      <div className="flex items-center justify-between gap-3">
        <SegmentedControl
          options={[
            { value: "overview", label: "Tổng quan (Telemetry)" },
            { value: "details", label: "Chi tiết Request" },
          ]}
          value={activeTab}
          onChange={handleTabChange}
          className="w-full sm:w-auto"
        />
      </div>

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
