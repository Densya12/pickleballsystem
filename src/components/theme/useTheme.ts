"use client";

import { useSyncExternalStore } from "react";
import { currentTheme, readThemeChoice, subscribeTheme, type Theme, type ThemeChoice } from "@/lib/theme/theme";

const readResolved = (): Theme => currentTheme();

/** The stored choice (System until the device picks one). */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, readThemeChoice, () => "system");
}

/** The theme the page shows now (a page's own theme first, UD-9). The server can't know it: light until hydrated. */
export function useResolvedTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readResolved, () => "light");
}
