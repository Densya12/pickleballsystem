import { describe, expect, it } from "vitest";
import { localeFromCookie } from "./locale";

describe("localeFromCookie (D20; UD-9 restores <html lang> after the public board)", () => {
  it.each([
    ["", "en"],
    ["opq-lang=fil", "fil"],
    ["a=1; opq-lang=fil; b=2", "fil"],
    ["opq-lang=en", "en"],
    ["opq-lang=de", "en"],
    ["xopq-lang=fil", "en"],
  ])("%s → %s", (cookie, expected) => {
    expect(localeFromCookie(cookie)).toBe(expected);
  });
});
