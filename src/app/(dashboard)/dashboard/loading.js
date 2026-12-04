export default function DashboardRouteLoading() {
  return (
    <div className="w-full space-y-4 animate-pulse" aria-busy="true" aria-label="Đang tải trang">
      <div className="flex items-center justify-between gap-4">
        <div className="h-7 w-56 rounded-lg bg-white/[0.06]" />
        <div className="h-8 w-28 rounded-lg bg-white/[0.05]" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-24 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-24 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-24 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-24 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      </div>
      <div className="h-72 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
    </div>
  );
}
