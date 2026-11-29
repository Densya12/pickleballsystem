"use client";

import { useSyncExternalStore } from "react";
import { readThemeChoice, resolveTheme, subscribeTheme, systemPrefersDark, type Theme, type ThemeChoice } from "@/lib/theme/theme";

const readResolved = (): Theme => resolveTheme(readThemeChoice(), systemPrefersDark());

/** The stored choice (System until the device picks one). */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, readThemeChoice, () => "system");
}

/** The theme the page shows now. The server can't know it: light until hydrated. */
export function useResolvedTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readResolved, () => "light");
}
