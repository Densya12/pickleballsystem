import { describe, expect, it } from "vitest";
import { cardNames, keepSuffix, sharedPrefixWords, splitSuffix, withoutPrefix } from "./names";

describe("court-card names: the event's shared prefix is hidden", () => {
  it("hides a shared first word", () => {
    const short = cardNames(["Barangay San Nicolas", "Barangay Malolos", "Barangay Poblacion"]);
    expect(short("Barangay San Nicolas")).toBe("San Nicolas");
    expect(short("Barangay Malolos")).toBe("Malolos");
  });

  it("hides every shared leading word", () => {
    const names = ["Barangay San Nicolas", "Barangay San Roque", "Barangay San Isidro Labrador"];
    expect(sharedPrefixWords(names)).toBe(2);
    expect(cardNames(names)("Barangay San Isidro Labrador")).toBe("Isidro Labrador");
  });

  it("shows the names as they are when they don't all share it", () => {
    const names = ["Barangay San Nicolas", "Barangay Malolos", "Pitpitan Smashers"];
    expect(sharedPrefixWords(names)).toBe(0);
    expect(cardNames(names)("Barangay Malolos")).toBe("Barangay Malolos");
  });

  it("a single team keeps its whole name (nothing to compare with)", () => {
    expect(sharedPrefixWords(["Barangay San Nicolas"])).toBe(0);
    expect(cardNames(["Barangay San Nicolas"])("Barangay San Nicolas")).toBe("Barangay San Nicolas");
    expect(sharedPrefixWords([])).toBe(0);
  });

  it("ignores case and trailing punctuation: Brgy. = brgy = BRGY,", () => {
    const names = ["Brgy. San Nicolas", "brgy Malolos", "BRGY, Poblacion"];
    expect(sharedPrefixWords(names)).toBe(1);
    const short = cardNames(names);
    expect(short("Brgy. San Nicolas")).toBe("San Nicolas");
    expect(short("BRGY, Poblacion")).toBe("Poblacion");
    // A different word is not the same prefix.
    expect(sharedPrefixWords(["Brgy. San Nicolas", "Barangay Malolos"])).toBe(0);
  });

  it("every name keeps a word with a letter: never a bare number, never empty", () => {
    expect(sharedPrefixWords(["Team 1", "Team 2"])).toBe(0);
    const long = ["Barangay Malaking Pangalan 01", "Barangay Malaking Pangalan 02"];
    expect(sharedPrefixWords(long)).toBe(2);
    expect(cardNames(long)("Barangay Malaking Pangalan 01")).toBe("Pangalan 01");
    // A name that is only the shared words keeps them all.
    expect(sharedPrefixWords(["Barangay", "Barangay Malolos"])).toBe(0);
    expect(cardNames(["Barangay 01 Ñ", "Barangay 02 Ñ"])("Barangay 01 Ñ")).toBe("01 Ñ");
  });

  it("keeps the spacing inside the rest of the name, and leaves unknown names alone", () => {
    expect(withoutPrefix("  Barangay  San   Nicolas ", 1)).toBe("San   Nicolas");
    expect(withoutPrefix("Barangay San Nicolas", 0)).toBe("Barangay San Nicolas");
    expect(cardNames(["Barangay A1", "Barangay B2"])("Barangay Other")).toBe("Barangay Other");
  });
});

describe("keepSuffix: a 1–2 character last word stays with the word before it (display only)", () => {
  it("joins the letter with a no-break space", () => {
    expect(keepSuffix("Bagumbayan A")).toBe("Bagumbayan\u00a0A");
    expect(keepSuffix("San Nicolas A")).toBe("San Nicolas\u00a0A");
    expect(keepSuffix("Pitpitan II")).toBe("Pitpitan\u00a0II");
  });

  it("leaves other names as they are", () => {
    expect(keepSuffix("Bambang")).toBe("Bambang");
    expect(keepSuffix("Dela Paz")).toBe("Dela Paz");
    expect(keepSuffix("A")).toBe("A");
  });

  it("is safe to apply twice", () => {
    expect(keepSuffix(keepSuffix("Bagumbayan A"))).toBe("Bagumbayan\u00a0A");
  });
});

describe("splitSuffix (TQ5): the base name and its 1–2 character last word, for a TV card that must cut the name", () => {
  it("splits before the suffix, plain or already joined by keepSuffix", () => {
    expect(splitSuffix("Pinagbuhatan A")).toEqual(["Pinagbuhatan", "A"]);
    expect(splitSuffix(keepSuffix("San Nicolas A"))).toEqual(["San Nicolas", "A"]);
    expect(splitSuffix("Pitpitan II")).toEqual(["Pitpitan", "II"]);
    expect(splitSuffix("Team 01")).toEqual(["Team", "01"]);
  });

  it("no suffix: null", () => {
    expect(splitSuffix("Pinagbuhatan")).toBeNull();
    expect(splitSuffix("Dela Paz")).toBeNull();
    expect(splitSuffix("A")).toBeNull();
  });
});
