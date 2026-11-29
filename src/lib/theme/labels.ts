import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Theme } from "./theme";

/** The players' switch says what a tap does: "Switch to dark theme" while light, and back. */
export function themeToggleLabel(current: Theme, t: Dictionary): string {
  return current === "dark" ? t.appearance.switchToLight : t.appearance.switchToDark;
}
