import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionTabBar } from "./SessionTabBar";

const ID = "11111111-1111-1111-1111-111111111111";

function slots() {
  return [...screen.getByRole("navigation", { name: "Session" }).children];
}

describe("SessionTabBar (D36)", () => {
  it("has five slots: Courts · Queue · [+] · Payments · More, with the + in the middle", () => {
    render(<SessionTabBar sessionId={ID} current="courts" queueCount={3} paymentsBadge={2} showPayments onMore={() => {}} onAdd={() => {}} />);
    const all = slots();
    expect(all).toHaveLength(5);
    expect(all[2]).toHaveAttribute("data-tab-center");
    expect(within(all[2] as HTMLElement).getByRole("button", { name: "Add players" })).toBeInTheDocument();
    expect(all[0]).toHaveTextContent("Courts");
    expect(all[1]).toHaveTextContent("Queue · 3");
    expect(all[3]).toHaveAccessibleName("Payments, 2 to act on");
    expect(all[4]).toHaveTextContent("More");
    // The other tabs keep their active state and links.
    expect(screen.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Queue · 3" })).toHaveAttribute("href", `/s/${ID}/queue`);
  });

  it("the + is a real button named Add players, round and 56 px, with aria-expanded while its sheet is open", () => {
    const onAdd = vi.fn();
    const { rerender } = render(
      <SessionTabBar sessionId={ID} current="queue" queueCount={0} paymentsBadge={0} showPayments onMore={() => {}} onAdd={onAdd} />,
    );
    const plus = screen.getByRole("button", { name: "Add players" });
    expect(plus.tagName).toBe("BUTTON");
    expect(plus).toHaveAttribute("aria-expanded", "false");
    expect(plus).toHaveAttribute("aria-haspopup", "dialog");
    expect(plus.className).toContain("size-[56px]");
    expect(plus.className).toContain("rounded-full");
    expect(plus.className).toContain("bg-primary");
    expect(plus.className).toContain("text-on-primary");
    fireEvent.click(plus);
    expect(onAdd).toHaveBeenCalledTimes(1);
    rerender(<SessionTabBar sessionId={ID} current="queue" queueCount={0} paymentsBadge={0} showPayments onMore={() => {}} onAdd={onAdd} addOpen />);
    expect(screen.getByRole("button", { name: "Add players" })).toHaveAttribute("aria-expanded", "true");
  });

  it("while loading (no handler) the + is disabled, like More", () => {
    render(<SessionTabBar sessionId={ID} current="courts" queueCount={null} paymentsBadge={0} showPayments />);
    expect(screen.getByRole("button", { name: "Add players" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "More" })).toBeDisabled();
  });

  it("a free session has no Payments tab: Courts · Queue · [+] · More", () => {
    render(<SessionTabBar sessionId={ID} current="courts" queueCount={1} paymentsBadge={0} showPayments={false} onMore={() => {}} onAdd={() => {}} />);
    const all = slots();
    expect(all).toHaveLength(4);
    expect(all[2]).toHaveAttribute("data-tab-center");
    expect(screen.queryByRole("link", { name: /Payments/ })).not.toBeInTheDocument();
  });
});
