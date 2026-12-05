"use client";

import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from "react";
import { getAntigravityEffectiveTier } from "@/shared/utils/antigravityTier";
import {
  getCachedData,
  setCachedData,
  fetchWithCache,
  fetchJson,
  invalidateCache,
} from "@/shared/utils/swrCache";
import useSettingsStore from "@/store/settingsStore";
import { getProviderMeta } from "../utils/providerMeta";
import { useProviderSettings } from "./useProviderSettings";

const PROVIDERS_CACHE_KEY = "/api/providers";
const NODES_CACHE_KEY = "/api/provider-nodes";
const PROXY_POOLS_CACHE_KEY = "/api/proxy-pools?isActive=true";
const PROVIDER_DETAIL_TTL_MS = 15000;
const PROVIDER_SESSION_PREFIX = "9r_provider_conns:";
const PROVIDER_SESSION_EVENT = "9r-provider-conns-cache";
const providerSessionMap = new Map();

function readProviderSessionCache(providerId) {
  if (!providerId) return null;
  if (providerSessionMap.has(providerId)) return providerSessionMap.get(providerId);
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${PROVIDER_SESSION_PREFIX}${providerId}`);
    const parsed = raw ? JSON.parse(raw) : null;
    providerSessionMap.set(providerId, parsed);
    return parsed;
  } catch {
    providerSessionMap.set(providerId, null);
    return null;
  }
}

function writeProviderSessionCache(providerId, list) {
  if (!providerId || !Array.isArray(list) || typeof window === "undefined") return;
  providerSessionMap.set(providerId, list);
  try {
    window.sessionStorage.setItem(`${PROVIDER_SESSION_PREFIX}${providerId}`, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(PROVIDER_SESSION_EVENT, { detail: providerId }));
  } catch {
    /* ignore storage quota errors */
  }
}

function getServerProviderSessionSnapshot() {
  return null;
}

function patchCachedProviderConnections(providerId, transformProviderList) {
  const cached = getCachedData(PROVIDERS_CACHE_KEY);
  if (!cached || !Array.isArray(cached.connections)) return;
  const others = cached.connections.filter((c) => c.provider !== providerId);
  const currentForProvider = cached.connections.filter((c) => c.provider === providerId);
  const updatedForProvider = transformProviderList(currentForProvider);
  setCachedData(PROVIDERS_CACHE_KEY, {
    ...cached,
    connections: [...others, ...updatedForProvider],
  });
}

/**
 * Manage provider connections, compatible node config, Antigravity tier filtering,
 * selection state, and connection CRUD operations.
 * @param {{ providerId: string }} params
 */
export function useProviderConnections({ providerId }) {
  const cachedProviders = getCachedData(PROVIDERS_CACHE_KEY);
  const cachedNodes = getCachedData(NODES_CACHE_KEY);
  const cachedProxyPools = getCachedData(PROXY_POOLS_CACHE_KEY);

  const subscribeSession = useCallback(
    (cb) => {
      if (typeof window === "undefined") return () => {};
      const handler = (e) => {
        if (!e?.detail || e.detail === providerId) cb();
      };
      window.addEventListener(PROVIDER_SESSION_EVENT, handler);
      return () => window.removeEventListener(PROVIDER_SESSION_EVENT, handler);
    },
    [providerId]
  );
  const getSessionSnapshot = useCallback(() => readProviderSessionCache(providerId), [providerId]);
  const sessionCachedConnections = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerProviderSessionSnapshot
  );

  const [connectionsState, setConnections] = useState(() =>
    (cachedProviders?.connections || []).filter((c) => c.provider === providerId)
  );
  const [loadingState, setLoading] = useState(() => cachedProviders === undefined);
  const [providerNode, setProviderNode] = useState(() =>
    (cachedNodes?.nodes || []).find((entry) => entry.id === providerId) || null
  );
  const [proxyPools, setProxyPools] = useState(() => cachedProxyPools?.proxyPools || []);
  const [antigravityTierFilter, setAntigravityTierFilter] = useState("all");
  const [rawSelectedIds, setRawSelectedIds] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const settings = useProviderSettings({ providerId });
  const { syncSettingsFromData } = settings;

  const providerMeta = useMemo(
    () => getProviderMeta(providerId, providerNode),
    [providerId, providerNode]
  );
  const { isCompatible } = providerMeta;

  const useSessionFallback = loadingState && cachedProviders === undefined && Array.isArray(sessionCachedConnections);
  const connections = useSessionFallback ? sessionCachedConnections : connectionsState;
  const loading = loadingState && !useSessionFallback && !providerMeta.providerInfo;

  const fetchConnections = useCallback(async (options = {}) => {
    const force =
      options && typeof options === "object" && "force" in options
        ? Boolean(options.force)
        : true;

    try {
      const [connectionsData, nodesData, proxyPoolsData, settingsData] = await Promise.all([
        fetchWithCache(PROVIDERS_CACHE_KEY, () => fetchJson(PROVIDERS_CACHE_KEY), {
          ttlMs: PROVIDER_DETAIL_TTL_MS,
          force,
        }).catch(() => null),
        fetchWithCache(NODES_CACHE_KEY, () => fetchJson(NODES_CACHE_KEY), {
          ttlMs: PROVIDER_DETAIL_TTL_MS,
          force,
        }).catch(() => null),
        fetchWithCache(PROXY_POOLS_CACHE_KEY, () => fetchJson(PROXY_POOLS_CACHE_KEY), {
          ttlMs: PROVIDER_DETAIL_TTL_MS,
          force,
        }).catch(() => null),
        useSettingsStore.getState().fetchSettings({ force }).catch(() => null),
      ]);

      if (connectionsData?.connections) {
        const filtered = connectionsData.connections.filter((c) => c.provider === providerId);
        setConnections(filtered);
        writeProviderSessionCache(providerId, filtered);
      }
      if (proxyPoolsData?.proxyPools) {
        setProxyPools(proxyPoolsData.proxyPools);
      }

      syncSettingsFromData(settingsData || {});

      if (nodesData?.nodes) {
        let node = nodesData.nodes.find((entry) => entry.id === providerId) || null;
        if (!node && isCompatible) {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 150));
            const retryRes = await fetch("/api/provider-nodes", { cache: "no-store" });
            if (!retryRes.ok) continue;
            const retryData = await retryRes.json();
            if (retryData?.nodes) {
              setCachedData(NODES_CACHE_KEY, retryData);
              node = retryData.nodes.find((entry) => entry.id === providerId) || null;
              if (node) break;
            }
          }
        }
        setProviderNode(node);
      }
    } catch (error) {
      console.log("Error fetching connections:", error);
    } finally {
      setLoading(false);
    }
  }, [providerId, isCompatible, syncSettingsFromData]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) fetchConnections({ force: false });
    });
    return () => {
      cancelled = true;
    };
  }, [fetchConnections]);

  const handleUpdateNode = useCallback(async (formData) => {
    try {
      const res = await fetch(`/api/provider-nodes/${providerId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (res.ok) {
        setProviderNode(data.node);
        invalidateCache(NODES_CACHE_KEY);
        await fetchConnections({ force: true });
        return true;
      }
    } catch (error) {
      console.log("Error updating provider node:", error);
    }
    return false;
  }, [providerId, fetchConnections]);

  const handleDeleteNode = useCallback((isAnthropic, onDeleted) => {
    setConfirmState({
      title: "Delete Compatible Node",
      message: `Delete this ${isAnthropic ? "Anthropic" : "OpenAI"} Compatible node?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/provider-nodes/${providerId}`, { method: "DELETE" });
          if (res.ok) {
            invalidateCache(NODES_CACHE_KEY);
            onDeleted();
          }
        } catch (error) {
          console.log("Error deleting provider node:", error);
        }
      },
    });
  }, [providerId]);

  const handleDelete = useCallback((id) => {
    setConfirmState({
      title: "Delete Connection",
      message: "Delete this connection?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
          if (res.ok) {
            setConnections((prev) => prev.filter((c) => c.id !== id));
            patchCachedProviderConnections(providerId, (list) => list.filter((c) => c.id !== id));
          }
        } catch (error) {
          console.log("Error deleting connection:", error);
        }
      },
    });
  }, [providerId]);

  const selectedConnectionIds = useMemo(() => {
    const validSet = new Set(connections.map((c) => c.id));
    return rawSelectedIds.filter((id) => validSet.has(id));
  }, [rawSelectedIds, connections]);

  const handleBulkDelete = useCallback(() => {
    const count = selectedConnectionIds.length;
    if (count === 0) return;
    const idsToDelete = [...selectedConnectionIds];
    setConfirmState({
      title: `Delete ${count} Connection${count > 1 ? "s" : ""}`,
      message: `Delete ${count} connection${count > 1 ? "s" : ""}? This cannot be undone.`,
      onConfirm: async () => {
        setConfirmState(null);
        let failed = 0;
        for (const id of idsToDelete) {
          try {
            const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
            if (!res.ok) failed += 1;
          } catch (error) {
            console.log("Error deleting connection:", error);
            failed += 1;
          }
        }
        setConnections((prev) => prev.filter((c) => !idsToDelete.includes(c.id)));
        patchCachedProviderConnections(providerId, (list) =>
          list.filter((c) => !idsToDelete.includes(c.id))
        );
        setRawSelectedIds([]);
        if (failed > 0) alert(`Deleted ${idsToDelete.length - failed} connection(s), ${failed} failed.`);
      },
    });
  }, [providerId, selectedConnectionIds]);

  const handleSaveApiKey = useCallback(async (formData) => {
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, ...formData }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        invalidateCache(PROVIDERS_CACHE_KEY);
        await fetchConnections({ force: true });
        return { ok: true, error: "" };
      }
      return { ok: false, error: data?.error || "Failed to save connection" };
    } catch (error) {
      console.log("Error saving connection:", error);
      return { ok: false, error: "Failed to save connection" };
    }
  }, [providerId, fetchConnections]);

  const handleUpdateConnection = useCallback(async (connectionId, formData) => {
    try {
      const res = await fetch(`/api/providers/${connectionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        invalidateCache(PROVIDERS_CACHE_KEY);
        await fetchConnections({ force: true });
        return true;
      }
    } catch (error) {
      console.log("Error updating connection:", error);
    }
    return false;
  }, [fetchConnections]);

  const handleUpdateConnectionStatus = useCallback(async (id, isActive) => {
    let prevActive;
    setConnections((current) => {
      const match = current.find((c) => c.id === id);
      prevActive = match ? match.isActive : !isActive;
      return current.map((c) => (c.id === id ? { ...c, isActive } : c));
    });
    patchCachedProviderConnections(providerId, (list) => list.map((c) => (c.id === id ? { ...c, isActive } : c)));

    const rollback = () => {
      setConnections((curr) => curr.map((c) => (c.id === id ? { ...c, isActive: prevActive } : c)));
      patchCachedProviderConnections(providerId, (list) => list.map((c) => (c.id === id ? { ...c, isActive: prevActive } : c)));
    };

    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (!res.ok) {
        rollback();
      }
    } catch (error) {
      console.log("Error updating connection status:", error);
      rollback();
    }
  }, [providerId]);

  const handleUpdateConnectionHidden = useCallback(async (id, isHidden) => {
    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isHidden }),
      });
      if (res.ok) {
        const updater = (list) => list.map((c) => (c.id === id ? { ...c, isHidden } : c));
        setConnections(updater);
        patchCachedProviderConnections(providerId, updater);
      }
    } catch (error) {
      console.log("Error updating connection hidden state:", error);
    }
  }, [providerId]);

  const handleUpdateConnectionProxy = useCallback(async (id, proxyPoolId) => {
    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proxyPoolId: proxyPoolId || null }),
      });
      if (res.ok) {
        const updater = (list) =>
          list.map((c) =>
            c.id === id
              ? { ...c, providerSpecificData: { ...c.providerSpecificData, proxyPoolId: proxyPoolId || null } }
              : c
          );
        setConnections(updater);
        patchCachedProviderConnections(providerId, updater);
      }
    } catch (error) {
      console.log("Error updating proxy:", error);
    }
  }, [providerId]);

  const handleSwapPriority = useCallback(async (index1, index2) => {
    const newConnections = [...connections];
    newConnections[index1] = { ...connections[index2], priority: index1 };
    newConnections[index2] = { ...connections[index1], priority: index2 };
    setConnections(newConnections);
    patchCachedProviderConnections(providerId, () => newConnections);

    try {
      await Promise.all([
        fetch(`/api/providers/${newConnections[index1].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index1 }),
        }),
        fetch(`/api/providers/${newConnections[index2].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index2 }),
        }),
      ]);
    } catch (error) {
      console.log("Error swapping priority:", error);
      await fetchConnections({ force: true });
    }
  }, [connections, providerId, fetchConnections]);

  const tierCounts = useMemo(() => {
    const counts = { all: connections.length, pro: 0, plus: 0, pro_jiro: 0, ultra: 0, enterprise: 0, free: 0 };
    for (const c of connections) {
      const t = getAntigravityEffectiveTier(c);
      if (t === "pro") counts.pro += 1;
      else if (t === "plus") counts.plus += 1;
      else if (t === "pro_jiro") counts.pro_jiro += 1;
      else if (t === "ultra") counts.ultra += 1;
      else if (t === "enterprise") counts.enterprise += 1;
      else counts.free += 1;
    }
    return counts;
  }, [connections]);

  const filteredConnections = useMemo(() => {
    if (providerId !== "antigravity" || antigravityTierFilter === "all") return connections;
    return connections.filter((c) => getAntigravityEffectiveTier(c) === antigravityTierFilter);
  }, [connections, providerId, antigravityTierFilter]);

  const allFilteredSelected =
    filteredConnections.length > 0 &&
    filteredConnections.every((conn) => selectedConnectionIds.includes(conn.id));

  const toggleSelectConnection = useCallback((connectionId) => {
    setRawSelectedIds((prev) =>
      prev.includes(connectionId) ? prev.filter((id) => id !== connectionId) : [...prev, connectionId]
    );
  }, []);

  const toggleSelectAllConnections = useCallback(() => {
    if (allFilteredSelected) {
      const filteredIdSet = new Set(filteredConnections.map((c) => c.id));
      setRawSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
      return;
    }
    setRawSelectedIds((prev) => [...new Set([...prev, ...filteredConnections.map((c) => c.id)])]);
  }, [allFilteredSelected, filteredConnections]);

  return {
    connections,
    loading,
    providerNode,
    proxyPools,
    providerMeta,
    ...settings,
    antigravityTierFilter,
    setAntigravityTierFilter,
    tierCounts,
    filteredConnections,
    selectedConnectionIds,
    allFilteredSelected,
    confirmState,
    setConfirmState,
    fetchConnections,
    handleUpdateNode,
    handleDeleteNode,
    handleDelete,
    handleBulkDelete,
    handleSaveApiKey,
    handleUpdateConnection,
    handleUpdateConnectionStatus,
    handleUpdateConnectionHidden,
    handleUpdateConnectionProxy,
    handleSwapPriority,
    toggleSelectConnection,
    toggleSelectAllConnections,
  };
}
