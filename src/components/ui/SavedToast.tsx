"use client";

import { useEffect, useState } from "react";
import { FloatingToast } from "@/components/session/FloatingToast";
import { Notice } from "./Notice";

export const SAVED_TOAST_MS = 3_000;

/**
 * T7 pattern C: "Club details saved." over the bottom of the screen for 3 s
 * after each successful save. Announced politely (role="status", always in
 * the page so screen readers hear the change); focus stays where it was.
 */
export function SavedToast({
  message,
  showKey,
  aboveFooter = false,
  aboveTabBar = false,
}: {
  message: string;
  /** A new value after each successful save; null or undefined shows nothing. */
  showKey: unknown;
  aboveFooter?: boolean;
  aboveTabBar?: boolean;
}) {
  const [expired, setExpired] = useState<unknown>(undefined);
  useEffect(() => {
    if (showKey === undefined || showKey === null) return;
    const timer = window.setTimeout(() => setExpired(showKey), SAVED_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [showKey]);
  const visible = showKey !== undefined && showKey !== null && expired !== showKey;

  return (
    <FloatingToast kind="saved" aboveFooter={aboveFooter} aboveTabBar={aboveTabBar} className="pointer-events-none">
      <div role="status" aria-live="polite">
        {visible && (
          <Notice kind="success" live={false} className="shadow-float">
            {message}
          </Notice>
        )}
      </div>
    </FloatingToast>
  );
}
