"use client";

import { useLayoutEffect } from "react";
import useThemeStore from "@/store/themeStore";

// Dark mode is locked: html.dark + color-scheme: dark, no light/system switching.
export function ThemeProvider({ children }) {
  const initTheme = useThemeStore((s) => s.initTheme);

  useLayoutEffect(() => {
    initTheme();
  }, [initTheme]);

  return <>{children}</>;
}
