"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

export default function RemoteSyncModal({ isOpen, onClose, onSyncComplete }) {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const addNotification = useNotificationStore((state) => state.addNotification);

  const [config, setConfig] = useState({
    syncToken: "",
    syncEnabled: false,
    syncRemotePeerUrl: "",
    syncRemoteToken: "",
    syncAutoIntervalMinutes: 15,
    syncOnPageLoad: true,
    syncFilterProviders: ["gemini", "gemini-cli", "antigravity"],
    syncLastRunAt: null,
    syncLastStatus: null,
  });

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/sync/config");
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
      }
    } catch { /* ignore */ } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetch("/api/sync/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setConfig(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleCopyToken = () => {
    if (!config.syncToken) return;
    navigator.clipboard?.writeText(config.syncToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const handleRegenerateToken = async () => {
    if (!confirm("Tạo lại Token mới sẽ hủy quyền kết nối của các máy đang lưu Token cũ. Bạn có chắc không?")) return;
    try {
      const res = await fetch("/api/sync/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateToken: true }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        addNotification({
          type: "success",
          title: "Đã tạo Sync Token mới",
          message: "Hãy cập nhật lại Token này trên các máy từ xa của bạn.",
        });
      }
    } catch (err) {
      addNotification({ type: "error", title: "Lỗi", message: err.message });
    }
  };

  const handleSaveConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/sync/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          syncEnabled: config.syncEnabled,
          syncRemotePeerUrl: config.syncRemotePeerUrl,
          syncRemoteToken: config.syncRemoteToken,
          syncAutoIntervalMinutes: Number(config.syncAutoIntervalMinutes) || 15,
          syncOnPageLoad: config.syncOnPageLoad,
          syncFilterProviders: config.syncFilterProviders,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        addNotification({
          type: "success",
          title: "Đã lưu cài đặt",
          message: "Cấu hình đồng bộ từ xa đã được lưu thành công.",
        });
      }
    } catch (err) {
      addNotification({ type: "error", title: "Lỗi", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerSyncNow = async () => {
    if (!config.syncRemotePeerUrl.trim() || !config.syncRemoteToken.trim()) {
      addNotification({
        type: "warning",
        title: "Thiếu thông tin kết nối",
        message: "Vui lòng nhập URL và Sync Token của máy từ xa trước khi đồng bộ.",
      });
      return;
    }

    setSyncing(true);
    try {
      const res = await fetch("/api/sync/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remoteUrl: config.syncRemotePeerUrl,
          remoteSyncToken: config.syncRemoteToken,
          providers: config.syncFilterProviders,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Đồng bộ thất bại");
      }

      if (data.addedCount > 0) {
        addNotification({
          type: "success",
          title: "Đồng bộ hoàn tất! 🎉",
          message: `Đã tự động thêm ${data.addedCount} tài khoản mới vào máy này!`,
        });
      } else {
        addNotification({
          type: "info",
          title: "Đã đồng nhất",
          message: "Tất cả tài khoản từ máy từ xa đã có đầy đủ trên máy này.",
        });
      }

      onSyncComplete?.(data);
      fetchConfig();
    } catch (err) {
      addNotification({
        type: "error",
        title: "Lỗi kết nối từ xa",
        message: err.message,
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Đồng bộ tài khoản từ xa (Remote Account Auto-Sync)"
      maxWidth="lg"
    >
      <div className="flex flex-col gap-4 py-1">
        {/* Section 1: This Machine's Sync Token */}
        <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">key</span>
              Khóa đồng bộ của máy này (Sync Token)
            </span>
            <button
              type="button"
              onClick={handleRegenerateToken}
              className="text-[11px] font-semibold text-text-muted hover:text-text-main transition-colors cursor-pointer"
            >
              Tạo lại mã mới
            </button>
          </div>
          <p className="text-[11px] text-text-muted">
            Chia sẻ mã này cho máy từ xa nếu bạn muốn máy từ xa tự động kéo các tài khoản từ máy tính này.
          </p>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Input
                type={showToken ? "text" : "password"}
                value={config.syncToken || "Đang tạo mã..."}
                readOnly
                className="font-mono text-xs pr-8"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">
                  {showToken ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCopyToken}
              className="shrink-0 gap-1"
            >
              <span className="material-symbols-outlined text-[15px]">
                {copiedToken ? "check" : "content_copy"}
              </span>
              <span>{copiedToken ? "Đã copy" : "Copy mã"}</span>
            </Button>
          </div>
        </div>

        {/* Section 2: Remote Peer Settings */}
        <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] pb-2">
            <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-sky-500">cell_tower</span>
              Kết nối tới máy từ xa (Remote Machine)
            </span>
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-xs font-medium text-text-muted">Tự động đồng bộ:</span>
              <input
                type="checkbox"
                checked={config.syncEnabled}
                onChange={(e) => setConfig({ ...config, syncEnabled: e.target.checked })}
                className="size-4 rounded accent-primary cursor-pointer"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-text-main">
                Địa chỉ máy từ xa (Remote URL)
              </label>
              <Input
                placeholder="http://192.168.1.50:20128 hoặc Cloudflare Tunnel URL"
                value={config.syncRemotePeerUrl}
                onChange={(e) => setConfig({ ...config, syncRemotePeerUrl: e.target.value })}
                className="text-xs"
              />
              <span className="text-[10px] text-text-muted">
                Hỗ trợ IP LAN cùng mạng hoặc link Cloudflare Tunnel / Tailscale.
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-text-main">
                Sync Token của máy từ xa
              </label>
              <Input
                type="password"
                placeholder="Dán Sync Token của máy kia vào đây"
                value={config.syncRemoteToken}
                onChange={(e) => setConfig({ ...config, syncRemoteToken: e.target.value })}
                className="font-mono text-xs"
              />
              <span className="text-[10px] text-text-muted">
                Mã bảo mật được cấp từ tab &ldquo;Khóa đồng bộ&rdquo; trên máy từ xa.
              </span>
            </div>
          </div>

          {/* Sync Preferences */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-black/[0.05] dark:border-white/[0.05]">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="syncOnPageLoad"
                checked={config.syncOnPageLoad}
                onChange={(e) => setConfig({ ...config, syncOnPageLoad: e.target.checked })}
                className="size-3.5 rounded accent-primary cursor-pointer"
              />
              <label htmlFor="syncOnPageLoad" className="text-xs text-text-muted cursor-pointer select-none">
                Tự động kiểm tra khi mở trang Providers
              </label>
            </div>

            <div className="flex items-center gap-2 justify-start sm:justify-end">
              <span className="text-xs text-text-muted">Chu kỳ quét nền:</span>
              <select
                value={config.syncAutoIntervalMinutes}
                onChange={(e) => setConfig({ ...config, syncAutoIntervalMinutes: Number(e.target.value) })}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-text-main cursor-pointer"
              >
                <option value={15}>Mỗi 15 phút</option>
                <option value={30}>Mỗi 30 phút</option>
                <option value={60}>Mỗi 1 giờ</option>
              </select>
            </div>
          </div>
        </div>

        {/* Section 3: Last Sync Status */}
        {config.syncLastRunAt && (
          <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.015] p-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className={`material-symbols-outlined text-[16px] ${
                config.syncLastStatus?.success ? "text-emerald-500" : "text-red-500"
              }`}>
                {config.syncLastStatus?.success ? "check_circle" : "error"}
              </span>
              <div>
                <span className="text-text-muted">Lần đồng bộ gần nhất: </span>
                <span className="font-semibold text-text-main">
                  {new Date(config.syncLastRunAt).toLocaleString("vi-VN")}
                </span>
                {config.syncLastStatus?.addedCount !== undefined && (
                  <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-bold">
                    (+{config.syncLastStatus.addedCount} tài khoản mới)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex items-center justify-between pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          <Button
            variant="primary"
            size="sm"
            onClick={handleTriggerSyncNow}
            loading={syncing}
            className="gap-1.5 bg-sky-600 hover:bg-sky-700 text-white"
          >
            <span className={`material-symbols-outlined text-[16px] ${syncing ? "animate-spin" : ""}`}>
              sync
            </span>
            <span>Đồng bộ ngay bây giờ</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={syncing}>
              Đóng
            </Button>
            <Button variant="secondary" size="sm" onClick={handleSaveConfig} loading={loading} disabled={syncing}>
              Lưu cấu hình
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

RemoteSyncModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSyncComplete: PropTypes.func,
};
