"use client";

import { useSyncExternalStore } from "react";
import { isSidebarCollapsed, subscribeSidebar } from "./sidebar-state";

/** True while the laptop sidebar is the icon rail. Expanded on the server and during hydration (no mismatch). */
export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribeSidebar, isSidebarCollapsed, () => false);
}
