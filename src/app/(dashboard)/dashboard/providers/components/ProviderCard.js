"use client";

import { memo } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { Badge } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { cn } from "@/shared/utils/cn";
import { getStatusDisplay } from "../utils/providerStats";

const AUTH_LABELS = {
  oauth: "OAuth",
  free: "Miễn phí",
  apikey: "API Key",
  cookie: "Cookie",
  compatible: "Compatible",
};

/**
 * Unified Soft Toggle (Luminous Sapphire-Indigo Obsidian Prism Glass).
 */
export function SoftToggle({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  title,
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!disabled && onChange) {
          onChange(!checked);
        }
      }}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border p-[2px] transition-colors duration-200 ease-out cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/40",
        checked
          ? "border-sky-300/35 bg-sky-400/20"
          : "border-white/[0.10] bg-white/[0.05]",
        disabled && "opacity-45 cursor-not-allowed"
      )}
    >
      <span
        className={cn(
          "size-3 rounded-full shadow-sm transition-transform duration-200 ease-out",
          checked ? "translate-x-3.5 bg-sky-100" : "translate-x-0 bg-slate-400"
        )}
      />
    </button>
  );
}

SoftToggle.propTypes = {
  checked: PropTypes.bool.isRequired,
  onChange: PropTypes.func,
  disabled: PropTypes.bool,
  ariaLabel: PropTypes.string,
  title: PropTypes.string,
};

function ProviderCard({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
  compact = false,
}) {
  const { connected = 0, error = 0, errorCode, errorTime, allDisabled = false } =
    stats || {};
  const isAntigravity = providerId === "antigravity";
  const isNoAuth = Boolean(provider.noAuth);
  const authLabel =
    AUTH_LABELS[authType] || (isNoAuth ? "Không cần xác thực" : "OAuth");
  const isHealthyConnected = (connected > 0 || isNoAuth) && !allDisabled;
  const hasErrorOnly = error > 0 && connected === 0 && !allDisabled;

  const iconBgStyle = provider.color
    ? {
        backgroundColor: `${
          provider.color.length > 7 ? provider.color : `${provider.color}1e`
        }`,
      }
    : undefined;

  if (compact) {
    return (
      <Link
        href={`/dashboard/providers/${providerId}`}
        className="group block min-w-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
      >
        <div
          className={cn(
            "relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-xl border bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] px-3.5 py-2.5 backdrop-blur-xl shadow-[0_8px_22px_-6px_rgba(0,0,0,0.50),inset_0_1px_0_rgba(186,230,253,0.14)] transition-all duration-200 cursor-pointer flex items-center justify-between gap-3",
            isAntigravity
              ? "border-sky-300/35 hover:border-sky-300/60"
              : "border-white/[0.11] hover:border-sky-300/35",
            isAntigravity && isHealthyConnected && "border-l-2 border-l-sky-300/65",
            !isAntigravity && isHealthyConnected && "border-l-2 border-l-emerald-400/55",
            hasErrorOnly && "border-l-2 border-l-rose-400/55",
            allDisabled && "opacity-60"
          )}
        >
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />

          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg border bg-[rgba(14,22,48,0.75)]",
                isAntigravity ? "border-sky-300/35" : "border-white/[0.12]"
              )}
              style={iconBgStyle}
            >
              <ProviderIcon
                src={`/providers/${provider.id}.png`}
                alt={provider.name}
                size={20}
                className="max-h-[20px] max-w-[20px] rounded object-contain"
                fallbackText={
                  provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                }
                fallbackColor={provider.color}
              />
            </div>

            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-sky-50 transition-colors group-hover:text-sky-300">
                {provider.name}
              </h3>
              <span className="rounded border border-white/[0.10] bg-[rgba(14,22,48,0.75)] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                {authLabel}
              </span>
              {isAntigravity && (
                <span className="rounded-full border border-sky-300/35 bg-sky-400/15 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-200">
                  Ưu tiên
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              {allDisabled ? (
                <Badge variant="default" size="sm">
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[12px]">
                      pause_circle
                    </span>
                    Đang tắt
                  </span>
                </Badge>
              ) : isNoAuth ? (
                <Badge variant="success" size="sm" dot>
                  Sẵn sàng
                </Badge>
              ) : (
                getStatusDisplay(connected, error, errorCode)
              )}
            </div>

            {stats?.total > 0 && onToggle && (
              <SoftToggle
                checked={!allDisabled}
                onChange={onToggle}
                ariaLabel={`Bật hoặc tắt ${provider.name}`}
                title={allDisabled ? "Bật nhà cung cấp" : "Tắt nhà cung cấp"}
              />
            )}

            <span
              className="material-symbols-outlined text-[16px] text-slate-400 transition-all group-hover:translate-x-0.5 group-hover:text-sky-300"
              aria-hidden="true"
            >
              chevron_right
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={`/dashboard/providers/${providerId}`}
      className="group block min-w-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
    >
      <div
        className={cn(
          "relative overflow-hidden transform-gpu isolate [touch-action:pan-y] h-full rounded-2xl border bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] transition-all duration-200 cursor-pointer flex flex-col justify-between gap-3",
          isAntigravity
            ? "border-sky-300/35 from-[rgba(20,34,74,0.86)] via-[rgba(14,23,54,0.88)] to-[rgba(9,16,38,0.94)] hover:border-sky-300/60 hover:shadow-[0_14px_32px_-8px_rgba(56,189,248,0.28),inset_0_1px_0_rgba(186,230,253,0.24)]"
            : "border-white/[0.11] hover:border-sky-300/35 hover:shadow-[0_12px_30px_-8px_rgba(56,189,248,0.18),inset_0_1px_0_rgba(186,230,253,0.20)]",
          isAntigravity && isHealthyConnected && "border-l-2 border-l-sky-300/65",
          !isAntigravity && isHealthyConnected && "border-l-2 border-l-emerald-400/55",
          hasErrorOnly && "border-l-2 border-l-rose-400/55",
          allDisabled && "opacity-60"
        )}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div
              className={cn(
                "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border bg-[rgba(14,22,48,0.75)]",
                isAntigravity ? "border-sky-300/35" : "border-white/[0.12]"
              )}
              style={iconBgStyle}
            >
              <ProviderIcon
                src={`/providers/${provider.id}.png`}
                alt={provider.name}
                size={28}
                className="max-h-[28px] max-w-[28px] rounded-lg object-contain"
                fallbackText={
                  provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                }
                fallbackColor={provider.color}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="break-words text-sm font-semibold leading-snug text-sky-50 transition-colors group-hover:text-sky-300">
                  {provider.name}
                </h3>
                {isAntigravity && (
                  <span className="rounded-full border border-sky-300/35 bg-sky-400/15 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-200">
                    Ưu tiên
                  </span>
                )}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                {allDisabled ? (
                  <Badge variant="default" size="sm">
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[12px]">
                        pause_circle
                      </span>
                      Đang tắt
                    </span>
                  </Badge>
                ) : isNoAuth ? (
                  <Badge variant="success" size="sm" dot>
                    Sẵn sàng
                  </Badge>
                ) : (
                  <>
                    {getStatusDisplay(connected, error, errorCode)}
                    {errorTime && (
                      <span className="font-mono text-[10.5px] tabular-nums text-slate-400">
                        {errorTime}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {stats?.total > 0 && onToggle && (
            <div className="shrink-0 pt-0.5">
              <SoftToggle
                checked={!allDisabled}
                onChange={onToggle}
                ariaLabel={`Bật hoặc tắt ${provider.name}`}
                title={allDisabled ? "Bật nhà cung cấp" : "Tắt nhà cung cấp"}
              />
            </div>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px] text-slate-400">
          <span className="rounded-md border border-white/[0.10] bg-[rgba(14,22,48,0.75)] px-2 py-0.5 font-mono text-[10px] text-slate-300">
            {authLabel}
          </span>
          <span className="inline-flex items-center gap-0.5 text-slate-400 transition-colors group-hover:text-sky-300">
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[14px] transition-transform group-hover:translate-x-0.5">
              arrow_forward
            </span>
          </span>
        </div>
      </div>
    </Link>
  );
}

ProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    color: PropTypes.string,
    textIcon: PropTypes.string,
    noAuth: PropTypes.bool,
  }).isRequired,
  stats: PropTypes.shape({
    connected: PropTypes.number,
    error: PropTypes.number,
    errorCode: PropTypes.string,
    errorTime: PropTypes.string,
    total: PropTypes.number,
    allDisabled: PropTypes.bool,
  }).isRequired,
  authType: PropTypes.string,
  onToggle: PropTypes.func,
  compact: PropTypes.bool,
};

export default memo(ProviderCard);
