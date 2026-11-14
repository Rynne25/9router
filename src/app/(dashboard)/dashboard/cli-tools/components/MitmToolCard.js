"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, Button, Badge, Input, ModelSelectModal } from "@/shared/components";
import { TOOL_HOSTS } from "@/shared/constants/mitmToolHosts";
import Image from "next/image";

/**
 * Per-tool MITM card — shows DNS status + model mappings.
 * - Auto-saves model mapping on blur or modal select
 * - Skips sudo modal if password is already cached
 * - Model mappings can only be edited when DNS is active
 */
export default function MitmToolCard({
  tool,
  isExpanded,
  onToggle,
  serverRunning,
  dnsActive,
  hasCachedPassword,
  needsSudoPassword,
  isWin,
  apiKeys,
  activeProviders,
  hasActiveProviders,
  modelAliases = {},
  cloudEnabled,
  onDnsChange,
}) {
  const [loading, setLoading] = useState(false);
  const [warning, setWarning] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sudoPassword, setSudoPassword] = useState("");
  const [pendingDnsAction, setPendingDnsAction] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [modelMappings, setModelMappings] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [currentEditingAlias, setCurrentEditingAlias] = useState(null);

  const mitmHosts = TOOL_HOSTS[tool.id] ?? [];
  const canRunWithoutPassword = isWin || hasCachedPassword || needsSudoPassword === false;

  useEffect(() => {
    if (isExpanded) loadSavedMappings();
  }, [isExpanded]);

  const loadSavedMappings = async () => {
    try {
      const res = await fetch(`/api/cli-tools/antigravity-mitm/alias?tool=${tool.id}`);
      if (res.ok) {
        const data = await res.json();
        if (Object.keys(data.aliases || {}).length > 0) setModelMappings(data.aliases);
      }
    } catch { /* ignore */ }
  };

  const saveMappings = useCallback(async (mappings) => {
    try {
      await fetch("/api/cli-tools/antigravity-mitm/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: tool.id, mappings }),
      });
    } catch { /* ignore */ }
  }, [tool.id]);

  const handleMappingBlur = (alias, value) => {
    saveMappings({ ...modelMappings, [alias]: value });
  };

  const handleModelMappingChange = (alias, value) => {
    setModelMappings(prev => ({ ...prev, [alias]: value }));
  };

  const openModelSelector = (alias) => {
    setCurrentEditingAlias(alias);
    setModalOpen(true);
  };

  const handleModelSelect = (model) => {
    if (!currentEditingAlias || model.isPlaceholder) return;
    const updated = { ...modelMappings, [currentEditingAlias]: model.value };
    setModelMappings(updated);
    saveMappings(updated);
  };

  const handleDnsToggle = () => {
    if (!serverRunning) return;
    const action = dnsActive ? "disable" : "enable";
    if (canRunWithoutPassword) {
      doDnsAction(action, "");
    } else {
      setPendingDnsAction(action);
      setShowPasswordModal(true);
      setModalError(null);
    }
  };

  const doDnsAction = async (action, password) => {
    setLoading(true);
    setWarning(null);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: tool.id, action, sudoPassword: password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to toggle DNS");

      if (action === "enable") {
        setWarning(`Restart ${tool.name} to apply changes`);
      }

      setShowPasswordModal(false);
      setSudoPassword("");
      onDnsChange?.(data);
    } catch { /* ignore */ } finally {
      setLoading(false);
      setPendingDnsAction(null);
    }
  };

  const handleConfirmPassword = () => {
    if (!sudoPassword.trim()) {
      setModalError("Sudo password is required");
      return;
    }
    doDnsAction(pendingDnsAction, sudoPassword);
  };

  return (
    <>
      <Card padding="xs" className="overflow-hidden">
        <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
          <div className="flex min-w-0 items-center gap-3">
            <div className="size-8 flex items-center justify-center shrink-0">
              <Image
                src={tool.image}
                alt={tool.name}
                width={32}
                height={32}
                className="size-8 object-contain rounded-lg"
                sizes="32px"
                onError={(e) => { e.target.style.display = "none"; }}
              loading="lazy"
              decoding="async"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium text-sm">{tool.name}</h3>
                {!serverRunning ? (
                  <Badge variant="default" size="sm">Server off</Badge>
                ) : dnsActive ? (
                  <Badge variant="success" size="sm">Active</Badge>
                ) : (
                  <Badge variant="warning" size="sm">DNS off</Badge>
                )}
              </div>
              <p className="text-xs text-text-muted sm:truncate">Intercept {tool.name} requests via MITM proxy</p>
            </div>
          </div>
          <span className={`material-symbols-outlined text-text-muted text-[20px] transition-transform ${isExpanded ? "rotate-180" : ""}`}>
            expand_more
          </span>
        </div>

        {isExpanded && (
          <div className="mt-4 pt-4 border-t border-border flex flex-col gap-4">
            {/* Hosts */}
            {mitmHosts.length > 0 && (
              <div className="mt-2 rounded-md border border-border bg-surface/50 px-2 py-1.5">
                <p className="text-[10px] font-medium tracking-wide text-text-main/80 mb-1">
                  Edit hosts file manually to add the following entries:
                </p>
                <ul className="list-none space-y-0.5 font-mono text-[10px] text-text-muted break-all">
                  {mitmHosts.map((h) => (
                    <li key={h}>127.0.0.1 {h}</li>
                  ))}
                </ul>
              </div>
            )}
            {/* Info */}
            <div className="flex flex-col gap-0.5 text-[11px] text-text-muted px-1">
              <p>Toggle DNS to redirect {tool.name} traffic through 9Router via MITM.</p>
              {!dnsActive && (
                <p className="text-amber-600 text-[10px] mt-1">
                  ⚠️ Enable DNS to edit model mappings
                </p>
              )}
            </div>

            {/* Model Mappings */}
            {tool.defaultModels?.length > 0 && (() => {
              const getMitmModelTheme = (alias) => {
                if (alias.startsWith("gemini-4")) {
                  return {
                    border: "border-cyan-500/30 hover:border-cyan-500/60",
                    bg: "bg-cyan-500/[0.03] hover:bg-cyan-500/[0.06]",
                    icon: "auto_awesome",
                    iconColor: "text-cyan-500",
                    badgeText: "Gemini 4",
                    badgeColor: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30",
                  };
                }
                if (alias.startsWith("gemini-3")) {
                  return {
                    border: "border-sky-500/30 hover:border-sky-500/60",
                    bg: "bg-sky-500/[0.03] hover:bg-sky-500/[0.06]",
                    icon: "bolt",
                    iconColor: "text-sky-500",
                    badgeText: alias.includes("image") ? "Image" : alias.includes("lite") ? "Lite" : "Flash",
                    badgeColor: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30",
                  };
                }
                if (alias.includes("orchestrator") || alias.includes("g1-pro")) {
                  return {
                    border: "border-purple-500/30 hover:border-purple-500/60",
                    bg: "bg-purple-500/[0.03] hover:bg-purple-500/[0.06]",
                    icon: "hub",
                    iconColor: "text-purple-500",
                    badgeText: "Orchestrator",
                    badgeColor: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30",
                  };
                }
                if (alias.startsWith("claude")) {
                  return {
                    border: "border-orange-500/30 hover:border-orange-500/60",
                    bg: "bg-orange-500/[0.03] hover:bg-orange-500/[0.06]",
                    icon: "psychology",
                    iconColor: "text-orange-500",
                    badgeText: alias.includes("opus") ? "Opus" : "Sonnet",
                    badgeColor: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30",
                  };
                }
                return {
                  border: "border-border/70 hover:border-primary/50",
                  bg: "bg-surface/50 hover:bg-surface/80",
                  icon: "smart_toy",
                  iconColor: "text-primary",
                  badgeText: "Model",
                  badgeColor: "bg-surface-2 text-text-muted border border-border/50",
                };
              };

              const renderModelRow = (model) => {
                const theme = getMitmModelTheme(model.alias);
                const isMapped = !!(modelMappings[model.alias] || "").trim();

                return (
                  <div
                    key={model.alias}
                    className={`flex flex-col gap-2 rounded-xl border p-3 transition-all ${theme.border} ${theme.bg} ${
                      isMapped ? "shadow-2xs ring-1 ring-primary/20" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`material-symbols-outlined text-[19px] shrink-0 ${theme.iconColor}`}>
                          {theme.icon}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-text-main truncate" title={model.name}>
                          {model.name}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${theme.badgeColor}`}>
                          {theme.badgeText}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {isMapped ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span>Đã gán</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-text-muted italic">Chưa gán</span>
                        )}
                        <code className="text-xs text-text-muted/80 font-mono px-2 py-0.5 rounded bg-black/5 dark:bg-white/5 border border-border/40" translate="no">
                          {model.alias}
                        </code>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          value={modelMappings[model.alias] || ""}
                          onChange={(e) => handleModelMappingChange(model.alias, e.target.value)}
                          onBlur={(e) => handleMappingBlur(model.alias, e.target.value)}
                          placeholder="provider/model-id (vd: ag/gemini-4-argon-high)"
                          disabled={!dnsActive}
                          className={`w-full min-w-0 pl-3 pr-8 py-2 bg-surface rounded-lg border border-border text-sm font-mono text-text-main placeholder:text-text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all ${
                            !dnsActive ? "opacity-50 cursor-not-allowed" : ""
                          }`}
                        />
                        {modelMappings[model.alias] && (
                          <button
                            onClick={() => {
                              handleModelMappingChange(model.alias, "");
                              saveMappings({ ...modelMappings, [model.alias]: "" });
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-red-500 rounded-md transition-colors cursor-pointer"
                            title="Clear"
                          >
                            <span className="material-symbols-outlined text-[16px]">close</span>
                          </button>
                        )}
                      </div>
                      <button
                        onClick={() => openModelSelector(model.alias)}
                        disabled={!hasActiveProviders || !dnsActive}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-semibold shrink-0 transition-all ${
                          hasActiveProviders && dnsActive
                            ? "bg-primary text-white border-primary hover:bg-primary-hover shadow-xs cursor-pointer active:scale-95"
                            : "opacity-50 cursor-not-allowed border-border text-text-muted bg-surface"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]">ads_click</span>
                        <span>Chọn</span>
                      </button>
                    </div>
                  </div>
                );
              };

              if (tool.id !== "antigravity") {
                return <div className="flex flex-col gap-2">{tool.defaultModels.map(renderModelRow)}</div>;
              }

              const groups = [
                {
                  key: "g4",
                  label: "Dòng Gemini 4 (Argon & Hydrogen)",
                  icon: "auto_awesome",
                  iconColor: "text-cyan-500",
                  accentBorder: "border-l-4 border-l-cyan-500",
                  models: tool.defaultModels.filter((m) => m.alias.startsWith("gemini-4")),
                },
                {
                  key: "g3",
                  label: "Dòng Gemini 3.x (Flash, Lite & Ảnh)",
                  icon: "bolt",
                  iconColor: "text-sky-500",
                  accentBorder: "border-l-4 border-l-sky-500",
                  models: tool.defaultModels.filter((m) => m.alias.startsWith("gemini-3")),
                },
                {
                  key: "cl",
                  label: "Dòng Claude (Opus & Sonnet)",
                  icon: "psychology",
                  iconColor: "text-orange-500",
                  accentBorder: "border-l-4 border-l-orange-500",
                  models: tool.defaultModels.filter((m) => m.alias.startsWith("claude")),
                },
              ].filter((g) => g.models.length > 0);

              const fillAllDefaults = () => {
                const next = { ...modelMappings };
                tool.defaultModels.forEach((m) => {
                  if (m.alias.startsWith("claude-sonnet")) {
                    next[m.alias] = "ag/claude-sonnet-4-6";
                  } else if (m.alias.startsWith("claude-opus")) {
                    next[m.alias] = "ag/claude-opus-4-6-thinking";
                  } else if (m.alias.startsWith("gemini-4")) {
                    next[m.alias] = "ag/gemini-3.8-flash-high";
                  } else {
                    next[m.alias] = `ag/${m.alias}`;
                  }
                });
                setModelMappings(next);
                saveMappings(next);
              };

              const clearAllMappings = () => {
                const next = { ...modelMappings };
                tool.defaultModels.forEach((m) => {
                  next[m.alias] = "";
                });
                setModelMappings(next);
                saveMappings(next);
              };

              return (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={fillAllDefaults}
                      disabled={!dnsActive}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all shadow-xs ${
                        dnsActive
                          ? "bg-primary/15 border-primary/40 text-primary hover:bg-primary/25 cursor-pointer"
                          : "opacity-50 cursor-not-allowed border-border text-text-muted"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">auto_fix_high</span>
                      <span>Gán mặc định (ag/*)</span>
                    </button>
                    <button
                      type="button"
                      onClick={clearAllMappings}
                      disabled={!dnsActive}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                        dnsActive
                          ? "bg-surface border-border text-text-muted hover:text-red-500 hover:border-red-500/40 hover:bg-red-500/5 cursor-pointer"
                          : "opacity-50 cursor-not-allowed border-border text-text-muted"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
                      <span>Xóa tất cả</span>
                    </button>
                  </div>
                  {groups.map((grp) => {
                    const mappedCount = grp.models.filter((m) => (modelMappings[m.alias] || "").trim()).length;
                    return (
                      <details key={grp.key} className="group rounded-xl border border-border bg-surface/30 overflow-hidden shadow-2xs">
                        <summary className={`flex items-center justify-between px-4 py-3 cursor-pointer select-none bg-surface/70 hover:bg-surface transition-colors ${grp.accentBorder}`}>
                          <div className="flex items-center gap-2">
                            <span className={`material-symbols-outlined text-[20px] ${grp.iconColor}`}>{grp.icon}</span>
                            <span className="text-sm sm:text-base font-bold text-text-main">{grp.label}</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${mappedCount === grp.models.length ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"}`}>
                              {mappedCount}/{grp.models.length}
                            </span>
                            <span className="material-symbols-outlined text-[18px] text-text-muted transition-transform group-open:rotate-180">expand_more</span>
                          </div>
                        </summary>
                        <div className="p-3 grid grid-cols-1 lg:grid-cols-2 gap-2.5 border-t border-border/60">
                          {grp.models.map(renderModelRow)}
                        </div>
                      </details>
                    );
                  })}
                </div>
              );
            })()}

            {tool.defaultModels?.length === 0 && (
              <p className="text-xs text-text-muted px-1">Model mappings will be available soon.</p>
            )}

            {/* Start / Stop DNS button */}
            <div className="flex flex-col gap-2 sm:items-start">
              {dnsActive ? (
                <button
                  onClick={handleDnsToggle}
                  disabled={!serverRunning || loading}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:py-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">stop_circle</span>
                  Stop DNS
                </button>
              ) : (
                <button
                  onClick={handleDnsToggle}
                  disabled={!serverRunning || loading}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:py-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">play_circle</span>
                  Start DNS
                </button>
              )}

              {/* Warning below button */}
              {warning && (
                <div className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-amber-500">
                  <span className="material-symbols-outlined text-[14px]">warning</span>
                  <span>{warning}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="mx-4 flex w-full max-w-sm flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-xl sm:p-6">
            <h3 className="font-semibold text-text-main">Sudo Password Required</h3>
            <div className="flex items-start gap-3 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
              <span className="material-symbols-outlined text-yellow-500 text-[20px]">warning</span>
              <p className="text-xs text-text-muted">Required to modify /etc/hosts and flush DNS cache</p>
            </div>
            <Input
              type="password"
              placeholder="Enter sudo password"
              value={sudoPassword}
              onChange={(e) => setSudoPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !loading) handleConfirmPassword(); }}
            />
            {modalError && (
              <div className="flex items-center gap-2 px-2 py-1.5 rounded text-xs bg-red-500/10 text-red-600">
                <span className="material-symbols-outlined text-[14px]">error</span>
                <span>{modalError}</span>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setShowPasswordModal(false); setSudoPassword(""); setModalError(null); }} disabled={loading}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmPassword} loading={loading}>
                Confirm
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Model Select Modal */}
      {modalOpen && (
        <ModelSelectModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onSelect={handleModelSelect}
          selectedModel={currentEditingAlias ? modelMappings[currentEditingAlias] : null}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={`Select model for ${currentEditingAlias}`}
        />
      )}
    </>
  );
}
