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

/**
 * UD-9 (D48): a page can bring its own theme, the public board's display. It lives on <html> as
 * data-page-theme ("light" | "dark"), set by the page's inline script before the first paint and kept
 * up to date by setPageTheme. With data-page-theme-force (the TV) it always wins; without it (a phone)
 * it applies only while the device has no stored choice, so the viewer's own switch wins.
 */
export const PAGE_THEME_ATTR = "data-page-theme";
export const PAGE_THEME_FORCE_ATTR = "data-page-theme-force";

function storedChoice(): string | null {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The page's own theme, when it applies on this device now; null otherwise. */
export function pageTheme(): Theme | null {
  const root = document.documentElement;
  const own = root.getAttribute(PAGE_THEME_ATTR);
  if (own !== "light" && own !== "dark") return null;
  return root.hasAttribute(PAGE_THEME_FORCE_ATTR) || !isThemeChoice(storedChoice()) ? own : null;
}

/** Sets (or, with null, clears) the page's own theme and re-applies the theme everywhere. */
export function setPageTheme(theme: Theme | null, force = false): void {
  const root = document.documentElement;
  if (theme) root.setAttribute(PAGE_THEME_ATTR, theme);
  else root.removeAttribute(PAGE_THEME_ATTR);
  if (theme && force) root.setAttribute(PAGE_THEME_FORCE_ATTR, "");
  else root.removeAttribute(PAGE_THEME_FORCE_ATTR);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The theme to show: the page's own when it applies, else the device's choice. */
export function currentTheme(choice: ThemeChoice = readThemeChoice(), systemDark = systemPrefersDark()): Theme {
  return pageTheme() ?? resolveTheme(choice, systemDark);
}

/**
 * The page's own theme before the first paint (rendered just before the page, like THEME_SCRIPT).
 * Same rule as pageTheme(); tested in theme.test.ts.
 */
export function pageThemeScript(theme: Theme, force: boolean): string {
  const t = JSON.stringify(theme);
  return `(function(){var r=document.documentElement,c;r.setAttribute(${JSON.stringify(PAGE_THEME_ATTR)},${t});${force ? `r.setAttribute(${JSON.stringify(PAGE_THEME_FORCE_ATTR)},"")` : `r.removeAttribute(${JSON.stringify(PAGE_THEME_FORCE_ATTR)})`};try{c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}if(${force}||(c!=="light"&&c!=="dark"&&c!=="system"))r.setAttribute("data-theme",${t})})()`;
}

/** What the page shows now (data-theme set by the inline script or applyTheme). */
export function readAppliedTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/**
 * Sets data-theme and the browser bar color (the page's own theme first, UD-9). With System, each theme-color
 * meta keeps its own media query's color; with an explicit choice both get
 * the chosen theme's color (the browser picks the meta whose media matches).
 */
export function applyTheme(choice: ThemeChoice, systemDark = systemPrefersDark()): Theme {
  const page = pageTheme();
  const theme = page ?? resolveTheme(choice, systemDark);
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
    meta.content = THEME_COLORS[choice === "system" && !page ? own : theme];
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
