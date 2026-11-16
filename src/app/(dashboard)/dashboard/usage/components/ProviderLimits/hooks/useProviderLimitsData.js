"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  CONNECTIONS_PAGE_SIZE,
  QUOTA_CACHE_KEY,
  parseQuotaData,
  sortVisibleConnections,
  getSafePagination,
  getSafeTotals,
  getPaginationPageValue,
  getProviderOptions,
  getQuotaCache,
  setQuotaCache,
  getQuotaVisibilityKey,
} from "../utils";

function toggleProviderHiddenQuota(previous, provider, quota, shouldHide) {
  const key = getQuotaVisibilityKey(quota);
  if (!provider || !key) return null;

  const providerVisibility = previous[provider] || {};
  const hidden = new Set(providerVisibility.hidden || []);
  if (shouldHide) {
    hidden.add(key);
  } else {
    hidden.delete(key);
  }

  if (provider === "antigravity") {
    const isGeminiFamily = key === "gemini" || key === "gemini_session" || key === "gemini_weekly";
    const isClaudeFamily = key === "claude" || key === "claude_gpt_session" || key === "claude_gpt_weekly";

    if (!shouldHide) {
      if (isGeminiFamily) {
        hidden.delete("gemini");
        hidden.delete("gemini_session");
        hidden.delete("gemini_weekly");
        for (const k of hidden) {
          if (k.startsWith("gemini-") && !k.includes("image")) hidden.delete(k);
        }
      } else if (isClaudeFamily) {
        hidden.delete("claude");
        hidden.delete("claude_gpt_session");
        hidden.delete("claude_gpt_weekly");
        for (const k of hidden) {
          if (k.startsWith("claude-")) hidden.delete(k);
        }
      }
    } else {
      if (isGeminiFamily) {
        hidden.add("gemini");
        hidden.add("gemini_session");
      } else if (isClaudeFamily) {
        hidden.add("claude");
        hidden.add("claude_gpt_session");
      }
    }
  }

  return {
    ...previous,
    [provider]: {
      ...providerVisibility,
      hidden: [...hidden],
    },
  };
}

export function useProviderLimitsData({ providerFilter }) {
  const [connections, setConnections] = useState([]);
  const [quotaData, setQuotaData] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const [autoPingConfigs, setAutoPingConfigs] = useState({ claude: {}, codex: {} });
  const [quotaVisibility, setQuotaVisibility] = useState({});
  const [proxyPools, setProxyPools] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [connectionsLoading, setConnectionsLoading] = useState(true);

  const [providerOptions, setProviderOptions] = useState([]);
  const [accountFilter, setAccountFilter] = useState("all");
  const [quotaSortMode, setQuotaSortMode] = useState("default");
  const [expiringFirst, setExpiringFirst] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(CONNECTIONS_PAGE_SIZE);
  const [customPageSizeInput, setCustomPageSizeInput] = useState(
    String(CONNECTIONS_PAGE_SIZE),
  );
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: CONNECTIONS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [totals, setTotals] = useState({
    eligibleConnections: 0,
    providerFilteredConnections: 0,
  });

  const markUpdated = useCallback(() => {
    setLastUpdated(new Date());
  }, []);

  const fetchConnections = useCallback(
    async (targetPage = page) => {
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(pageSize),
          accountStatus: accountFilter,
          sort: "priority",
        });

        if (providerFilter !== "all") {
          params.set("provider", providerFilter);
        }

        const response = await fetch(`/api/providers/client?${params.toString()}`);
        if (!response.ok) throw new Error("Failed to fetch connections");

        const data = await response.json();
        const connectionList = data.connections || [];
        const nextPagination = getSafePagination(data.pagination, pageSize);
        const nextTotals = getSafeTotals(data.totals, connectionList.length);

        setConnections(connectionList);
        setProviderOptions(getProviderOptions(data.providerOptions));
        setPagination(nextPagination);
        setTotals(nextTotals);
        setPage(getPaginationPageValue(data.pagination, targetPage));
        return connectionList;
      } catch (error) {
        console.error("Error fetching connections:", error);
        setConnections([]);
        setProviderOptions([]);
        setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
        setTotals({ eligibleConnections: 0, providerFilteredConnections: 0 });
        return [];
      }
    },
    [accountFilter, page, pageSize, providerFilter],
  );

  const fetchQuota = useCallback(async (connectionId, provider, { force = false } = {}) => {
    setLoading((prev) => ({ ...prev, [connectionId]: true }));
    setErrors((prev) => ({ ...prev, [connectionId]: null }));

    try {
      console.log(`[ProviderLimits] Fetching quota for ${provider} (${connectionId})`);
      const url = `/api/usage/${connectionId}${force ? "?force=1" : ""}`;
      const response = await fetch(url);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMsg = errorData.error || response.statusText;

        if (response.status === 404) {
          console.warn(`[ProviderLimits] Connection not found for ${provider}, skipping`);
          return;
        }

        if (response.status === 401) {
          console.warn(`[ProviderLimits] Auth error for ${provider}:`, errorMsg);
          const quotaEntry = { quotas: [], message: errorMsg };
          setQuotaData((prev) => ({ ...prev, [connectionId]: quotaEntry }));
          setQuotaCache(connectionId, quotaEntry);
          return;
        }

        throw new Error(`HTTP ${response.status}: ${errorMsg}`);
      }

      const data = await response.json();
      console.log(`[ProviderLimits] Got quota for ${provider}:`, data);

      const quotaEntry = {
        quotas: parseQuotaData(provider, data),
        plan: data.plan || null,
        message: data.message || null,
        raw: data,
      };

      setQuotaData((prev) => ({ ...prev, [connectionId]: quotaEntry }));
      setQuotaCache(connectionId, quotaEntry);
    } catch (error) {
      console.error(
        `[ProviderLimits] Error fetching quota for ${provider} (${connectionId}):`,
        error,
      );
      setErrors((prev) => ({
        ...prev,
        [connectionId]: error.message || "Failed to fetch quota",
      }));
    } finally {
      setLoading((prev) => ({ ...prev, [connectionId]: false }));
    }
  }, []);

  const refreshProvider = useCallback(
    async (connectionId, provider) => {
      await fetchQuota(connectionId, provider, { force: true });
      markUpdated();
    },
    [fetchQuota, markUpdated],
  );

  const removeConnectionState = useCallback((id) => {
    const omitId = (prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    };
    setQuotaData(omitId);
    setLoading(omitId);
    setErrors(omitId);

    if (typeof window !== "undefined") {
      try {
        const cache = getQuotaCache();
        if (cache[id]) {
          delete cache[id];
          window.localStorage.setItem(QUOTA_CACHE_KEY, JSON.stringify(cache));
        }
      } catch (e) {
        console.error("Error deleting cache entry:", e);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/proxy-pools?isActive=true", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.proxyPools) {
          setProxyPools(data.proxyPools);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((s) => {
        if (cancelled) return;
        setAutoPingConfigs({
          claude: s?.claudeAutoPing || {},
          codex: s?.codexAutoPing || {},
        });
        setQuotaVisibility(s?.quotaVisibility || {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const initializeData = async () => {
      setConnectionsLoading(true);
      const visibleConnections = await fetchConnections(page);
      if (cancelled) return;
      setConnectionsLoading(false);

      // Stale-While-Revalidate: load cached quotas immediately to eliminate stutter/lag
      const initialCache = getQuotaCache();
      const cachedQuotaData = {};
      const needsLoading = {};
      for (const conn of visibleConnections) {
        if (initialCache[conn.id]) {
          cachedQuotaData[conn.id] = initialCache[conn.id];
        } else {
          needsLoading[conn.id] = true;
        }
      }
      if (Object.keys(cachedQuotaData).length > 0) {
        setQuotaData((prev) => ({ ...prev, ...cachedQuotaData }));
      }
      setLoading(needsLoading);

      await Promise.all(
        visibleConnections.map((conn) => fetchQuota(conn.id, conn.provider)),
      );
      if (!cancelled) {
        markUpdated();
      }
    };

    initializeData();
    return () => {
      cancelled = true;
    };
  }, [fetchConnections, fetchQuota, markUpdated, page]);

  const updateQuotaVisibility = useCallback(async (nextVisibility, previousVisibility) => {
    setQuotaVisibility(nextVisibility);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotaVisibility: nextVisibility }),
      });
      if (!response.ok) throw new Error("Failed to update quota visibility");
    } catch (error) {
      console.error("Error updating quota visibility:", error);
      setQuotaVisibility(previousVisibility);
    }
  }, []);

  const handleHideQuota = useCallback(
    (provider, quota) => {
      const next = toggleProviderHiddenQuota(quotaVisibility, provider, quota, true);
      if (next) updateQuotaVisibility(next, quotaVisibility);
    },
    [quotaVisibility, updateQuotaVisibility],
  );

  const handleShowQuota = useCallback(
    (provider, quota) => {
      const next = toggleProviderHiddenQuota(quotaVisibility, provider, quota, false);
      if (next) updateQuotaVisibility(next, quotaVisibility);
    },
    [quotaVisibility, updateQuotaVisibility],
  );

  const sortedConnections = useMemo(
    () =>
      sortVisibleConnections(
        connections,
        quotaData,
        expiringFirst,
        providerFilter,
        quotaSortMode,
      ),
    [connections, quotaData, expiringFirst, providerFilter, quotaSortMode],
  );

  return {
    connections,
    sortedConnections,
    quotaData,
    setQuotaData,
    loading,
    setLoading,
    errors,
    setErrors,
    autoPingConfigs,
    setAutoPingConfigs,
    quotaVisibility,
    proxyPools,
    lastUpdated,
    markUpdated,
    connectionsLoading,
    providerOptions,
    accountFilter,
    setAccountFilter,
    quotaSortMode,
    setQuotaSortMode,
    expiringFirst,
    setExpiringFirst,
    page,
    setPage,
    pageSize,
    setPageSize,
    customPageSizeInput,
    setCustomPageSizeInput,
    pagination,
    totals,
    fetchConnections,
    fetchQuota,
    refreshProvider,
    removeConnectionState,
    handleHideQuota,
    handleShowQuota,
  };
}
