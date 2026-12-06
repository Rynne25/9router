"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import PropTypes from "prop-types";
import { Button } from "@/shared/components";
import { NumberTicker } from "@/shared/components/hud";
import { getProviderIconSrc, markProviderIconMissing } from "@/shared/utils/providerIcon";

/**
 * Render provider detail page header, Luminous Sapphire-Indigo Obsidian Prism Glass Hero Bento card,
 * deprecation/notice banners, and compatible node details card.
 */
export default function ProviderDetailHeader({
  providerInfo,
  providerNode,
  connectionsCount,
  connections = [],
  isOpenAICompatible,
  isAnthropicCompatible,
  isCompatible,
  onOpenAddApiKey,
  onOpenEditNode,
  onDeleteNode,
}) {
  const [headerImgError, setHeaderImgError] = useState(false);

  const isAntigravity = providerInfo?.id === "antigravity";

  const getHeaderIconPath = () => {
    if (isOpenAICompatible && providerInfo.apiType) {
      return providerInfo.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png";
    }
    if (isAnthropicCompatible) {
      return "/providers/anthropic-m.png";
    }
    return getProviderIconSrc(providerInfo.id);
  };

  const iconPath = getHeaderIconPath();

  const healthyCount = connections.filter(
    (c) =>
      c.isActive !== false &&
      !c.validationBlocked &&
      !c.providerSpecificData?.validationBlocked &&
      c.testStatus !== "error" &&
      c.testStatus !== "unavailable"
  ).length;

  const issueCount = connections.filter(
    (c) =>
      c.isActive !== false &&
      (c.validationBlocked ||
        c.providerSpecificData?.validationBlocked ||
        c.testStatus === "error" ||
        c.testStatus === "unavailable")
  ).length;

  const deprecationText = providerInfo.deprecationNotice || providerInfo.deprecationReason;
  const noticeMessage =
    typeof providerInfo.notice === "string"
      ? providerInfo.notice
      : providerInfo.notice?.message || providerInfo.notice?.text;

  return (
    <>
      <div className="min-w-0 flex flex-col gap-4">
        <Link
          href="/dashboard/providers"
          data-cursor-target
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-white/[0.11] bg-white/[0.045] px-3 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-md transition-colors hover:border-sky-300/40 hover:text-sky-200"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Quay lại Nhà cung cấp</span>
        </Link>

        <section className="relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-5 sm:p-6 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-20 size-64 rounded-full bg-sky-400/12 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-12 size-56 rounded-full bg-indigo-500/12 blur-3xl"
          />

          <div className="relative z-10 flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <div
                className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-sky-300/30 bg-white/[0.045] shadow-inner"
                style={{
                  backgroundColor: providerInfo.color ? `${providerInfo.color}18` : undefined,
                  boxShadow: providerInfo.color ? `0 0 24px -8px ${providerInfo.color}66` : undefined,
                }}
              >
                {headerImgError || !iconPath ? (
                  <span className="font-mono text-base font-bold" style={{ color: providerInfo.color || "#7dd3fc" }}>
                    {providerInfo.textIcon || providerInfo.id.slice(0, 2).toUpperCase()}
                  </span>
                ) : (
                  <Image
                    src={iconPath}
                    alt={providerInfo.name}
                    width={48}
                    height={48}
                    className="max-h-11 max-w-11 rounded-xl object-contain"
                    sizes="48px"
                    onError={() => {
                      markProviderIconMissing(providerInfo.id);
                      setHeaderImgError(true);
                    }}
                    loading="lazy"
                    decoding="async"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/30 bg-sky-400/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
                    <span className="size-1.5 rounded-full bg-sky-400 animate-pulse" />
                    {isAntigravity ? "Trung tâm tài khoản Antigravity" : `Hồ sơ nhà cung cấp · ${providerInfo.id}`}
                  </span>
                  {(providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website) && (
                    <a
                      href={providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-cursor-target
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200 transition-colors hover:bg-indigo-500/20"
                    >
                      <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                      <span>{providerInfo.notice?.apiKeyUrl ? "Lấy API Key" : "Đăng ký / Tìm hiểu thêm"}</span>
                    </a>
                  )}
                </div>

                <h1 className="truncate text-2xl font-semibold tracking-tight text-sky-50 sm:text-3xl">
                  {providerInfo.name}
                </h1>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] px-2.5 py-1 text-sky-100 backdrop-blur-xl">
                    <span className="size-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                    <NumberTicker value={connectionsCount} className="font-mono font-semibold tabular-nums text-sky-200" />
                    <span className="text-slate-300">kết nối</span>
                  </span>

                  {connections.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-emerald-300">
                      <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(168,85,247,0.8)]" />
                      <NumberTicker value={healthyCount} className="font-mono font-semibold tabular-nums" />
                      <span>sẵn sàng</span>
                    </span>
                  )}

                  {issueCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-400/10 px-2.5 py-1 text-rose-300">
                      <span className="size-1.5 rounded-full bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.8)]" />
                      <NumberTicker value={issueCount} className="font-mono font-semibold tabular-nums" />
                      <span>cảnh báo</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isAntigravity && (
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  href="/dashboard/quota?provider=antigravity"
                  data-cursor-target
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-400/12 px-3.5 text-xs font-semibold text-emerald-300 shadow-[0_0_18px_-6px_rgba(168,85,247,0.45)] transition-colors hover:bg-emerald-400/20"
                >
                  <span className="material-symbols-outlined text-[16px]">data_usage</span>
                  <span>Bảng Quota</span>
                </Link>
                <Link
                  href="/dashboard/mitm"
                  data-cursor-target
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-300/40 bg-gradient-to-r from-sky-400/18 to-indigo-500/18 px-3.5 text-xs font-semibold text-sky-200 shadow-[0_0_18px_-6px_rgba(56,189,248,0.45)] transition-colors hover:border-sky-300/65"
                >
                  <span className="material-symbols-outlined text-[16px]">security</span>
                  <span>Proxy MITM</span>
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>

      {providerInfo.deprecated && deprecationText && (
        <div className="relative overflow-hidden transform-gpu isolate flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-gradient-to-b from-[rgba(46,32,16,0.72)] to-[rgba(24,18,12,0.86)] px-4 py-3 backdrop-blur-xl">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-amber-300/35 via-amber-400/10 to-transparent"
            aria-hidden="true"
          />
          <span className="material-symbols-outlined mt-0.5 shrink-0 text-[16px] text-amber-400">warning</span>
          <p className="text-xs leading-relaxed text-amber-200">{deprecationText}</p>
        </div>
      )}

      {Boolean(noticeMessage) && !providerInfo.deprecated && (
        <div className="relative overflow-hidden transform-gpu isolate flex flex-col gap-2 rounded-2xl border border-sky-300/30 bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] px-4 py-3 backdrop-blur-xl sm:flex-row sm:items-center">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <span className="material-symbols-outlined shrink-0 text-[16px] text-sky-400">info</span>
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-sky-100">
            {noticeMessage}
          </p>
          {providerInfo.notice?.apiKeyUrl && (
            <a
              href={providerInfo.notice.apiKeyUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor-target
              className="inline-flex justify-center rounded-lg border border-sky-300/40 bg-sky-400/20 px-3 py-1 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/30"
            >
              Lấy API Key →
            </a>
          )}
        </div>
      )}

      {isCompatible && providerNode && (
        <div className="relative overflow-hidden transform-gpu isolate [touch-action:pan-y] rounded-2xl border border-white/[0.11] bg-gradient-to-b from-[rgba(22,26,38,0.56)] via-[rgba(13,16,25,0.54)] to-[rgba(8,10,16,0.62)] p-5 backdrop-blur-xl shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(186,230,253,0.16)]">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-sky-300/25 via-indigo-400/10 to-transparent"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-sky-50">
                {isAnthropicCompatible ? "Chi tiết Node Anthropic Compatible" : "Chi tiết Node OpenAI Compatible"}
              </h2>
              <p className="break-all font-mono text-xs text-slate-300 mt-1">
                {isAnthropicCompatible
                  ? "Messages API"
                  : providerNode.apiType === "responses"
                    ? "Responses API"
                    : "Chat Completions"}{" "}
                · {(providerNode.baseUrl || "").replace(/\/$/, "")}/
                {isAnthropicCompatible ? "messages" : providerNode.apiType === "responses" ? "responses" : "chat/completions"}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
              <Button size="sm" icon="add" onClick={onOpenAddApiKey} data-cursor-target className="w-full sm:w-auto">
                Thêm API Key
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="edit"
                onClick={onOpenEditNode}
                data-cursor-target
                className="w-full sm:w-auto"
              >
                Sửa
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="delete"
                onClick={onDeleteNode}
                data-cursor-target
                className="w-full sm:w-auto"
              >
                Xóa
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

ProviderDetailHeader.propTypes = {
  providerInfo: PropTypes.object.isRequired,
  providerNode: PropTypes.object,
  connectionsCount: PropTypes.number.isRequired,
  connections: PropTypes.array,
  isOpenAICompatible: PropTypes.bool.isRequired,
  isAnthropicCompatible: PropTypes.bool.isRequired,
  isCompatible: PropTypes.bool.isRequired,
  onOpenAddApiKey: PropTypes.func.isRequired,
  onOpenEditNode: PropTypes.func.isRequired,
  onDeleteNode: PropTypes.func.isRequired,
};
