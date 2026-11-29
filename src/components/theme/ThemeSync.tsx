"use client";

import { useLayoutEffect } from "react";
import { applyTheme, readThemeChoice, subscribeTheme } from "@/lib/theme/theme";

/**
 * Keeps <html data-theme> and the browser bar color in step with the stored
 * choice and the system setting (D34). THEME_SCRIPT sets data-theme before the
 * first paint; this re-applies it after hydration (React's dev remount clears
 * it), fixes the theme-color metas for an explicit choice, and follows changes
 * from Settings, the players' switch, other tabs and the system.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    const apply = () => {
      applyTheme(readThemeChoice());
    };
    apply();
    return subscribeTheme(apply);
  }, []);
  return null;
}
