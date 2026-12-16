"use client";

import { useSyncExternalStore } from "react";

export const DESKTOP = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void): () => void {
  const media = window.matchMedia?.(DESKTOP);
  media?.addEventListener?.("change", onChange);
  return () => media?.removeEventListener?.("change", onChange);
}

/** True from 1024 px (false on the server and on phones/tablets). */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia?.(DESKTOP).matches ?? false, () => false);
}
