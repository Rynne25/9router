"use client";

import Link from "next/link";
import { CardSkeleton, Button } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { OAUTH_PROVIDERS } from "@/shared/constants/config";
import { STATUS_FILTER_OPTIONS } from "./utils";
import { dualAuthTypes } from "./utils/providerStats";
import { useProvidersOverview } from "./hooks/useProvidersOverview";
import { useRemoteSyncReceiver } from "./hooks/useRemoteSyncReceiver";
import ProviderCard from "./components/ProviderCard";
import ApiKeyProviderCard from "./components/ApiKeyProviderCard";
import ProviderTestResultsModal from "./components/ProviderTestResultsModal";
import ModelAvailabilityBadge from "./components/ModelAvailabilityBadge";
import AddCompatibleModal from "./components/AddCompatibleModal";
import RemoteSyncModal from "./components/RemoteSyncModal";
import BatchTestButton from "./components/BatchTestButton";

function SectionHeader({ title, count, accent = "cyan", action }) {
  const dotClass =
    accent === "indigo"
      ? "bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.75)]"
      : accent === "emerald"
        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
        : "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.75)]";

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`size-2 rounded-full shrink-0 ${dotClass}`} />
        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-text-main leading-tight">
          {title}
        </h2>
        {typeof count === "number" && (
          <span className="glass-well rounded-full px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
            {count}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

export default function ProvidersPage() {
  const ov = useProvidersOverview();
  const sync = useRemoteSyncReceiver({ onConnectionsUpdated: ov.setConnections });

  if (ov.loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  const agAuthTypes = dualAuthTypes(OAUTH_PROVIDERS?.antigravity, "antigravity");
  const agStats = ov.getProviderStats("antigravity", agAuthTypes);
  const customCount = ov.compatibleProviders.length + ov.anthropicCompatibleProviders.length;
  const oauthCount = ov.oauthEntries.length;
  const freeCount = ov.freeEntries.length + ov.freeTierEntries.length;
  const apikeyCount = ov.apikeyEntries.length + ov.webCookieEntries.length;

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      {/* Pinned Antigravity Flagship Bento Banner */}
      <section className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-sky-400/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 size-64 rounded-full bg-indigo-500/12 blur-3xl"
        />
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="size-12 shrink-0 rounded-2xl border border-sky-400/35 bg-gradient-to-br from-sky-400/18 to-indigo-500/18 flex items-center justify-center shadow-[0_0_24px_-6px_rgba(56,189,248,0.45)]">
              <ProviderIcon
                src="/providers/antigravity.png"
                alt="Antigravity"
                size={28}
                className="size-7 rounded-lg object-contain"
                fallbackText="AG"
              />
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-400/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                  <span className="size-1.5 rounded-full bg-sky-400 animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
                  Ưu tiên chính
                </span>
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-text-main">
                  Nhóm tài khoản Antigravity
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="glass-well inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-text-muted">
                  <span>Tổng</span>
                  <NumberTicker value={agStats.total} className="font-mono font-semibold tabular-nums text-text-main" />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-emerald-300">
                  <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                  <span>Đã kết nối</span>
                  <NumberTicker value={agStats.connected} className="font-mono font-semibold tabular-nums" />
                </span>
                {agStats.error > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-400/10 px-2.5 py-1 text-rose-300">
                    <span className="size-1.5 rounded-full bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.8)]" />
                    <span>Lỗi</span>
                    <NumberTicker value={agStats.error} className="font-mono font-semibold tabular-nums" />
                    {agStats.errorCode ? <span className="font-mono">({agStats.errorCode})</span> : ""}
                  </span>
                )}
                {agStats.allDisabled && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-amber-300">
                    <span className="size-1.5 rounded-full bg-amber-400" />
                    <span>Đang tắt</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/dashboard/providers/antigravity"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-gradient-to-r from-sky-400/20 to-indigo-500/20 px-3.5 text-xs font-semibold text-sky-200 shadow-[0_0_20px_-6px_rgba(56,189,248,0.45)] hover:border-sky-400/65 hover:from-sky-400/28 hover:to-indigo-500/28 transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">manage_accounts</span>
              <span>Quản lý tài khoản</span>
            </Link>
            <Link
              href="/dashboard/quota?provider=antigravity"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-400/12 px-3.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">data_usage</span>
              <span>Bảng Quota</span>
            </Link>
            <Link
              href="/dashboard/mitm"
              className="glass-well inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-text-main hover:border-sky-400/40 hover:text-sky-300 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">security</span>
              <span>Proxy MITM</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Filter & Sync Control Strip */}
      <div className="glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="material-symbols-outlined text-[16px] text-sky-400">hub</span>
          <span>Quản lý kết nối OAuth, API Key, Endpoint tùy chỉnh và nhóm miễn phí</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {sync.isSyncReceiver && (
            <button
              type="button"
              onClick={() => sync.setShowRemoteSyncModal(true)}
              className="inline-flex h-8 items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 hover:bg-emerald-400/18 px-3 text-xs font-medium text-emerald-300 transition-all cursor-pointer"
              title="Cấu hình nhận tài khoản 1 chiều từ các máy nguồn"
            >
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="material-symbols-outlined text-[15px]">cloud_download</span>
              <span>Đồng bộ 1 chiều</span>
            </button>
          )}
          <select
            value={ov.statusFilter}
            onChange={(e) => ov.setStatusFilter(e.target.value)}
            className="glass-well h-8 rounded-xl px-3 text-xs text-text-main outline-none transition-colors hover:border-sky-400/40 focus:border-sky-400/50"
            aria-label="Lọc nhà cung cấp theo trạng thái kết nối"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      {!ov.hasAnyResult && (
        <div className="glass-panel rounded-2xl border-dashed border-white/15 py-10 text-center">
          <span className="material-symbols-outlined text-[32px] text-text-muted mb-2 block">search_off</span>
          <p className="text-text-muted text-sm">Không có nhà cung cấp nào khớp với từ khóa hoặc bộ lọc</p>
        </div>
      )}

      {/* Custom Providers (OpenAI/Anthropic Compatible) — dynamic */}
      <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <SectionHeader
          title="Nhà cung cấp tùy chỉnh (OpenAI / Anthropic Compatible)"
          count={customCount}
          accent="indigo"
          action={
            <div className="grid grid-cols-1 gap-2 sm:flex sm:w-auto">
              <Button size="sm" icon="add" onClick={() => ov.setShowAddAnthropicCompatibleModal(true)} className="w-full sm:w-auto">
                Thêm Anthropic Compatible
              </Button>
              <Button size="sm" variant="secondary" icon="add" onClick={() => ov.setShowAddCompatibleModal(true)} className="w-full sm:w-auto">
                Thêm OpenAI Compatible
              </Button>
            </div>
          }
        />
        {customCount === 0 ? (
          <div className="glass-well flex items-center justify-center gap-2 py-4 px-4 rounded-xl border-dashed border-white/10 text-text-muted text-xs sm:text-sm">
            <span className="material-symbols-outlined text-[18px] text-indigo-400">extension</span>
            <span>Chưa có nhà cung cấp tùy chỉnh — dùng các nút trên để thêm endpoint tương thích OpenAI / Anthropic</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {[...ov.compatibleProviders, ...ov.anthropicCompatibleProviders].map((info) => (
              <ApiKeyProviderCard
                key={info.id}
                providerId={info.id}
                provider={info}
                stats={ov.getProviderStats(info.id, "apikey")}
                authType="compatible"
                onToggle={(active) => ov.handleToggleProvider(info.id, "apikey", active)}
              />
            ))}
          </div>
        )}
      </section>

      {/* OAuth Providers */}
      {ov.oauthEntries.length > 0 && (
        <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <SectionHeader
            title="Nhà cung cấp OAuth"
            count={oauthCount}
            accent="cyan"
            action={
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <ModelAvailabilityBadge />
                <BatchTestButton mode="oauth" testingMode={ov.testingMode} onTest={ov.handleBatchTest} label="OAuth" />
              </div>
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {ov.oauthEntries.map(([key, info]) => (
              <ProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={ov.getProviderStats(key, dualAuthTypes(info, key))}
                authType="oauth"
                onToggle={(active) => ov.handleToggleProvider(key, dualAuthTypes(info, key), active)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Free Tier Providers */}
      {freeCount > 0 && (
        <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <SectionHeader
            title="Nhà cung cấp Miễn phí"
            count={freeCount}
            accent="emerald"
            action={
              <BatchTestButton mode="free" testingMode={ov.testingMode} onTest={ov.handleBatchTest} label="Miễn phí" />
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {ov.freeEntries.map(([key, info]) => (
              <ProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={ov.getProviderStats(key, dualAuthTypes(info, key))}
                authType="free"
                onToggle={(active) => ov.handleToggleProvider(key, dualAuthTypes(info, key), active)}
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
                  authType={Array.isArray(types) ? (types[0] ?? "apikey") : types}
                  onToggle={(active) => ov.handleToggleProvider(key, types, active)}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* API Key Providers — fixed list */}
      {ov.apikeyEntries.length > 0 && (
        <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <SectionHeader
            title="Nhà cung cấp API Key"
            count={apikeyCount}
            accent="indigo"
            action={
              <BatchTestButton mode="apikey" testingMode={ov.testingMode} onTest={ov.handleBatchTest} label="API Key" />
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {ov.visibleApikeyEntries.map(([key, info]) => (
              <ApiKeyProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={ov.getProviderStats(key, "apikey")}
                authType="apikey"
                onToggle={(active) => ov.handleToggleProvider(key, "apikey", active)}
              />
            ))}
            {ov.webCookieEntries.map(([key, info]) => (
              <ApiKeyProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={ov.getProviderStats(key, "cookie")}
                authType="cookie"
                onToggle={(active) => ov.handleToggleProvider(key, "cookie", active)}
              />
            ))}
          </div>
          {!ov.isApikeySearching && !ov.showAllApikey && ov.hiddenApikeyCount > 0 && (
            <button
              type="button"
              onClick={() => ov.setShowAllApikey(true)}
              className="glass-well flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400/35 px-3 py-2.5 text-xs font-medium text-sky-300 transition-colors hover:border-sky-400/60 hover:bg-sky-400/10 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">expand_more</span>
              <span>Hiển thị toàn bộ {ov.apikeyEntries.length} nhà cung cấp</span>
            </button>
          )}
        </section>
      )}

      <AddCompatibleModal
        variant="openai"
        isOpen={ov.showAddCompatibleModal}
        onClose={() => ov.setShowAddCompatibleModal(false)}
        onCreated={(node) => { ov.handleAddProviderNode(node); ov.setShowAddCompatibleModal(false); }}
      />
      <AddCompatibleModal
        variant="anthropic"
        isOpen={ov.showAddAnthropicCompatibleModal}
        onClose={() => ov.setShowAddAnthropicCompatibleModal(false)}
        onCreated={(node) => { ov.handleAddProviderNode(node); ov.setShowAddAnthropicCompatibleModal(false); }}
      />

      {sync.isSyncReceiver && (
        <RemoteSyncModal
          isOpen={sync.showRemoteSyncModal}
          onClose={() => sync.setShowRemoteSyncModal(false)}
          onSyncComplete={sync.handleSyncComplete}
        />
      )}

      <ProviderTestResultsModal results={ov.testResults} onClose={() => ov.setTestResults(null)} />
    </div>
  );
}
