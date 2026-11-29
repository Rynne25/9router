"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { CardSkeleton, ConfirmModal } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import useSettingsStore from "@/store/settingsStore";
import { useApiKeys } from "./hooks/useApiKeys";
import { useCloudflareTunnel } from "./hooks/useCloudflareTunnel";
import { useTailscaleTunnel } from "./hooks/useTailscaleTunnel";
import TunnelEndpointSection from "./components/TunnelEndpointSection";
import ApiKeysCard from "./components/ApiKeysCard";
import EndpointFlowCircuit from "./components/EndpointFlowCircuit";
import TunnelModals from "./components/TunnelModals";

const subscribeNoop = () => () => {};

export default function EndpointPageClient({ machineId: _machineId = "" }) {
  const initialSettings = useSettingsStore.getState().settings;
  const [requireApiKey, setRequireApiKey] = useState(() => initialSettings?.requireApiKey || false);
  const [requireLogin, setRequireLogin] = useState(() =>
    initialSettings ? initialSettings.requireLogin !== false : true
  );
  const [hasPassword, setHasPassword] = useState(() =>
    initialSettings ? Boolean(initialSettings.hasPassword) : true
  );
  const [tunnelDashboardAccess, setTunnelDashboardAccess] = useState(() =>
    initialSettings?.tunnelDashboardAccess || false
  );

  const apiKeys = useApiKeys();
  const cloudflare = useCloudflareTunnel();
  const tailscale = useTailscaleTunnel();

  const isRemoteHost = useSyncExternalStore(
    subscribeNoop,
    () => !["localhost", "127.0.0.1", "::1"].includes(window.location.hostname),
    () => false
  );

  const baseUrl = useSyncExternalStore(
    subscribeNoop,
    () => `${window.location.origin}/v1`,
    () => "/v1"
  );

  useEffect(() => {
    let ignore = false;
    async function loadSettings() {
      try {
        const settingsData = await useSettingsStore.getState().fetchSettings();
        if (settingsData && !ignore) {
          setRequireApiKey(settingsData.requireApiKey || false);
          setRequireLogin(settingsData.requireLogin !== false);
          setHasPassword(settingsData.hasPassword || false);
          setTunnelDashboardAccess(settingsData.tunnelDashboardAccess || false);
        }
      } catch (error) {
        console.log("Error loading settings:", error);
      }
    }
    loadSettings();
    return () => {
      ignore = true;
    };
  }, []);

  const isLoginUnsafe = !requireLogin || !hasPassword;
  const unsafeReason = !requireLogin
    ? 'Dashboard access via tunnel requires "Require login" and a custom password.'
    : "Dashboard access via tunnel requires changing the default dashboard password.";

  const handleTunnelDashboardAccess = useCallback(async (value) => {
    if (value && isLoginUnsafe) return;
    try {
      const updated = await useSettingsStore.getState().patchSettings({
        tunnelDashboardAccess: value,
      });
      if (updated) setTunnelDashboardAccess(value);
    } catch (error) {
      console.log("Error updating tunnelDashboardAccess:", error);
    }
  }, [isLoginUnsafe]);

  const handleBeforeEnableTunnel = useCallback(async () => {
    if (isLoginUnsafe && tunnelDashboardAccess) {
      await handleTunnelDashboardAccess(false);
    }
  }, [isLoginUnsafe, tunnelDashboardAccess, handleTunnelDashboardAccess]);

  const handleRequireApiKey = useCallback(async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({
        requireApiKey: value,
      });
      if (updated) setRequireApiKey(value);
    } catch (error) {
      console.log("Error updating requireApiKey:", error);
    }
  }, []);

  if (apiKeys.loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  const activeKeysCount = Array.isArray(apiKeys.keys)
    ? apiKeys.keys.filter((k) => k.isActive !== false).length
    : 0;
  const tunnelOnline = Boolean(
    (cloudflare.tunnelEnabled && cloudflare.tunnelReachable) ||
      (tailscale.tsEnabled && tailscale.tsReachable),
  );

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Asymmetric Hero Bento Bar */}
      <section className="glass-panel-elevated rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-sky-400/20">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(56,189,248,0.25)]">
            <span className="material-symbols-outlined text-[20px]">api</span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-text-main tracking-tight">
                Endpoint &amp; Khóa API
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                /v1 ĐANG MỞ
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <code className="truncate rounded-lg glass-well px-2.5 py-0.5 font-mono text-xs font-semibold text-sky-300 max-w-full sm:max-w-[340px]">
                {baseUrl}
              </code>
              <span className="glass-well rounded-lg px-2 py-0.5 font-mono text-[11px] text-text-muted flex items-center gap-1">
                <span>Khóa API:</span>
                <NumberTicker value={activeKeysCount} className="font-bold text-text-main" />
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider ${
                  requireApiKey
                    ? "border-sky-400/35 bg-sky-500/12 text-sky-300"
                    : "border-amber-400/35 bg-amber-500/12 text-amber-300"
                }`}
              >
                {requireApiKey ? "Xác thực: Bắt buộc" : "Xác thực: Mở"}
              </span>
              {tunnelOnline && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300">
                  Tunnel Online
                </span>
              )}
            </div>
          </div>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 font-mono text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors"
        >
          <span className="material-symbols-outlined text-[15px]">rocket_launch</span>
          <span>Tổng quan</span>
        </Link>
      </section>

      {/* Live Endpoint & Tunnel Access Map */}
      <EndpointFlowCircuit
        baseUrl={baseUrl}
        isRemoteHost={isRemoteHost}
        requireApiKey={requireApiKey}
        onToggleRequireApiKey={handleRequireApiKey}
        activeKeysCount={activeKeysCount}
        cloudflareEnabled={Boolean(cloudflare.tunnelEnabled)}
        cloudflareReachable={Boolean(cloudflare.tunnelReachable)}
        tailscaleEnabled={Boolean(tailscale.tsEnabled)}
        tailscaleReachable={Boolean(tailscale.tsReachable)}
        copied={apiKeys.copied}
        onCopy={apiKeys.copy}
      />

      <TunnelEndpointSection
        currentEndpoint={baseUrl}
        copied={apiKeys.copied}
        onCopy={apiKeys.copy}
        cloudflare={cloudflare}
        tailscale={tailscale}
        security={{
          requireLogin,
          hasPassword,
          isLoginUnsafe,
          unsafeReason,
          requireApiKey,
          tunnelDashboardAccess,
          onToggleDashboardAccess: handleTunnelDashboardAccess,
          onBeforeEnableTunnel: handleBeforeEnableTunnel,
        }}
      />

      <ApiKeysCard
        keys={apiKeys.keys}
        visibleKeys={apiKeys.visibleKeys}
        maskKey={apiKeys.maskKey}
        toggleKeyVisibility={apiKeys.toggleKeyVisibility}
        copy={apiKeys.copy}
        copied={apiKeys.copied}
        requireApiKey={requireApiKey}
        onToggleRequireApiKey={handleRequireApiKey}
        isRemoteHost={isRemoteHost}
        showAddModal={apiKeys.showAddModal}
        setShowAddModal={apiKeys.setShowAddModal}
        newKeyName={apiKeys.newKeyName}
        setNewKeyName={apiKeys.setNewKeyName}
        handleCreateKey={apiKeys.handleCreateKey}
        createdKey={apiKeys.createdKey}
        setCreatedKey={apiKeys.setCreatedKey}
        handleDeleteKey={apiKeys.handleDeleteKey}
        handleToggleKey={apiKeys.handleToggleKey}
        handleUpdateKeyAccess={apiKeys.handleUpdateKeyAccess}
        onRequestConfirm={apiKeys.setConfirmState}
      />

      <TunnelModals cloudflare={cloudflare} tailscale={tailscale} />

      <ConfirmModal
        isOpen={!!apiKeys.confirmState}
        onClose={() => apiKeys.setConfirmState(null)}
        onConfirm={apiKeys.confirmState?.onConfirm}
        title={apiKeys.confirmState?.title || "Xác nhận"}
        message={apiKeys.confirmState?.message}
        variant="danger"
      />
    </div>
  );
}

EndpointPageClient.propTypes = {
  machineId: PropTypes.string,
};
