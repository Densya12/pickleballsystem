import { describe, expect, it } from "vitest";
import { en, fil } from "@/lib/i18n/dictionary";
import { themeToggleLabel } from "./labels";

describe("the players' theme switch label", () => {
  it("says what a tap does, in English", () => {
    expect(themeToggleLabel("light", en)).toBe("Switch to dark theme");
    expect(themeToggleLabel("dark", en)).toBe("Switch to light theme");
  });

  it("and in Taglish", () => {
    expect(themeToggleLabel("light", fil)).toBe("Gawing dark ang itsura");
    expect(themeToggleLabel("dark", fil)).toBe("Gawing light ang itsura");
  });
});
