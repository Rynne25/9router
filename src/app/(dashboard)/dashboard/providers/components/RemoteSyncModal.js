"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

const POPULAR_PROVIDERS = [
  { id: "gemini", label: "Gemini", keys: ["gemini", "gemini-cli"] },
  { id: "codex", label: "Codex", keys: ["codex"] },
  { id: "antigravity", label: "Antigravity", keys: ["antigravity"] },
  { id: "claude", label: "Claude", keys: ["claude"] },
  { id: "openai", label: "OpenAI", keys: ["openai"] },
];

export default function RemoteSyncModal({ isOpen, onClose, onSyncComplete }) {
  const [activeTab, setActiveTab] = useState("receive"); // "receive" | "share"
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
    syncAutoIntervalMinutes: 5,
    syncOnPageLoad: true,
    syncFilterProviders: [],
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

  const handleToggleProvider = (keys) => {
    const current = new Set(config.syncFilterProviders || []);
    const allSelected = keys.every((k) => current.has(k));
    if (allSelected) {
      keys.forEach((k) => current.delete(k));
    } else {
      keys.forEach((k) => current.add(k));
    }
    setConfig({ ...config, syncFilterProviders: Array.from(current) });
  };

  const handleSelectAllProviders = () => {
    setConfig({ ...config, syncFilterProviders: [] }); // empty = all
  };

  const isAllProvidersSelected = !config.syncFilterProviders || config.syncFilterProviders.length === 0;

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
          syncAutoIntervalMinutes: Number(config.syncAutoIntervalMinutes) || 5,
          syncOnPageLoad: config.syncOnPageLoad,
          syncFilterProviders: config.syncFilterProviders,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        addNotification({
          type: "success",
          title: "Đã lưu cài đặt tự động! ⚡",
          message: config.syncEnabled
            ? `Hệ thống đang tự động quét ngầm mỗi ${config.syncAutoIntervalMinutes || 5} phút để kéo tài khoản mới về.`
            : "Đã lưu cấu hình thành công.",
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
          title: "Đồng bộ thành công! 🎉",
          message: `Đã tự động nạp ${data.addedCount} tài khoản mới vào máy hiện tại!`,
        });
      } else {
        addNotification({
          type: "info",
          title: "Đã đồng nhất",
          message: "Tất cả tài khoản từ máy từ xa đã có đầy đủ trên máy hiện tại.",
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
      title="Đồng bộ tài khoản từ xa (Nhận 1 Chiều)"
      maxWidth="lg"
    >
      <div className="flex flex-col gap-4 py-1">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-black/[0.08] dark:border-white/[0.08] pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("receive")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "receive"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-text-muted hover:text-text-main hover:bg-black/[0.04] dark:hover:bg-white/[0.04]"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">cloud_download</span>
            <span>Máy hiện tại nhận tài khoản (1 Chiều)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("share")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "share"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-text-muted hover:text-text-main hover:bg-black/[0.04] dark:hover:bg-white/[0.04]"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">key</span>
            <span>Mã chia sẻ của máy này</span>
          </button>
        </div>

        {activeTab === "receive" && (
          <div className="flex flex-col gap-3">
            {/* Explanatory Banner */}
            <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.06] p-3 flex items-start gap-2.5">
              <span className="material-symbols-outlined text-sky-500 text-[20px] shrink-0 mt-0.5">
                auto_mode
              </span>
              <div className="text-[12px] text-text-main leading-relaxed">
                <span className="font-bold text-sky-600 dark:text-sky-400">
                  Cơ chế 1 chiều hoàn toàn tự động:
                </span>{" "}
                Máy này chỉ đóng vai trò <strong>nhận về</strong> (kéo tài khoản mới như Gemini, Codex... từ máy từ xa). Quá trình diễn ra tự động ngầm theo chu kỳ, <strong>bạn không cần phải bấm nút đồng bộ thủ công mỗi khi có tài khoản mới</strong>.
              </div>
            </div>

            {/* Config Card */}
            <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] p-3.5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] pb-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-primary">cell_tower</span>
                  <span className="text-xs font-bold text-text-main">
                    Cấu hình máy từ xa (Nơi bạn nhập tài khoản)
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer bg-primary/[0.08] dark:bg-primary/[0.15] px-2.5 py-1 rounded-full border border-primary/20">
                  <span className="text-xs font-bold text-primary">Tự động kéo ngầm:</span>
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
                    Hỗ trợ IP mạng LAN, hoặc link Cloudflare Tunnel / Tailscale nếu ở xa.
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-text-main">
                    Sync Token của máy từ xa
                  </label>
                  <Input
                    type="password"
                    placeholder="Dán mã Sync Token của máy từ xa vào đây"
                    value={config.syncRemoteToken}
                    onChange={(e) => setConfig({ ...config, syncRemoteToken: e.target.value })}
                    className="font-mono text-xs"
                  />
                  <span className="text-[10px] text-text-muted">
                    Lấy tại tab &ldquo;Mã chia sẻ của máy này&rdquo; trên máy từ xa.
                  </span>
                </div>
              </div>

              {/* Provider Selection */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-black/[0.05] dark:border-white/[0.05]">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-text-main">
                    Chọn loại tài khoản cần tự động nhận:
                  </label>
                  <button
                    type="button"
                    onClick={handleSelectAllProviders}
                    className={`text-[11px] font-medium transition-colors cursor-pointer ${
                      isAllProvidersSelected ? "text-primary font-bold" : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    {isAllProvidersSelected ? "✓ Đang nhận tất cả" : "Nhận tất cả nhà cung cấp"}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllProviders}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer ${
                      isAllProvidersSelected
                        ? "border-primary bg-primary/10 text-primary font-bold"
                        : "border-black/[0.08] dark:border-white/[0.08] text-text-muted hover:border-text-muted"
                    }`}
                  >
                    Tất cả (Mặc định)
                  </button>

                  {POPULAR_PROVIDERS.map((p) => {
                    const isSelected = p.keys.some((k) =>
                      (config.syncFilterProviders || []).includes(k)
                    );
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleToggleProvider(p.keys)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer ${
                          isSelected && !isAllProvidersSelected
                            ? "border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold"
                            : "border-black/[0.08] dark:border-white/[0.08] text-text-muted hover:border-text-muted"
                        }`}
                      >
                        {isSelected && !isAllProvidersSelected ? "✓ " : ""}{p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Preferences */}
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
                    Tự động kéo khi mở trang Nhà cung cấp
                  </label>
                </div>

                <div className="flex items-center gap-2 justify-start sm:justify-end">
                  <span className="text-xs text-text-muted">Chu kỳ tự động quét ngầm:</span>
                  <select
                    value={config.syncAutoIntervalMinutes}
                    onChange={(e) => setConfig({ ...config, syncAutoIntervalMinutes: Number(e.target.value) })}
                    className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-text-main cursor-pointer"
                  >
                    <option value={3}>Mỗi 3 phút (Nhanh nhất)</option>
                    <option value={5}>Mỗi 5 phút (Khuyên dùng)</option>
                    <option value={15}>Mỗi 15 phút</option>
                    <option value={30}>Mỗi 30 phút</option>
                    <option value={60}>Mỗi 1 giờ</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Last Status */}
            {config.syncLastRunAt && (
              <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.015] p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`material-symbols-outlined text-[16px] ${
                    config.syncLastStatus?.success ? "text-emerald-500" : "text-red-500"
                  }`}>
                    {config.syncLastStatus?.success ? "check_circle" : "error"}
                  </span>
                  <div>
                    <span className="text-text-muted">Lần tự động kéo gần nhất: </span>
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
          </div>
        )}

        {activeTab === "share" && (
          <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-primary">key</span>
                Sync Token của máy tính này
              </span>
              <button
                type="button"
                onClick={handleRegenerateToken}
                className="text-[11px] font-semibold text-text-muted hover:text-text-main transition-colors cursor-pointer"
              >
                Tạo lại mã mới
              </button>
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Chỉ dùng mục này khi máy tính này là <strong>Máy Nguồn</strong> (nơi bạn mua hoặc thêm tài khoản) và muốn một máy khác kết nối tới để kéo tài khoản đi.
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
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          {activeTab === "receive" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTriggerSyncNow}
              loading={syncing}
              className="gap-1.5 text-xs"
            >
              <span className={`material-symbols-outlined text-[15px] ${syncing ? "animate-spin" : ""}`}>
                sync
              </span>
              <span>Kiểm tra & kéo ngay (Tùy chọn)</span>
            </Button>
          ) : <div />}

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={syncing}>
              Đóng
            </Button>
            {activeTab === "receive" && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveConfig}
                loading={loading}
                disabled={syncing}
                className="gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">save</span>
                <span>Lưu & Kích hoạt tự động</span>
              </Button>
            )}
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
