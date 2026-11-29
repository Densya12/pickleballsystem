import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  parseThemeChoice,
  readThemeChoice,
  resolveTheme,
  subscribeTheme,
  THEME_COLORS,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
  toggledTheme,
  writeThemeChoice,
} from "./theme";

/** A fake system setting for matchMedia (jsdom has none). */
function mockSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => media));
  return {
    change(next: boolean) {
      media.matches = next;
      for (const fn of listeners) fn();
    },
    listeners,
  };
}

function addThemeColorMetas() {
  document.head.innerHTML =
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f4f1">' +
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f1110">';
  return [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => () => m.content);
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.head.innerHTML = "";
});

describe("theme choice and resolution", () => {
  it("System is the default; unknown values are System", () => {
    expect(parseThemeChoice(null)).toBe("system");
    expect(parseThemeChoice(undefined)).toBe("system");
    expect(parseThemeChoice("")).toBe("system");
    expect(parseThemeChoice("Dark")).toBe("system");
    expect(parseThemeChoice("light")).toBe("light");
    expect(parseThemeChoice("dark")).toBe("dark");
    expect(parseThemeChoice("system")).toBe("system");
  });

  it("System follows the device; Light and Dark ignore it", () => {
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("the players' switch always flips what shows now", () => {
    expect(toggledTheme("light")).toBe("dark");
    expect(toggledTheme("dark")).toBe("light");
  });
});

describe("storage", () => {
  it("reads and writes the pilaball-theme key", () => {
    mockSystem(false);
    expect(THEME_STORAGE_KEY).toBe("pilaball-theme");
    expect(readThemeChoice()).toBe("system");
    writeThemeChoice("dark");
    expect(window.localStorage.getItem("pilaball-theme")).toBe("dark");
    expect(readThemeChoice()).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    writeThemeChoice("system");
    expect(readThemeChoice()).toBe("system");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("without storage (private mode) it still applies, and reads as System", () => {
    mockSystem(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readThemeChoice()).toBe("system");
    expect(() => writeThemeChoice("dark")).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("tells subscribers about a new choice and a system change", () => {
    const system = mockSystem(false);
    const onChange = vi.fn();
    const unsubscribe = subscribeTheme(onChange);
    writeThemeChoice("dark");
    system.change(true);
    expect(onChange).toHaveBeenCalledTimes(2);
    unsubscribe();
    expect(system.listeners.size).toBe(0);
    writeThemeChoice("light");
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("applyTheme and the browser bar", () => {
  it("System: each theme-color meta keeps its own theme's color", () => {
    const [light, dark] = addThemeColorMetas();
    expect(applyTheme("system", true)).toBe("dark");
    expect(light()).toBe(THEME_COLORS.light);
    expect(dark()).toBe(THEME_COLORS.dark);
  });

  it("an explicit choice colors both metas, whatever the system says", () => {
    const [light, dark] = addThemeColorMetas();
    applyTheme("dark", false);
    expect([light(), dark()]).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);
    applyTheme("light", true);
    expect([light(), dark()]).toEqual([THEME_COLORS.light, THEME_COLORS.light]);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});

describe("THEME_SCRIPT (before the first paint)", () => {
  const run = () => new Function(THEME_SCRIPT)();

  it.each([
    [null, false, "light"],
    [null, true, "dark"],
    ["system", true, "dark"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["nonsense", true, "dark"],
  ])("stored %s, system dark %s: data-theme=%s", (stored, systemDark, expected) => {
    mockSystem(systemDark);
    if (stored !== null) window.localStorage.setItem(THEME_STORAGE_KEY, stored);
    run();
    expect(document.documentElement.getAttribute("data-theme")).toBe(expected);
  });

  it("never throws: no storage and no matchMedia give light", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.stubGlobal("matchMedia", undefined);
    expect(run).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("agrees with resolveTheme for every stored value", () => {
    for (const stored of ["system", "light", "dark", "x"]) {
      for (const systemDark of [false, true]) {
        mockSystem(systemDark);
        window.localStorage.setItem(THEME_STORAGE_KEY, stored);
        run();
        expect(document.documentElement.getAttribute("data-theme")).toBe(resolveTheme(parseThemeChoice(stored), systemDark));
      }
    }
  });
});
