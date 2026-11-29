/**
 * Appearance (D34): System (default), Light or Dark, chosen per device and
 * stored in localStorage. The inline THEME_SCRIPT sets <html data-theme> to
 * the resolved theme ("light" | "dark") before the first paint; the CSS in
 * globals.css re-lights the tokens under [data-theme="dark"].
 *
 * Works on the server too (no window access at import time).
 */
export const THEME_STORAGE_KEY = "pilaball-theme";
export const THEME_CHOICES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = "light" | "dark";

const CHANGE_EVENT = "pilaball:theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The browser bar (theme-color): the page background of each theme. */
export const THEME_COLORS: Record<Theme, string> = { light: "#f4f4f1", dark: "#0f1110" };

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === "string" && (THEME_CHOICES as readonly string[]).includes(value);
}

/** Anything unknown (or nothing stored) is System. */
export function parseThemeChoice(raw: string | null | undefined): ThemeChoice {
  return isThemeChoice(raw) ? raw : "system";
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

/** The players' one-tap switch: always an explicit choice, the opposite of what shows now. */
export function toggledTheme(current: Theme): Theme {
  return current === "dark" ? "light" : "dark";
}

export function readThemeChoice(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

/** What the page shows now (data-theme set by the inline script or applyTheme). */
export function readAppliedTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/**
 * Sets data-theme and the browser bar color. With System, each theme-color
 * meta keeps its own media query's color; with an explicit choice both get
 * the chosen theme's color (the browser picks the meta whose media matches).
 */
export function applyTheme(choice: ThemeChoice, systemDark = systemPrefersDark()): Theme {
  const theme = resolveTheme(choice, systemDark);
  const root = document.documentElement;
  if (root.getAttribute("data-theme") !== theme) {
    // Switch in one step: without this, buttons with a color transition fade
    // one by one while the page has already changed.
    const pause = document.createElement("style");
    pause.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.appendChild(pause);
    root.setAttribute("data-theme", theme);
    void getComputedStyle(root).color; // apply the new colors with transitions off
    window.setTimeout(() => pause.remove(), 0);
  }
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own: Theme = (meta.getAttribute("media") ?? "").includes("dark") ? "dark" : "light";
    meta.content = THEME_COLORS[choice === "system" ? own : theme];
  }
  return theme;
}

export function writeThemeChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Not remembered (private mode); the choice still applies to this page.
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Changes of the choice (this tab or another) and of the system setting. */
export function subscribeTheme(onChange: () => void): () => void {
  let media: MediaQueryList | null = null;
  try {
    media = window.matchMedia(DARK_QUERY);
  } catch {
    media = null;
  }
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  media?.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    media?.removeEventListener("change", onChange);
  };
}

/**
 * Runs in <head> before the first paint (see
 * node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md).
 * Same rules as parseThemeChoice + resolveTheme; tested in theme.test.ts.
 */
export const THEME_SCRIPT = `(function(){var c,d=false;try{c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}if(c!=="light"&&c!=="dark"){try{d=matchMedia(${JSON.stringify(DARK_QUERY)}).matches}catch(e){}}else{d=c==="dark"}document.documentElement.setAttribute("data-theme",d?"dark":"light")})()`;
