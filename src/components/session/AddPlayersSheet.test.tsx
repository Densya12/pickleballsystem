import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddPlayersSheet } from "./AddPlayersSheet";

const ID = "22222222-2222-2222-2222-222222222222";

// jsdom has no showModal, so the dialog stays closed and its content counts as hidden.
describe("AddPlayersSheet (D36)", () => {
  it("offers Walk-in and Show QR as large labeled links, and Cancel", () => {
    const onClose = vi.fn();
    render(<AddPlayersSheet open onClose={onClose} sessionId={ID} />);
    expect(screen.getByRole("heading", { name: "Add players", hidden: true })).toBeInTheDocument();

    const walkIn = screen.getByRole("link", { name: /^Walk-in/, hidden: true });
    expect(walkIn).toHaveAttribute("href", `/s/${ID}/walk-in`);
    expect(walkIn).toHaveTextContent("Add someone by name. They join the end of the line.");
    expect(walkIn.className).toContain("min-h-[72px]");

    const qr = screen.getByRole("link", { name: /^Show QR/, hidden: true });
    expect(qr).toHaveAttribute("href", `/s/${ID}/qr`);
    expect(qr).toHaveTextContent("Players scan it to check in on their own phone.");
    expect(qr.className).toContain("min-h-[72px]");

    fireEvent.click(screen.getByRole("button", { name: "Cancel", hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows nothing while closed", () => {
    render(<AddPlayersSheet open={false} onClose={() => {}} sessionId={ID} />);
    expect(screen.queryByRole("link", { name: /Walk-in/, hidden: true })).not.toBeInTheDocument();
  });

  it("closes if Back restores an open sheet from the browser cache", () => {
    const onClose = vi.fn();
    render(<AddPlayersSheet open onClose={onClose} sessionId={ID} />);

    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: false }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
