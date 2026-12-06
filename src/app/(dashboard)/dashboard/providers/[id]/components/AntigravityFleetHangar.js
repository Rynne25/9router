"use client";

import { useState, useEffect, useMemo, useRef, startTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import PropTypes from "prop-types";
import { NumberTicker } from "@/shared/components/hud";
import { useVirtualList } from "@/shared/hooks/useVirtualList";
import { getScheduleSlotLabels } from "@/shared/services/quotaPingSchedule";
import { cn } from "@/shared/utils/cn";
import { playHudSound } from "@/shared/utils/hudAudio";
import { parseQuotaData } from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaParsers";
import {
  getQuotaCache,
  setQuotaCache,
  isQuotaCacheFresh,
  QUOTA_FRESH_TTL_MS,
} from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/connectionFilterUtils";
import { getAntigravityEffectiveTier } from "@/shared/utils/antigravityTier";
import AntigravityAccountCard, { SoftToggle } from "./AntigravityAccountCard";
import { extractAntigravityQuotaTelemetry, getTierFoilStyle } from "./antigravityQuotaHelpers";
import CustomConfigCard from "../CustomConfigCard";
import ProviderModelsCard from "./ProviderModelsCard";

const VIEW_STORAGE_KEY = "9r_ag_hangar_view";

const TIER_CHIP_DEFINITIONS = [
  { key: "all", label: "Tất cả", alwaysShow: true },
  { key: "pro", label: "Pro", alwaysShow: true },
  { key: "pro_jiro", label: "Pro Jiro", alwaysShow: true },
  { key: "plus", label: "Plus", alwaysShow: true },
  { key: "free", label: "Free", alwaysShow: true },
  { key: "ultra", label: "Ultra", alwaysShow: false },
  { key: "enterprise", label: "Enterprise", alwaysShow: false },
];

const SORT_OPTIONS = [
  { key: "default", label: "Mặc định", title: "Theo thứ tự ưu tiên (#)" },
  { key: "lowest-quota", label: "Quota thấp", title: "Sắp xếp theo % quota còn lại thấp nhất" },
  { key: "soonest-reset", label: "Reset sớm", title: "Sắp xếp theo thời điểm reset sớm nhất" },
];

/**
 * Concurrency worker queue helper (silent fail-open, AbortSignal aware, idle-scheduled).
 */
async function runQuotaQueue(items, concurrency, signal, worker) {
  if (!Array.isArray(items) || items.length === 0) return;
  let index = 0;
  const count = Math.min(concurrency, items.length);
  const runners = Array.from({ length: count }, async () => {
    while (index < items.length) {
      if (signal?.aborted) return;
      const item = items[index];
      index += 1;
      try {
        await worker(item);
      } catch {
        // Silent fail-open
      }
      // Idle scheduling / cooperative yield between items to give main thread 100% 60/120fps breathing room
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        await new Promise((resolve) => {
          window.requestIdleCallback(resolve, { timeout: 80 });
        });
      } else {
        await new Promise((resolve) => {
          setTimeout(resolve, 30);
        });
      }
    }
  });
  await Promise.all(runners);
}

/**
 * Antigravity Fleet Hangar
 * Calm Obsidian Prism Glass instrument suite matching Sidebar, MITM, and Token Saver.
 */
export default function AntigravityFleetHangar({
  providerId = "antigravity",
  providerMeta,
  connections = [],
  filteredConnections = [],
  proxyPools = [],
  tierCounts = {},
  antigravityTierFilter = "all",
  setAntigravityTierFilter,
  selectedConnectionIds = [],
  allFilteredSelected = false,
  toggleSelectConnection,
  toggleSelectAllConnections,
  providerStrategy = null,
  providerStickyLimit = "1",
  thinkingMode = "auto",
  autoPing = {},
  oneByOne = {},
  antigravity = {},
  modelsState = {},
  modalState = {},
  copied = null,
  copy = () => {},
  getCaps = () => {},
  actions = {},
}) {
  const [activeTab, setActiveTab] = useState("fleet");
  const [viewMode, setViewMode] = useState("vault");
  const [sortBy, setSortBy] = useState("default");
  const [searchQuery, setSearchQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [quotaDataMap, setQuotaDataMap] = useState({});
  const [quotaLoadingMap, setQuotaLoadingMap] = useState({});
  const [quotaRefreshNonce, setQuotaRefreshNonce] = useState(0);
  const [nowMs, setNowMs] = useState(0);
  const abortControllerRef = useRef(null);
  const lastForcedNonceRef = useRef(0);

  // Hydrate persisted view mode & clock on client mount (avoids SSR hydration mismatch)
  useEffect(() => {
    const syncClient = () => {
      try {
        const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
        if (saved === "vault" || saved === "tactical") {
          setViewMode(saved);
        }
      } catch {
        // Ignore storage error
      }
      setNowMs(Date.now());
    };
    const raf = window.requestAnimationFrame(syncClient);
    const tick = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      window.cancelAnimationFrame(raf);
      clearInterval(tick);
    };
  }, []);

  const handleTabSwitch = (tab) => {
    startTransition(() => {
      setActiveTab(tab);
    });
  };

  const handleSetViewMode = (mode) => {
    startTransition(() => {
      setViewMode(mode);
    });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
      } catch {
        // Ignore storage errors
      }
    }
  };

  // Progressive quota hydration for active Antigravity accounts (Concurrency: 3, idle scheduled, silent fail-open)
  useEffect(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    async function hydrateQuotas() {
      if (controller.signal.aborted) return;

      const cache = getQuotaCache();
      setQuotaDataMap((prev) => ({ ...prev, ...cache }));

      const forceRefresh = quotaRefreshNonce > lastForcedNonceRef.current;
      if (forceRefresh) {
        lastForcedNonceRef.current = quotaRefreshNonce;
      }

      const activeConns = connections.filter((c) => c.isActive !== false);
      const staleOrUncached = forceRefresh
        ? activeConns
        : activeConns.filter((conn) => {
            const entry = cache[conn.id];
            return !entry || !isQuotaCacheFresh(entry, QUOTA_FRESH_TTL_MS);
          });

      if (staleOrUncached.length === 0) return;

      const loadingUpdates = {};
      staleOrUncached.forEach((c) => {
        loadingUpdates[c.id] = true;
      });
      setQuotaLoadingMap((prev) => ({ ...prev, ...loadingUpdates }));

      await runQuotaQueue(staleOrUncached, 3, controller.signal, async (conn) => {
        try {
          const url = `/api/usage/${conn.id}${forceRefresh ? "?force=1" : ""}`;
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) return;
          const data = await res.json();
          if (controller.signal.aborted) return;
          const parsed = parseQuotaData("antigravity", data);
          const quotaEntry = {
            quotas: parsed,
            plan: data.plan || null,
            message: data.message || null,
            raw: data,
          };
          setQuotaCache(conn.id, quotaEntry);
          setQuotaDataMap((prev) => ({ ...prev, [conn.id]: quotaEntry }));
        } catch {
          // Silent fail-open
        } finally {
          if (!controller.signal.aborted) {
            setQuotaLoadingMap((prev) => ({ ...prev, [conn.id]: false }));
          }
        }
      });
    }

    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(() => {
        hydrateQuotas();
      }, { timeout: 150 });
      return () => {
        controller.abort();
        window.cancelIdleCallback?.(handle);
      };
    }

    const timer = setTimeout(() => {
      hydrateQuotas();
    }, 40);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [connections, quotaRefreshNonce]);

  const handleRefreshAllAndQuotas = async () => {
    playHudSound("click");
    await antigravity.handleRefreshAllAntigravity?.();
    setQuotaRefreshNonce((n) => n + 1);
  };

  // Cluster health telemetry calculation
  const totalCount = connections.length;
  const activeCount = connections.filter((c) => c.isActive !== false).length;
  const disabledCount = totalCount - activeCount;

  const blockedCount = connections.filter(
    (c) =>
      c.isActive !== false &&
      (c.validationBlocked ||
        c.providerSpecificData?.validationBlocked ||
        c.providerSpecificData?.isValidationBlocked ||
        c.testStatus === "error")
  ).length;

  const warningCount = connections.filter(
    (c) =>
      c.isActive !== false &&
      !c.validationBlocked &&
      !c.providerSpecificData?.validationBlocked &&
      !c.providerSpecificData?.isValidationBlocked &&
      c.testStatus !== "error" &&
      (c.testStatus === "unavailable" ||
        (nowMs > 0 &&
          Object.keys(c).some((k) => k.startsWith("modelLock_") && new Date(c[k]).getTime() > nowMs)))
  ).length;

  const healthyCount = Math.max(0, activeCount - blockedCount - warningCount);
  const alertCount = warningCount + blockedCount;

  // Proportional fleet health segmented bar ratios
  const healthyPct = totalCount > 0 ? (healthyCount / totalCount) * 100 : 0;
  const warningPct = totalCount > 0 ? (warningCount / totalCount) * 100 : 0;
  const blockedPct = totalCount > 0 ? (blockedCount / totalCount) * 100 : 0;
  const disabledPct = totalCount > 0 ? (disabledCount / totalCount) * 100 : 0;

  // Live tier counts incorporating hydrated quotaDataMap
  const hasLiveQuotaData = useMemo(() => Object.keys(quotaDataMap).length > 0, [quotaDataMap]);

  const liveTierCounts = useMemo(() => {
    if (!hasLiveQuotaData) return tierCounts;
    const counts = { ultra: 0, pro: 0, plus: 0, pro_jiro: 0, enterprise: 0, free: 0 };
    for (const c of connections) {
      const t = getAntigravityEffectiveTier(c, quotaDataMap[c.id]);
      if (t in counts) counts[t] += 1;
      else counts.free += 1;
    }
    return counts;
  }, [connections, quotaDataMap, hasLiveQuotaData, tierCounts]);

  const hiddenCount = useMemo(() => connections.filter((c) => Boolean(c.isHidden)).length, [connections]);

  // Filter accounts by tier + search query + sort mode
  const displayedConnections = useMemo(() => {
    let list =
      antigravityTierFilter === "all"
        ? connections
        : hasLiveQuotaData
          ? connections.filter((c) => getAntigravityEffectiveTier(c, quotaDataMap[c.id]) === antigravityTierFilter)
          : filteredConnections;

    if (!showHidden) {
      list = list.filter((c) => !c.isHidden);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const name = (c.name || "").toLowerCase();
        const email = (c.email || "").toLowerCase();
        const displayName = (c.displayName || "").toLowerCase();
        const projectId = (c.providerSpecificData?.projectId || c.projectId || "").toLowerCase();
        return name.includes(q) || email.includes(q) || displayName.includes(q) || projectId.includes(q);
      });
    }

    if (sortBy === "lowest-quota") {
      return [...list].sort((a, b) => {
        const ta = extractAntigravityQuotaTelemetry(a, quotaDataMap[a.id], nowMs);
        const tb = extractAntigravityQuotaTelemetry(b, quotaDataMap[b.id], nowMs);
        const pa = ta.minRemainingPct ?? Infinity;
        const pb = tb.minRemainingPct ?? Infinity;
        return pa - pb;
      });
    }

    if (sortBy === "soonest-reset") {
      return [...list].sort((a, b) => {
        const ta = extractAntigravityQuotaTelemetry(a, quotaDataMap[a.id], nowMs);
        const tb = extractAntigravityQuotaTelemetry(b, quotaDataMap[b.id], nowMs);
        return ta.soonestResetMs - tb.soonestResetMs;
      });
    }

    return list;
  }, [
    connections,
    filteredConnections,
    antigravityTierFilter,
    hasLiveQuotaData,
    showHidden,
    quotaDataMap,
    searchQuery,
    sortBy,
    nowMs,
  ]);

  const selectedSet = useMemo(() => new Set(selectedConnectionIds), [selectedConnectionIds]);
  const origIndexById = useMemo(
    () => new Map(connections.map((c, idx) => [c.id, idx])),
    [connections]
  );
  const {
    containerRef: tacticalTableRef,
    startIndex: tacticalStartIndex,
    endIndex: tacticalEndIndex,
    topSpacerHeight: tacticalTopSpacer,
    bottomSpacerHeight: tacticalBottomSpacer,
  } = useVirtualList({
    count: displayedConnections.length,
    rowHeight: 46,
    overscan: 3,
    threshold: 10,
    defaultViewportHeight: 460,
  });
  const hydratingCount = useMemo(
    () => Object.values(quotaLoadingMap).filter(Boolean).length,
    [quotaLoadingMap]
  );

  const handleStrategyChange = (newStrategy) => {
    if (newStrategy === "round-robin") {
      actions.onRoundRobinToggle?.(true);
    } else if (newStrategy === "soonest-reset") {
      actions.onSoonestResetToggle?.(true);
    } else {
      if (providerStrategy === "round-robin") actions.onRoundRobinToggle?.(false);
      if (providerStrategy === "soonest-reset") actions.onSoonestResetToggle?.(false);
    }
  };

  const buildAutoPingProp = (conn) =>
    autoPing && conn.authType === "oauth"
      ? {
          isActive:
            autoPing.connections?.[conn.id] === true ||
            autoPing.schedules?.[conn.id]?.enabled === true,
          reactiveOn: autoPing.connections?.[conn.id] === true,
          provider: providerId,
          scheduleOn: autoPing.schedules?.[conn.id]?.enabled === true,
          scheduleSummary: getScheduleSlotLabels(autoPing.schedules?.[conn.id]).join(" / "),
          onConfigure: () => actions.onConfigureAutoPing?.(conn),
        }
      : null;

  const ghostInstrumentBtn =
    "inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-slate-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap";

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* V25 Obsidian Carbon Antigravity Header */}
      <section className="v25-bento">

        {/* Top Row: Identity, Inline Telemetry & Calm Action Dock */}
        <div className="relative z-10 flex flex-col gap-4 p-4 sm:p-5 min-[1380px]:flex-row min-[1380px]:items-center min-[1380px]:justify-between">
          {/* Left: Quiet Back Link + Emblem + Title + Inline Muted Summary + 4px Health Bar */}
          <div className="flex min-w-0 flex-col gap-2">
            <Link
              href="/dashboard/providers"
              data-cursor-target
              className="inline-flex w-fit items-center gap-1 text-[11.5px] font-medium text-slate-400 transition-colors hover:text-slate-200"
            >
              <span className="material-symbols-outlined text-[14px]">arrow_back</span>
              <span>Nhà cung cấp</span>
            </Link>

            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.10] bg-white/[0.04]">
                <Image
                  src="/providers/antigravity.png"
                  alt="Antigravity"
                  width={20}
                  height={20}
                  className="size-5 object-contain"
                />
              </div>
              <h1 className="truncate text-lg font-semibold tracking-tight text-slate-100 sm:text-xl">
                Hạm đội Tài khoản Antigravity
              </h1>
            </div>

            {/* Inline Muted Summary + Sleek 4px Soft-Pastel Health Bar */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <NumberTicker value={totalCount} className="font-mono font-medium tabular-nums text-slate-100" />
                  <span>kết nối</span>
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-200/85">
                  <NumberTicker value={healthyCount} className="font-mono font-medium tabular-nums" />
                  <span>sẵn sàng</span>
                </span>
                {alertCount > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        blockedCount > 0 ? "text-rose-200/85" : "text-amber-200/85"
                      )}
                    >
                      <NumberTicker value={alertCount} className="font-mono font-medium tabular-nums" />
                      <span>cảnh báo</span>
                    </span>
                  </>
                )}
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <NumberTicker value={disabledCount} className="font-mono font-medium tabular-nums" />
                  <span>tắt</span>
                </span>
              </div>

              {/* Sleek 4px Fleet Health Ratio Bar */}
              <div
                className="flex h-1 w-36 sm:w-44 overflow-hidden rounded-full bg-white/[0.06]"
                role="img"
                aria-label={`Sức khỏe cụm: ${healthyCount} sẵn sàng, ${warningCount} cooldown, ${blockedCount} lỗi, ${disabledCount} tắt`}
                title={`Sẵn sàng: ${healthyCount} · Cooldown: ${warningCount} · Lỗi/403: ${blockedCount} · Đã tắt: ${disabledCount}`}
              >
                {totalCount === 0 ? (
                  <div className="h-full w-full bg-white/10" />
                ) : (
                  <>
                    {healthyPct > 0 && (
                      <div
                        style={{ width: `${healthyPct}%` }}
                        className="h-full bg-emerald-300/60 transition-all duration-500"
                      />
                    )}
                    {warningPct > 0 && (
                      <div
                        style={{ width: `${warningPct}%` }}
                        className="h-full bg-amber-300/55 transition-all duration-500"
                      />
                    )}
                    {blockedPct > 0 && (
                      <div
                        style={{ width: `${blockedPct}%` }}
                        className="h-full bg-rose-300/55 transition-all duration-500"
                      />
                    )}
                    {disabledPct > 0 && (
                      <div
                        style={{ width: `${disabledPct}%` }}
                        className="h-full bg-white/10 transition-all duration-500"
                      />
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Calm Primary CTA + Subtle Bulk Import + Quiet Ghost Instrument Dock */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playHudSound("click");
                actions.onTriggerOAuth?.();
              }}
              data-cursor-target
              title="Kết nối tài khoản Antigravity mới qua OAuth"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#6b93ff]/40 bg-[#4f7cff] px-3 text-xs font-medium text-white transition-colors hover:bg-[#628bff] cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]">lock</span>
              <span>Kết nối OAuth</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playHudSound("click");
                antigravity.setShowBulkImportAntigravity?.(true);
              }}
              data-cursor-target
              title="Nhập hàng loạt tài khoản từ JSON hoặc DB IDE"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.10] bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.16] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]">playlist_add</span>
              <span>Nhập hàng loạt</span>
            </button>

            <div className="flex flex-wrap items-center gap-0.5 rounded-xl glass-well p-0.5">
              <button
                type="button"
                onClick={handleRefreshAllAndQuotas}
                disabled={antigravity.antigravityRefreshingAll}
                data-cursor-target
                className={ghostInstrumentBtn}
                title="Làm mới tất cả Quota và thông tin tài khoản"
              >
                <span className="material-symbols-outlined text-[14px]">refresh</span>
                <span>{antigravity.antigravityRefreshingAll ? "Đang làm mới..." : "Làm mới"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  antigravity.setShowAntigravityWarmupConfirm?.(true);
                }}
                disabled={antigravity.antigravityWarmingUpAll}
                data-cursor-target
                className={ghostInstrumentBtn}
                title="Warmup tất cả tài khoản Antigravity"
              >
                <span className="material-symbols-outlined text-[14px]">local_fire_department</span>
                <span>{antigravity.antigravityWarmingUpAll ? "Đang Warmup..." : "Warmup"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  oneByOne.handleRunOneByOneTest?.();
                }}
                disabled={oneByOne.oneByOneRunning}
                data-cursor-target
                className={ghostInstrumentBtn}
                title="Kiểm tra kết nối tuần tự từng tài khoản"
              >
                <span className="material-symbols-outlined text-[14px]">sync</span>
                <span>{oneByOne.oneByOneRunning ? "Đang kiểm tra..." : "Kiểm tra 1-1"}</span>
              </button>

              {oneByOne.oneByOneRunning && (
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    oneByOne.handleStopOneByOneTest?.();
                  }}
                  disabled={oneByOne.oneByOneStopping}
                  data-cursor-target
                  className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-rose-200/90 transition-colors hover:bg-rose-400/10 cursor-pointer disabled:opacity-45 whitespace-nowrap"
                  title="Dừng kiểm tra"
                >
                  <span className="material-symbols-outlined text-[14px]">stop</span>
                  <span>{oneByOne.oneByOneStopping ? "Đang dừng..." : "Dừng"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  playHudSound("click");
                  antigravity.handleExportAntigravity?.();
                }}
                disabled={antigravity.antigravityExporting}
                data-cursor-target
                className={ghostInstrumentBtn}
                title="Xuất toàn bộ Token ra file JSON"
              >
                <span className="material-symbols-outlined text-[14px]">file_download</span>
                <span>{antigravity.antigravityExporting ? "Đang xuất..." : "Xuất JSON"}</span>
              </button>

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    setShowHidden((prev) => !prev);
                  }}
                  data-cursor-target
                  className={cn(
                    ghostInstrumentBtn,
                    showHidden && "border-amber-400/40 bg-amber-500/15 text-amber-200"
                  )}
                  title={showHidden ? "Ẩn lại các tài khoản đã ẩn" : "Hiển thị các tài khoản đã ẩn"}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {showHidden ? "visibility" : "visibility_off"}
                  </span>
                  <span>Đã ẩn ({hiddenCount})</span>
                </button>
              )}

              {proxyPools.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    actions.onOpenBulkProxy?.();
                  }}
                  data-cursor-target
                  className={ghostInstrumentBtn}
                  title="Gán Proxy Pool hàng loạt"
                >
                  <span className="material-symbols-outlined text-[14px]">lan</span>
                  <span>Proxy</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Hairline Bar: 2 Calm Workspace Tabs + View Mode Toggle */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-white/[0.045] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleTabSwitch("fleet")}
              className={cn(
                "relative inline-flex items-center gap-2 overflow-hidden rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                activeTab === "fleet"
                  ? "border-sky-300/25 bg-sky-400/[0.10] text-sky-100"
                  : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">rocket_launch</span>
              <span>Hạm đội Tài khoản</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums leading-none",
                  activeTab === "fleet"
                    ? "bg-sky-300/15 text-sky-200"
                    : "bg-white/[0.06] text-slate-400"
                )}
              >
                {totalCount}
              </span>
              {activeTab === "fleet" && (
                <span
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-sky-300/80 via-indigo-400/60 to-transparent"
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleTabSwitch("models")}
              className={cn(
                "relative inline-flex items-center gap-2 overflow-hidden rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                activeTab === "models"
                  ? "border-sky-300/25 bg-sky-400/[0.10] text-sky-100"
                  : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
              )}
            >
              <span className="material-symbols-outlined text-[15px]">tune</span>
              <span>Cấu hình & Danh mục Model</span>
              {activeTab === "models" && (
                <span
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-sky-300/80 via-indigo-400/60 to-transparent"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          {activeTab === "fleet" && (
            <div className="flex items-center gap-2.5">
              {hydratingCount > 0 && (
                <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-sky-200/80">
                  <span className="size-1.5 rounded-full bg-sky-300/80 animate-pulse" />
                  <span>Đang nạp Fuel-Cell ({hydratingCount})</span>
                </span>
              )}

              <div className="flex items-center gap-0.5 rounded-xl border border-white/[0.10] bg-white/[0.045] p-0.5">
                <button
                  type="button"
                  onClick={() => handleSetViewMode("vault")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    viewMode === "vault"
                      ? "border-sky-300/40 bg-gradient-to-r from-sky-400/15 via-indigo-400/10 to-transparent text-sky-100 ring-1 ring-sky-300/25"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  )}
                  title="Chế độ Thẻ Khoang (Vault Hangar Cards)"
                >
                  <span className="material-symbols-outlined text-[15px]">grid_view</span>
                  <span>Thẻ Khoang</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetViewMode("tactical")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    viewMode === "tactical"
                      ? "border-sky-300/40 bg-gradient-to-r from-sky-400/15 via-indigo-400/10 to-transparent text-sky-100 ring-1 ring-sky-300/25"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  )}
                  title="Chế độ Bảng Chiến thuật (High-Density Matrix)"
                >
                  <span className="material-symbols-outlined text-[15px]">table_rows</span>
                  <span>Bảng Chiến thuật</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Workspace Tab 2: Custom Config & Model Catalog */}
      <div className={cn("flex flex-col gap-5", activeTab === "models" ? "block" : "hidden")}>
        <CustomConfigCard providerId="antigravity" />
        <ProviderModelsCard
          providerId={providerId}
          providerMeta={providerMeta}
          connections={connections}
          copied={copied}
          onCopy={copy}
          getCaps={getCaps}
          modelsState={modelsState}
          thinkingMode={thinkingMode}
          onOpenAddCustomModel={() => modalState.setShowAddCustomModel?.(true)}
        />
      </div>

      {/* Workspace Tab 1: Fleet Hangar */}
      <div className={cn("flex flex-col gap-4", activeTab === "fleet" ? "block" : "hidden")}>
          {/* Integrated Tactical Filter & Strategy Strip */}
          <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.10] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-3 backdrop-blur-xl sm:p-4 shadow-[inset_0_1px_0_rgba(186,230,253,0.10)]">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              {/* Search + Compact Tier Filter Chips */}
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                  <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-slate-400/80">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm email, tên, projectId..."
                    aria-label="Tìm kiếm tài khoản Antigravity"
                    className="w-full rounded-xl border border-white/[0.14] bg-white/[0.045] py-1.5 pl-8 pr-7 text-xs text-sky-100 placeholder:text-slate-500 focus-within:border-sky-300/50 focus:border-sky-300/50 focus:outline-none focus:ring-1 focus:ring-sky-300/25"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]">close</span>
                    </button>
                  )}
                </div>

                {/* Tier Filter Chips (core Tất cả/Pro/Pro Jiro/Plus/Free always visible) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {TIER_CHIP_DEFINITIONS.map((tab) => {
                    const count = tab.key === "all" ? totalCount : liveTierCounts[tab.key] || 0;
                    const active = antigravityTierFilter === tab.key;
                    if (!tab.alwaysShow && count === 0 && !active) {
                      return null;
                    }
                    const dotClass = tab.key !== "all" ? getTierFoilStyle(tab.key).dot : null;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() =>
                          startTransition(() => {
                            setAntigravityTierFilter(tab.key);
                          })
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "border-sky-300/35 bg-sky-400/[0.14] text-sky-100 shadow-[inset_0_1px_0_rgba(186,230,253,0.16)]"
                            : "border-white/[0.08] bg-white/[0.045] text-slate-300 hover:border-white/[0.15] hover:bg-white/[0.05] hover:text-slate-100"
                        )}
                      >
                        {dotClass && (
                          <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dotClass)} />
                        )}
                        <span>{tab.label}</span>
                        <span className="font-mono text-[10.5px] tabular-nums opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Quota Sort Segmented Control */}
                <div
                  className="inline-flex items-center rounded-xl border border-white/[0.09] bg-white/[0.045] p-0.5"
                  role="group"
                  aria-label="Sắp xếp tài khoản"
                >
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortBy === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        title={opt.title}
                        onClick={() =>
                          startTransition(() => {
                            setSortBy(opt.key);
                          })
                        }
                        className={cn(
                          "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                          active
                            ? "border-indigo-300/30 bg-indigo-400/[0.16] text-indigo-100"
                            : "border-transparent text-slate-400 hover:text-slate-200"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Routing Strategy Segmented Pill + Inline Sticky + Unified Soft Auto-Ping 5h Switch */}
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/[0.10] bg-white/[0.045] px-2.5 py-1.5">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleStrategyChange(null)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      !providerStrategy
                        ? "border-sky-300/25 bg-sky-400/[0.12] text-sky-100"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    )}
                  >
                    Ưu tiên
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStrategyChange("round-robin")}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      providerStrategy === "round-robin"
                        ? "border-sky-300/25 bg-sky-400/[0.12] text-sky-100"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    )}
                  >
                    Round-Robin
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStrategyChange("soonest-reset")}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      providerStrategy === "soonest-reset"
                        ? "border-sky-300/25 bg-sky-400/[0.12] text-sky-100"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    )}
                    title="Ưu tiên tài khoản có cửa sổ Quota reset sớm nhất; tài khoản cạn Quota xếp cuối"
                  >
                    Reset sớm nhất
                  </button>
                </div>

                {providerStrategy === "round-robin" && (
                  <div className="flex items-center gap-1.5 border-l border-white/[0.08] pl-2">
                    <span className="text-[11px] text-slate-400">Sticky:</span>
                    <input
                      type="number"
                      min={1}
                      value={providerStickyLimit}
                      onChange={(e) => actions.onStickyLimitChange?.(e.target.value)}
                      aria-label="Số lượt Sticky Round-Robin"
                      placeholder="1"
                      className="w-12 rounded-lg border border-white/[0.12] bg-white/[0.045] px-1.5 py-0.5 font-mono text-xs tabular-nums text-sky-100 focus:border-sky-300/50 focus:outline-none"
                    />
                  </div>
                )}

                <div
                  className="flex items-center gap-2 border-l border-white/[0.08] pl-2.5"
                  title="Tự động giữ nóng cửa sổ Quota 5h cho các tài khoản Antigravity (Opt-in)"
                >
                  <span className="whitespace-nowrap text-xs font-medium text-slate-400">Auto-Ping 5h</span>
                  <SoftToggle
                    checked={autoPing?.enabled === true}
                    onChange={actions.onToggleAutoPingEnabled}
                    ariaLabel="Bật Antigravity Auto-Ping 5h"
                  />
                </div>
              </div>
            </div>

            {/* Multi-select Batch Strip */}
            {totalCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-400 transition-colors hover:text-slate-200">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllConnections}
                      className="size-3.5 rounded border-white/20 accent-sky-300 focus:ring-sky-300/40"
                    />
                    <span>Chọn tất cả</span>
                  </label>

                  {selectedConnectionIds.length > 0 && (
                    <span className="rounded-full border border-sky-300/25 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-sky-200">
                      Đã chọn {selectedConnectionIds.length}
                    </span>
                  )}

                  {searchQuery.trim() && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      Hiển thị {displayedConnections.length}/{filteredConnections.length}
                    </span>
                  )}
                </div>

                {selectedConnectionIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    {proxyPools.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          playHudSound("click");
                          actions.onOpenBulkProxy?.();
                        }}
                        className="inline-flex h-6 items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[13px]">lan</span>
                        <span>Gán Proxy</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playHudSound("confirm");
                        actions.onBulkDelete?.();
                      }}
                      className="inline-flex h-6 items-center gap-1 rounded-lg border border-rose-300/25 bg-rose-400/12 px-2.5 text-[11px] font-medium text-rose-200 transition-colors hover:bg-rose-400/20 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]">delete</span>
                      <span>Xóa đã chọn ({selectedConnectionIds.length})</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Antigravity Feedback Toast Banner */}
          {antigravity.antigravityFeedback && (
            <div
              className={cn(
                "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs backdrop-blur-sm",
                antigravity.antigravityFeedback.type === "success"
                  ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200/90"
                  : "border-rose-300/25 bg-rose-400/10 text-rose-200/90"
              )}
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">
                  {antigravity.antigravityFeedback.type === "success" ? "check_circle" : "error"}
                </span>
                <span>{antigravity.antigravityFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={antigravity.clearFeedback}
                className="cursor-pointer hover:opacity-75"
                aria-label="Đóng thông báo"
              >
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            </div>
          )}

          {/* One-by-One Live Progress Strip */}
          {oneByOne.oneByOneSummary && (
            <div className="rounded-xl border border-white/[0.10] bg-white/[0.045] px-3.5 py-2.5 text-xs text-slate-300">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono tabular-nums">Tổng: {oneByOne.oneByOneSummary.total}</span>
                <span className="font-mono tabular-nums">Hoàn tất: {oneByOne.oneByOneSummary.completed}</span>
                <span className="font-mono tabular-nums text-emerald-200/85">
                  Thành công: {oneByOne.oneByOneSummary.passed}
                </span>
                <span className="font-mono tabular-nums text-rose-200/85">
                  Thất bại: {oneByOne.oneByOneSummary.failed}
                </span>
                {oneByOne.oneByOneSummary.stopped && <span className="text-amber-200/85">Đã dừng</span>}
                {oneByOne.oneByOneRunning && oneByOne.oneByOneCurrentConnectionId && (
                  <span className="text-sky-200/90">
                    Đang kiểm tra:{" "}
                    {connections.find((c) => c.id === oneByOne.oneByOneCurrentConnectionId)?.name ||
                      oneByOne.oneByOneCurrentConnectionId}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Fleet Accounts Display */}
          {totalCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/[0.14] bg-gradient-to-b from-[rgba(22,26,38,0.56)] to-[rgba(8,10,16,0.62)] shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] p-10 text-center backdrop-blur-xl">
              <div className="flex size-12 items-center justify-center rounded-2xl border border-sky-300/25 bg-sky-400/10 text-sky-200/90">
                <span className="material-symbols-outlined text-[24px]">lock</span>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-100">Chưa có tài khoản Antigravity nào trong khoang</p>
                <p className="mt-1 text-xs text-slate-400">
                  Kết nối tài khoản OAuth đầu tiên hoặc nhập hàng loạt từ JSON / cơ sở dữ liệu IDE.
                </p>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    actions.onTriggerOAuth?.();
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-400/14 px-3 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/22 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">lock</span>
                  <span>Kết nối OAuth</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playHudSound("click");
                    antigravity.setShowBulkImportAntigravity?.(true);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.10] bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">playlist_add</span>
                  <span>Nhập hàng loạt</span>
                </button>
              </div>
            </div>
          ) : displayedConnections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[rgba(22,26,38,0.56)] to-[rgba(8,10,16,0.62)] p-10 text-center backdrop-blur-xl">
              <div className="mx-auto mb-2.5 flex size-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-slate-400">
                <span className="material-symbols-outlined text-[22px]">filter_alt_off</span>
              </div>
              <p className="text-sm font-medium text-slate-100">Không tìm thấy tài khoản khớp bộ lọc</p>
              <p className="mt-1 text-xs text-slate-400">
                Thử xóa từ khóa tìm kiếm hoặc chuyển về tab Tất cả.
              </p>
              <div className="mt-3 flex items-center justify-center gap-3">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="cursor-pointer text-xs font-medium text-sky-200/90 hover:underline"
                  >
                    Xóa tìm kiếm
                  </button>
                )}
                {antigravityTierFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setAntigravityTierFilter("all")}
                    className="cursor-pointer text-xs font-medium text-indigo-200/90 hover:underline"
                  >
                    Hiển thị tất cả gói
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === "vault" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {displayedConnections.map((conn) => {
                const origIndex = origIndexById.get(conn.id) ?? -1;
                const disablePriorityMove =
                  antigravityTierFilter !== "all" || Boolean(searchQuery.trim()) || sortBy !== "default";
                return (
                  <AntigravityAccountCard
                    key={conn.id}
                    mode="vault"
                    connection={conn}
                    rowIndex={origIndex >= 0 ? origIndex : 0}
                    isFirst={origIndex <= 0 || disablePriorityMove}
                    isLast={origIndex >= connections.length - 1 || disablePriorityMove}
                    isSelected={selectedSet.has(conn.id)}
                    onToggleSelect={() => toggleSelectConnection(conn.id)}
                    proxyPools={proxyPools}
                    activeClients={antigravity.activeClients}
                    onActiveClientsChange={antigravity.setActiveClients}
                    quotaEntry={quotaDataMap[conn.id] || null}
                    isQuotaLoading={Boolean(quotaLoadingMap[conn.id])}
                    oneByOneStatus={oneByOne.oneByOneResults?.[conn.id] || null}
                    autoPing={buildAutoPingProp(conn)}
                    nowMs={nowMs}
                    onMoveUp={() => origIndex > 0 && actions.onSwapPriority?.(origIndex, origIndex - 1)}
                    onMoveDown={() =>
                      origIndex < connections.length - 1 && actions.onSwapPriority?.(origIndex, origIndex + 1)
                    }
                    onToggleActive={(isActive) => actions.onToggleActive?.(conn.id, isActive)}
                    onToggleHidden={(isHidden) => actions.onToggleHidden?.(conn.id, isHidden)}
                    onUpdateProxy={(proxyPoolId) => actions.onUpdateProxy?.(conn.id, proxyPoolId)}
                    onEdit={() => actions.onEditConnection?.(conn)}
                    onDelete={() => actions.onDeleteConnection?.(conn.id)}
                    onRefresh={actions.onRefresh}
                  />
                );
              })}
            </div>
          ) : (
            <div
              ref={tacticalTableRef}
              className="max-h-[500px] overflow-x-auto overflow-y-auto rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] shadow-[0_16px_36px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.12)] custom-scrollbar"
            >
              <table className="w-full min-w-[840px] table-auto border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#0e121e]">
                  <tr className="border-b border-white/[0.12] bg-gradient-to-r from-sky-500/12 via-indigo-500/12 to-transparent text-[11px] font-medium text-sky-200/90">
                    <th className="w-7 px-1 py-2.5 text-center">Chọn</th>
                    <th className="w-8 px-1 py-2.5 font-mono">#</th>
                    <th className="min-w-[150px] max-w-[172px] px-1.5 py-2.5">Tài khoản &amp; Gói</th>
                    <th className="w-[82px] px-1 py-2.5">Trạng thái</th>
                    <th className="w-[138px] px-1.5 py-2.5 whitespace-nowrap">Gemini (5h / 7d)</th>
                    <th className="w-[138px] px-1.5 py-2.5 whitespace-nowrap">Claude (5h / 7d)</th>
                    <th className="w-10 px-1 py-2.5 text-center">Proxy</th>
                    <th className="px-1.5 py-2.5 text-right whitespace-nowrap">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {tacticalTopSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={8}
                        style={{
                          height: tacticalTopSpacer,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  )}
                  {displayedConnections
                    .slice(tacticalStartIndex, tacticalEndIndex)
                    .map((conn) => {
                      const origIndex = origIndexById.get(conn.id) ?? -1;
                      const disablePriorityMove =
                        antigravityTierFilter !== "all" || Boolean(searchQuery.trim()) || sortBy !== "default";
                      return (
                        <AntigravityAccountCard
                          key={conn.id}
                          mode="tactical"
                          connection={conn}
                          rowIndex={origIndex >= 0 ? origIndex : 0}
                          isFirst={origIndex <= 0 || disablePriorityMove}
                          isLast={origIndex >= connections.length - 1 || disablePriorityMove}
                          isSelected={selectedSet.has(conn.id)}
                          onToggleSelect={() => toggleSelectConnection(conn.id)}
                          proxyPools={proxyPools}
                          activeClients={antigravity.activeClients}
                          onActiveClientsChange={antigravity.setActiveClients}
                          quotaEntry={quotaDataMap[conn.id] || null}
                          isQuotaLoading={Boolean(quotaLoadingMap[conn.id])}
                          oneByOneStatus={oneByOne.oneByOneResults?.[conn.id] || null}
                          autoPing={buildAutoPingProp(conn)}
                          nowMs={nowMs}
                          onMoveUp={() => origIndex > 0 && actions.onSwapPriority?.(origIndex, origIndex - 1)}
                          onMoveDown={() =>
                            origIndex < connections.length - 1 && actions.onSwapPriority?.(origIndex, origIndex + 1)
                          }
                          onToggleActive={(isActive) => actions.onToggleActive?.(conn.id, isActive)}
                          onToggleHidden={(isHidden) => actions.onToggleHidden?.(conn.id, isHidden)}
                          onUpdateProxy={(proxyPoolId) => actions.onUpdateProxy?.(conn.id, proxyPoolId)}
                          onEdit={() => actions.onEditConnection?.(conn)}
                          onDelete={() => actions.onDeleteConnection?.(conn.id)}
                          onRefresh={actions.onRefresh}
                        />
                      );
                    })}
                  {tacticalBottomSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={8}
                        style={{
                          height: tacticalBottomSpacer,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
  );
}

AntigravityFleetHangar.propTypes = {
  providerId: PropTypes.string,
  providerMeta: PropTypes.object.isRequired,
  connections: PropTypes.array.isRequired,
  filteredConnections: PropTypes.array.isRequired,
  proxyPools: PropTypes.array.isRequired,
  tierCounts: PropTypes.object.isRequired,
  antigravityTierFilter: PropTypes.string.isRequired,
  setAntigravityTierFilter: PropTypes.func.isRequired,
  selectedConnectionIds: PropTypes.array.isRequired,
  allFilteredSelected: PropTypes.bool.isRequired,
  toggleSelectConnection: PropTypes.func.isRequired,
  toggleSelectAllConnections: PropTypes.func.isRequired,
  providerStrategy: PropTypes.string,
  providerStickyLimit: PropTypes.string.isRequired,
  thinkingMode: PropTypes.string,
  autoPing: PropTypes.object.isRequired,
  oneByOne: PropTypes.object.isRequired,
  antigravity: PropTypes.object.isRequired,
  modelsState: PropTypes.object.isRequired,
  modalState: PropTypes.object.isRequired,
  copied: PropTypes.string,
  copy: PropTypes.func,
  getCaps: PropTypes.func,
  actions: PropTypes.object.isRequired,
};
