"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME_CONFIG } from "@/shared/constants/config";

const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: THEME_CONFIG.defaultTheme,

      setTheme: () => {
        set({ theme: "dark" });
        applyTheme();
      },

      toggleTheme: () => {
        set({ theme: "dark" });
        applyTheme();
      },

      initTheme: () => {
        if (get().theme !== "dark") set({ theme: "dark" });
        applyTheme();
      },
    }),
    {
      name: THEME_CONFIG.storageKey,
    }
  )
);

// Dark mode is locked
function applyTheme() {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  root.classList.add("dark", "fonts-loaded");
  root.style.colorScheme = "dark";
}

export default useThemeStore;

