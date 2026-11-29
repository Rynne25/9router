"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { MITM_TOOLS } from "@/shared/constants/cliTools";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider } from "@/shared/constants/providers";
import { MitmServerCard, MitmToolCard } from "@/app/(dashboard)/dashboard/cli-tools/components";
import { NumberTicker } from "@/shared/components/hud";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";
import { playHudSound } from "@/shared/utils/hudAudio";
import useSettingsStore from "@/store/settingsStore";
import { getCachedData, fetchWithCache, fetchJson } from "@/shared/utils/swrCache";
import MitmFlowCircuit from "./MitmFlowCircuit";

const MITM_STATUS_DEFAULT = { running: false, certExists: false, dnsStatus: {}, hasCachedPassword: false };
const MITM_DATA_TTL_MS = 30000;

export default function MitmPageClient() {
  const [connections, setConnections] = useState(() => getCachedData("/api/providers")?.connections || []);
  const [apiKeys, setApiKeys] = useState(() => getCachedData("/api/keys")?.keys || []);
  const [modelAliases, setModelAliases] = useState(() => getCachedData("/api/models/alias")?.aliases || {});
  const [combos, setCombos] = useState(() => getCachedData("/api/combos")?.combos || []);
  const [cloudEnabled, setCloudEnabled] = useState(() => useSettingsStore.getState().settings?.cloudEnabled || false);
  const [expandedTool, setExpandedTool] = useState("antigravity");
  const [mitmStatus, setMitmStatus] = useState(
    () => getCachedData("/api/cli-tools/antigravity-mitm") || MITM_STATUS_DEFAULT
  );
  const { motionPaused } = useHudPrefs();

  useEffect(() => {
    let cancelled = false;

    fetchWithCache("/api/providers", () => fetchJson("/api/providers"), { ttlMs: MITM_DATA_TTL_MS })
      .then((data) => {
        if (!cancelled && data) setConnections(data.connections || []);
      })
      .catch(() => {});

    fetchWithCache("/api/keys", () => fetchJson("/api/keys"), { ttlMs: MITM_DATA_TTL_MS })
      .then((data) => {
        if (!cancelled && data) setApiKeys(data.keys || []);
      })
      .catch(() => {});

    fetchWithCache("/api/models/alias", () => fetchJson("/api/models/alias"), { ttlMs: MITM_DATA_TTL_MS })
      .then((data) => {
        if (!cancelled && data) setModelAliases(data.aliases || {});
      })
      .catch(() => {});

    fetchWithCache("/api/combos", () => fetchJson("/api/combos"), { ttlMs: MITM_DATA_TTL_MS })
      .then((data) => {
        if (!cancelled && data) setCombos(data.combos || []);
      })
      .catch(() => {});

    useSettingsStore
      .getState()
      .fetchSettings()
      .then((data) => {
        if (!cancelled && data) setCloudEnabled(data.cloudEnabled || false);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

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

  const handleDnsChange = useCallback((data) => {
    setMitmStatus((prev) => ({ ...prev, dnsStatus: data.dnsStatus ?? prev.dnsStatus }));
  }, []);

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

  const isRunning = Boolean(mitmStatus?.running);
  const certTrusted = Boolean(mitmStatus?.certTrusted);
  const autoFailSafe = mitmStatus?.autoFailSafe !== false;
  const activeDnsToolsCount = Object.values(mitmStatus?.dnsStatus || {}).filter(Boolean).length;
  const antigravityDnsActive = Boolean(mitmStatus?.dnsStatus?.antigravity);

  return (
    <div className="flex w-full flex-col gap-4">
      {/* Asymmetric Bento Hero: Telemetry Overview (5 cols) + Server Control Center (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section
          className={`xl:col-span-5 glass-panel-elevated rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border ${
            isRunning
              ? "border-emerald-400/30 shadow-[0_0_32px_-12px_rgba(52,211,153,0.35)]"
              : "border-sky-400/20 shadow-[0_0_32px_-12px_rgba(56,189,248,0.25)]"
          }`}
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`size-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    isRunning
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.3)]"
                      : "border-sky-400/35 bg-sky-500/12 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.2)]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px]">radar</span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-base sm:text-lg font-bold text-text-main tracking-tight">
                      Proxy MITM
                    </h1>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums whitespace-nowrap ${
                        isRunning
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.22)]"
                          : "border-white/15 bg-white/[0.05] text-text-muted"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          isRunning
                            ? `bg-emerald-400 ${motionPaused ? "" : "animate-pulse"}`
                            : "bg-slate-400"
                        }`}
                      />
                      {isRunning ? ":443 ĐANG CHẠY" : ":443 ĐANG CHỜ"}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                    Chặn lưu lượng HTTPS :443, ánh xạ model trực tiếp và giữ Passthrough an toàn.
                  </p>
                </div>
              </div>
            </div>

            <div
              className="inline-flex w-fit items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300"
              data-i18n-skip="true"
            >
              <span className="material-symbols-outlined text-[13px]">bolt</span>
              <span>Passthrough thông minh · Không cần khởi động lại IDE</span>
            </div>
          </div>

          {/* 2x2 Crystalline Status Grid - Zero-Truncation Vertical Stack Layout */}
          <div className="grid grid-cols-2 gap-2.5" data-i18n-skip="true">
            <div className="glass-well rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`size-2 rounded-full shrink-0 ${
                    certTrusted ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" : "bg-amber-400"
                  }`}
                />
                <span className="text-[11px] font-semibold text-text-muted whitespace-nowrap">
                  Root CA
                </span>
              </div>
              <span
                className={`font-mono text-xs font-bold whitespace-nowrap ${
                  certTrusted ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {certTrusted ? "Đã tin cậy" : "Chưa tin cậy"}
              </span>
            </div>

            <div className="glass-well rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`size-2 rounded-full shrink-0 ${
                    activeDnsToolsCount > 0
                      ? "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]"
                      : "bg-slate-400"
                  }`}
                />
                <span className="text-[11px] font-semibold text-text-muted whitespace-nowrap">
                  DNS đang bật
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-text-main tabular-nums whitespace-nowrap">
                <NumberTicker value={activeDnsToolsCount} />/{mitmTools.length} công cụ
              </span>
            </div>

            <div className="glass-well rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`size-2 rounded-full shrink-0 ${
                    antigravityDnsActive && isRunning
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                      : "bg-indigo-400"
                  }`}
                />
                <span className="text-[11px] font-semibold text-text-muted whitespace-nowrap">
                  Antigravity
                </span>
              </div>
              <span
                className={`font-mono text-xs font-bold whitespace-nowrap ${
                  antigravityDnsActive && isRunning ? "text-emerald-300" : "text-indigo-300"
                }`}
              >
                {antigravityDnsActive && isRunning ? "Đang chặn" : "Passthrough"}
              </span>
            </div>

            <div className="glass-well rounded-xl p-3 flex flex-col justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`size-2 rounded-full shrink-0 ${
                    autoFailSafe ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" : "bg-slate-400"
                  }`}
                />
                <span className="text-[11px] font-semibold text-text-muted whitespace-nowrap">
                  Fail-Safe
                </span>
              </div>
              <span
                className={`font-mono text-xs font-bold whitespace-nowrap ${
                  autoFailSafe ? "text-emerald-300" : "text-text-muted"
                }`}
              >
                {autoFailSafe ? "ĐANG BẬT" : "ĐANG TẮT"}
              </span>
            </div>
          </div>
        </section>

        <div className="xl:col-span-7 flex">
          <MitmServerCard
            apiKeys={apiKeys}
            cloudEnabled={cloudEnabled}
            onStatusChange={setMitmStatus}
          />
        </div>
      </div>

      {/* Live MITM Intercept Optical Signal Rail */}
      <MitmFlowCircuit
        isRunning={isRunning}
        certTrusted={certTrusted}
        activeDnsToolsCount={activeDnsToolsCount}
        toolsCount={mitmTools.length}
        antigravityDnsActive={antigravityDnsActive}
        activeProvidersCount={activeProviders.length}
        combosCount={combos.length}
        onFocusTool={(toolId) => setExpandedTool(toolId)}
      />

      {/* IDE Tool Cards */}
      <div className="flex flex-col gap-3">
        {mitmTools.map(([toolId, tool]) => (
          <MitmToolCard
            key={toolId}
            tool={tool}
            isExpanded={expandedTool === toolId}
            onToggle={() => {
              playHudSound("click");
              setExpandedTool(expandedTool === toolId ? null : toolId);
            }}
            serverRunning={mitmStatus.running}
            dnsActive={mitmStatus.dnsStatus?.[toolId] || false}
            hasCachedPassword={mitmStatus.hasCachedPassword || false}
            needsSudoPassword={mitmStatus.needsSudoPassword !== false}
            isWin={mitmStatus.isWin === true}
            apiKeys={apiKeys}
            activeProviders={activeProviders}
            hasActiveProviders={hasActiveProviders}
            modelAliases={modelAliases}
            combos={combos}
            cloudEnabled={cloudEnabled}
            onDnsChange={handleDnsChange}
          />
        ))}
      </div>
    </div>
  );
}
