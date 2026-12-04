import { describe, expect, it } from "vitest";
import { formatPhMobile, formatPhMobileAsYouType, parsePhMobile } from "./ph-mobile";

describe("parsePhMobile (T7 pattern D)", () => {
  it.each([
    "0917 123 4567",
    "09171234567",
    "+63 917 123 4567",
    "+639171234567",
    "639171234567",
    "63 917 123 4567",
    "9171234567",
    "917 123 4567",
    "0917-123-4567",
    "(0917) 123.4567",
    "  +63 (917) 123-4567  ",
  ])("accepts %s and stores 09171234567", (raw) => {
    expect(parsePhMobile(raw)).toEqual({ ok: true, value: "09171234567" });
  });

  it("doesn't check the network prefix (any 09XX)", () => {
    expect(parsePhMobile("0999 999 9999")).toEqual({ ok: true, value: "09999999999" });
    expect(parsePhMobile("0900 000 0000")).toEqual({ ok: true, value: "09000000000" });
  });

  it.each(["", "   ", " - ", null, undefined])("blank is no number: %j", (raw) => {
    expect(parsePhMobile(raw)).toBeNull();
  });

  it.each(["02 8123 4567", "(02) 8123-4567", "032 123 4567", "+63 2 8123 4567", "088 123 4567"])("a landline: %s", (raw) => {
    expect(parsePhMobile(raw)).toEqual({ ok: false, error: "landline" });
  });

  it.each([
    "0917 123 456", // 10 digits
    "0917 123 45678", // 12 digits
    "917 123 456", // 9 digits
    "+63 917 123 456", // +63 and 9 digits
    "+63 917 123 45678", // +63 and 11 digits
    "+1 415 555 0100", // not a Philippine number
    "8123 4567", // a landline without its area code
    "19171234567",
  ])("the wrong length: %s", (raw) => {
    expect(parsePhMobile(raw)).toEqual({ ok: false, error: "length" });
  });

  it.each(["0917 123 456a", "09I7 123 4567", "0917#1234567", "++639171234567"])("letters and symbols: %s", (raw) => {
    expect(parsePhMobile(raw)).toEqual({ ok: false, error: "chars" });
  });
});

describe("formatPhMobile", () => {
  it("spaces a stored number like the hint", () => expect(formatPhMobile("09171234567")).toBe("0917 123 4567"));
  it("leaves anything else as it is", () => expect(formatPhMobile("12345")).toBe("12345"));
});

describe("formatPhMobileAsYouType", () => {
  /** What the field shows after typing `text` one key at a time. */
  const typed = (text: string) => [...text].reduce((shown, key) => formatPhMobileAsYouType(shown + key), "");

  it.each([
    ["09171234567", "0917 123 4567"],
    ["+639171234567", "+63 917 123 4567"],
    ["639171234567", "63 917 123 4567"],
    ["9171234567", "917 123 4567"],
  ])("typing %s shows %s", (keys, shown) => {
    expect(typed(keys)).toBe(shown);
  });

  it("shows the groups as they fill", () => {
    expect(typed("0917")).toBe("0917");
    expect(typed("09171")).toBe("0917 1");
    expect(typed("+6")).toBe("+6");
    expect(typed("+63")).toBe("+63");
    expect(typed("+639")).toBe("+63 9");
  });

  it("never drops a digit: extra digits stay visible for Save to flag", () => {
    expect(typed("091712345678")).toBe("0917 123 45678");
    expect(parsePhMobile(typed("091712345678"))).toEqual({ ok: false, error: "length" });
  });

  it("re-spaces a pasted number", () => {
    expect(formatPhMobileAsYouType("0917-123-4567")).toBe("0917 123 4567");
    expect(formatPhMobileAsYouType("+63 9171234567")).toBe("+63 917 123 4567");
  });

  it("leaves text with letters as typed, and clears to empty", () => {
    expect(formatPhMobileAsYouType("0917 abc")).toBe("0917 abc");
    expect(formatPhMobileAsYouType("")).toBe("");
  });

  it("the formatted text parses back to the stored number", () => {
    for (const keys of ["09171234567", "+639171234567", "639171234567", "9171234567"]) {
      expect(parsePhMobile(typed(keys))).toEqual({ ok: true, value: "09171234567" });
    }
  });
});
