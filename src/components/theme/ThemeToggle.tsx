"use client";

import { IconButton } from "@/components/ui/IconButton";
import { MoonIcon, SunIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { toggledTheme, writeThemeChoice } from "@/lib/theme/theme";
import { themeToggleLabel } from "@/lib/theme/labels";
import { useResolvedTheme } from "./useTheme";

/**
 * The players' theme switch, next to EN | TL (D34): a moon in light, a sun in
 * dark. One tap stores an explicit Light or Dark choice on the device.
 * `onHero`: on a surface that is dark in both themes (You're up).
 */
export function ThemeToggle({ onHero = false }: { onHero?: boolean }) {
  const t = useT();
  const theme = useResolvedTheme();
  return (
    <IconButton
      label={themeToggleLabel(theme, t)}
      size="md"
      data-theme-toggle={theme}
      className={cn(onHero ? "bg-white/10 text-on-hero hover:bg-white/20" : "bg-subtle text-ink hover:bg-chip")}
      onClick={() => writeThemeChoice(toggledTheme(theme))}
    >
      {theme === "dark" ? <SunIcon className="size-[18px]" /> : <MoonIcon className="size-[18px]" />}
    </IconButton>
  );
}
