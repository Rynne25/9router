"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME_CONFIG } from "@/shared/constants/config";

function applyDarkTheme() {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("light");
  root.classList.add("dark", "fonts-loaded");
  root.style.colorScheme = "dark";
}

// Locked to dark Smoked-Black Frosted Glass; preserves store API for existing callers.
const useThemeStore = create(
  persist(
    (set) => ({
      theme: "dark",
      setTheme: () => {
        set({ theme: "dark" });
        applyDarkTheme();
      },
      toggleTheme: () => {
        set({ theme: "dark" });
        applyDarkTheme();
      },
      initTheme: () => {
        set({ theme: "dark" });
        applyDarkTheme();
      },
    }),
    {
      name: THEME_CONFIG.storageKey,
    }
  )
);

export default useThemeStore;
