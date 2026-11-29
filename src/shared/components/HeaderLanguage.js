"use client";

import { useState, useSyncExternalStore } from "react";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_NAMES, normalizeLocale } from "@/i18n/config";
import { onLocaleChange } from "@/i18n/runtime";
import { LOCALE_FLAGS } from "@/shared/constants/locales";
import LanguageSwitcher from "./LanguageSwitcher";

const LOCALE_BADGE_CODES = {
  vi: "VN",
  en: "EN",
};

function getLocaleFromCookie() {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : DEFAULT_LOCALE;
  return normalizeLocale(value);
}

function subscribeLocale(callback) {
  return onLocaleChange(callback);
}

function getServerLocaleSnapshot() {
  return DEFAULT_LOCALE;
}

export default function HeaderLanguage() {
  const [open, setOpen] = useState(false);
  const [overrideLocale, setOverrideLocale] = useState(null);
  const storeLocale = useSyncExternalStore(
    subscribeLocale,
    getLocaleFromCookie,
    getServerLocaleSnapshot
  );
  const locale = overrideLocale || storeLocale || DEFAULT_LOCALE;
  const displayLabel = LOCALE_BADGE_CODES[locale] || LOCALE_FLAGS[locale] || locale.toUpperCase();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center justify-center size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/5 transition-all text-[11px] font-mono font-semibold"
        title={`Ngôn ngữ: ${LOCALE_NAMES[locale] || locale}`}
        aria-label={`Chọn ngôn ngữ (${LOCALE_NAMES[locale] || locale})`}
        data-i18n-skip="true"
        suppressHydrationWarning
      >
        <span className="leading-none" suppressHydrationWarning>
          {displayLabel}
        </span>
      </button>

      <LanguageSwitcher
        hideTrigger
        isOpen={open}
        onClose={(next) => {
          setOpen(false);
          if (next) setOverrideLocale(normalizeLocale(next));
        }}
      />
    </>
  );
}
