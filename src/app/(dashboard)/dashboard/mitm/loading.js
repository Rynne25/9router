export default function MitmRouteLoading() {
  return (
    <div className="w-full space-y-4 animate-pulse" aria-busy="true" aria-label="Đang tải Proxy MITM">
      <div className="h-8 w-48 rounded-lg bg-white/[0.06]" />
      <div className="h-44 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-56 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
        <div className="h-56 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
      </div>
    </div>
  );
}
