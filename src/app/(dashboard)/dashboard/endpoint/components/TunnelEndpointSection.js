"use client";

import PropTypes from "prop-types";
import { Button, Input, Toggle } from "@/shared/components";
import EndpointRow from "./EndpointRow";
import Tooltip from "./Tooltip";
import SecurityWarning from "./SecurityWarning";

export default function TunnelEndpointSection({
  currentEndpoint,
  copied,
  onCopy,
  cloudflare,
  tailscale,
  security,
}) {
  const {
    tunnelChecking,
    setTunnelChecking,
    tunnelEnabled,
    tunnelReachable,
    tunnelUrl,
    tunnelPublicUrl,
    tunnelLoading,
    setTunnelLoading,
    tunnelProgress,
    setTunnelProgress,
    tunnelStatus,
    setTunnelStatus,
    tunnelEverReachable,
    setShowEnableTunnelModal,
    setShowDisableTunnelModal,
  } = cloudflare;

  const {
    tsEnabled,
    tsReachable,
    tsUrl,
    tsLoading,
    tsProgress,
    tsStatus,
    setTsStatus,
    tsAuthUrl,
    tsAuthLabel,
    tsConnecting,
    setTsConnecting,
    setTsLoading,
    setTsProgress,
    tsEverReachable,
    setShowDisableTsModal,
    clearUserAuth,
    handleOpenTsModal,
  } = tailscale;

  const {
    requireLogin,
    hasPassword,
    isLoginUnsafe,
    unsafeReason,
    requireApiKey,
    tunnelDashboardAccess,
    onToggleDashboardAccess,
    onBeforeEnableTunnel,
  } = security;

  return (
    <section className="glass-panel rounded-2xl p-4 sm:p-5 border border-white/10 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm sm:text-base font-bold text-text-main flex items-center gap-2">
          <span className="material-symbols-outlined text-sky-400 text-[18px]">api</span>
          <span>Điểm gọi API &amp; Đường truyền Tunnel</span>
        </h2>
        <span className="text-xs font-mono text-text-muted">Cổng nội bộ &amp; Công khai</span>
      </div>

      {/* Endpoint rows */}
      <div className="flex flex-col gap-2.5">
        {/* Local */}
        <EndpointRow
          label="Cục bộ"
          url={currentEndpoint}
          copyId="local_url"
          copied={copied}
          onCopy={onCopy}
        />

        {/* Cloudflare Tunnel */}
        <div className="glass-well rounded-xl p-2.5 flex items-center gap-2">
          <span
            className={`text-xs font-mono px-2 py-1 rounded-lg shrink-0 min-w-[96px] text-center font-bold border ${
              tunnelEnabled
                ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                : "border-white/10 bg-white/[0.04] text-text-muted"
            }`}
          >
            Cloudflare
          </span>
          {tunnelEnabled && !tunnelLoading && tunnelReachable ? (
            <>
              <Input
                value={`${tunnelPublicUrl || tunnelUrl}/v1`}
                readOnly
                className="flex-1 font-mono text-xs bg-black/40 h-8"
              />
              <button
                type="button"
                onClick={() =>
                  onCopy(`${tunnelPublicUrl || tunnelUrl}/v1`, "tunnel_url")
                }
                className="size-8 flex items-center justify-center hover:bg-white/[0.06] rounded-lg text-text-muted hover:text-sky-300 transition-colors shrink-0 cursor-pointer"
                title="Chép URL Tunnel"
                aria-label="Sao chép URL Cloudflare Tunnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  {copied === "tunnel_url" ? "check" : "content_copy"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowDisableTunnelModal(true)}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Tắt Tunnel"
                aria-label="Tắt Cloudflare Tunnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tunnelEnabled && !tunnelLoading && !tunnelReachable ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 text-xs text-amber-300">
                <span className="material-symbols-outlined animate-spin text-[15px]">
                  progress_activity
                </span>
                {tunnelEverReachable
                  ? "Tunnel đang kết nối lại..."
                  : "Đang kiểm tra Tunnel..."}
              </div>
              <button
                type="button"
                onClick={() => setShowDisableTunnelModal(true)}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Tắt Tunnel"
                aria-label="Tắt Cloudflare Tunnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tunnelLoading ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-black/40 text-xs text-text-muted">
                <span className="material-symbols-outlined animate-spin text-[15px]">
                  progress_activity
                </span>
                {tunnelProgress || "Đang khởi tạo Tunnel..."}
              </div>
              <button
                type="button"
                onClick={() => {
                  setTunnelLoading(false);
                  setTunnelProgress("");
                }}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Dừng"
                aria-label="Dừng khởi tạo Cloudflare Tunnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tunnelStatus?.type === "error" ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 text-xs text-rose-300">
                <span className="material-symbols-outlined text-[15px]">error</span>
                {tunnelStatus.message}
              </div>
              <Button
                size="sm"
                icon="cloud_upload"
                onClick={() => setShowEnableTunnelModal(true)}
              >
                Bật Tunnel
              </Button>
            </>
          ) : tunnelChecking ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-black/40 text-xs text-text-muted">
                <span className="material-symbols-outlined animate-spin text-[15px]">
                  progress_activity
                </span>
                Đang kiểm tra...
              </div>
              <button
                type="button"
                onClick={() => setTunnelChecking(false)}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Dừng"
                aria-label="Dừng kiểm tra Cloudflare Tunnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : (
            <Button
              size="sm"
              icon="cloud_upload"
              onClick={() => {
                if (!requireApiKey) {
                  setTunnelStatus({
                    type: "error",
                    message:
                      'Yêu cầu bảo mật: Bật "Yêu cầu khóa API" trước khi kích hoạt Tunnel.',
                  });
                  return;
                }
                onBeforeEnableTunnel?.();
                setShowEnableTunnelModal(true);
              }}
            >
              Bật Tunnel
            </Button>
          )}
        </div>

        {/* Tailscale */}
        <div className="glass-well rounded-xl p-2.5 flex items-center gap-2">
          <span
            className={`text-xs font-mono px-2 py-1 rounded-lg shrink-0 min-w-[96px] text-center font-bold border ${
              tsEnabled
                ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-300"
                : "border-white/10 bg-white/[0.04] text-text-muted"
            }`}
          >
            Tailscale
          </span>
          {tsEnabled && !tsLoading && tsReachable ? (
            <>
              <Input
                value={`${tsUrl}/v1`}
                readOnly
                className="flex-1 font-mono text-xs bg-black/40 h-8"
              />
              <button
                type="button"
                onClick={() => onCopy(`${tsUrl}/v1`, "ts_url")}
                className="size-8 flex items-center justify-center hover:bg-white/[0.06] rounded-lg text-text-muted hover:text-indigo-300 transition-colors shrink-0 cursor-pointer"
                title="Chép URL Tailscale"
                aria-label="Sao chép URL Tailscale"
              >
                <span className="material-symbols-outlined text-[17px]">
                  {copied === "ts_url" ? "check" : "content_copy"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowDisableTsModal(true)}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Tắt Tailscale"
                aria-label="Tắt Tailscale Funnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tsEnabled && !tsLoading && !tsReachable ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 text-xs text-amber-300">
                <span className="material-symbols-outlined animate-spin text-[15px]">
                  progress_activity
                </span>
                {tsEverReachable
                  ? "Tailscale đang kết nối lại..."
                  : "Đang kiểm tra Tailscale..."}
              </div>
              <button
                type="button"
                onClick={() => setShowDisableTsModal(true)}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Tắt Tailscale"
                aria-label="Tắt Tailscale Funnel"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tsLoading || tsConnecting ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-black/40 text-xs text-text-muted">
                <span className="material-symbols-outlined animate-spin text-[15px]">
                  progress_activity
                </span>
                {tsProgress || "Đang kết nối Tailscale..."}
              </div>
              {tsAuthUrl && (
                <Button
                  size="sm"
                  icon="open_in_new"
                  onClick={() =>
                    window.open(
                      tsAuthUrl,
                      "tailscale_auth",
                      "width=600,height=700,noopener,noreferrer"
                    )
                  }
                >
                  {tsAuthLabel || "Mở xác thực"}
                </Button>
              )}
              <button
                type="button"
                onClick={() => {
                  setTsLoading(false);
                  setTsConnecting(false);
                  setTsProgress("");
                  clearUserAuth();
                }}
                className="size-8 flex items-center justify-center hover:bg-rose-500/15 rounded-lg text-rose-400 transition-colors shrink-0 cursor-pointer"
                title="Dừng"
                aria-label="Dừng kết nối Tailscale"
              >
                <span className="material-symbols-outlined text-[17px]">
                  power_settings_new
                </span>
              </button>
            </>
          ) : tsStatus?.type === "error" ? (
            <>
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 text-xs text-rose-300">
                <span className="material-symbols-outlined text-[15px]">error</span>
                {tsStatus.message}
              </div>
              <Button size="sm" icon="vpn_lock" onClick={handleOpenTsModal}>
                Bật Tailscale
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              icon="vpn_lock"
              onClick={() => {
                onBeforeEnableTunnel?.();
                handleOpenTsModal();
              }}
              className="bg-gradient-to-r from-indigo-500 to-sky-500 hover:brightness-110 text-white!"
            >
              Bật Tailscale
            </Button>
          )}
        </div>
      </div>

      {/* Security warnings when tunnel or tailscale is active */}
      {(tunnelEnabled || tsEnabled) && (
        <div className="flex flex-col gap-2">
          {!requireApiKey && (
            <SecurityWarning
              message='Yêu cầu khóa API đang tắt — endpoint của bạn đang mở tự do trên mạng internet mà không cần mật khẩu.'
              action={{ label: "Bật ngay", href: "#require-api-key" }}
            />
          )}
          {tunnelDashboardAccess && (!requireLogin || !hasPassword) && (
            <SecurityWarning
              message={
                !requireLogin
                  ? 'Yêu cầu đăng nhập đang tắt — bất kỳ ai có đường link tunnel đều có thể truy cập dashboard.'
                  : 'Dashboard đang sử dụng mật khẩu mặc định — hãy đổi mật khẩu trong mục Cài đặt cá nhân.'
              }
              action={{
                label: !requireLogin ? "Bật" : "Đổi mật khẩu",
                href: "/dashboard/profile",
              }}
            />
          )}
        </div>
      )}

      {/* Tunnel dashboard access option */}
      {(tunnelEnabled || tsEnabled) && (
        <div className="pt-3 border-t border-white/[0.08] flex items-center gap-3">
          <Toggle
            checked={tunnelDashboardAccess}
            disabled={isLoginUnsafe && !tunnelDashboardAccess}
            onChange={() => onToggleDashboardAccess(!tunnelDashboardAccess)}
            ariaLabel="Cho phép mở Dashboard qua Tunnel"
          />
          <div className="flex items-center gap-1.5">
            <p className="font-medium text-xs sm:text-sm text-text-main">Cho phép mở Dashboard qua Tunnel</p>
            <Tooltip
              text={
                isLoginUnsafe
                  ? `${unsafeReason} Lưu lượng API & MITM vẫn hoạt động bình thường kể cả khi tắt quyền mở dashboard.`
                  : "Khi bật, dashboard có thể truy cập qua URL Tunnel hoặc Tailscale (vẫn yêu cầu đăng nhập). Khi tắt, truy cập dashboard từ bên ngoài sẽ bị chặn hoàn toàn."
              }
            />
          </div>
        </div>
      )}
    </section>
  );
}

TunnelEndpointSection.propTypes = {
  currentEndpoint: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  cloudflare: PropTypes.shape({
    tunnelChecking: PropTypes.bool.isRequired,
    setTunnelChecking: PropTypes.func.isRequired,
    tunnelEnabled: PropTypes.bool.isRequired,
    tunnelReachable: PropTypes.bool.isRequired,
    tunnelUrl: PropTypes.string.isRequired,
    tunnelPublicUrl: PropTypes.string.isRequired,
    tunnelLoading: PropTypes.bool.isRequired,
    setTunnelLoading: PropTypes.func.isRequired,
    tunnelProgress: PropTypes.string.isRequired,
    setTunnelProgress: PropTypes.func.isRequired,
    tunnelStatus: PropTypes.object,
    setTunnelStatus: PropTypes.func.isRequired,
    tunnelEverReachable: PropTypes.bool.isRequired,
    setShowEnableTunnelModal: PropTypes.func.isRequired,
    setShowDisableTunnelModal: PropTypes.func.isRequired,
  }).isRequired,
  tailscale: PropTypes.shape({
    tsEnabled: PropTypes.bool.isRequired,
    tsReachable: PropTypes.bool.isRequired,
    tsUrl: PropTypes.string.isRequired,
    tsLoading: PropTypes.bool.isRequired,
    tsProgress: PropTypes.string.isRequired,
    tsStatus: PropTypes.object,
    setTsStatus: PropTypes.func.isRequired,
    tsAuthUrl: PropTypes.string.isRequired,
    tsAuthLabel: PropTypes.string.isRequired,
    tsConnecting: PropTypes.bool.isRequired,
    setTsConnecting: PropTypes.func.isRequired,
    setTsLoading: PropTypes.func.isRequired,
    setTsProgress: PropTypes.func.isRequired,
    tsEverReachable: PropTypes.bool.isRequired,
    setShowDisableTsModal: PropTypes.func.isRequired,
    clearUserAuth: PropTypes.func.isRequired,
    handleOpenTsModal: PropTypes.func.isRequired,
  }).isRequired,
  security: PropTypes.shape({
    requireLogin: PropTypes.bool.isRequired,
    hasPassword: PropTypes.bool.isRequired,
    isLoginUnsafe: PropTypes.bool.isRequired,
    unsafeReason: PropTypes.string.isRequired,
    requireApiKey: PropTypes.bool.isRequired,
    tunnelDashboardAccess: PropTypes.bool.isRequired,
    onToggleDashboardAccess: PropTypes.func.isRequired,
    onBeforeEnableTunnel: PropTypes.func,
  }).isRequired,
};
