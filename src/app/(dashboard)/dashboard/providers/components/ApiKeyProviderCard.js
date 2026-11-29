"use client";

import { memo } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { Badge, Toggle } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import {
  OPENAI_COMPATIBLE_PREFIX,
  ANTHROPIC_COMPATIBLE_PREFIX,
} from "@/shared/constants/providers";
import { cn } from "@/shared/utils/cn";
import { getStatusDisplay } from "../utils/providerStats";

function ApiKeyProviderCard({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
}) {
  const { connected, error, errorCode, errorTime, allDisabled } = stats;
  const isCompatible = providerId.startsWith(OPENAI_COMPATIBLE_PREFIX);
  const isAnthropicCompatible = providerId.startsWith(
    ANTHROPIC_COMPATIBLE_PREFIX,
  );

  const getIconPath = () => {
    if (isCompatible && provider.apiType)
      return provider.apiType === "responses"
        ? "/providers/oai-r.png"
        : "/providers/oai-cc.png";
    if (isAnthropicCompatible) return "/providers/anthropic-m.png";
    return getProviderIconSrc(provider.id);
  };

  return (
    <Link
      href={`/dashboard/providers/${providerId}`}
      className="group min-w-0 block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <div
        className={cn(
          "glass-panel h-full rounded-2xl p-4 transition-all duration-200 cursor-pointer hover:border-sky-400/45 hover:shadow-[0_12px_28px_-10px_rgba(56,189,248,0.22)] flex flex-col justify-between gap-3",
          allDisabled && "opacity-55",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className="size-10 shrink-0 rounded-xl border border-white/10 flex items-center justify-center mt-0.5"
              style={{
                backgroundColor: `${provider.color?.length > 7 ? provider.color : provider.color + "18"}`,
              }}
            >
              <ProviderIcon
                src={getIconPath()}
                alt={provider.name}
                size={28}
                className="object-contain rounded-lg max-w-[28px] max-h-[28px]"
                fallbackText={
                  provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                }
                fallbackColor={provider.color}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="break-words text-sm font-semibold text-text-main group-hover:text-sky-300 transition-colors leading-snug">
                {provider.name}
              </h3>
              <div className="flex min-w-0 items-center gap-1.5 text-xs flex-wrap">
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
                        {provider.apiType === "responses"
                          ? "Responses"
                          : "Chat"}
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
                      <span className="font-mono text-[10.5px] tabular-nums text-text-muted">{errorTime}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {stats.total > 0 && (
              <div
                className="opacity-100 transition-opacity"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onToggle) onToggle(!allDisabled ? false : true);
                }}
              >
                <Toggle
                  size="sm"
                  checked={!allDisabled}
                  onChange={() => {}}
                  title={allDisabled ? "Bật nhà cung cấp" : "Tắt nhà cung cấp"}
                  ariaLabel={allDisabled ? `Bật nhà cung cấp ${provider.name}` : `Tắt nhà cung cấp ${provider.name}`}
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 mt-auto">
          <span className="glass-well rounded-md px-2 py-0.5 font-mono text-[10px] text-text-muted">
            {isCompatible ? "OpenAI / Anthropic" : authType === "cookie" ? "Cookie Web" : "API Key"}
          </span>
          <span className="text-[11px] text-sky-400/80 font-medium group-hover:text-sky-300 flex items-center gap-0.5">
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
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
};

export default memo(ApiKeyProviderCard);
