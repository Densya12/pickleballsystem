/**
 * Admin polish (design section G, Kenji Dec 21): the laptop sidebar is expanded (256 px) or an icon
 * rail (76 px). The choice lives in localStorage and on <html data-sidebar="collapsed">, which the
 * inline SIDEBAR_SCRIPT sets before the first paint (like the theme script), so the page never
 * jumps. CSS (the `sidebar-collapsed:` variant in globals.css) does the layout from that attribute;
 * React only reads it (useSidebarCollapsed) for the toggle's label and the rail's tooltips. Phones
 * never look at it. No React here: the root layout (a server component) imports SIDEBAR_SCRIPT.
 */
export const SIDEBAR_STORAGE_KEY = "pilaball-sidebar";
const ATTR = "data-sidebar";
const COLLAPSED = "collapsed";
const CHANGE_EVENT = "pilaball:sidebar-change";

export const SIDEBAR_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)})===${JSON.stringify(COLLAPSED)})document.documentElement.setAttribute(${JSON.stringify(ATTR)},${JSON.stringify(COLLAPSED)})}catch(e){}})()`;

export function isSidebarCollapsed(): boolean {
  return document.documentElement.getAttribute(ATTR) === COLLAPSED;
}

function apply(collapsed: boolean) {
  const root = document.documentElement;
  if (collapsed) root.setAttribute(ATTR, COLLAPSED);
  else root.removeAttribute(ATTR);
}

/** Collapses or expands the sidebar and remembers it (storage errors, e.g. private mode, are ignored). */
export function setSidebarCollapsed(collapsed: boolean): void {
  apply(collapsed);
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? COLLAPSED : "expanded");
  } catch {
    // The choice still holds for this page; it just isn't remembered.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Listens for this tab's toggles and other tabs' changes (for useSidebarCollapsed). */
export function subscribeSidebar(onChange: () => void): () => void {
  // Another tab changed it: follow along.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SIDEBAR_STORAGE_KEY) return;
    apply(event.newValue === COLLAPSED);
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Cmd+\ (Mac) or Ctrl+\ toggles the sidebar; ignored while typing in a field. */
export function isSidebarShortcut(event: Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "repeat" | "target">): boolean {
  if (event.key !== "\\" && event.code !== "Backslash") return false;
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.repeat) return false;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return false;
  return true;
}
