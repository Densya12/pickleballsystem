import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(organizer)/settings/actions", () => ({ signOutAction: vi.fn() }));

import { en, fil } from "@/lib/i18n/dictionary";
import { InviteOnly } from "./InviteOnly";

describe("InviteOnly (D31)", () => {
  it("explains the pilot, how to join by invite link, and offers Sign out (no form)", () => {
    render(<InviteOnly t={en} />);
    expect(screen.getByText("We're adding clubs one at a time during the pilot. Message us and we'll set up your club.")).toBeInTheDocument();
    expect(screen.getByText("Got an invite link from a club? Open it from your messages.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // No contact email set: no contact line.
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the contact email as a mailto link when it is set", () => {
    render(<InviteOnly t={en} contactEmail="hello@example.com" />);
    expect(screen.getByRole("link", { name: "hello@example.com" })).toHaveAttribute("href", "mailto:hello@example.com");
  });

  it("in Taglish", () => {
    render(<InviteOnly t={fil} />);
    expect(screen.getByText(fil.club.inviteOnlyBody)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: fil.settings.signOut })).toBeInTheDocument();
  });
});
