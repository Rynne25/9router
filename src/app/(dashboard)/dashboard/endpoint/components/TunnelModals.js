"use client";

import PropTypes from "prop-types";
import { Button, Modal } from "@/shared/components";
import { TUNNEL_BENEFITS } from "../endpointConstants";
import StatusAlert from "./StatusAlert";

export default function TunnelModals({ cloudflare, tailscale }) {
  const {
    showEnableTunnelModal,
    setShowEnableTunnelModal,
    handleEnableTunnel,
    showDisableTunnelModal,
    setShowDisableTunnelModal,
    handleDisableTunnel,
    tunnelLoading,
  } = cloudflare;

  const {
    showTsModal,
    setShowTsModal,
    tsInstalled,
    tsInstalling,
    tsInstallLog,
    tsLogRef,
    tsStatus,
    setTsSudoPassword,
    setTsStatus,
    handleInstallTailscale,
    handleConnectTailscale,
    showDisableTsModal,
    setShowDisableTsModal,
    handleDisableTailscale,
    tsLoading,
  } = tailscale;

  return (
    <>
      {/* Enable Cloudflare Tunnel Modal */}
      <Modal
        isOpen={showEnableTunnelModal}
        title="Kích hoạt Cloudflare Tunnel"
        onClose={() => setShowEnableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <div className="glass-well border border-white/10 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-sky-400 text-[22px]">
                cloud_upload
              </span>
              <div>
                <p className="text-sm font-bold text-text-main mb-1">
                  Cloudflare Tunnel
                </p>
                <p className="text-xs text-text-muted leading-relaxed">
                  Công khai máy chủ 9Router ra ngoài internet an toàn. Không cần mở port router,
                  không cần IP tĩnh. Sử dụng URL công khai trong Cursor, Cline và các công cụ AI khác từ bất kỳ đâu.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {TUNNEL_BENEFITS.map((benefit) => (
              <div
                key={benefit.title}
                className="flex flex-col items-center text-center p-3 rounded-xl glass-well border border-white/8"
              >
                <span className="material-symbols-outlined text-xl text-sky-300 mb-1">
                  {benefit.icon}
                </span>
                <p className="text-xs font-semibold text-text-main">{benefit.title}</p>
                <p className="text-[11px] text-text-muted mt-0.5">{benefit.desc}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-text-muted">
            Yêu cầu cổng 7844 outbound (TCP/UDP). Quá trình kết nối mất khoảng 10-30 giây.
          </p>

          <div className="flex gap-2">
            <Button onClick={handleEnableTunnel} fullWidth variant="primary">
              Bắt đầu Tunnel
            </Button>
            <Button
              onClick={() => setShowEnableTunnelModal(false)}
              variant="ghost"
              fullWidth
            >
              Hủy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Disable Cloudflare Tunnel Modal */}
      <Modal
        isOpen={showDisableTunnelModal}
        title="Tắt Cloudflare Tunnel"
        onClose={() => !tunnelLoading && setShowDisableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
            Cloudflare tunnel sẽ bị ngắt kết nối. Mọi truy cập từ xa thông qua
            đường dẫn tunnel sẽ ngừng hoạt động.
          </p>
          <div className="flex gap-2">
            <Button
              onClick={handleDisableTunnel}
              fullWidth
              disabled={tunnelLoading}
              variant="danger"
            >
              {tunnelLoading ? "Đang ngắt kết nối..." : "Tắt Tunnel"}
            </Button>
            <Button
              onClick={() => setShowDisableTunnelModal(false)}
              variant="ghost"
              fullWidth
              disabled={tunnelLoading}
            >
              Hủy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Tailscale Modal */}
      <Modal
        isOpen={showTsModal}
        title="Tailscale Funnel"
        onClose={() => {
          if (!tsInstalling) {
            setShowTsModal(false);
            setTsSudoPassword("");
            setTsStatus(null);
          }
        }}
      >
        <div className="flex flex-col gap-4 text-text-main">
          {/* Checking state */}
          {tsInstalled === null && (
            <p className="text-xs sm:text-sm text-text-muted flex items-center gap-2">
              <span className="material-symbols-outlined animate-spin text-sm">
                progress_activity
              </span>
              Đang kiểm tra Tailscale...
            </p>
          )}

          {/* Not installed */}
          {tsInstalled === false && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <p className="text-xs sm:text-sm text-text-muted">
                Tailscale chưa được cài đặt trên máy này. Cài đặt để kích hoạt tính năng Funnel.
              </p>
              <div className="flex gap-2">
                <Button onClick={handleInstallTailscale} fullWidth variant="primary">
                  Cài đặt Tailscale
                </Button>
                <Button
                  onClick={() => setShowTsModal(false)}
                  variant="ghost"
                  fullWidth
                >
                  Hủy
                </Button>
              </div>
            </div>
          )}

          {/* Installing with progress log */}
          {tsInstalling && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-text-muted">
                <span className="material-symbols-outlined animate-spin text-sm">
                  progress_activity
                </span>
                Đang cài đặt Tailscale...
              </div>
              {tsInstallLog.length > 0 && (
                <div
                  ref={tsLogRef}
                  className="bg-black/50 rounded-xl border border-white/10 p-2.5 max-h-40 overflow-y-auto font-mono text-xs text-text-muted"
                >
                  {tsInstallLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Installed: show Connect button */}
          {tsInstalled === true && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-300 font-semibold">
                <span className="material-symbols-outlined text-[16px]">
                  check_circle
                </span>
                Tailscale đã được cài đặt sẵn
              </div>
              <div className="flex gap-2">
                <Button onClick={() => handleConnectTailscale()} fullWidth variant="primary">
                  Kết nối
                </Button>
                <Button
                  onClick={() => setShowTsModal(false)}
                  variant="ghost"
                  fullWidth
                >
                  Hủy
                </Button>
              </div>
            </div>
          )}

          {tsStatus && <StatusAlert status={tsStatus} />}
        </div>
      </Modal>

      {/* Disable Tailscale Modal */}
      <Modal
        isOpen={showDisableTsModal}
        title="Tắt Tailscale Funnel"
        onClose={() => !tsLoading && setShowDisableTsModal(false)}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
            Tailscale Funnel sẽ bị dừng. Mọi kết nối từ xa thông qua URL Tailscale
            sẽ ngừng hoạt động.
          </p>
          <div className="flex gap-2">
            <Button
              onClick={handleDisableTailscale}
              fullWidth
              disabled={tsLoading}
              variant="danger"
            >
              {tsLoading ? "Đang tắt..." : "Tắt Tailscale"}
            </Button>
            <Button
              onClick={() => setShowDisableTsModal(false)}
              variant="ghost"
              fullWidth
              disabled={tsLoading}
            >
              Hủy
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

TunnelModals.propTypes = {
  cloudflare: PropTypes.shape({
    showEnableTunnelModal: PropTypes.bool.isRequired,
    setShowEnableTunnelModal: PropTypes.func.isRequired,
    handleEnableTunnel: PropTypes.func.isRequired,
    showDisableTunnelModal: PropTypes.bool.isRequired,
    setShowDisableTunnelModal: PropTypes.func.isRequired,
    handleDisableTunnel: PropTypes.func.isRequired,
    tunnelLoading: PropTypes.bool.isRequired,
  }).isRequired,
  tailscale: PropTypes.shape({
    showTsModal: PropTypes.bool.isRequired,
    setShowTsModal: PropTypes.func.isRequired,
    tsInstalled: PropTypes.bool,
    tsInstalling: PropTypes.bool.isRequired,
    tsInstallLog: PropTypes.arrayOf(PropTypes.string).isRequired,
    tsLogRef: PropTypes.object.isRequired,
    tsStatus: PropTypes.object,
    setTsSudoPassword: PropTypes.func.isRequired,
    setTsStatus: PropTypes.func.isRequired,
    handleInstallTailscale: PropTypes.func.isRequired,
    handleConnectTailscale: PropTypes.func.isRequired,
    showDisableTsModal: PropTypes.bool.isRequired,
    setShowDisableTsModal: PropTypes.func.isRequired,
    handleDisableTailscale: PropTypes.func.isRequired,
    tsLoading: PropTypes.bool.isRequired,
  }).isRequired,
};
