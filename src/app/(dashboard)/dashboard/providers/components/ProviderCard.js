"use client";

import { memo } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { Badge, Toggle } from "@/shared/components";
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

function ProviderCard({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
}) {
  const { connected, error, errorCode, errorTime, allDisabled } = stats;
  const isNoAuth = !!provider.noAuth;
  const isAntigravity = providerId === "antigravity";

  return (
    <Link
      href={`/dashboard/providers/${providerId}`}
      className="group min-w-0 block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <div
        className={cn(
          "h-full rounded-2xl p-4 cursor-pointer transition-all duration-200 flex flex-col justify-between gap-3",
          isAntigravity
            ? "glass-panel-elevated border-sky-400/40 hover:border-sky-400/75 hover:shadow-[0_12px_32px_-10px_rgba(56,189,248,0.35)]"
            : "glass-panel hover:border-sky-400/45 hover:shadow-[0_12px_28px_-10px_rgba(56,189,248,0.22)]",
          allDisabled && "opacity-55",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={cn(
                "size-10 shrink-0 rounded-xl flex items-center justify-center border mt-0.5",
                isAntigravity
                  ? "border-sky-400/45 bg-sky-400/10"
                  : "border-white/10 bg-white/5",
              )}
              style={{
                backgroundColor: `${provider.color?.length > 7 ? provider.color : provider.color + "18"}`,
              }}
            >
              <ProviderIcon
                src={`/providers/${provider.id}.png`}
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
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="break-words text-sm font-semibold text-text-main group-hover:text-sky-300 transition-colors leading-snug">
                  {provider.name}
                </h3>
                {isAntigravity && (
                  <span className="shrink-0 rounded-full border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                    Ưu tiên
                  </span>
                )}
              </div>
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
                ) : isNoAuth ? (
                  <Badge variant="success" size="sm" dot>
                    Sẵn sàng
                  </Badge>
                ) : (
                  <>
                    {getStatusDisplay(connected, error, errorCode)}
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

        {authType && (
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 mt-auto">
            <span className="glass-well rounded-md px-2 py-0.5 font-mono text-[10px] text-text-muted">
              {AUTH_LABELS[authType] || authType}
            </span>
            <span className="text-[11px] text-sky-400/80 font-medium group-hover:text-sky-300 flex items-center gap-0.5">
              <span>Chi tiết</span>
              <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
            </span>
          </div>
        )}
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
};

export default memo(ProviderCard);
