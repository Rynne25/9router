"use client";

import { useState, useEffect, useCallback } from "react";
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
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cloudChecking, setCloudChecking] = useState(false);
  const [peers, setPeers] = useState([]);
  const [showManual, setShowManual] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const addNotification = useNotificationStore((state) => state.addNotification);

  const [config, setConfig] = useState({
    syncRole: "receiver",
    syncToken: "",
    syncEnabled: true,
    syncAutoDiscoveryEnabled: true,
    syncRemotePeerUrl: "",
    syncRemoteToken: "",
    syncAutoIntervalMinutes: 5,
    syncOnPageLoad: true,
    syncFilterProviders: [],
    syncLastRunAt: null,
    syncLastStatus: null,
    syncDiscoveredPeer: null,
  });

  const scanPeers = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/sync/peers?scan=true");
      if (res.ok) {
        const data = await res.json();
        setPeers(data.peers || []);
      }
    } catch {
      /* ignore */
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    fetch("/api/sync/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setConfig((prev) => ({
            ...prev,
            ...data,
            syncEnabled: data.syncEnabled ?? true,
          }));
        }
      })
      .catch(() => {});

    scanPeers();

    return () => {
      cancelled = true;
    };
  }, [isOpen, scanPeers]);

  const handleUpdateRole = async (newRole) => {
    setConfig((prev) => ({ ...prev, syncRole: newRole }));
    try {
      await fetch("/api/sync/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncRole: newRole }),
      });
      addNotification({
        type: "success",
        title: "Đã cập nhật vai trò",
        message:
          newRole === "sender"
            ? "Máy tính này đã chuyển thành Máy Nguồn (sẽ gửi tài khoản mới sang máy khác)."
            : "Máy tính này đã chuyển thành Máy Nhận (1 Chiều, cấm gửi bất kỳ dữ liệu nào ra ngoài).",
      });
    } catch {
      /* ignore */
    }
  };

  const handleCheckCloudNow = async () => {
    setCloudChecking(true);
    try {
      const res = await fetch("/api/sync/events?check=true");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications) && data.notifications.length > 0) {
          addNotification({
            type: "success",
            title: "Đồng bộ thành công! 🎉",
            message: `Đã nạp ${data.notifications.length} tài khoản mới từ kênh đám mây tự động!`,
          });
          onSyncComplete?.(data);
        } else {
          addNotification({
            type: "info",
            title: "Kênh đám mây đã đồng nhất",
            message: "Không có tài khoản mới nào chưa nhận.",
          });
        }
      }
    } catch (err) {
      addNotification({ type: "error", title: "Lỗi kết nối", message: err.message });
    } finally {
      setCloudChecking(false);
    }
  };

  const handleCopyToken = () => {
    if (!config.syncToken) return;
    navigator.clipboard?.writeText(config.syncToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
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
    setConfig({ ...config, syncFilterProviders: [] });
  };

  const isAllProvidersSelected =
    !config.syncFilterProviders || config.syncFilterProviders.length === 0;

  const handleAutoSyncFromPeer = async (peer) => {
    setSyncing(true);
    try {
      const res = await fetch("/api/sync/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remoteUrl: peer.url,
          remoteSyncToken: peer.autoSyncToken,
          providers: config.syncFilterProviders,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Đồng bộ thất bại");
      }

      // Update settings with this active peer
      await fetch("/api/sync/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          syncEnabled: true,
          syncRemotePeerUrl: peer.url,
          syncRemoteToken: peer.autoSyncToken,
          syncAutoIntervalMinutes: config.syncAutoIntervalMinutes || 5,
        }),
      });

      setConfig((prev) => ({
        ...prev,
        syncEnabled: true,
        syncRemotePeerUrl: peer.url,
        syncRemoteToken: peer.autoSyncToken,
        syncDiscoveredPeer: {
          hostname: peer.hostname,
          url: peer.url,
          lastSeen: new Date().toISOString(),
        },
      }));

      if (data.addedCount > 0) {
        addNotification({
          type: "success",
          title: "Đồng bộ tự động thành công! 🎉",
          message: `Đã nạp ${data.addedCount} tài khoản mới từ máy "${peer.hostname}" (${peer.ip})!`,
        });
      } else {
        addNotification({
          type: "info",
          title: "Đã đồng nhất dữ liệu",
          message: `Máy hiện tại đã có đầy đủ tài khoản từ "${peer.hostname}".`,
        });
      }

      onSyncComplete?.(data);
    } catch (err) {
      addNotification({
        type: "error",
        title: "Lỗi đồng bộ",
        message: err.message,
      });
    } finally {
      setSyncing(false);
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
          syncAutoIntervalMinutes: Number(config.syncAutoIntervalMinutes) || 5,
          syncOnPageLoad: config.syncOnPageLoad,
          syncFilterProviders: config.syncFilterProviders,
        }),
      });
      if (res.ok) {
        addNotification({
          type: "success",
          title: "Đã lưu cài đặt tự động ⚡",
          message: "9Router sẽ tự động quét ngầm và nạp tài khoản mới về.",
        });
      }
    } catch (err) {
      addNotification({ type: "error", title: "Lỗi", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tự động đồng bộ tài khoản 1 Chiều (Zero-Touch Sync)"
      maxWidth="lg"
    >
      <div className="flex flex-col gap-4 py-1">
        {/* Banner Explaining 100% Autonomous Mechanism */}
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3.5 flex items-start gap-3">
          <span className="material-symbols-outlined text-emerald-500 text-[22px] shrink-0 mt-0.5">
            all_inclusive
          </span>
          <div className="flex flex-col gap-1 text-[12px] text-text-main leading-relaxed">
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              Tự động hóa 100% — Bên máy từ xa không cần làm gì:
            </span>
            <span>
              Mọi máy chạy repository <strong>Rynne3825/9router</strong> đều được kết nối tự động xuyên Internet. Khi bạn mua hay thêm tài khoản mới ở bất kỳ máy nào, tài khoản sẽ <strong>tự động truyền về máy này</strong> mà không cần cài đặt hay nhập mật khẩu gì cả.
            </span>
          </div>
        </div>

        {/* Role Selector Card */}
        <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-black/[0.015] dark:bg-white/[0.015]">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-primary">badge</span>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-text-main">Vai trò của máy tính này:</span>
              <span className="text-[11px] text-text-muted">
                {config.syncRole === "sender"
                  ? "Máy Nguồn: Tự động gửi tài khoản mới sang các máy khác"
                  : "Máy Nhận (1 Chiều): Chỉ nhận về, TUYỆT ĐỐI KHÔNG gửi bất kỳ dữ liệu nào ra ngoài"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleUpdateRole("receiver")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                config.syncRole !== "sender"
                  ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold shadow-sm"
                  : "border-black/[0.08] dark:border-white/[0.08] text-text-muted hover:border-text-muted"
              }`}
            >
              📥 Máy Nhận (1 Chiều)
            </button>
            <button
              type="button"
              onClick={() => handleUpdateRole("sender")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                config.syncRole === "sender"
                  ? "border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold shadow-sm"
                  : "border-black/[0.08] dark:border-white/[0.08] text-text-muted hover:border-text-muted"
              }`}
            >
              📤 Máy Nguồn (Gửi đi)
            </button>
          </div>
        </div>

        {/* Section: Universal Cloud Sync Channel Status */}
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.04] p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-full bg-sky-500/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-sky-500 text-[20px]">cloud_sync</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-text-main">
                  Kênh đồng bộ đám mây tự động xuyên Internet (E2EE)
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Đang trực tuyến 100%
                </span>
              </div>
              <span className="text-[11px] text-text-muted mt-0.5">
                Kể cả khi bạn tắt máy từ xa đi, tài khoản vẫn được lưu tạm bảo mật và tự nạp về ngay khi mở máy này.
              </span>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            loading={cloudChecking}
            onClick={handleCheckCloudNow}
            className="shrink-0 text-xs gap-1"
          >
            <span className={`material-symbols-outlined text-[15px] ${cloudChecking ? "animate-spin" : ""}`}>
              sync
            </span>
            <span>Kiểm tra đám mây</span>
          </Button>
        </div>

        {/* Section 1: Live Peer Discovery (Radar) */}
        <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] pb-2.5">
            <div className="flex items-center gap-2">
              <span className={`material-symbols-outlined text-[18px] text-sky-500 ${scanning ? "animate-spin" : ""}`}>
                cell_tower
              </span>
              <span className="text-xs font-bold text-text-main">
                Máy 9Router phát hiện trong mạng (Auto-Discovery)
              </span>
            </div>

            <button
              type="button"
              onClick={scanPeers}
              disabled={scanning}
              className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
            >
              <span className={`material-symbols-outlined text-[14px] ${scanning ? "animate-spin" : ""}`}>
                refresh
              </span>
              <span>{scanning ? "Đang dò tìm..." : "Quét lại mạng"}</span>
            </button>
          </div>

          {/* Peer List */}
          {peers.length > 0 ? (
            <div className="flex flex-col gap-2">
              {peers.map((peer) => (
                <div
                  key={peer.ip}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="size-8 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-emerald-500 text-[18px]">
                        desktop_windows
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-text-main">
                          {peer.hostname || "Máy từ xa"}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5 text-text-muted">
                          {peer.ip}:{peer.port}
                        </span>
                      </div>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Đang hoạt động ({peer.accountsCount} tài khoản sẵn sàng đồng bộ)
                      </span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    loading={syncing}
                    onClick={() => handleAutoSyncFromPeer(peer)}
                    className="shrink-0 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      cloud_download
                    </span>
                    <span>Tự động đồng bộ ngay</span>
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-black/10 dark:border-white/10 p-4 flex flex-col items-center justify-center gap-1.5 text-center">
              <span className={`material-symbols-outlined text-[24px] text-text-muted ${scanning ? "animate-spin" : ""}`}>
                {scanning ? "radar" : "wifi_find"}
              </span>
              <span className="text-xs font-semibold text-text-main">
                {scanning
                  ? "Đang tự động quét mạng LAN & Tailscale để tìm 9Router..."
                  : "Chưa thấy máy 9Router nào khác cùng mạng WiFi đang bật."}
              </span>
              <span className="text-[11px] text-text-muted max-w-md">
                Chỉ cần máy từ xa bật 9Router lên, máy này sẽ tự động nhìn thấy và hút tài khoản về mà bạn không cần phải làm gì.
              </span>
            </div>
          )}

          {/* Provider Filter Chips */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-text-main">
                Loại tài khoản muốn tự động nhận:
              </span>
              <button
                type="button"
                onClick={handleSelectAllProviders}
                className={`text-[11px] font-medium transition-colors cursor-pointer ${
                  isAllProvidersSelected
                    ? "text-primary font-bold"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                {isAllProvidersSelected ? "✓ Đang nhận tất cả" : "Nhận tất cả"}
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
                    {isSelected && !isAllProvidersSelected ? "✓ " : ""}
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sync Frequency Preferences — Fixed No Text-Wrap Bug */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                id="syncOnPageLoad"
                checked={config.syncOnPageLoad}
                onChange={(e) =>
                  setConfig({ ...config, syncOnPageLoad: e.target.checked })
                }
                className="size-4 rounded accent-primary cursor-pointer"
              />
              <span className="text-xs text-text-muted whitespace-nowrap">
                Tự động kiểm tra khi mở trang Nhà cung cấp
              </span>
            </label>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-text-muted whitespace-nowrap">
                Chu kỳ quét ngầm:
              </span>
              <select
                value={config.syncAutoIntervalMinutes}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    syncAutoIntervalMinutes: Number(e.target.value),
                  })
                }
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-text-main cursor-pointer"
              >
                <option value={3}>Mỗi 3 phút (Nhanh nhất)</option>
                <option value={5}>Mỗi 5 phút (Khuyên dùng)</option>
                <option value={15}>Mỗi 15 phút</option>
                <option value={30}>Mỗi 30 phút</option>
              </select>
            </div>
          </div>
        </div>

        {/* Section 2: Collapsible Manual / WAN Settings */}
        <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowManual(!showManual)}
            className="w-full p-3 flex items-center justify-between bg-black/[0.015] dark:bg-white/[0.015] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <span className="text-xs font-semibold text-text-muted flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">tune</span>
              Cấu hình thủ công nâng cao (Khi 2 máy khác mạng WiFi / qua Internet)
            </span>
            <span className="material-symbols-outlined text-[16px] text-text-muted">
              {showManual ? "expand_less" : "expand_more"}
            </span>
          </button>

          {showManual && (
            <div className="p-3.5 flex flex-col gap-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-text-main">
                    Địa chỉ máy từ xa (Remote URL)
                  </label>
                  <Input
                    placeholder="http://192.168.1.50:20128 hoặc Cloudflare Tunnel"
                    value={config.syncRemotePeerUrl}
                    onChange={(e) =>
                      setConfig({ ...config, syncRemotePeerUrl: e.target.value })
                    }
                    className="text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-text-main">
                    Sync Token máy từ xa (Nếu máy kia không bật LAN discovery)
                  </label>
                  <Input
                    type="password"
                    placeholder="Mã Token máy từ xa"
                    value={config.syncRemoteToken}
                    onChange={(e) =>
                      setConfig({ ...config, syncRemoteToken: e.target.value })
                    }
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              {/* Show Local Token */}
              <div className="flex items-center justify-between pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-text-muted">
                    Sync Token của máy này:
                  </span>
                  <span className="font-mono text-[11px] text-text-main">
                    {showToken
                      ? config.syncToken
                      : (config.syncToken || "").slice(0, 12) + "..."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="text-text-muted hover:text-text-main cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {showToken ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyToken}
                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  {copiedToken ? "✓ Đã copy mã" : "Copy mã máy này"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          <div className="text-[11px] text-text-muted">
            {config.syncLastRunAt ? (
              <span>
                Lần đồng bộ gần nhất:{" "}
                <strong className="text-text-main">
                  {new Date(config.syncLastRunAt).toLocaleTimeString("vi-VN")}
                </strong>
                {config.syncLastStatus?.addedCount !== undefined && (
                  <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    (+{config.syncLastStatus.addedCount} tk)
                  </span>
                )}
              </span>
            ) : (
              <span>Tự động quét nền đang hoạt động</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Đóng
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveConfig}
              loading={loading}
              className="gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <span className="material-symbols-outlined text-[16px]">check</span>
              <span>Lưu cấu hình</span>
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
