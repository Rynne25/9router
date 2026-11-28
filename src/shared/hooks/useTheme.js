"use client";

import useThemeStore from "@/store/themeStore";

// Dark mode is locked; kept for API compatibility with existing callers.
export function useTheme() {
  const { theme, setTheme, toggleTheme } = useThemeStore();
  return { theme, setTheme, toggleTheme, isDark: true };
}
