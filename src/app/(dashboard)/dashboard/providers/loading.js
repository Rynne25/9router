export default function ProvidersRouteLoading() {
  return (
    <div className="w-full space-y-4 animate-pulse" aria-busy="true" aria-label="Đang tải Nhà cung cấp">
      <div className="h-8 w-52 rounded-lg bg-white/[0.06]" />
      <div className="h-28 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-40 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-40 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-40 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      </div>
    </div>
  );
}
