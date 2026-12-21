import { afterEach, describe, expect, it, vi } from "vitest";
import { isSidebarCollapsed, isSidebarShortcut, setSidebarCollapsed, SIDEBAR_SCRIPT, SIDEBAR_STORAGE_KEY } from "./sidebar-state";

afterEach(() => {
  document.documentElement.removeAttribute("data-sidebar");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("sidebar state (section G)", () => {
  it("defaults to expanded", () => {
    expect(isSidebarCollapsed()).toBe(false);
  });

  it("toggling sets <html data-sidebar>, remembers it, and tells listeners", () => {
    const heard = vi.fn();
    window.addEventListener("pilaball:sidebar-change", heard);
    setSidebarCollapsed(true);
    expect(document.documentElement.getAttribute("data-sidebar")).toBe("collapsed");
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("collapsed");
    expect(isSidebarCollapsed()).toBe(true);
    setSidebarCollapsed(false);
    expect(document.documentElement.hasAttribute("data-sidebar")).toBe(false);
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("expanded");
    expect(heard).toHaveBeenCalledTimes(2);
    window.removeEventListener("pilaball:sidebar-change", heard);
  });

  it("still toggles when storage is unavailable (private mode)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => setSidebarCollapsed(true)).not.toThrow();
    expect(isSidebarCollapsed()).toBe(true);
  });

  it("the pre-paint script applies the saved choice, and nothing else", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
    new Function(SIDEBAR_SCRIPT)();
    expect(isSidebarCollapsed()).toBe(true);
    document.documentElement.removeAttribute("data-sidebar");
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "expanded");
    new Function(SIDEBAR_SCRIPT)();
    expect(isSidebarCollapsed()).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => new Function(SIDEBAR_SCRIPT)()).not.toThrow();
    expect(isSidebarCollapsed()).toBe(false);
  });

  it("Cmd+\\ or Ctrl+\\ is the shortcut, never while typing", () => {
    const button = document.createElement("button");
    const input = document.createElement("input");
    const area = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    Object.defineProperty(editable, "isContentEditable", { value: true });
    const base = { key: "\\", code: "Backslash", metaKey: true, ctrlKey: false, altKey: false, repeat: false, target: button };
    expect(isSidebarShortcut(base)).toBe(true);
    expect(isSidebarShortcut({ ...base, metaKey: false, ctrlKey: true })).toBe(true);
    expect(isSidebarShortcut({ ...base, metaKey: false })).toBe(false);
    expect(isSidebarShortcut({ ...base, altKey: true })).toBe(false);
    expect(isSidebarShortcut({ ...base, repeat: true })).toBe(false);
    expect(isSidebarShortcut({ ...base, key: "]", code: "BracketRight" })).toBe(false);
    for (const target of [input, area, select, editable]) expect(isSidebarShortcut({ ...base, target })).toBe(false);
  });
});
