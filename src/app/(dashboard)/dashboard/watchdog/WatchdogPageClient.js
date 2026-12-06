"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { cn } from "@/shared/utils/cn";
import { useNotificationStore } from "@/store/notificationStore";
import { invalidateCache } from "@/shared/utils/swrCache";
import ModelSelectModal from "@/shared/components/ModelSelectModal";
import WatchdogHealthStrip from "./WatchdogHealthStrip";
import WatchdogConfigPanel from "./WatchdogConfigPanel";
import WatchdogReportDetail from "./WatchdogReportDetail";

const STATUS_TABS = [
  { id: "all", label: "Tất cả" },
  { id: "open", label: "Đang mở" },
  { id: "resolved", label: "Đã xử lý" },
  { id: "muted", label: "Đã ẩn" },
];

const TRIGGER_LABELS = {
  anomaly: "Bất thường",
  manual: "Thủ công",
  periodic: "Định kỳ",
};

function formatShortTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export default function WatchdogPageClient() {
  const addNotification = useNotificationStore((s) => s.addNotification);

  const [status, setStatus] = useState(null);
  const [reports, setReports] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [asking, setAsking] = useState(false);

  const [modelPicker, setModelPicker] = useState({
    open: false,
    title: "Chọn Model giám sát",
    selected: "",
    onPicked: null,
  });

  const loadStatusAndReports = useCallback(async (liveRefresh = false) => {
    try {
      const [statusRes, reportsRes] = await Promise.all([
        fetch(`/api/watchdog/status${liveRefresh ? "?live=1" : ""}`, { cache: "no-store" }),
        fetch("/api/watchdog/reports?limit=50", { cache: "no-store" }),
      ]);
      if (statusRes.ok) {
        const sData = await statusRes.json();
        setStatus(sData);
      }
      if (reportsRes.ok) {
        const rData = await reportsRes.json();
        const list = Array.isArray(rData.reports) ? rData.reports : [];
        setReports(list);
        setSelectedId((cur) => {
          if (cur && list.some((r) => r.id === cur)) return cur;
          return list[0]?.id || null;
        });
      }
    } catch (err) {
      console.error("Failed to load watchdog dashboard:", err);
    }
  }, []);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      loadStatusAndReports(true);
    }, 0);
    const timer = setInterval(() => {
      if (!document.hidden) loadStatusAndReports(false);
    }, 30000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [loadStatusAndReports]);

  // Load full report detail (including snapshot & chatHistory) when selectedId changes
  useEffect(() => {
    if (!selectedId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        setLoadingDetail(true);
        const res = await fetch(`/api/watchdog/reports/${encodeURIComponent(selectedId)}`, {
          cache: "no-store",
        });
        const data = res.ok ? await res.json() : null;
        if (!cancelled && data?.report) {
          setSelectedDetail(data.report);
        }
      } catch {
        // ignore network hiccup on detail fetch
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filteredReports = useMemo(() => {
    if (statusFilter === "all") return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  const activeReport = useMemo(() => {
    if (selectedDetail && selectedDetail.id === selectedId) return selectedDetail;
    return reports.find((r) => r.id === selectedId) || filteredReports[0] || null;
  }, [selectedDetail, selectedId, reports, filteredReports]);

  const handleRefreshLive = async () => {
    setRefreshing(true);
    try {
      await loadStatusAndReports(true);
      invalidateCache("/api/watchdog/status");
    } finally {
      setRefreshing(false);
    }
  };

  const handleScanNow = async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/watchdog/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger: "manual" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (data.report) {
        setReports((prev) => [data.report, ...prev.filter((r) => r.id !== data.report.id)]);
        setSelectedId(data.report.id);
        setSelectedDetail(data.report);
      }
      await loadStatusAndReports(false);
      invalidateCache("/api/watchdog/status");
      addNotification({
        type: data.report?.severity === "critical" ? "error" : data.report?.severity === "warning" ? "warning" : "success",
        title: "Giám sát AI hoàn tất",
        message: data.report?.title || "Đã hoàn tất quét 4 lớp hệ thống",
      });
    } catch (error) {
      addNotification({
        type: "error",
        title: "Quét hệ thống thất bại",
        message: error.message,
      });
    } finally {
      setScanning(false);
    }
  };

  const handleSaveConfig = async (nextConfig) => {
    setSavingConfig(true);
    try {
      const res = await fetch("/api/watchdog/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: nextConfig }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStatus((prev) => (prev ? { ...prev, config: data.config } : prev));
      setShowConfig(false);
      invalidateCache("/api/watchdog/status");
      addNotification({
        type: "success",
        title: "Đã lưu cấu hình Watchdog",
        message: `Model: ${data.config.model} · Quét mỗi ${data.config.checkIntervalSec}s`,
      });
    } catch (error) {
      addNotification({ type: "error", title: "Lỗi lưu cấu hình", message: error.message });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUpdateReportStatus = async (id, nextStatus) => {
    try {
      const res = await fetch(`/api/watchdog/reports/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
      setSelectedDetail((prev) => (prev && prev.id === id ? { ...prev, status: nextStatus } : prev));
      await loadStatusAndReports(false);
      invalidateCache("/api/watchdog/status");
    } catch (error) {
      addNotification({ type: "error", title: "Không cập nhật được trạng thái", message: error.message });
    }
  };

  const handleDeleteReport = async (id) => {
    try {
      const res = await fetch(`/api/watchdog/reports/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setReports((prev) => {
        const remaining = prev.filter((r) => r.id !== id);
        if (selectedId === id) setSelectedId(remaining[0]?.id || null);
        return remaining;
      });
      if (selectedDetail?.id === id) setSelectedDetail(null);
      await loadStatusAndReports(false);
      invalidateCache("/api/watchdog/status");
    } catch (error) {
      addNotification({ type: "error", title: "Xóa báo cáo thất bại", message: error.message });
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await fetch("/api/watchdog/reports", { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadStatusAndReports(false);
      invalidateCache("/api/watchdog/status");
      addNotification({ type: "success", title: "Đã dọn lịch sử báo cáo", message: "Giữ lại các chữ ký đã ẩn" });
    } catch (error) {
      addNotification({ type: "error", title: "Lỗi dọn lịch sử", message: error.message });
    }
  };

  const handleAskQuestion = async (reportId, qText) => {
    setAsking(true);
    try {
      const res = await fetch(`/api/watchdog/reports/${encodeURIComponent(reportId)}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: qText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setSelectedDetail((prev) =>
        prev && prev.id === reportId ? { ...prev, chatHistory: data.chatHistory } : prev
      );
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, chatHistory: data.chatHistory } : r))
      );
    } catch (error) {
      addNotification({ type: "error", title: "AI Watchdog không phản hồi", message: error.message });
    } finally {
      setAsking(false);
    }
  };

  const handleOpenModelPicker = (target, currentVal, onPicked) => {
    setModelPicker({
      open: true,
      title:
        target === "primary"
          ? "Chọn Model giám sát chính (khuyên dùng AIStudio2API / gemini-3.8-flash)"
          : "Chọn Model dự phòng khi AIStudio2API offline",
      selected: currentVal || "",
      onPicked,
    });
  };

  return (
    <div className="space-y-4 pb-6" data-i18n-skip="true">
      <WatchdogHealthStrip
        status={status}
        scanning={scanning}
        refreshing={refreshing}
        showConfig={showConfig}
        onScanNow={handleScanNow}
        onRefreshLive={handleRefreshLive}
        onToggleConfig={() => setShowConfig((v) => !v)}
      />

      {showConfig && (
        <WatchdogConfigPanel
          key={JSON.stringify(status?.config || {})}
          config={status?.config || {}}
          saving={savingConfig}
          onSave={handleSaveConfig}
          onOpenModelPicker={handleOpenModelPicker}
        />
      )}

      {/* Split Workspace: Report History (left) + Structured Detail & Q&A (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Report List */}
        <div className="lg:col-span-4 glass-surface rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-semibold text-text-main">
              Lịch sử báo cáo ({filteredReports.length})
            </span>
            {reports.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="text-[11px] text-text-subtle hover:text-rose-300 transition-colors cursor-pointer"
              >
                Dọn lịch sử
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                  statusFilter === tab.id
                    ? "border-[#6c93ff]/45 bg-[#6c93ff]/18 text-[#dbe7ff]"
                    : "border-white/[0.08] bg-white/[0.03] text-text-muted hover:text-text-main"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-0.5 custom-scrollbar">
            {filteredReports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.10] p-6 text-center text-xs text-text-subtle">
                Chưa có báo cáo nào trong mục này.
              </div>
            ) : (
              filteredReports.map((item) => {
                const isSelected = activeReport?.id === item.id;
                const dotColor =
                  item.severity === "critical"
                    ? "bg-rose-400"
                    : item.severity === "warning"
                      ? "bg-amber-400"
                      : "bg-emerald-400";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "w-full rounded-xl border p-3 text-left transition-all cursor-pointer space-y-1.5",
                      isSelected
                        ? "border-[#6c93ff]/50 bg-[#6c93ff]/[0.12] shadow-[inset_0_1px_0_rgba(191,219,254,0.18)]"
                        : "border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/[0.14]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={cn("size-2 rounded-full shrink-0", dotColor)} />
                        <span className="text-[10.5px] font-medium text-text-muted">
                          {TRIGGER_LABELS[item.trigger] || item.trigger}
                        </span>
                        {item.status === "resolved" && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] text-emerald-300">
                            Đã xử lý
                          </span>
                        )}
                        {item.status === "muted" && (
                          <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] text-text-subtle">
                            Đã ẩn
                          </span>
                        )}
                      </div>
                      <span className="text-[10.5px] font-mono text-text-subtle shrink-0">
                        {formatShortTime(item.createdAt)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-text-main line-clamp-2 leading-snug">
                      {item.title}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-text-subtle">
                      <span className="truncate font-mono">{item.modelUsed || item.engine}</span>
                      <span className="shrink-0">{(item.issues || []).length} sự cố</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Structured Report Detail & Interactive Q&A */}
        <div className="lg:col-span-8">
          <WatchdogReportDetail
            report={activeReport}
            loadingDetail={loadingDetail}
            asking={asking}
            onUpdateStatus={handleUpdateReportStatus}
            onDelete={handleDeleteReport}
            onAskQuestion={handleAskQuestion}
          />
        </div>
      </div>

      {/* Reuse upgraded Smoked-Glass ModelSelectModal for picking primary/fallback models */}
      <ModelSelectModal
        isOpen={modelPicker.open}
        onClose={() => setModelPicker((p) => ({ ...p, open: false }))}
        title={modelPicker.title}
        selectedModel={modelPicker.selected}
        onSelect={(model) => {
          const picked = model?.value || model?.id || "";
          if (picked && typeof modelPicker.onPicked === "function") {
            modelPicker.onPicked(picked);
          }
          setModelPicker((p) => ({ ...p, open: false }));
        }}
      />
    </div>
  );
}
