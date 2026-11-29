import { describe, expect, it } from "vitest";
import { en, fil } from "./dictionary";

describe("Appearance and archive strings (D34, D35)", () => {
  it("Settings › Appearance: System / Light / Dark in both languages", () => {
    expect([en.appearance.title, en.appearance.system, en.appearance.light, en.appearance.dark]).toEqual(["Appearance", "System", "Light", "Dark"]);
    expect(fil.appearance.title).toBe("Itsura");
    expect([fil.appearance.system, fil.appearance.light, fil.appearance.dark]).toEqual(["System", "Light", "Dark"]);
  });

  it("archive strings name the session", () => {
    expect(en.archive.options("Tuesday Night")).toBe("Options for Tuesday Night");
    expect(en.archive.archived("Tuesday Night")).toBe("Archived Tuesday Night");
    expect(en.archive.restoreLabel("Tuesday Night")).toBe("Restore Tuesday Night");
    expect(en.archive.archivedSection(3)).toBe("Archived (3)");
    expect(en.archive.archive).toBe("Archive");
    expect(en.archive.archiveSession).toBe("Archive session");
    expect(fil.archive.options("Tuesday Night")).toBe("Mga opsyon para sa Tuesday Night");
    expect(fil.archive.archived("Tuesday Night")).toBe("Na-archive ang Tuesday Night");
    expect(fil.archive.archivedSection(3)).toBe("Naka-archive (3)");
    expect(fil.archive.restore).toBe("Ibalik");
  });

  it("the not-ended error has its own message", () => {
    expect(en.archive.notEnded).toBe("Only ended sessions can be archived.");
    expect(fil.archive.notEnded).not.toBe(en.archive.notEnded);
  });
});
