"use client";

import { memo } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { Badge } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import {
  OPENAI_COMPATIBLE_PREFIX,
  ANTHROPIC_COMPATIBLE_PREFIX,
} from "@/shared/constants/providers";
import { cn } from "@/shared/utils/cn";
import { getStatusDisplay } from "../utils/providerStats";
import { SoftToggle } from "./ProviderCard";

function ApiKeyProviderCard({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
  compact = false,
}) {
  const { connected = 0, error = 0, errorCode, errorTime, allDisabled = false } =
    stats || {};
  const isCompatible = providerId?.startsWith(OPENAI_COMPATIBLE_PREFIX);
  const isAnthropicCompatible = providerId?.startsWith(
    ANTHROPIC_COMPATIBLE_PREFIX
  );
  const isHealthyConnected = connected > 0 && !allDisabled;
  const hasErrorOnly = error > 0 && connected === 0 && !allDisabled;

  const getIconPath = () => {
    if (isCompatible && provider.apiType) {
      return provider.apiType === "responses"
        ? "/providers/oai-r.png"
        : "/providers/oai-cc.png";
    }
    if (isAnthropicCompatible) return "/providers/anthropic-m.png";
    return getProviderIconSrc(provider.id);
  };

  const authTagLabel = isCompatible
    ? "OpenAI Comp"
    : isAnthropicCompatible
      ? "Anthropic Comp"
      : authType === "cookie"
        ? "Cookie"
        : "API Key";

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
            "relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] px-3.5 py-2.5 backdrop-blur-xl shadow-[0_8px_22px_-6px_rgba(0,0,0,0.50),inset_0_1px_0_rgba(186,230,253,0.14)] transition-all duration-200 cursor-pointer hover:border-sky-300/35 flex items-center justify-between gap-3",
            isHealthyConnected && "border-l-2 border-l-emerald-400/55",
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
              className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.12] bg-[rgba(14,22,48,0.75)]"
              style={iconBgStyle}
            >
              <ProviderIcon
                src={getIconPath()}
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
                {authTagLabel}
              </span>
              {isCompatible && (
                <span className="rounded border border-indigo-400/25 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-indigo-200">
                  {provider.apiType === "responses" ? "Responses" : "Chat"}
                </span>
              )}
              {isAnthropicCompatible && (
                <span className="rounded border border-indigo-400/25 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-indigo-200">
                  Messages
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
          "relative overflow-hidden transform-gpu isolate [touch-action:pan-y] h-full rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(18,28,62,0.80)] via-[rgba(12,20,46,0.85)] to-[rgba(8,15,35,0.92)] p-4 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)] transition-all duration-200 cursor-pointer hover:border-sky-300/35 hover:shadow-[0_12px_30px_-8px_rgba(56,189,248,0.18),inset_0_1px_0_rgba(186,230,253,0.20)] flex flex-col justify-between gap-3",
          isHealthyConnected && "border-l-2 border-l-emerald-400/55",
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
              className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] bg-[rgba(14,22,48,0.75)]"
              style={iconBgStyle}
            >
              <ProviderIcon
                src={getIconPath()}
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
              <h3 className="break-words text-sm font-semibold leading-snug text-sky-50 transition-colors group-hover:text-sky-300">
                {provider.name}
              </h3>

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
                ) : (
                  <>
                    {getStatusDisplay(connected, error, errorCode)}
                    {isCompatible && (
                      <Badge variant="default" size="sm">
                        {provider.apiType === "responses" ? "Responses" : "Chat"}
                      </Badge>
                    )}
                    {isAnthropicCompatible && (
                      <Badge variant="default" size="sm">
                        Messages
                      </Badge>
                    )}
                    {authType === "cookie" && (
                      <Badge variant="default" size="sm">
                        Cookie
                      </Badge>
                    )}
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
            {authTagLabel}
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

ApiKeyProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    color: PropTypes.string,
    textIcon: PropTypes.string,
    apiType: PropTypes.string,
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

export default memo(ApiKeyProviderCard);
