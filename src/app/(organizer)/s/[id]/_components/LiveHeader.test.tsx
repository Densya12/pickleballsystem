import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { en, fil } from "@/lib/i18n/dictionary";
import * as LiveHeader from "./LiveHeader";

const ID = "33333333-3333-3333-3333-333333333333";

describe("Courts top row (D36)", () => {
  it("is a Games & standings link, not Walk-in or Show QR", () => {
    render(<LiveHeader.GamesStandingsLink sessionId={ID} t={en} />);
    const link = screen.getByRole("link", { name: "Games & standings" });
    expect(link).toHaveAttribute("href", `/s/${ID}/games`);
    expect(link).toHaveClass("min-h-11");
    expect(screen.queryByRole("link", { name: /Walk-in|Show QR/ })).not.toBeInTheDocument();
    // The old header buttons are gone.
    expect("LiveHeaderActions" in LiveHeader).toBe(false);
  });

  it("in Taglish", () => {
    render(<LiveHeader.GamesStandingsLink sessionId={ID} t={fil} />);
    expect(screen.getByRole("link", { name: "Mga laro at standings" })).toBeInTheDocument();
  });
});
