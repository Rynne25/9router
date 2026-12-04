export default function CombosRouteLoading() {
  return (
    <div className="w-full space-y-4 animate-pulse" aria-busy="true" aria-label="Đang tải Kết hợp Model">
      <div className="flex items-center justify-between gap-4">
        <div className="h-8 w-48 rounded-lg bg-white/[0.06]" />
        <div className="h-9 w-32 rounded-lg bg-white/[0.05]" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-48 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-48 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      </div>
    </div>
  );
}
