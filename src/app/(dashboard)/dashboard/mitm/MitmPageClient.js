"use client";

import { useState, useEffect, useMemo, useCallback, startTransition } from "react";
import { MITM_TOOLS } from "@/shared/constants/cliTools";
import { TOOL_HOSTS } from "@/shared/constants/mitmToolHosts";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider } from "@/shared/constants/providers";
import { MitmServerCard, MitmToolCard } from "@/app/(dashboard)/dashboard/cli-tools/components";
import { playHudSound } from "@/shared/utils/hudAudio";
import useSettingsStore from "@/store/settingsStore";
import { getCachedData, setCachedData, fetchWithCache, fetchJson, invalidateCache } from "@/shared/utils/swrCache";
import MitmFlowCircuit from "./MitmFlowCircuit";

function safePlayHudSound(type) {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      playHudSound(type);
    } catch {
      // non-blocking audio cue
    }
  });
}

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";
const MITM_STATUS_CACHE_KEY = "/api/cli-tools/antigravity-mitm";
const MITM_STATUS_DEFAULT = {
  running: false,
  mode: "off",
  bypass: false,
  certExists: false,
  dnsStatus: {},
  hasCachedPassword: false,
  guardianAlive: false,
  routerHealthy: true,
  orphanedHosts: false,
  fallbackOn429: false,
  recentBridgeEvents: [],
  mappingHealth: null,
};
const MITM_DATA_TTL_MS = 30000;

export default function MitmPageClient() {
  const cachedStatus = getCachedData(MITM_STATUS_CACHE_KEY);
  const [connections, setConnections] = useState(() => getCachedData("/api/providers")?.connections || []);
  const [apiKeys, setApiKeys] = useState(() => getCachedData("/api/keys")?.keys || []);
  const [modelAliases, setModelAliases] = useState(() => getCachedData("/api/models/alias")?.aliases || {});
  const [combos, setCombos] = useState(() => getCachedData("/api/combos")?.combos || []);
  const [cloudEnabled, setCloudEnabled] = useState(() => useSettingsStore.getState().settings?.cloudEnabled || false);
  const [selectedTool, setSelectedTool] = useState("antigravity");
  const [mitmStatus, setMitmStatus] = useState(() => cachedStatus || MITM_STATUS_DEFAULT);
  const [mitmRouterBaseUrl, setMitmRouterBaseUrl] = useState(
    () => cachedStatus?.mitmRouterBaseUrl || DEFAULT_MITM_ROUTER_BASE
  );
  const [routerUrlDirty, setRouterUrlDirty] = useState(false);
  const [selectedApiKey, setSelectedApiKey] = useState(() => getCachedData("/api/keys")?.keys?.[0]?.key || "");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modeSwitching, setModeSwitching] = useState(false);
  const [mappingStats, setMappingStats] = useState(null);

  const loadWorkspaceData = useCallback(async ({ force = false } = {}) => {
    const opts = { ttlMs: MITM_DATA_TTL_MS, force };
    await Promise.all([
      fetchWithCache("/api/providers", () => fetchJson("/api/providers"), opts)
        .then((data) => {
          if (data) setConnections(data.connections || []);
        })
        .catch(() => {}),
      fetchWithCache("/api/keys", () => fetchJson("/api/keys"), opts)
        .then((data) => {
          if (data) setApiKeys(data.keys || []);
        })
        .catch(() => {}),
      fetchWithCache("/api/models/alias", () => fetchJson("/api/models/alias"), opts)
        .then((data) => {
          if (data) setModelAliases(data.aliases || {});
        })
        .catch(() => {}),
      fetchWithCache("/api/combos", () => fetchJson("/api/combos"), opts)
        .then((data) => {
          if (data) setCombos(data.combos || []);
        })
        .catch(() => {}),
    ]);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      loadWorkspaceData();
    });

    let cancelled = false;
    useSettingsStore
      .getState()
      .fetchSettings()
      .then((data) => {
        if (!cancelled && data) setCloudEnabled(data.cloudEnabled || false);
      })
      .catch(() => {});

    let lastFocusRefresh = 0;
    const FOCUS_THROTTLE_MS = 20000;

    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh >= FOCUS_THROTTLE_MS) {
        lastFocusRefresh = now;
        loadWorkspaceData({ force: false });
      }
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastFocusRefresh >= FOCUS_THROTTLE_MS) {
          lastFocusRefresh = now;
          loadWorkspaceData({ force: false });
        }
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadWorkspaceData]);

  const activeProviders = useMemo(
    () => connections.filter((c) => c.isActive !== false),
    [connections]
  );

  const hasActiveProviders = useMemo(
    () =>
      activeProviders.some(
        (conn) =>
          getModelsByProviderId(conn.provider).length > 0 ||
          isOpenAICompatibleProvider(conn.provider) ||
          isAnthropicCompatibleProvider(conn.provider)
      ) || combos.length > 0,
    [activeProviders, combos]
  );

  const handleStatusChange = useCallback(
    (nextStatus) => {
      setMitmStatus(nextStatus);
      if (nextStatus?.mitmRouterBaseUrl && !routerUrlDirty) {
        setMitmRouterBaseUrl(nextStatus.mitmRouterBaseUrl);
      }
    },
    [routerUrlDirty]
  );

  const handleRouterBaseUrlChange = useCallback((val) => {
    setRouterUrlDirty(true);
    setMitmRouterBaseUrl(val);
  }, []);

  const handleDnsChange = useCallback((data) => {
    setMitmStatus((prev) => {
      const next = { ...prev, dnsStatus: data.dnsStatus ?? prev.dnsStatus };
      setCachedData(MITM_STATUS_CACHE_KEY, next);
      return next;
    });
  }, []);

  const handleMappingStatsChange = useCallback((stats) => {
    setMappingStats(stats);
  }, []);

  const isRunning = Boolean(mitmStatus?.running);
  const mode = mitmStatus?.mode || (isRunning ? (mitmStatus?.bypass ? "bypass" : "intercept") : "off");

  const handleToggleMode = useCallback(async () => {
    if (!isRunning || modeSwitching) return;
    const prevMode = mode;
    const nextMode = mode === "bypass" ? "intercept" : "bypass";
    setModeSwitching(true);
    safePlayHudSound("click");

    // Optimistic UI update
    setMitmStatus((prev) => {
      const updated = {
        ...prev,
        mode: nextMode,
        bypass: nextMode === "bypass",
      };
      setCachedData(MITM_STATUS_CACHE_KEY, updated);
      return updated;
    });

    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-mode", mode: nextMode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMitmStatus((prev) => {
          const finalStatus = {
            ...prev,
            mode: nextMode,
            bypass: nextMode === "bypass",
            running: data.running ?? prev.running,
          };
          setCachedData(MITM_STATUS_CACHE_KEY, finalStatus);
          return finalStatus;
        });
        invalidateCache(MITM_STATUS_CACHE_KEY);
        safePlayHudSound("confirm");
      } else {
        // Rollback
        setMitmStatus((prev) => {
          const reverted = {
            ...prev,
            mode: prevMode,
            bypass: prevMode === "bypass",
          };
          setCachedData(MITM_STATUS_CACHE_KEY, reverted);
          return reverted;
        });
        safePlayHudSound("alert");
      }
    } catch {
      // Rollback
      setMitmStatus((prev) => {
        const reverted = {
          ...prev,
          mode: prevMode,
          bypass: prevMode === "bypass",
        };
        setCachedData(MITM_STATUS_CACHE_KEY, reverted);
        return reverted;
      });
      safePlayHudSound("alert");
    } finally {
      setModeSwitching(false);
    }
  }, [isRunning, mode, modeSwitching]);

  // Pin Antigravity first among MITM targets
  const mitmTools = useMemo(
    () =>
      Object.entries(MITM_TOOLS).sort(([a], [b]) => {
        if (a === "antigravity") return -1;
        if (b === "antigravity") return 1;
        return 0;
      }),
    []
  );

  const activeToolEntry = useMemo(
    () => mitmTools.find(([id]) => id === selectedTool) || mitmTools[0] || null,
    [mitmTools, selectedTool]
  );

  const activeToolId = activeToolEntry?.[0] || "antigravity";
  const activeToolObj = activeToolEntry?.[1] || null;
  const activeToolDomain =
    TOOL_HOSTS[activeToolId]?.[0] ||
    activeToolObj?.mitmDomain ||
    "daily-cloudcode-pa.googleapis.com";

  const toolTabsConfig = useMemo(
    () => ({
      tools: mitmTools,
      selectedToolId: activeToolId,
      dnsStatus: mitmStatus?.dnsStatus || {},
      onSelectTool: (toolId) => {
        startTransition(() => {
          setSelectedTool(toolId);
        });
      },
    }),
    [mitmTools, activeToolId, mitmStatus?.dnsStatus]
  );

  const certTrusted = Boolean(mitmStatus?.certTrusted);
  const autoFailSafe = mitmStatus?.autoFailSafe !== false;
  const fallbackOn429 = Boolean(mitmStatus?.fallbackOn429);
  const guardianAlive = Boolean(mitmStatus?.guardianAlive);
  const routerHealthy = mitmStatus?.routerHealthy !== false;
  const orphanedHosts = Boolean(mitmStatus?.orphanedHosts);
  const activeDnsToolsCount = Object.values(mitmStatus?.dnsStatus || {}).filter(Boolean).length;
  const antigravityDnsActive = Boolean(mitmStatus?.dnsStatus?.antigravity);
  const activeToolDnsActive = Boolean(mitmStatus?.dnsStatus?.[activeToolId]);
  const recentBridgeEventsCount = Array.isArray(mitmStatus?.recentBridgeEvents)
    ? mitmStatus.recentBridgeEvents.length
    : 0;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 transform-gpu">
      {/* 1. Top Calm Control Bar + Orphaned Hosts Rescue + Collapsible Configuration & Diagnostics Drawer */}
      <MitmServerCard
        mode="ribbon"
        apiKeys={apiKeys}
        cloudEnabled={cloudEnabled}
        status={mitmStatus}
        onStatusChange={handleStatusChange}
        mitmRouterBaseUrl={mitmRouterBaseUrl}
        onRouterBaseUrlChange={handleRouterBaseUrlChange}
        selectedApiKey={selectedApiKey}
        onSelectedApiKeyChange={setSelectedApiKey}
        drawerOpen={drawerOpen}
        onToggleDrawer={() => {
          startTransition(() => {
            setDrawerOpen((prev) => !prev);
          });
        }}
      />

      {/* 2. Prominent Full-Width Interactive Luminous Glass Optical Circuit Showcase */}
      <MitmFlowCircuit
        isRunning={isRunning}
        mode={mode}
        certTrusted={certTrusted}
        activeDnsToolsCount={activeDnsToolsCount}
        toolsCount={mitmTools.length}
        antigravityDnsActive={antigravityDnsActive}
        activeToolName={activeToolObj?.name || "Antigravity 2.0"}
        activeToolDomain={activeToolDomain}
        activeToolDnsActive={activeToolDnsActive}
        mappedModelsCount={mappingStats?.toolId === activeToolId ? mappingStats.mapped : null}
        totalModelsCount={mappingStats?.toolId === activeToolId ? mappingStats.total : null}
        activeProvidersCount={activeProviders.length}
        combosCount={combos.length}
        guardianAlive={guardianAlive}
        routerHealthy={routerHealthy}
        autoFailSafe={autoFailSafe}
        fallbackOn429={fallbackOn429}
        h2={mitmStatus?.h2 !== false}
        orphanedHosts={orphanedHosts}
        recentBridgeEventsCount={recentBridgeEventsCount}
        onFocusTool={(toolId) => {
          startTransition(() => {
            setSelectedTool(toolId);
          });
        }}
        onToggleMode={handleToggleMode}
        onOpenDrawer={() => {
          startTransition(() => {
            setDrawerOpen(true);
          });
        }}
      />

      {/* 3. Breathable Unified Model Mapping Panel (Underline Tool Tabs + Soft DNS Switch + Patchbay Rows) */}
      {activeToolEntry && (
        <MitmToolCard
          key={activeToolEntry[0]}
          tool={activeToolEntry[1]}
          embedded
          isExpanded
          toolTabs={toolTabsConfig}
          serverRunning={mitmStatus.running}
          dnsActive={mitmStatus.dnsStatus?.[activeToolEntry[0]] || false}
          hasCachedPassword={mitmStatus.hasCachedPassword || false}
          needsSudoPassword={mitmStatus.needsSudoPassword !== false}
          isWin={mitmStatus.isWin === true}
          apiKeys={apiKeys}
          activeProviders={activeProviders}
          hasActiveProviders={hasActiveProviders}
          modelAliases={modelAliases}
          combos={combos}
          cloudEnabled={cloudEnabled}
          mappingHealth={activeToolEntry[0] === "antigravity" ? mitmStatus.mappingHealth : null}
          onDnsChange={handleDnsChange}
          onMappingStatsChange={handleMappingStatsChange}
        />
      )}
    </div>
  );
}