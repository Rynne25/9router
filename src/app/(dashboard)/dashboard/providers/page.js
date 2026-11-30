"use client";

import { useState, useEffect, useMemo, useCallback, startTransition } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { CardSkeleton, Button, Modal, Input } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import {
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  WEB_COOKIE_PROVIDERS,
} from "@/shared/constants/providers";
import { cn } from "@/shared/utils/cn";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import { useDatabaseBackup } from "@/app/(dashboard)/dashboard/profile/hooks/useDatabaseBackup";
import { STATUS_FILTER_OPTIONS } from "./utils";
import { dualAuthTypes } from "./utils/providerStats";
import { useProvidersOverview } from "./hooks/useProvidersOverview";
import { useRemoteSyncReceiver } from "./hooks/useRemoteSyncReceiver";
import ProviderCard, { SoftToggle } from "./components/ProviderCard";
import ApiKeyProviderCard from "./components/ApiKeyProviderCard";
import ProviderTestResultsModal from "./components/ProviderTestResultsModal";
import ModelAvailabilityBadge from "./components/ModelAvailabilityBadge";
import AddCompatibleModal from "./components/AddCompatibleModal";
import RemoteSyncModal from "./components/RemoteSyncModal";
import BatchTestButton from "./components/BatchTestButton";

const VIEW_MODE_STORAGE_KEY = "9r_providers_view";

const PRISM_CARD_CLASS =
  "relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]";

function PrismaticSheens() {
  return (
    <>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
        aria-hidden="true"
      />
    </>
  );
}

function SectionHeader({ title, count, accent = "cyan", action }) {
  const dotClass =
    accent === "indigo"
      ? "bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.75)]"
      : accent === "emerald"
        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
        : "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.75)]";

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={`size-2 shrink-0 rounded-full ${dotClass}`} />
        <h2 className="text-base font-semibold leading-tight tracking-tight text-sky-50 sm:text-lg">
          {title}
        </h2>
        {typeof count === "number" && (
          <span className="rounded-full border border-white/[0.10] bg-[rgba(14,22,48,0.75)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-200/85">
            {count}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

SectionHeader.propTypes = {
  title: PropTypes.string.isRequired,
  count: PropTypes.number,
  accent: PropTypes.string,
  action: PropTypes.node,
};

function ImportExportModal({
  isOpen,
  onClose,
  dbLoading,
  dbStatus,
  dbAuth,
  setDbAuth,
  importFileRef,
  openExportAuthModal,
  closeDbAuthModal,
  handleImportDatabase,
  handleDbAuthConfirm,
}) {
  if (!isOpen) return null;

  const isAuthStep = Boolean(dbAuth?.open);

  return (
    <Modal
      isOpen={isOpen}
      title="Xuất / Nhập cấu hình Nhà cung cấp"
      onClose={() => {
        closeDbAuthModal();
        onClose();
      }}
      footer={
        isAuthStep ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={closeDbAuthModal}
              disabled={dbLoading}
            >
              Quay lại
            </Button>
            <Button
              size="sm"
              onClick={handleDbAuthConfirm}
              loading={dbLoading}
            >
              {dbAuth.mode === "export"
                ? "Xác nhận Xuất JSON"
                : "Xác nhận Nhập JSON"}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        )
      }
    >
      <input
        ref={importFileRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportDatabase}
        className="hidden"
      />

      <div className="flex flex-col gap-4">
        <p className="text-xs leading-relaxed text-slate-300">
          Sao lưu hoặc khôi phục toàn bộ kết nối OAuth, API Key, nút Compatible và cấu hình định tuyến của 9Router dưới dạng tệp JSON.
        </p>

        {dbStatus?.message && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-xs",
              dbStatus.type === "success"
                ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                : "border-rose-400/35 bg-rose-500/10 text-rose-200"
            )}
          >
            {dbStatus.message}
          </div>
        )}

        {isAuthStep ? (
          <div className="space-y-3 rounded-xl border border-white/[0.11] bg-[rgba(14,22,48,0.75)] p-3.5">
            <p className="text-xs text-sky-100">
              Nhập mật khẩu bảng điều khiển để xác thực thao tác{" "}
              <span className="font-semibold text-sky-300">
                {dbAuth.mode === "export" ? "xuất bản sao lưu" : "nhập bản sao lưu"}
              </span>
              :
            </p>
            <Input
              type="password"
              label="Mật khẩu bảng điều khiển"
              value={dbAuth.password}
              onChange={(e) =>
                setDbAuth((prev) => ({
                  ...prev,
                  password: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleDbAuthConfirm();
                }
              }}
              placeholder="Mật khẩu hiện tại (mặc định: 123456)"
              autoFocus
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={openExportAuthModal}
              disabled={dbLoading}
              className="group flex flex-col items-start gap-2 rounded-xl border border-white/[0.12] bg-gradient-to-b from-[rgba(18,28,62,0.82)] to-[rgba(10,17,38,0.92)] p-4 text-left transition-all cursor-pointer hover:border-sky-300/45"
            >
              <div className="flex size-9 items-center justify-center rounded-lg border border-sky-300/30 bg-sky-400/15 text-sky-200">
                <span className="material-symbols-outlined text-[18px]">download</span>
              </div>
              <div>
                <div className="text-sm font-semibold text-sky-50 group-hover:text-sky-300">
                  Xuất cấu hình (.json)
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Tải tệp sao lưu kết nối & nhà cung cấp về máy
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => importFileRef?.current?.click()}
              disabled={dbLoading}
              className="group flex flex-col items-start gap-2 rounded-xl border border-white/[0.12] bg-gradient-to-b from-[rgba(18,28,62,0.82)] to-[rgba(10,17,38,0.92)] p-4 text-left transition-all cursor-pointer hover:border-indigo-300/45"
            >
              <div className="flex size-9 items-center justify-center rounded-lg border border-indigo-400/30 bg-indigo-500/15 text-indigo-200">
                <span className="material-symbols-outlined text-[18px]">upload_file</span>
              </div>
              <div>
                <div className="text-sm font-semibold text-sky-50 group-hover:text-indigo-200">
                  Nhập cấu hình (.json)
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Khôi phục nhà cung cấp & khóa từ tệp sao lưu
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

ImportExportModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  dbLoading: PropTypes.bool.isRequired,
  dbStatus: PropTypes.object,
  dbAuth: PropTypes.object,
  setDbAuth: PropTypes.func.isRequired,
  importFileRef: PropTypes.object,
  openExportAuthModal: PropTypes.func.isRequired,
  closeDbAuthModal: PropTypes.func.isRequired,
  handleImportDatabase: PropTypes.func.isRequired,
  handleDbAuthConfirm: PropTypes.func.isRequired,
};

export default function ProvidersPage() {
  const ov = useProvidersOverview();
  const sync = useRemoteSyncReceiver({ onConnectionsUpdated: ov.setConnections });
  const headerQuery = useHeaderSearchStore((s) => s.query);
  const setHeaderQuery = useHeaderSearchStore((s) => s.setQuery);

  const [activeCategory, setActiveCategory] = useState("all");
  const [viewMode, setViewMode] = useState("grid");
  const [searchDraft, setSearchDraft] = useState(null);
  const [showImportExportModal, setShowImportExportModal] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
        if (saved === "grid" || saved === "list") {
          setViewMode(saved);
        }
      } catch {
        // Ignore storage read errors in restricted contexts
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const reloadProvidersAfterImport = useCallback(async () => {
    try {
      const [connRes, nodeRes] = await Promise.all([
        fetch("/api/providers"),
        fetch("/api/provider-nodes"),
      ]);
      if (connRes.ok) {
        const connData = await connRes.json();
        if (connData?.connections) ov.setConnections(connData.connections);
      }
      if (nodeRes.ok) {
        const nodeData = await nodeRes.json();
        if (nodeData?.nodes) ov.setProviderNodes(nodeData.nodes);
      }
    } catch {
      // Notification handled by backup hook
    }
  }, [ov]);

  const {
    dbLoading,
    dbStatus,
    dbAuth,
    setDbAuth,
    importFileRef,
    openExportAuthModal,
    closeDbAuthModal,
    handleImportDatabase,
    handleDbAuthConfirm,
  } = useDatabaseBackup({
    onImportSuccess: reloadProvidersAfterImport,
  });

  const handleViewChange = (nextMode) => {
    startTransition(() => {
      setViewMode(nextMode);
    });
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage write errors
    }
  };

  const handleCategoryChange = (nextCategory) => {
    startTransition(() => {
      setActiveCategory(nextCategory);
    });
  };

  const searchInputValue = searchDraft ?? headerQuery;

  const handleSearchChange = (value) => {
    setSearchDraft(value);
    startTransition(() => {
      setHeaderQuery(value);
      setSearchDraft(null);
    });
  };

  const { getProviderStats, providerNodes } = ov;

  // Global live telemetry across unique catalog + compatible nodes
  const telemetry = useMemo(() => {
    const seen = new Map();

    const registerCatalog = (entries, resolveTypes) => {
      for (const [key, info] of entries) {
        if (info.hidden || seen.has(key)) continue;
        const authTypes = resolveTypes(info, key);
        seen.set(key, {
          key,
          info,
          authTypes,
          stats: getProviderStats(key, authTypes),
        });
      }
    };

    registerCatalog(Object.entries(OAUTH_PROVIDERS), (info, key) =>
      dualAuthTypes(info, key)
    );
    registerCatalog(Object.entries(FREE_PROVIDERS), (info, key) =>
      dualAuthTypes(info, key)
    );
    registerCatalog(
      Object.entries(FREE_TIER_PROVIDERS).filter(([, info]) =>
        (info.serviceKinds ?? ["llm"]).includes("llm")
      ),
      (info, key) => dualAuthTypes(info, key)
    );
    registerCatalog(
      Object.entries(APIKEY_PROVIDERS).filter(([, info]) =>
        (info.serviceKinds ?? ["llm"]).includes("llm")
      ),
      () => ["apikey", "api_key"]
    );
    registerCatalog(
      Object.entries(WEB_COOKIE_PROVIDERS).filter(([, info]) =>
        (info.serviceKinds ?? ["llm"]).includes("llm")
      ),
      () => "cookie"
    );

    for (const node of providerNodes || []) {
      if (!node?.id || seen.has(node.id)) continue;
      seen.set(node.id, {
        key: node.id,
        info: {
          id: node.id,
          name: node.name || node.id,
          color: node.type === "anthropic-compatible" ? "#D97757" : "#10A37F",
          textIcon: node.type === "anthropic-compatible" ? "AC" : "OC",
          apiType: node.apiType,
        },
        authTypes: ["apikey", "api_key"],
        isApiKeyCard: true,
        stats: getProviderStats(node.id, ["apikey", "api_key"]),
      });
    }

    let connectedProviders = 0;
    let healthySegments = 0;
    let amberSegments = 0;
    let roseSegments = 0;
    let totalAlerts = 0;
    const configuredAll = [];

    for (const item of seen.values()) {
      const { stats, info } = item;
      if (stats.total > 0) {
        configuredAll.push(item);
      }
      if (!stats.allDisabled && stats.error > 0) {
        totalAlerts += stats.error;
      }
      if ((stats.connected > 0 || info.noAuth) && !stats.allDisabled) {
        if (stats.connected > 0) connectedProviders += 1;
        if (stats.error > 0) {
          amberSegments += 1;
        } else {
          healthySegments += 1;
        }
      } else if (stats.allDisabled && stats.total > 0) {
        amberSegments += 1;
      } else if (stats.error > 0 && !stats.allDisabled) {
        roseSegments += 1;
      }
    }

    const totalCatalog = Math.max(seen.size, 1);
    const emeraldPct = Math.round((healthySegments / totalCatalog) * 100);
    const amberPct = Math.round((amberSegments / totalCatalog) * 100);
    const rosePct = Math.round((roseSegments / totalCatalog) * 100);
    const slatePct = Math.max(0, 100 - emeraldPct - amberPct - rosePct);

    return {
      totalProviders: seen.size,
      connectedProviders,
      totalAlerts,
      emeraldPct,
      amberPct,
      rosePct,
      slatePct,
      configuredAll,
    };
  }, [getProviderStats, providerNodes]);

  // Filtered "Đang dùng" items (deduplicated across visible filtered entries with stats.total > 0)
  const activeUsedEntries = useMemo(() => {
    const map = new Map();

    const collect = (entries, cardKind, resolveAuthType, resolveToggleTypes) => {
      for (const [key, info] of entries) {
        if (map.has(key)) continue;
        const toggleTypes = resolveToggleTypes(info, key);
        const stats = getProviderStats(key, toggleTypes);
        if (stats.total > 0) {
          map.set(key, {
            key,
            info,
            cardKind,
            authType: resolveAuthType(info, key, toggleTypes),
            toggleTypes,
            stats,
          });
        }
      }
    };

    collect(
      ov.oauthEntries,
      "provider",
      () => "oauth",
      (info, key) => dualAuthTypes(info, key)
    );
    collect(
      ov.compatibleProviders.map((p) => [p.id, p]),
      "apikey",
      () => "compatible",
      () => ["apikey", "api_key"]
    );
    collect(
      ov.anthropicCompatibleProviders.map((p) => [p.id, p]),
      "apikey",
      () => "compatible",
      () => ["apikey", "api_key"]
    );
    collect(
      ov.freeEntries,
      "provider",
      () => "free",
      (info, key) => dualAuthTypes(info, key)
    );
    collect(
      ov.freeTierEntries,
      "apikey",
      (_info, _key, types) => (Array.isArray(types) ? (types[0] ?? "apikey") : types),
      (info, key) => dualAuthTypes(info, key)
    );
    collect(
      ov.apikeyEntries,
      "apikey",
      () => "apikey",
      () => ["apikey", "api_key"]
    );
    collect(
      ov.webCookieEntries,
      "apikey",
      () => "cookie",
      () => "cookie"
    );

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (a.key === "antigravity") return -1;
      if (b.key === "antigravity") return 1;
      return b.stats.connected - a.stats.connected;
    });
    return list;
  }, [
    ov.oauthEntries,
    ov.compatibleProviders,
    ov.anthropicCompatibleProviders,
    ov.freeEntries,
    ov.freeTierEntries,
    ov.apikeyEntries,
    ov.webCookieEntries,
    getProviderStats,
  ]);

  if (ov.loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  const agInfo = OAUTH_PROVIDERS.antigravity;
  const agStats = ov.getProviderStats("antigravity", "oauth");
  const customCount =
    ov.compatibleProviders.length + ov.anthropicCompatibleProviders.length;
  const oauthCount = ov.oauthEntries.length;
  const freeCount = ov.freeEntries.length + ov.freeTierEntries.length;
  const apikeyCount = ov.apikeyEntries.length + ov.webCookieEntries.length;
  const allFilteredCount = customCount + oauthCount + freeCount + apikeyCount;

  const isCompactList = viewMode === "list";
  const matrixGridClass = isCompactList
    ? "grid grid-cols-1 gap-2.5 md:grid-cols-2"
    : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

  const spotlightOtherItems = telemetry.configuredAll.filter(
    (item) => item.key !== "antigravity"
  );
  const showSpotlightStrip =
    activeCategory === "all" && !headerQuery.trim() && ov.statusFilter === "all";

  const categoryTabs = [
    { id: "all", label: "Tất cả", count: allFilteredCount },
    { id: "active", label: "Đang dùng", count: activeUsedEntries.length },
    { id: "oauth", label: "OAuth", count: oauthCount },
    { id: "free", label: "Miễn phí", count: freeCount },
    { id: "apikey", label: "API Key", count: apikeyCount },
    { id: "compatible", label: "Tương thích (Compatible)", count: customCount },
  ];

  const isTestingAll = ov.testingMode === "all";

  const displayedApikeyEntries =
    activeCategory === "apikey" ? ov.apikeyEntries : ov.visibleApikeyEntries;

  const currentTabHasResults =
    activeCategory === "all"
      ? ov.hasAnyResult
      : activeCategory === "active"
        ? activeUsedEntries.length > 0
        : activeCategory === "oauth"
          ? oauthCount > 0
          : activeCategory === "free"
            ? freeCount > 0
            : activeCategory === "apikey"
              ? apikeyCount > 0
              : customCount > 0;

  return (
    <div className="flex flex-col gap-5 [touch-action:pan-y]">
      {/* 1. Luminous Provider Command Ribbon */}
      <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5")}>
        <PrismaticSheens />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full bg-sky-400/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-indigo-500/12 blur-3xl"
        />

        <div className="relative flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/12 text-sky-200 shadow-[0_0_20px_-6px_rgba(56,189,248,0.45)]">
                <span className="material-symbols-outlined text-[20px]">hub</span>
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold tracking-tight text-sky-50 sm:text-xl">
                  Nhà cung cấp AI
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]" />
                    <NumberTicker
                      value={telemetry.connectedProviders}
                      className="font-mono font-semibold tabular-nums"
                    />
                    <span>đang kết nối</span>
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 text-sky-100/90">
                    <NumberTicker
                      value={telemetry.totalProviders}
                      className="font-mono font-semibold tabular-nums"
                    />
                    <span>tổng nhà cung cấp</span>
                  </span>
                  <span className="text-slate-500">·</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      telemetry.totalAlerts > 0 ? "text-rose-300" : "text-slate-400"
                    )}
                  >
                    <NumberTicker
                      value={telemetry.totalAlerts}
                      className="font-mono font-semibold tabular-nums"
                    />
                    <span>cảnh báo</span>
                  </span>
                </div>
              </div>
            </div>

            {/* 4px Proportional Health Bar */}
            <div
              className="flex h-1 w-full max-w-xl overflow-hidden rounded-full bg-[rgba(14,22,48,0.85)] ring-1 ring-white/[0.08]"
              title={`${telemetry.connectedProviders} đang kết nối · ${telemetry.totalProviders} tổng nhà cung cấp · ${telemetry.totalAlerts} cảnh báo`}
            >
              {telemetry.emeraldPct > 0 && (
                <div
                  className="h-full bg-emerald-400/80 transition-all duration-300"
                  style={{ width: `${telemetry.emeraldPct}%` }}
                />
              )}
              {telemetry.amberPct > 0 && (
                <div
                  className="h-full bg-amber-400/80 transition-all duration-300"
                  style={{ width: `${telemetry.amberPct}%` }}
                />
              )}
              {telemetry.rosePct > 0 && (
                <div
                  className="h-full bg-rose-400/85 transition-all duration-300"
                  style={{ width: `${telemetry.rosePct}%` }}
                />
              )}
              {telemetry.slatePct > 0 && (
                <div
                  className="h-full bg-sky-300/20 transition-all duration-300"
                  style={{ width: `${telemetry.slatePct}%` }}
                />
              )}
            </div>
          </div>

          {/* Calm Frosted Action Dock */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => ov.handleBatchTest("all")}
              disabled={Boolean(ov.testingMode)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-all cursor-pointer",
                isTestingAll
                  ? "border-sky-300/50 bg-sky-400/20 text-sky-100 animate-pulse"
                  : "border-white/[0.12] bg-[rgba(14,22,48,0.75)] text-sky-100 hover:border-sky-300/45 hover:bg-sky-400/15",
                ov.testingMode && !isTestingAll && "opacity-50 cursor-not-allowed"
              )}
            >
              <span
                className={cn(
                  "material-symbols-outlined text-[15px] text-sky-300",
                  isTestingAll && "animate-spin"
                )}
              >
                {isTestingAll ? "progress_activity" : "play_arrow"}
              </span>
              <span>{isTestingAll ? "Đang kiểm tra..." : "Kiểm tra tất cả"}</span>
            </button>

            {sync.isSyncReceiver && (
              <button
                type="button"
                onClick={() => sync.setShowRemoteSyncModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-3 py-2 text-xs font-medium text-sky-100 transition-all cursor-pointer hover:border-sky-300/45 hover:bg-sky-400/15"
              >
                <span className="material-symbols-outlined text-[15px] text-sky-300">
                  sync_alt
                </span>
                <span>Đồng bộ từ xa</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowImportExportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-3 py-2 text-xs font-medium text-sky-100 transition-all cursor-pointer hover:border-sky-300/45 hover:bg-sky-400/15"
            >
              <span className="material-symbols-outlined text-[15px] text-indigo-300">
                import_export
              </span>
              <span>Xuất / Nhập</span>
            </button>

            <button
              type="button"
              onClick={() => ov.setShowAddCompatibleModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/35 bg-sky-400/15 px-3 py-2 text-xs font-semibold text-sky-100 transition-all cursor-pointer hover:border-sky-300/60 hover:bg-sky-400/25"
            >
              <span className="material-symbols-outlined text-[15px]">add</span>
              <span>OpenAI Compatible</span>
            </button>

            <button
              type="button"
              onClick={() => ov.setShowAddAnthropicCompatibleModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-100 transition-all cursor-pointer hover:border-indigo-300/60 hover:bg-indigo-500/25"
            >
              <span className="material-symbols-outlined text-[15px]">add</span>
              <span>Anthropic Compatible</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Pinned "Đang kết nối & Sử dụng" Spotlight Strip */}
      {showSpotlightStrip && (
        <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-3.5")}>
          <PrismaticSheens />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              <h2 className="text-sm font-semibold tracking-tight text-sky-50 sm:text-base">
                Đang kết nối &amp; Sử dụng
              </h2>
              <span className="rounded-full border border-sky-300/25 bg-sky-400/12 px-2 py-0.5 font-mono text-[11px] tabular-nums text-sky-200">
                {telemetry.configuredAll.length || 1}
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Ghim nhà cung cấp đã cấu hình để thao tác tức thì
            </span>
          </div>

          {/* Spotlight #1: Antigravity Rich Cyan-Indigo Prism Card */}
          {agInfo && (
            <div className="relative overflow-hidden transform-gpu isolate rounded-2xl border border-sky-300/35 bg-gradient-to-r from-[rgba(22,38,84,0.88)] via-[rgba(16,26,60,0.88)] to-[rgba(10,18,42,0.94)] p-4 shadow-[0_10px_26px_-8px_rgba(56,189,248,0.22),inset_0_1px_0_rgba(186,230,253,0.22)]">
              <PrismaticSheens />
              <div className="relative flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
                  <div
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-sky-300/40 bg-[rgba(14,24,54,0.85)] shadow-[0_0_20px_-6px_rgba(56,189,248,0.45)]"
                    style={{
                      backgroundColor: agInfo.color ? `${agInfo.color}1e` : undefined,
                    }}
                  >
                    <ProviderIcon
                      src={`/providers/${agInfo.id}.png`}
                      alt={agInfo.name}
                      size={28}
                      className="max-h-[28px] max-w-[28px] rounded-lg object-contain"
                      fallbackText={agInfo.textIcon || "AG"}
                      fallbackColor={agInfo.color}
                    />
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/40 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
                        <span className="size-1.5 animate-pulse rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.9)]" />
                        Ưu tiên chính
                      </span>
                      <h3 className="text-sm font-semibold tracking-tight text-sky-50 sm:text-base">
                        Nhóm tài khoản Antigravity
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.11] bg-[rgba(14,22,48,0.78)] px-2.5 py-0.5 text-slate-300">
                        <span>Tổng</span>
                        <NumberTicker
                          value={agStats.total}
                          className="font-mono font-semibold tabular-nums text-sky-50"
                        />
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                        <span>Đã kết nối</span>
                        <NumberTicker
                          value={agStats.connected}
                          className="font-mono font-semibold tabular-nums"
                        />
                      </span>
                      {agStats.error > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-400/10 px-2.5 py-0.5 text-rose-300">
                          <span className="size-1.5 rounded-full bg-rose-400" />
                          <span>Lỗi</span>
                          <NumberTicker
                            value={agStats.error}
                            className="font-mono font-semibold tabular-nums"
                          />
                        </span>
                      )}
                      {agStats.allDisabled && agStats.total > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-amber-200">
                          <span className="material-symbols-outlined text-[13px]">pause_circle</span>
                          <span>Đang tắt</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {agStats.total > 0 && (
                    <div className="mr-1 flex items-center gap-2 rounded-xl border border-white/[0.10] bg-[rgba(14,22,48,0.72)] px-2.5 py-1.5">
                      <span className="text-[11px] text-slate-300">Định tuyến</span>
                      <SoftToggle
                        checked={!agStats.allDisabled}
                        onChange={(active) =>
                          ov.handleToggleProvider("antigravity", "oauth", active)
                        }
                        ariaLabel="Bật hoặc tắt Antigravity"
                        title={
                          agStats.allDisabled
                            ? "Bật Antigravity"
                            : "Tắt Antigravity"
                        }
                      />
                    </div>
                  )}

                  <Link
                    href="/dashboard/providers/antigravity"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/45 bg-sky-400/18 px-3.5 py-1.5 text-xs font-semibold text-sky-100 transition-all hover:border-sky-300/70 hover:bg-sky-400/28 hover:shadow-[0_0_18px_-4px_rgba(56,189,248,0.45)]"
                  >
                    <span className="material-symbols-outlined text-[15px]">rocket_launch</span>
                    <span>Quản lý Hạm đội</span>
                  </Link>
                  <Link
                    href="/dashboard/quota?provider=antigravity"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.78)] px-3 py-1.5 text-xs font-medium text-sky-200 transition-all hover:border-sky-300/45 hover:text-sky-100"
                  >
                    <span className="material-symbols-outlined text-[15px]">pie_chart</span>
                    <span>Bảng Quota</span>
                  </Link>
                  <Link
                    href="/dashboard/mitm"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/12 px-3 py-1.5 text-xs font-medium text-indigo-200 transition-all hover:border-indigo-300/55 hover:bg-indigo-500/20"
                  >
                    <span className="material-symbols-outlined text-[15px]">security</span>
                    <span>Proxy MITM</span>
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Other Configured Providers pinned right inside Spotlight Strip */}
          {spotlightOtherItems.length > 0 && (
            <div className={matrixGridClass}>
              {spotlightOtherItems.map((item) =>
                item.isApiKeyCard ? (
                  <ApiKeyProviderCard
                    key={`spot-${item.key}`}
                    providerId={item.key}
                    provider={item.info}
                    stats={item.stats}
                    authType="compatible"
                    compact={isCompactList}
                    onToggle={(active) =>
                      ov.handleToggleProvider(item.key, item.authTypes, active)
                    }
                  />
                ) : (
                  <ProviderCard
                    key={`spot-${item.key}`}
                    providerId={item.key}
                    provider={item.info}
                    stats={item.stats}
                    authType={
                      Array.isArray(item.authTypes)
                        ? item.authTypes[0]
                        : item.authTypes
                    }
                    compact={isCompactList}
                    onToggle={(active) =>
                      ov.handleToggleProvider(item.key, item.authTypes, active)
                    }
                  />
                )
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. 0ms Category Tab Bar + Instant Search + Status Filter + View Switcher */}
      <section className={cn(PRISM_CARD_CLASS, "p-3.5 sm:p-4 flex flex-col gap-3")}>
        <PrismaticSheens />

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label="Phân loại nhà cung cấp"
          className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-3"
        >
          {categoryTabs.map((tab) => {
            const isActive = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleCategoryChange(tab.id)}
                className={cn(
                  "relative inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                  isActive
                    ? "border-sky-300/40 bg-sky-400/16 text-sky-50 shadow-[0_0_16px_-6px_rgba(56,189,248,0.45)]"
                    : "border-white/[0.08] bg-[rgba(14,22,48,0.62)] text-slate-300 hover:border-sky-300/30 hover:text-sky-100"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                    isActive
                      ? "bg-sky-300/20 text-sky-100"
                      : "bg-white/[0.06] text-slate-400"
                  )}
                >
                  {tab.count}
                </span>
                {isActive && (
                  <span
                    className="pointer-events-none absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-sky-300/80 via-indigo-400/60 to-transparent"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Search + Status Filter + View Mode Switcher */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            {/* Carved Sapphire Search Input */}
            <div className="relative flex min-w-0 flex-1 items-center rounded-xl border border-white/[0.14] bg-[rgba(14,22,48,0.75)] px-3 py-1.5 text-sky-100 transition-colors focus-within:border-sky-300/50">
              <span className="material-symbols-outlined mr-2 text-[16px] text-slate-400">
                search
              </span>
              <input
                type="text"
                value={searchInputValue}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Tìm nhanh nhà cung cấp (OpenAI, Claude, Gemini, Groq...)"
                aria-label="Tìm kiếm nhà cung cấp"
                className="w-full min-w-0 bg-transparent text-xs text-sky-100 placeholder:text-slate-500 focus:outline-none"
              />
              {searchInputValue && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="ml-1.5 flex size-5 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors cursor-pointer hover:bg-white/[0.08] hover:text-sky-200"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>

            {/* Carved Sapphire Status Select */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden text-xs text-slate-400 sm:inline">Trạng thái:</span>
              <select
                value={ov.statusFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  startTransition(() => {
                    ov.setStatusFilter(next);
                  });
                }}
                aria-label="Lọc theo trạng thái kết nối"
                className="w-full rounded-xl border border-white/[0.14] bg-[rgba(14,22,48,0.75)] px-3 py-1.5 text-xs font-medium text-sky-100 transition-colors cursor-pointer focus:border-sky-300/50 focus:outline-none sm:w-auto"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="bg-[#0c142e] text-sky-100"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* View Switcher: Lưới Lăng kính <-> Danh sách gọn + ModelAvailabilityBadge */}
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <ModelAvailabilityBadge />

            <div
              role="group"
              aria-label="Chế độ hiển thị danh mục"
              className="inline-flex items-center rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] p-0.5"
            >
              <button
                type="button"
                onClick={() => handleViewChange("grid")}
                aria-pressed={viewMode === "grid"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                  viewMode === "grid"
                    ? "border border-sky-300/35 bg-sky-400/20 text-sky-100 shadow-sm"
                    : "border border-transparent text-slate-400 hover:text-sky-200"
                )}
              >
                <span className="material-symbols-outlined text-[15px]">grid_view</span>
                <span>Lưới Lăng kính</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewChange("list")}
                aria-pressed={viewMode === "list"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                  viewMode === "list"
                    ? "border border-sky-300/35 bg-sky-400/20 text-sky-100 shadow-sm"
                    : "border border-transparent text-slate-400 hover:text-sky-200"
                )}
              >
                <span className="material-symbols-outlined text-[15px]">view_agenda</span>
                <span>Danh sách gọn</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Empty State */}
      {!currentTabHasResults && (
        <div className={cn(PRISM_CARD_CLASS, "border-dashed border-sky-300/25 py-12 text-center")}>
          <PrismaticSheens />
          <span className="material-symbols-outlined mb-2 block text-[32px] text-sky-300/70">
            {activeCategory === "active" ? "power_off" : "search_off"}
          </span>
          <p className="text-sm font-medium text-sky-100">
            {activeCategory === "active"
              ? "Chưa có nhà cung cấp nào đang được kết nối hoặc phù hợp bộ lọc"
              : "Không có nhà cung cấp nào khớp với từ khóa hoặc bộ lọc"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {activeCategory === "compatible"
              ? "Nhấn + OpenAI Compatible hoặc + Anthropic Compatible trên thanh lệnh để khởi tạo nút mới."
              : "Thử xóa từ khóa tìm kiếm hoặc chuyển sang phân mục Tất cả."}
          </p>
        </div>
      )}

      {/* Segmented Category: Đang dùng */}
      {activeCategory === "active" && activeUsedEntries.length > 0 && (
        <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-4")}>
          <PrismaticSheens />
          <SectionHeader
            title="Nhà cung cấp đang dùng"
            count={activeUsedEntries.length}
            accent="emerald"
            action={
              <BatchTestButton
                mode="all"
                testingMode={ov.testingMode}
                onTest={ov.handleBatchTest}
                label="Đang dùng"
              />
            }
          />
          <div className={matrixGridClass}>
            {activeUsedEntries.map((entry) =>
              entry.cardKind === "apikey" ? (
                <ApiKeyProviderCard
                  key={entry.key}
                  providerId={entry.key}
                  provider={entry.info}
                  stats={entry.stats}
                  authType={entry.authType}
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(entry.key, entry.toggleTypes, active)
                  }
                />
              ) : (
                <ProviderCard
                  key={entry.key}
                  providerId={entry.key}
                  provider={entry.info}
                  stats={entry.stats}
                  authType={entry.authType}
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(entry.key, entry.toggleTypes, active)
                  }
                />
              )
            )}
          </div>
        </section>
      )}

      {/* Segmented Category: Tương thích (Compatible) */}
      {(activeCategory === "all" || activeCategory === "compatible") &&
        (customCount > 0 || activeCategory === "compatible") && (
          <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-4")}>
            <PrismaticSheens />
            <SectionHeader
              title="Nhà cung cấp tùy chỉnh (OpenAI / Anthropic Compatible)"
              count={customCount}
              accent="indigo"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {customCount > 0 && (
                    <BatchTestButton
                      mode="compatible"
                      testingMode={ov.testingMode}
                      onTest={ov.handleBatchTest}
                      label="Compatible"
                    />
                  )}
                  <Button
                    size="sm"
                    icon="add"
                    onClick={() => ov.setShowAddAnthropicCompatibleModal(true)}
                  >
                    Thêm Anthropic Compatible
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="add"
                    onClick={() => ov.setShowAddCompatibleModal(true)}
                  >
                    Thêm OpenAI Compatible
                  </Button>
                </div>
              }
            />
            {customCount > 0 ? (
              <div className={matrixGridClass}>
                {[...ov.compatibleProviders, ...ov.anthropicCompatibleProviders].map(
                  (info) => (
                    <ApiKeyProviderCard
                      key={info.id}
                      providerId={info.id}
                      provider={info}
                      stats={ov.getProviderStats(info.id, ["apikey", "api_key"])}
                      authType="compatible"
                      compact={isCompactList}
                      onToggle={(active) =>
                        ov.handleToggleProvider(
                          info.id,
                          ["apikey", "api_key"],
                          active
                        )
                      }
                    />
                  )
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-sky-300/25 bg-[rgba(14,22,48,0.65)] py-6 text-center text-xs text-slate-300">
                Chưa có nút OpenAI hoặc Anthropic Compatible nào được tạo.
              </div>
            )}
          </section>
        )}

      {/* Segmented Category: OAuth */}
      {(activeCategory === "all" || activeCategory === "oauth") &&
        oauthCount > 0 && (
          <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-4")}>
            <PrismaticSheens />
            <SectionHeader
              title="Nhà cung cấp OAuth"
              count={oauthCount}
              accent="cyan"
              action={
                <BatchTestButton
                  mode="oauth"
                  testingMode={ov.testingMode}
                  onTest={ov.handleBatchTest}
                  label="OAuth"
                />
              }
            />
            <div className={matrixGridClass}>
              {ov.oauthEntries.map(([key, info]) => (
                <ProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={ov.getProviderStats(key, dualAuthTypes(info, key))}
                  authType="oauth"
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(
                      key,
                      dualAuthTypes(info, key),
                      active
                    )
                  }
                />
              ))}
            </div>
          </section>
        )}

      {/* Segmented Category: Miễn phí */}
      {(activeCategory === "all" || activeCategory === "free") &&
        freeCount > 0 && (
          <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-4")}>
            <PrismaticSheens />
            <SectionHeader
              title="Nhà cung cấp miễn phí"
              count={freeCount}
              accent="emerald"
              action={
                <BatchTestButton
                  mode="free"
                  testingMode={ov.testingMode}
                  onTest={ov.handleBatchTest}
                  label="Miễn phí"
                />
              }
            />
            <div className={matrixGridClass}>
              {ov.freeEntries.map(([key, info]) => (
                <ProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={ov.getProviderStats(key, dualAuthTypes(info, key))}
                  authType="free"
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(
                      key,
                      dualAuthTypes(info, key),
                      active
                    )
                  }
                />
              ))}
              {ov.freeTierEntries.map(([key, info]) => {
                const types = dualAuthTypes(info, key);
                return (
                  <ApiKeyProviderCard
                    key={key}
                    providerId={key}
                    provider={info}
                    stats={ov.getProviderStats(key, types)}
                    authType={
                      Array.isArray(types) ? (types[0] ?? "apikey") : types
                    }
                    compact={isCompactList}
                    onToggle={(active) =>
                      ov.handleToggleProvider(key, types, active)
                    }
                  />
                );
              })}
            </div>
          </section>
        )}

      {/* Segmented Category: API Key (+ Cookie) */}
      {(activeCategory === "all" || activeCategory === "apikey") &&
        apikeyCount > 0 && (
          <section className={cn(PRISM_CARD_CLASS, "p-4 sm:p-5 flex flex-col gap-4")}>
            <PrismaticSheens />
            <SectionHeader
              title="Nhà cung cấp API Key"
              count={apikeyCount}
              accent="indigo"
              action={
                <BatchTestButton
                  mode="apikey"
                  testingMode={ov.testingMode}
                  onTest={ov.handleBatchTest}
                  label="API Key"
                />
              }
            />
            <div className={matrixGridClass}>
              {displayedApikeyEntries.map(([key, info]) => (
                <ApiKeyProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={ov.getProviderStats(key, ["apikey", "api_key"])}
                  authType="apikey"
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(key, ["apikey", "api_key"], active)
                  }
                />
              ))}
              {ov.webCookieEntries.map(([key, info]) => (
                <ApiKeyProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={ov.getProviderStats(key, "cookie")}
                  authType="cookie"
                  compact={isCompactList}
                  onToggle={(active) =>
                    ov.handleToggleProvider(key, "cookie", active)
                  }
                />
              ))}
            </div>

            {activeCategory === "all" &&
              !ov.isApikeySearching &&
              ov.hiddenApikeyCount > 0 &&
              !ov.showAllApikey && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => ov.setShowAllApikey(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-4 py-2 text-xs font-medium text-sky-100 transition-all cursor-pointer hover:border-sky-300/45 hover:bg-sky-400/15"
                  >
                    <span className="material-symbols-outlined text-[15px] text-sky-300">
                      expand_more
                    </span>
                    <span>
                      Hiển thị toàn bộ {ov.apikeyEntries.length} nhà cung cấp API Key
                    </span>
                  </button>
                </div>
              )}

            {activeCategory === "all" &&
              !ov.isApikeySearching &&
              ov.showAllApikey &&
              ov.apikeyEntries.length > 20 && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => ov.setShowAllApikey(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)] px-4 py-2 text-xs font-medium text-slate-300 transition-all cursor-pointer hover:border-sky-300/35 hover:text-sky-100"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      expand_less
                    </span>
                    <span>Thu gọn danh mục API Key</span>
                  </button>
                </div>
              )}
          </section>
        )}

      {/* Existing Modals + Import/Export Modal */}
      <AddCompatibleModal
        variant="openai"
        isOpen={ov.showAddCompatibleModal}
        onClose={() => ov.setShowAddCompatibleModal(false)}
        onCreated={(node) => {
          ov.setProviderNodes((prev) => [...prev, node]);
          ov.setShowAddCompatibleModal(false);
        }}
      />
      <AddCompatibleModal
        variant="anthropic"
        isOpen={ov.showAddAnthropicCompatibleModal}
        onClose={() => ov.setShowAddAnthropicCompatibleModal(false)}
        onCreated={(node) => {
          ov.setProviderNodes((prev) => [...prev, node]);
          ov.setShowAddAnthropicCompatibleModal(false);
        }}
      />

      {sync.isSyncReceiver && (
        <RemoteSyncModal
          isOpen={sync.showRemoteSyncModal}
          onClose={() => sync.setShowRemoteSyncModal(false)}
          onSyncComplete={sync.handleSyncComplete}
        />
      )}

      <ImportExportModal
        isOpen={showImportExportModal}
        onClose={() => setShowImportExportModal(false)}
        dbLoading={dbLoading}
        dbStatus={dbStatus}
        dbAuth={dbAuth}
        setDbAuth={setDbAuth}
        importFileRef={importFileRef}
        openExportAuthModal={openExportAuthModal}
        closeDbAuthModal={closeDbAuthModal}
        handleImportDatabase={handleImportDatabase}
        handleDbAuthConfirm={handleDbAuthConfirm}
      />

      <ProviderTestResultsModal
        results={ov.testResults}
        onClose={() => ov.setTestResults(null)}
      />
    </div>
  );
}
