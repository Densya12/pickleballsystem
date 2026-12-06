import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitch } from "./ThemeSwitch";
import { ThemeToggle } from "./ThemeToggle";

function mockSystem(dark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: dark, media: "", addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});
afterEach(() => vi.unstubAllGlobals());

describe("ThemeToggle (players, D34)", () => {
  it("in light: a moon button to switch to dark; one tap stores Dark", () => {
    mockSystem(false);
    render(<ThemeToggle />);
    const button = screen.getByRole("button", { name: "Switch to dark theme" });
    expect(button.className).toContain("size-[44px]");
    expect(button.className).toContain("touch-target");
    act(() => fireEvent.click(button));
    expect(window.localStorage.getItem("pilaball-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toHaveAttribute("data-theme-toggle", "dark");
  });

  it("with the system in dark: the first tap stores an explicit Light", () => {
    mockSystem(true);
    render(<ThemeToggle />);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Switch to light theme" })));
    expect(window.localStorage.getItem("pilaball-theme")).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});

describe("ThemeSwitch (Settings › Appearance)", () => {
  it("System is checked by default; picking Dark stores it, System clears back", () => {
    mockSystem(false);
    render(<ThemeSwitch />);
    expect(screen.getByRole("radiogroup", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    act(() => fireEvent.click(screen.getByRole("radio", { name: "Dark" })));
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    expect(window.localStorage.getItem("pilaball-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    act(() => fireEvent.click(screen.getByRole("radio", { name: "System" })));
    expect(window.localStorage.getItem("pilaball-theme")).toBe("system");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
