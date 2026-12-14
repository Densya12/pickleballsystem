import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SegmentedTabs } from "./SegmentedTabs";
import { SearchField } from "./SearchField";
import { IconButton } from "./IconButton";

function Tabs() {
  const [value, setValue] = useState("all");
  return <SegmentedTabs label="Show" value={value} onValueChange={setValue} options={[
    { value: "all", label: "All" }, { value: "disabled", label: "Unavailable", disabled: true }, { value: "here", label: "Here" },
  ]} />;
}
describe("v22 chrome", () => {
  it("uses a single tab stop, wraps arrow keys and skips disabled tabs", () => {
    render(<Tabs />);
    const all = screen.getByRole("tab", { name: "All" }), here = screen.getByRole("tab", { name: "Here" });
    expect(all).toHaveAttribute("aria-selected", "true");
    expect(here).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(all, { key: "ArrowRight" });
    expect(here).toHaveFocus();
    expect(here).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(here, { key: "ArrowRight" });
    expect(all).toHaveFocus();
    fireEvent.keyDown(all, { key: "End" });
    expect(here).toHaveFocus();
    fireEvent.keyDown(here, { key: "Home" });
    expect(all).toHaveFocus();
  });
  it("labels never break inside a word: normal wrapping, tabs as wide as their words, whole tabs wrap (Batch C, P2-2)", () => {
    render(<Tabs />);
    const list = screen.getByRole("tablist", { name: "Show" });
    expect(list.className).toContain("flex-wrap");
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.className).not.toContain("anywhere");
      expect(tab.className).not.toMatch(/(^|\s)(min-w-0|flex-1)(\s|$)/);
      expect(tab.className).toContain("[overflow-wrap:normal]");
    }
  });
  it("search has a real label, preserves normal input changes and does not depend on its placeholder", () => {
    const change = vi.fn();
    render(<SearchField label="Search teams" placeholder="Team or player" onChange={change} />);
    const input = screen.getByRole("searchbox", { name: "Search teams" });
    fireEvent.change(input, { target: { value: "Niño" } });
    expect(change).toHaveBeenCalledOnce();
    expect(input).toHaveValue("Niño");
  });
  it("icon controls default to labeled 44px glass circles", () => {
    render(<IconButton label="More"><span aria-hidden>…</span></IconButton>);
    expect(screen.getByRole("button", { name: "More" })).toHaveClass("glass", "size-[44px]");
  });
});
