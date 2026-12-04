"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { Button, type ButtonSize } from "./Button";
import { CheckIcon } from "./icons";

export type SaveButtonProps = {
  /** The request is running: "Saving…", and the only time Save is disabled. */
  pending: boolean;
  /** A new value after each successful save (e.g. the action's result): shows "Saved ✓" for 2 s. */
  savedKey?: unknown;
  /** The button's words (default "Save"). */
  label?: string;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
  /** Submits this form when the button sits outside it. */
  form?: string;
};

export const SAVED_LABEL_MS = 2_000;

/**
 * T7 pattern C: Save → "Saving…" → "Saved ✓" for 2 s → Save. Never disabled
 * except while the request runs: tapping Save on an incomplete form says what
 * is missing instead of doing nothing.
 */
export function SaveButton({ pending, savedKey, label, size = "lg", fullWidth = true, className, form }: SaveButtonProps) {
  const t = useT();
  // The last savedKey whose 2 s are over (set from a timer, not during render).
  const [expired, setExpired] = useState<unknown>(undefined);
  useEffect(() => {
    if (savedKey === undefined || savedKey === null) return;
    const timer = window.setTimeout(() => setExpired(savedKey), SAVED_LABEL_MS);
    return () => window.clearTimeout(timer);
  }, [savedKey]);
  const showSaved = !pending && savedKey !== undefined && savedKey !== null && expired !== savedKey;

  return (
    <Button type="submit" form={form} size={size} fullWidth={fullWidth} disabled={pending} className={className} data-saved={showSaved || undefined}>
      {pending ? (
        t.common.saving
      ) : showSaved ? (
        <>
          {t.common.savedShort}
          <CheckIcon className="size-[18px]" />
        </>
      ) : (
        (label ?? t.common.save)
      )}
    </Button>
  );
}
