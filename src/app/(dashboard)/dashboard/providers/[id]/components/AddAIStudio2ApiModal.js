"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input, Badge } from "@/shared/components";

const TABS = [
  { id: "browser", label: "Trình duyệt", icon: "open_in_browser", desc: "Sign in with browser" },
  { id: "chrome", label: "Chrome", icon: "download", desc: "Import from Chrome" },
  { id: "cookies", label: "Cookie", icon: "cookie", desc: "Paste cookies" },
  { id: "antidetect", label: "Antidetect", icon: "fingerprint", desc: "Import from CDP" },
  { id: "remote", label: "Từ xa", icon: "devices", desc: "Add remotely" },
  { id: "server", label: "Server", icon: "dns", desc: "Host & Proxy Key" },
];

export default function AddAIStudio2ApiModal({ isOpen, onClose, onSuccess }) {
  const [activeTab, setActiveTab] = useState("browser");
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  // Common environment state
  const [proxy, setProxy] = useState("");
  const [locale, setLocale] = useState("vi-VN");
  const [timezone, setTimezone] = useState("Asia/Ho_Chi_Minh");

  // Tab 1: Browser login
  const [browserTask, setBrowserTask] = useState(null);

  // Tab 2: Chrome import
  const [chromeProfiles, setChromeProfiles] = useState([]);
  const [localChromeProfiles, setLocalChromeProfiles] = useState([]);
  const [chromeDiagnostics, setChromeDiagnostics] = useState(null);
  const [selectedChromeIds, setSelectedChromeIds] = useState(new Set());
  const [chromeLoading, setChromeLoading] = useState(false);
  const [checkingTiers, setCheckingTiers] = useState(false);
  const [copiedCdpLaunch, setCopiedCdpLaunch] = useState(false);

  // Tab 3: Cookie import
  const [cookieText, setCookieText] = useState("");
  const [discoveredAccounts, setDiscoveredAccounts] = useState([]);
  const [discoveringCookies, setDiscoveringCookies] = useState(false);

  // Tab 4: Antidetect / CDP
  const [cdpAddress, setCdpAddress] = useState("http://127.0.0.1:9222");
  const [openBrowsers, setOpenBrowsers] = useState([]);
  const [scanningBrowsers, setScanningBrowsers] = useState(false);

  // Tab 5: Remote pairing
  const [pairingData, setPairingData] = useState(null);
  const [loadingPairing, setLoadingPairing] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Tab 6: Server config
  const [serverBaseUrl, setServerBaseUrl] = useState("http://127.0.0.1:2048");
  const [serverApiKey, setServerApiKey] = useState("");
  const [serverTestStatus, setServerTestStatus] = useState(null);

  const pollIntervalRef = useRef(null);

  const handleClose = useCallback(() => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    setStatusMessage(null);
    setBrowserTask(null);
    onClose?.();
  }, [onClose]);

  // Tab 2: Chrome Profiles Fetcher (with 3-tier local diagnostics & multi-browser fallback)
  const fetchChromeProfiles = useCallback(async () => {
    setChromeLoading(true);
    try {
      const res = await fetch("/api/aistudio2api/chrome");
      const data = await res.json().catch(() => ({}));
      const upstreamProfiles = Array.isArray(data.profiles) ? data.profiles : [];
      const localList = Array.isArray(data.localProfiles) ? data.localProfiles : [];
      setChromeProfiles(upstreamProfiles);
      setLocalChromeProfiles(localList);
      setChromeDiagnostics(data.diagnostics || null);

      const initialSelected = new Set(
        upstreamProfiles
          .filter((p) => !p.imported && !p.restricted)
          .map((p) => p.id)
      );
      setSelectedChromeIds(initialSelected);

      if (!res.ok || data.diagnostics?.upstreamError) {
        setStatusMessage({
          type: "error",
          text: data.diagnostics?.upstreamError || data.error || `Không thể quét tài khoản Chrome (HTTP ${res.status}).`,
        });
      }
    } catch (err) {
      setChromeDiagnostics({
        serviceReachable: false,
        upstreamError: err?.message || "Lỗi kết nối tới API quét Chrome",
      });
      setStatusMessage({
        type: "error",
        text: `Lỗi quét tài khoản Chrome: ${err.message}`,
      });
    } finally {
      setChromeLoading(false);
    }
  }, []);

  // Tab 4: Antidetect / CDP Scanner
  const scanOpenBrowsers = useCallback(async () => {
    setScanningBrowsers(true);
    try {
      const res = await fetch(`/api/aistudio2api/browsers?proxy=${encodeURIComponent(proxy)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.browsers)) {
        setOpenBrowsers(data.browsers);
      }
    } catch (err) {
      console.error("Scan browsers failed:", err);
    } finally {
      setScanningBrowsers(false);
    }
  }, [proxy]);

  // Tab 5: Remote Pairing Fetcher
  const fetchPairingToken = useCallback(async () => {
    setLoadingPairing(true);
    try {
      const res = await fetch("/api/aistudio2api/pairing");
      const data = await res.json();
      if (res.ok && data.token) {
        setPairingData(data);
      }
    } catch (err) {
      console.error("Pairing fetch failed:", err);
    } finally {
      setLoadingPairing(false);
    }
  }, []);

  // Clear polling on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  // Fetch initial data when opening modal or changing tabs
  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => {
      if (activeTab === "chrome") {
        fetchChromeProfiles();
      } else if (activeTab === "remote") {
        fetchPairingToken();
      } else if (activeTab === "antidetect") {
        scanOpenBrowsers();
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [isOpen, activeTab, fetchChromeProfiles, fetchPairingToken, scanOpenBrowsers]);

  const pollTaskStatus = useCallback((taskId) => {
    if (!taskId) return;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);

    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/aistudio2api/tasks");
        if (!res.ok) return;
        const data = await res.json();
        const task = (data.tasks || []).find((t) => t.id === taskId);
        if (task) {
          setBrowserTask(task);
          if (task.state === "done") {
            clearInterval(pollIntervalRef.current);
            setLoading(false);
            setStatusMessage({ type: "success", text: "Thao tác thành công! Tài khoản đã được thêm vào AIStudio2API." });
            onSuccess?.();
            setTimeout(() => {
              handleClose();
            }, 1500);
          } else if (task.state === "failed") {
            clearInterval(pollIntervalRef.current);
            setLoading(false);
            const errItem = task.items?.find((i) => i.error);
            setStatusMessage({ type: "error", text: errItem?.error || "Đăng nhập thất bại hoặc bị hủy." });
          }
        }
      } catch {
        /* ignore polling error */
      }
    }, 1500);
  }, [onSuccess, handleClose]);

  // Tab 1: Browser Login
  const handleStartBrowserLogin = async () => {
    setLoading(true);
    setStatusMessage({ type: "info", text: "Đang khởi chạy trình duyệt Camoufox của AIStudio2API..." });
    try {
      const res = await fetch("/api/aistudio2api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proxy, locale, timezone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể bắt đầu đăng nhập trình duyệt");
      setBrowserTask(data.task || { state: "running" });
      setStatusMessage({
        type: "info",
        text: "Trình duyệt đăng nhập đã mở. Vui lòng hoàn tất đăng nhập tài khoản Google của bạn trong cửa sổ trình duyệt.",
      });
      if (data.task?.id) {
        pollTaskStatus(data.task.id);
      }
    } catch (err) {
      setStatusMessage({ type: "error", text: err.message });
      setLoading(false);
    }
  };

  // Tab 2: Chrome Tier Check
  const handleCheckChromeTiers = async () => {
    const selectedIds = Array.from(selectedChromeIds);
    if (!selectedIds.length) return;
    setCheckingTiers(true);
    setStatusMessage({ type: "info", text: "Đang kiểm tra gói cước cho các tài khoản Chrome đã chọn..." });
    try {
      const res = await fetch("/api/aistudio2api/chrome/tiers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account_ids: selectedIds, proxy }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tiers)) {
        const tierMap = new Map(data.tiers.map((t) => [t.id, t]));
        setChromeProfiles((prev) =>
          prev.map((p) => {
            const check = tierMap.get(p.id);
            if (!check) return p;
            return {
              ...p,
              benefit_tier: check.benefit_tier || p.benefit_tier,
              restricted: check.restricted || p.restricted,
            };
          })
        );
        setStatusMessage({ type: "success", text: "Đã cập nhật thông tin gói cước." });
      }
    } catch (err) {
      setStatusMessage({ type: "error", text: `Kiểm tra gói thất bại: ${err.message}` });
    } finally {
      setCheckingTiers(false);
    }
  };

  // Tab 2: Import Chrome
  const handleImportChrome = async () => {
    const selected = chromeProfiles.filter((p) => selectedChromeIds.has(p.id));
    if (!selected.length) return;

    setLoading(true);
    setStatusMessage({ type: "info", text: `Đang gửi lệnh nhập ${selected.length} tài khoản từ Chrome...` });
    try {
      const res = await fetch("/api/aistudio2api/chrome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accounts: selected.map((p) => ({ id: p.id, email: p.email })),
          proxy,
          locale,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể nhập tài khoản Chrome");
      if (data.task?.id) {
        setBrowserTask(data.task);
        pollTaskStatus(data.task.id);
      } else {
        setStatusMessage({ type: "success", text: `Đã nhập thành công ${selected.length} tài khoản từ Chrome!` });
        onSuccess?.();
        setTimeout(handleClose, 1200);
      }
    } catch (err) {
      setStatusMessage({ type: "error", text: err.message });
      setLoading(false);
    }
  };

  // Tab 3: Cookies Discover
  const handleDiscoverCookies = async () => {
    if (!cookieText.trim()) return;
    setDiscoveringCookies(true);
    try {
      const res = await fetch("/api/aistudio2api/cookies/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookies: cookieText, proxy }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.accounts)) {
        setDiscoveredAccounts(data.accounts);
      }
    } catch (err) {
      console.error("Failed to discover cookie accounts:", err);
    } finally {
      setDiscoveringCookies(false);
    }
  };

  // Tab 3: Cookies Import
  const handleImportCookies = async () => {
    if (!cookieText.trim()) return;
    setLoading(true);
    setStatusMessage({ type: "info", text: "Đang phân tích và nhập Cookie..." });
    try {
      const items = discoveredAccounts.length > 0
        ? discoveredAccounts.map((acc) => ({ email: acc.email, cookies: cookieText, auth_user: acc.auth_user || 0 }))
        : [{ email: "", cookies: cookieText, auth_user: 0 }];

      const res = await fetch("/api/aistudio2api/cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, proxy, locale, timezone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể nhập Cookie");
      if (data.task?.id) {
        setBrowserTask(data.task);
        pollTaskStatus(data.task.id);
      } else {
        setStatusMessage({ type: "success", text: "Nhập tài khoản bằng Cookie thành công!" });
        onSuccess?.();
        setTimeout(handleClose, 1200);
      }
    } catch (err) {
      setStatusMessage({ type: "error", text: err.message });
      setLoading(false);
    }
  };

  // Tab 4: CDP Import
  const handleImportCdp = async (address) => {
    const targetAddress = address || cdpAddress;
    if (!targetAddress.trim()) return;
    setLoading(true);
    setStatusMessage({ type: "info", text: `Đang kết nối tới CDP ${targetAddress}...` });
    try {
      const res = await fetch("/api/aistudio2api/cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ email: "", cookies: "", cdp: targetAddress, auth_user: 0 }],
          proxy,
          locale,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể nhập từ CDP");
      if (data.task?.id) {
        setBrowserTask(data.task);
        pollTaskStatus(data.task.id);
      } else {
        setStatusMessage({ type: "success", text: "Nhập tài khoản từ trình duyệt Antidetect thành công!" });
        onSuccess?.();
        setTimeout(handleClose, 1200);
      }
    } catch (err) {
      setStatusMessage({ type: "error", text: err.message });
      setLoading(false);
    }
  };

  // Tab 5: Remote Pairing Renew
  const handleRenewPairing = async () => {
    setLoadingPairing(true);
    try {
      const res = await fetch("/api/aistudio2api/pairing", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.token) {
        setPairingData(data);
      }
    } finally {
      setLoadingPairing(false);
    }
  };

  // Tab 6: Server Test
  const handleTestServer = async () => {
    setServerTestStatus("testing");
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "aistudio2api",
          apiKey: serverApiKey,
          providerSpecificData: { baseUrl: serverBaseUrl },
        }),
      });
      const data = await res.json();
      setServerTestStatus(data.valid ? "success" : "failed");
    } catch {
      setServerTestStatus("failed");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Thêm tài khoản Google vào AIStudio2API"
      size="3xl"
    >
      <div className="flex flex-col gap-4">
        {/* Navigation Tabs — Apple Liquid Glass Segmented Bar */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1.5 rounded-2xl v25-well">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setStatusMessage(null);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer ${
                  active
                    ? "bg-primary/15 text-primary border border-primary/35 shadow-sm font-semibold"
                    : "text-text-muted hover:text-text-main hover:bg-surface-2"
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status notice */}
        {statusMessage && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              statusMessage.type === "error"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-500 dark:text-rose-300"
                : statusMessage.type === "success"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
                  : "bg-sky-500/10 border-sky-500/30 text-sky-600 dark:text-sky-300"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {statusMessage.type === "error" ? "error" : statusMessage.type === "success" ? "check_circle" : "info"}
            </span>
            <span className="flex-1">{statusMessage.text}</span>
          </div>
        )}

        {/* Task progress indicator */}
        {browserTask && browserTask.state === "running" && (
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sky-200 flex items-center gap-2">
                <span className="size-2 rounded-full bg-sky-400 animate-ping" />
                Tiến trình xử lý ({browserTask.kind}):
              </span>
              <Badge variant="default" className="text-[10px]">
                {browserTask.state}
              </Badge>
            </div>
            {browserTask.items?.map((item, idx) => (
              <div key={idx} className="text-slate-200 text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[14px] text-sky-400 animate-spin">
                  progress_activity
                </span>
                <span>
                  {item.label ? <strong>{item.label}: </strong> : null}
                  {item.step === "login" && "Vui lòng đăng nhập trong cửa sổ trình duyệt vừa mở..."}
                  {item.step === "reading" && "Đang đọc trạng thái đăng nhập từ trình duyệt..."}
                  {item.step === "checking" && "Đang kiểm tra quyền truy cập Google AI Studio..."}
                  {item.step === "saving" && "Đang lưu tài khoản và đồng bộ token..."}
                  {item.step === "verifying" && "Đang kiểm tra trạng thái xác minh..."}
                  {item.step === "verify" && "Đang chờ hoàn tất trên trang xác minh của Google..."}
                  {!item.step && "Đang xử lý..."}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Tab Content 1: Browser Login */}
        {activeTab === "browser" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="text-xs text-text-muted">
              AIStudio2API sẽ khởi chạy phiên trình duyệt Camoufox độc lập với vân tay chuẩn để bạn đăng nhập Google. Sau khi đăng nhập, hệ thống sẽ tự động trích xuất cookie, token WAA và lưu vào kho tài khoản.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                label="Proxy (Tùy chọn)"
                value={proxy}
                onChange={(e) => setProxy(e.target.value)}
                placeholder="socks5://127.0.0.1:1080"
              />
              <Input
                label="Ngôn ngữ (Locale)"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                placeholder="vi-VN"
              />
              <Input
                label="Múi giờ (Timezone)"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Ho_Chi_Minh"
              />
            </div>

            <Button
              onClick={handleStartBrowserLogin}
              disabled={loading}
              icon="open_in_browser"
              className="mt-2 w-full sm:w-auto self-start"
            >
              {loading ? "Đang xử lý..." : "Mở trình duyệt đăng nhập Google"}
            </Button>
          </div>
        )}

        {/* Tab Content 2: Import from Chrome */}
        {activeTab === "chrome" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>Chọn tài khoản Chrome trên máy tính này để nhập. Các tài khoản bị Google hạn chế sẽ không thể nhập:</span>
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="secondary"
                  icon="speed"
                  onClick={handleCheckChromeTiers}
                  disabled={checkingTiers || selectedChromeIds.size === 0}
                  title="Kiểm tra gói cước cho các tài khoản đã chọn"
                >
                  {checkingTiers ? "Đang kiểm..." : "Kiểm tra gói cước"}
                </Button>
                <Button size="xs" variant="ghost" icon="refresh" onClick={fetchChromeProfiles} disabled={chromeLoading}>
                  Quét lại
                </Button>
              </div>
            </div>

            {chromeLoading ? (
              <div className="py-8 text-center text-xs text-text-muted">Đang quét tài khoản Google trong Chrome & các trình duyệt cục bộ...</div>
            ) : chromeProfiles.length === 0 ? (
              <div className="rounded-2xl v25-well p-4 flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-[20px] text-amber-500 dark:text-amber-300 shrink-0 mt-0.5">
                    info
                  </span>
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="text-xs font-semibold text-text-main">
                      {chromeDiagnostics?.upstreamError
                        ? "Không thể đọc cookie trực tiếp từ AIStudio2API"
                        : localChromeProfiles.length > 0
                          ? `AIStudio2API chưa đọc được cookie trực tiếp, nhưng 9Router phát hiện ${localChromeProfiles.length} tài khoản Google trên máy này`
                          : "Không tìm thấy profile Google Chrome khả dụng trên máy này"}
                    </span>
                    <span className="text-[11px] text-text-muted leading-relaxed">
                      {chromeDiagnostics?.upstreamError
                        ? chromeDiagnostics.upstreamError
                        : chromeDiagnostics?.chromeRunning
                          ? "Chrome đang chạy hoặc đang bật mã hóa cookie v20 (App-Bound Encryption) khiến AIStudio2API không thể giải mã trực tiếp. Hãy đóng hẳn Chrome rồi bấm Quét lại, hoặc dùng nút đăng nhập nhanh bên dưới."
                          : "Nếu bạn đăng nhập Gmail trên Edge, Brave, Cốc Cốc hoặc Chrome bản mới (mã hóa v20), hãy dùng Trình duyệt Camoufox hoặc Kết nối CDP bên dưới để nhập ngay trong 1 click."}
                    </span>
                  </div>
                </div>

                {localChromeProfiles.length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {localChromeProfiles.map((lp) => (
                      <div
                        key={lp.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-text-main truncate">{lp.email}</div>
                          <div className="text-[10px] text-text-muted truncate">
                            {lp.browserName} • Profile: {lp.displayName || lp.profile}
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {lp.browserName}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border-subtle">
                  <Button
                    size="xs"
                    icon="open_in_browser"
                    onClick={() => {
                      setActiveTab("browser");
                      setStatusMessage(null);
                    }}
                  >
                    Mở Trình duyệt đăng nhập (Khuyên dùng)
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    icon="fingerprint"
                    onClick={() => {
                      setActiveTab("antidetect");
                      setStatusMessage(null);
                    }}
                  >
                    Kết nối qua Chrome CDP (:9222)
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={copiedCdpLaunch ? "check" : "content_copy"}
                    onClick={() => {
                      const cmd = 'chrome.exe --remote-debugging-port=9222';
                      navigator.clipboard?.writeText(cmd).catch(() => {});
                      setCopiedCdpLaunch(true);
                      setTimeout(() => setCopiedCdpLaunch(false), 1800);
                    }}
                  >
                    {copiedCdpLaunch ? "Đã copy lệnh CDP" : "Copy lệnh mở Chrome CDP"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {chromeProfiles.map((p) => {
                  const isChecked = selectedChromeIds.has(p.id);
                  const isRestricted = Boolean(p.restricted);
                  return (
                    <label
                      key={p.id}
                      className={`flex flex-col p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isRestricted
                          ? "bg-rose-500/[0.06] border-rose-500/25 opacity-65 cursor-not-allowed"
                          : isChecked
                            ? "bg-primary/12 border-primary/35 text-text-main"
                            : "bg-surface border-border-subtle hover:border-border"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isRestricted}
                            onChange={(e) => {
                              const next = new Set(selectedChromeIds);
                              if (e.target.checked) next.add(p.id);
                              else next.delete(p.id);
                              setSelectedChromeIds(next);
                            }}
                            className="size-4 rounded accent-sky-400"
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-text-main truncate">{p.email}</span>
                            <span className="text-[10px] text-text-muted truncate">Profile: {p.display_name || p.profile}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.benefit_tier && (
                            <Badge variant={p.benefit_tier === "Pro" ? "success" : "default"}>
                              {p.benefit_tier === "Pro" ? "★ Pro" : p.benefit_tier}
                            </Badge>
                          )}
                          {p.imported && (
                            <Badge variant="outline" className="text-[10px]">Đã có</Badge>
                          )}
                          {isRestricted && (
                            <Badge variant="error" className="text-[10px]">Bị hạn chế</Badge>
                          )}
                        </div>
                      </div>

                      {p.restricted && (
                        <div className="mt-1 text-[10px] text-rose-300/90 pl-6 break-words">
                          {p.restricted}
                        </div>
                      )}
                    </label>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-white/[0.06]">
              <Input
                label="Proxy (Tùy chọn)"
                value={proxy}
                onChange={(e) => setProxy(e.target.value)}
                placeholder="socks5://127.0.0.1:1080"
              />
              <Input
                label="Ngôn ngữ"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                placeholder="vi-VN"
              />
              <Input
                label="Múi giờ"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Ho_Chi_Minh"
              />
            </div>

            <Button
              onClick={handleImportChrome}
              disabled={loading || selectedChromeIds.size === 0}
              icon="download"
              className="mt-2 w-full sm:w-auto self-start"
            >
              {loading ? "Đang nhập..." : `Nhập ${selectedChromeIds.size} tài khoản đã chọn`}
            </Button>
          </div>
        )}

        {/* Tab Content 3: Paste Cookies */}
        {activeTab === "cookies" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="text-xs text-text-muted">
              Dán Cookie xuất từ trình duyệt (dạng Netscape hoặc JSON từ tiện ích Cookie-Editor trên aistudio.google.com):
            </div>

            <textarea
              value={cookieText}
              onChange={(e) => setCookieText(e.target.value)}
              placeholder="Dán Cookie text (Netscape hoặc JSON Cookie-Editor) tại đây..."
              rows={4}
              className="w-full rounded-xl border border-white/10 bg-black/20 p-2.5 font-mono text-xs text-text-main focus:border-sky-400/50 focus:outline-none"
            />

            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="secondary"
                icon="travel_explore"
                onClick={handleDiscoverCookies}
                disabled={discoveringCookies || !cookieText.trim()}
              >
                {discoveringCookies ? "Đang quét..." : "Tự động nhận diện Email"}
              </Button>
              {discoveredAccounts.length > 0 && (
                <span className="text-xs text-emerald-300 font-medium">
                  ✓ Tìm thấy {discoveredAccounts.length} tài khoản ({discoveredAccounts.map((a) => a.email).join(", ")})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                label="Proxy (Tùy chọn)"
                value={proxy}
                onChange={(e) => setProxy(e.target.value)}
                placeholder="socks5://127.0.0.1:1080"
              />
              <Input
                label="Ngôn ngữ"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                placeholder="vi-VN"
              />
              <Input
                label="Múi giờ"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Ho_Chi_Minh"
              />
            </div>

            <Button
              onClick={handleImportCookies}
              disabled={loading || !cookieText.trim()}
              icon="cookie"
              className="mt-2 w-full sm:w-auto self-start"
            >
              {loading ? "Đang nhập..." : "Nhập tài khoản bằng Cookie"}
            </Button>
          </div>
        )}

        {/* Tab Content 4: Antidetect / CDP */}
        {activeTab === "antidetect" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="text-xs text-text-muted">
              Kết nối tới trình duyệt Antidetect (Gologin, AdsPower, Hubstudio) hoặc Chrome mở cờ <code>--remote-debugging-port</code>:
            </div>

            <div className="flex gap-2">
              <Input
                label="CDP Address / Port"
                value={cdpAddress}
                onChange={(e) => setCdpAddress(e.target.value)}
                placeholder="http://127.0.0.1:9222"
                className="flex-1"
              />
              <div className="pt-6">
                <Button size="sm" variant="secondary" icon="search" onClick={scanOpenBrowsers} disabled={scanningBrowsers}>
                  {scanningBrowsers ? "Đang quét..." : "Quét tự động"}
                </Button>
              </div>
            </div>

            {openBrowsers.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs text-slate-300 font-semibold">Trình duyệt phát hiện được:</span>
                {openBrowsers.map((b, i) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/10 text-xs">
                    <div>
                      <span className="font-semibold text-sky-200">{b.email || b.browser}</span>
                      <span className="text-[11px] text-slate-400 ml-2 font-mono">{b.address}</span>
                    </div>
                    <Button size="xs" onClick={() => handleImportCdp(b.address)}>Nhập</Button>
                  </div>
                ))}
              </div>
            )}

            <Button
              onClick={() => handleImportCdp(cdpAddress)}
              disabled={loading || !cdpAddress.trim()}
              icon="fingerprint"
              className="mt-2 w-full sm:w-auto self-start"
            >
              {loading ? "Đang kết nối..." : "Nhập tài khoản từ CDP Address"}
            </Button>
          </div>
        )}

        {/* Tab Content 5: Remote Pairing */}
        {activeTab === "remote" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="text-xs text-text-muted">
              Chạy lệnh CLI sau trên một máy tính khác có trình duyệt đăng nhập Google để tự động chuyển tài khoản về server này:
            </div>

            {loadingPairing ? (
              <div className="py-6 text-center text-xs text-slate-400">Đang lấy token ghép nối...</div>
            ) : pairingData ? (
              <div className="flex flex-col gap-2">
                <div className="p-3 rounded-xl bg-black/30 border border-white/10 font-mono text-xs text-sky-200 break-all select-all">
                  cmd /c start /wait aistudio2api.exe setup --remote http://127.0.0.1:2048 --token {pairingData.token}
                </div>
                <div className="flex items-center justify-between text-[11px] text-text-muted">
                  <span>Hết hạn: {pairingData.expires_at ? new Date(pairingData.expires_at).toLocaleTimeString() : "10 phút"}</span>
                  <div className="flex gap-2">
                    <Button size="xs" variant="secondary" icon="refresh" onClick={handleRenewPairing}>
                      Đổi mã mới
                    </Button>
                    <Button
                      size="xs"
                      icon={copiedCmd ? "check" : "content_copy"}
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          `cmd /c start /wait aistudio2api.exe setup --remote http://127.0.0.1:2048 --token ${pairingData.token}`
                        );
                        setCopiedCmd(true);
                        setTimeout(() => setCopiedCmd(false), 2000);
                      }}
                    >
                      {copiedCmd ? "Đã chép" : "Chép lệnh"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <Button size="sm" onClick={fetchPairingToken}>Lấy Pairing Token</Button>
            )}
          </div>
        )}

        {/* Tab Content 6: Server & Proxy Key */}
        {activeTab === "server" && (
          <div className="flex flex-col gap-3 py-1">
            <div className="text-xs text-text-muted">
              Cấu hình địa chỉ server AIStudio2API và API key bảo mật (nếu có cấu hình PROXY_API_KEY):
            </div>

            <div className="flex gap-2">
              <Input
                label="AIStudio2API Host URL"
                value={serverBaseUrl}
                onChange={(e) => setServerBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:2048"
                className="flex-1"
              />
              <div className="pt-6">
                <Button size="sm" variant="secondary" onClick={handleTestServer} disabled={serverTestStatus === "testing"}>
                  {serverTestStatus === "testing" ? "Đang kiểm..." : "Kiểm tra"}
                </Button>
              </div>
            </div>

            <Input
              label="PROXY_API_KEY (Tùy chọn)"
              type="password"
              value={serverApiKey}
              onChange={(e) => setServerApiKey(e.target.value)}
              placeholder="sk-aistudio2api (hoặc bỏ trống nếu chạy local)"
            />

            {serverTestStatus && (
              <div>
                <Badge variant={serverTestStatus === "success" ? "success" : "error"}>
                  {serverTestStatus === "success" ? "Kết nối thành công" : "Không thể kết nối tới server"}
                </Badge>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

AddAIStudio2ApiModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func,
};
