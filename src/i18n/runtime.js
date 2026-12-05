"use client";

import { DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale } from "./config";

let translationMap = {};
let currentLocale = DEFAULT_LOCALE;
let reloadCallbacks = [];
let i18nInitialized = false;
let i18nDomReady = false;
const localeCache = new Map();

function waitForHydrationReady() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }
  const waitForSuspense = () =>
    new Promise((resolve) => {
      const deadline = Date.now() + 800;
      const check = () => {
        const hasPendingSuspense = Boolean(document.querySelector('template[id^="B:"]'));
        if (!hasPendingSuspense || Date.now() >= deadline) {
          // Wait an extra quiet window so React selective hydration of page chunks
          // finishes before mutating any text nodes in document.body.
          setTimeout(() => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }, 380);
        } else {
          setTimeout(check, 50);
        }
      };
      requestAnimationFrame(() => requestAnimationFrame(check));
    });

  if (document.readyState === "complete") {
    return waitForSuspense();
  }
  return new Promise((resolve) => {
    window.addEventListener(
      "load",
      () => {
        waitForSuspense().then(resolve);
      },
      { once: true }
    );
  });
}

// Read locale from cookie
function getLocaleFromCookie() {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : DEFAULT_LOCALE;
  return normalizeLocale(value);
}

// Load translation map (cached in memory per locale)
async function loadTranslations(locale) {
  if (locale === "en") {
    translationMap = {};
    return;
  }
  if (localeCache.has(locale)) {
    translationMap = localeCache.get(locale);
    return;
  }

  try {
    const response = await fetch(`/i18n/literals/${locale}.json`);
    const loaded = await response.json();
    localeCache.set(locale, loaded);
    translationMap = loaded;
  } catch (err) {
    console.error("Failed to load translations:", err);
    translationMap = {};
  }
}

// Translate text - exported for use in components
export function translate(text) {
  if (!text || typeof text !== "string") return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (currentLocale === "en") return text;
  return translationMap[trimmed] || text;
}

// Get current locale - exported for use in components
export function getCurrentLocale() {
  return currentLocale;
}

// Register callback for locale changes
export function onLocaleChange(callback) {
  reloadCallbacks.push(callback);
  return () => {
    reloadCallbacks = reloadCallbacks.filter(cb => cb !== callback);
  };
}

function markUntranslatable(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
  if (el.getAttribute("translate") !== "no") el.setAttribute("translate", "no");
  if (el.classList && !el.classList.contains("notranslate")) el.classList.add("notranslate");
}

function protectUntranslatable(root) {
  if (!root || root.nodeType !== Node.ELEMENT_NODE) return;
  if (root.matches?.(".material-symbols-outlined, code, pre, [data-i18n-skip]")) {
    markUntranslatable(root);
  }
  root.querySelectorAll?.(".material-symbols-outlined, code, pre, [data-i18n-skip]").forEach(markUntranslatable);
}

// Process text node
function processTextNode(node) {
  const current = node.nodeValue;
  if (!current || !current.trim()) return;

  // Skip if parent is script, style, code, or structural elements
  const parent = node.parentElement;
  if (!parent) return;

  if (
    parent.classList?.contains("material-symbols-outlined") ||
    parent.closest?.(".material-symbols-outlined, [data-i18n-skip], code, pre")
  ) {
    return;
  }

  const tagName = parent.tagName?.toLowerCase();

  // Skip elements that don't allow text nodes
  const skipTags = [
    "script", "style", "code", "pre",
    "colgroup", "table", "thead", "tbody", "tfoot", "tr",
    "select", "datalist", "optgroup"
  ];

  if (skipTags.includes(tagName)) return;

  // React reuses text nodes and rewrites their value on re-render (a
  // characterData mutation, no childList event). When the current value is
  // neither our last translation nor the recorded original, it is fresh
  // source text — re-capture it as the new original before translating.
  const isOurTranslation = node._translated != null && current === node._translated;
  const isSameAsOriginal = current === node._originalText;
  if (!isOurTranslation && !isSameAsOriginal) {
    node._originalText = current;
  }
  if (node._originalText == null) node._originalText = current;

  // Translate from the recorded original so locale switches stay idempotent
  const translated = translate(node._originalText);
  node._translated = translated;

  // Only update if different to avoid unnecessary DOM mutations
  if (translated !== node.nodeValue) {
    node.nodeValue = translated;
  }
}

// Process all text nodes in element
function processElement(element) {
  if (!element) return;
  protectUntranslatable(element);
  if (currentLocale === "en") return;

  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    null,
    false
  );
  
  let node;
  const nodesToProcess = [];
  
  // Collect all nodes first to avoid live collection issues
  while ((node = walker.nextNode())) {
    nodesToProcess.push(node);
  }
  
  // Process collected nodes
  nodesToProcess.forEach(processTextNode);
}

// Initialize runtime i18n
export async function initRuntimeI18n() {
  if (typeof window === "undefined" || i18nInitialized) return;
  i18nInitialized = true;
  
  currentLocale = getLocaleFromCookie();
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = currentLocale === "vi" ? "vi" : currentLocale || "en";
  }
  await Promise.all([loadTranslations(currentLocale), waitForHydrationReady()]);
  i18nDomReady = true;

  // Process existing DOM after React Suspense boundaries finish hydrating
  processElement(document.body);
  
  // Watch for new nodes AND in-place text rewrites. React reuses text nodes on
  // re-render (only nodeValue changes → a characterData mutation with no
  // childList event), so observing childList alone leaves later-updated labels
  // untranslated. Defer processing via requestAnimationFrame to allow React
  // hydration and commit phases to settle without DOM collision.
  let rafPending = false;
  const pendingAdded = new Set();
  const pendingChars = new Set();

  const flushPending = () => {
    rafPending = false;
    for (const node of pendingAdded) {
      if (node.isConnected) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          processElement(node);
        } else if (currentLocale !== "en" && node.nodeType === Node.TEXT_NODE) {
          processTextNode(node);
        }
      }
    }
    pendingAdded.clear();

    if (currentLocale !== "en") {
      for (const node of pendingChars) {
        if (node.isConnected) {
          processTextNode(node);
        }
      }
    }
    pendingChars.clear();
  };

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === "characterData") {
        if (currentLocale !== "en") {
          pendingChars.add(mutation.target);
        }
        return;
      }
      mutation.addedNodes.forEach((node) => {
        pendingAdded.add(node);
      });
    });

    if (!rafPending && (pendingAdded.size > 0 || pendingChars.size > 0)) {
      rafPending = true;
      requestAnimationFrame(flushPending);
    }
  });
  
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

// Fast route-change pass: avoid re-fetching translation JSON or blocking paint frame
export function translateRouteChange() {
  if (typeof document === "undefined" || !i18nDomReady || currentLocale === "en") return;
  const run = () => {
    const target = document.querySelector("main") || document.body;
    processElement(target);
  };
  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    window.requestIdleCallback(run, { timeout: 250 });
  } else {
    setTimeout(run, 16);
  }
}

// Reload translations when locale changes
export async function reloadTranslations() {
  currentLocale = getLocaleFromCookie();
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = currentLocale === "vi" ? "vi" : currentLocale || "en";
  }
  await loadTranslations(currentLocale);
  
  // Notify all registered callbacks
  reloadCallbacks.forEach(callback => callback());
  
  // Re-process entire DOM (will use stored original text)
  processElement(document.body);
}
