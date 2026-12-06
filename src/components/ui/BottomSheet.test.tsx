import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "./BottomSheet";

const proto = HTMLDialogElement.prototype;
const originalShow = Object.getOwnPropertyDescriptor(proto, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(proto, "close");
beforeAll(() => {
  Object.defineProperty(proto, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(proto, "close", { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute("open"); } });
});
afterAll(() => {
  for (const [key, value] of [["showModal", originalShow], ["close", originalClose]] as const) {
    if (value) Object.defineProperty(proto, key, value); else Reflect.deleteProperty(proto, key);
  }
});

describe("BottomSheet (D48)", () => {
  it("is a named modal with a visible close action and separately scrollable content", () => {
    const close = vi.fn();
    render(<BottomSheet open onClose={close} title="Add players" subtitle="Choose players"><p>Body</p></BottomSheet>);
    const sheet = screen.getByRole("dialog", { name: "Add players" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(sheet).toHaveAccessibleDescription("Choose players");
    expect(sheet).toHaveAttribute("data-sheet", "medium");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Body").parentElement?.parentElement).toHaveClass("overflow-y-auto");
    expect(sheet.querySelector("[data-sheet-handle]")).toContainElement(screen.getByRole("button", { name: "Close" }));
  });
  it("supports large detents and releases the modal and body when hidden", () => {
    const { rerender } = render(<BottomSheet open size="large" title="Players" onClose={() => {}}><p>Body</p></BottomSheet>);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-sheet", "large");
    rerender(<BottomSheet open={false} size="large" title="Players" onClose={() => {}}><p>Body</p></BottomSheet>);
    expect(dialog).not.toHaveAttribute("open");
    expect(screen.queryByText("Body")).not.toBeInTheDocument();
  });
});
