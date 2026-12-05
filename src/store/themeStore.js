"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME_CONFIG } from "@/shared/constants/config";

function normalizeTheme(val) {
  return val === "light" ? "light" : "dark";
}

function applyTheme(mode) {
  if (typeof window === "undefined") return;
  const resolved = normalizeTheme(mode);
  const root = document.documentElement;
  root.classList.add("fonts-loaded");
  if (resolved === "light") {
    root.classList.remove("dark");
    root.classList.add("light");
    root.style.colorScheme = "light";
  } else {
    root.classList.remove("light");
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  }
}

const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: THEME_CONFIG.defaultTheme || "dark",

      setTheme: (nextTheme) => {
        const resolved = normalizeTheme(nextTheme);
        set({ theme: resolved });
        applyTheme(resolved);
      },

      toggleTheme: () => {
        const current = normalizeTheme(get().theme);
        const next = current === "dark" ? "light" : "dark";
        set({ theme: next });
        applyTheme(next);
      },

      initTheme: () => {
        const resolved = normalizeTheme(get().theme);
        if (get().theme !== resolved) set({ theme: resolved });
        applyTheme(resolved);
      },
    }),
    {
      name: THEME_CONFIG.storageKey,
    }
  )
);

export default useThemeStore;
