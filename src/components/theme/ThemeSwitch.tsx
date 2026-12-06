"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { THEME_CHOICES, writeThemeChoice, type ThemeChoice } from "@/lib/theme/theme";
import { useThemeChoice } from "./useTheme";

const noSubscribe = () => () => {};

/** Settings › Appearance (D34): System / Light / Dark, per device. Same look as Settings › Language. */
export function ThemeSwitch({ labelledBy }: { labelledBy?: string }) {
  const t = useT();
  const choice = useThemeChoice();
  // The server can only render System; once hydrated the stored choice shows (data-hydrated for tests).
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const labels: Record<ThemeChoice, string> = {
    system: t.appearance.system,
    light: t.appearance.light,
    dark: t.appearance.dark,
  };

  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : t.appearance.title}
      aria-labelledby={labelledBy}
      className="flex w-full rounded-control bg-subtle p-[3px]"
      data-theme-choice={choice}
      data-hydrated={hydrated || undefined}
    >
      {THEME_CHOICES.map((value) => {
        const checked = value === choice;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => {
              if (!checked) writeThemeChoice(value);
            }}
            className={cn(
              "touch-target flex h-[34px] flex-1 items-center justify-center rounded-[10px] text-footnote font-medium",
              "focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus",
              checked ? "bg-segment text-ink shadow-[0_1px_2px_rgba(17,20,18,0.08)]" : "text-secondary",
            )}
          >
            {labels[value]}
          </button>
        );
      })}
    </div>
  );
}
