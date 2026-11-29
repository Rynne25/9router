import { Button, Toggle, Input } from "@/shared/components";

export default function RoutingPreferencesCard({
  settings,
  loading,
  updateFallbackStrategy,
  updateComboStrategy,
  updateStickyLimit,
  updateComboStickyLimit,
  proxyForm,
  setProxyForm,
  proxyStatus,
  proxyLoading,
  proxyTestLoading,
  updateOutboundProxy,
  testOutboundProxy,
  updateOutboundProxyEnabled,
  updateObservabilityEnabled,
}) {
  const observabilityEnabled = settings?.enableObservability === true;

  return (
    <>
      {/* Routing Strategy Bento Card */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl border border-sky-400/30 bg-sky-400/12 text-sky-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">route</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-50">Chiến lược Định tuyến (Routing)</h3>
            <p className="text-xs text-slate-400">
              Cơ chế luân chuyển tài khoản và combo model khi xử lý request
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {/* Round Robin */}
          <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-slate-100">Round Robin (Xoay vòng)</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Luân phiên qua các tài khoản để phân bổ tải đều đặn
              </p>
            </div>
            <Toggle
              checked={settings?.fallbackStrategy === "round-robin"}
              onChange={() =>
                updateFallbackStrategy(
                  settings?.fallbackStrategy === "round-robin" ? "fill-first" : "round-robin"
                )
              }
              disabled={loading}
            />
          </div>

          {/* Sticky Round Robin Limit */}
          {settings?.fallbackStrategy === "round-robin" && (
            <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-slate-100">Sticky Limit (Giới hạn giữ chân)</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Số lượng request liên tiếp trên mỗi tài khoản trước khi chuyển đổi
                </p>
              </div>
              <Input
                type="number"
                min="1"
                max="10"
                value={settings?.stickyRoundRobinLimit || 3}
                onChange={(e) => updateStickyLimit(e.target.value)}
                disabled={loading}
                className="w-16 sm:w-20 text-center shrink-0 font-mono"
              />
            </div>
          )}

          {/* Combo Round Robin */}
          <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-slate-100">Combo Round Robin</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Luân phiên giữa các Provider trong Combo thay vì luôn khởi đầu từ model đầu tiên
              </p>
            </div>
            <Toggle
              checked={settings?.comboStrategy === "round-robin"}
              onChange={() =>
                updateComboStrategy(
                  settings?.comboStrategy === "round-robin" ? "fallback" : "round-robin"
                )
              }
              disabled={loading}
            />
          </div>

          {/* Combo Sticky Round Robin Limit */}
          {settings?.comboStrategy === "round-robin" && (
            <div className="glass-well flex items-center justify-between gap-4 rounded-xl p-3.5">
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-slate-100">Combo Sticky Limit</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Số request trên mỗi model trong Combo trước khi chuyển
                </p>
              </div>
              <Input
                type="number"
                min="1"
                max="100"
                value={settings?.comboStickyRoundRobinLimit || 1}
                onChange={(e) => updateComboStickyLimit(e.target.value)}
                disabled={loading}
                className="w-20 text-center font-mono"
              />
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-400 leading-relaxed">
            <span className="font-semibold text-sky-300">Trạng thái hiện tại: </span>
            {settings?.fallbackStrategy === "round-robin"
              ? `Phân bổ request qua tất cả tài khoản với ${settings?.stickyRoundRobinLimit || 3} request mỗi tài khoản.`
              : "Sử dụng tài khoản theo thứ tự ưu tiên (Fill First)."}
            {settings?.comboStrategy === "round-robin"
              ? ` Combo xoay vòng sau mỗi ${settings?.comboStickyRoundRobinLimit || 1} request mỗi model.`
              : " Combo luôn ưu tiên bắt đầu bằng model đầu tiên."}
          </div>
        </div>
      </section>

      {/* Network / Outbound Proxy Bento Card */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl border border-indigo-400/30 bg-indigo-500/12 text-indigo-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">wifi</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-50">Mạng & Proxy Chiều đi (Outbound Proxy)</h3>
            <p className="text-xs text-slate-400">Định tuyến kết nối ra ngoài qua HTTP / SOCKS5 Proxy</p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-slate-100">Bật Outbound Proxy</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Kích hoạt Proxy cho luồng OAuth và gọi API upstream các Provider
              </p>
            </div>
            <Toggle
              checked={settings?.outboundProxyEnabled === true}
              onChange={() =>
                updateOutboundProxyEnabled(!(settings?.outboundProxyEnabled === true))
              }
              disabled={loading || proxyLoading}
            />
          </div>

          {settings?.outboundProxyEnabled === true && (
            <form onSubmit={updateOutboundProxy} className="glass-well flex flex-col gap-3.5 rounded-xl p-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">URL Proxy</label>
                <Input
                  placeholder="http://127.0.0.1:7897 hoặc socks5://127.0.0.1:10808"
                  value={proxyForm.outboundProxyUrl}
                  onChange={(e) =>
                    setProxyForm((prev) => ({ ...prev, outboundProxyUrl: e.target.value }))
                  }
                  disabled={loading || proxyLoading}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-slate-400">
                  Để trống để kế thừa biến môi trường (HTTP_PROXY / HTTPS_PROXY nếu có).
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">Không dùng Proxy (No Proxy)</label>
                <Input
                  placeholder="localhost,127.0.0.1"
                  value={proxyForm.outboundNoProxy}
                  onChange={(e) =>
                    setProxyForm((prev) => ({ ...prev, outboundNoProxy: e.target.value }))
                  }
                  disabled={loading || proxyLoading}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-slate-400">
                  Danh sách hostname/domain ngăn cách bởi dấu phẩy để bỏ qua Proxy.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  loading={proxyTestLoading}
                  disabled={loading || proxyLoading}
                  onClick={testOutboundProxy}
                  className="w-full sm:w-auto"
                >
                  Kiểm tra kết nối Proxy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={proxyLoading}
                  className="w-full sm:w-auto"
                >
                  Áp dụng cấu hình
                </Button>
              </div>
            </form>
          )}

          {proxyStatus?.message && (
            <p
              className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                proxyStatus.type === "error"
                  ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              }`}
            >
              {proxyStatus.message}
            </p>
          )}
        </div>
      </section>

      {/* Observability Settings Bento Card */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl border border-sky-400/30 bg-sky-400/12 text-sky-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">monitoring</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-50">Khả năng quan sát (Observability)</h3>
            <p className="text-xs text-slate-400">Ghi lại toàn diện payload request và response</p>
          </div>
        </div>

        <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-slate-100">Bật ghi nhận chi tiết (Observability)</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Lưu trữ chi tiết request/response đầy đủ để kiểm tra trong tab Chi tiết Request
            </p>
          </div>
          <Toggle
            checked={observabilityEnabled}
            onChange={() => updateObservabilityEnabled(!observabilityEnabled)}
            disabled={loading}
          />
        </div>
      </section>
    </>
  );
}
