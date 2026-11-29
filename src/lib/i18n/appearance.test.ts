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
    expect(en.archive.archive).toBe("Archive");
    expect(en.archive.archiveSession).toBe("Archive session");
    expect(fil.archive.options("Tuesday Night")).toBe("Mga opsyon para sa Tuesday Night");
    expect(fil.archive.archived("Tuesday Night")).toBe("Na-archive ang Tuesday Night");
    expect(fil.archive.restore).toBe("Ibalik");
  });

  it("archived sessions live in Settings › Archived sessions, and the sheet and toast say so", () => {
    expect(en.archive.settingsRow).toBe("Archived sessions");
    expect(en.archive.pageTitle).toBe("Archived sessions");
    expect(en.archive.empty).toBe("No archived sessions.");
    expect(en.archive.findLater).toBe("Find it later in Settings › Archived sessions.");
    expect(en.archive.archivedMore(50, 61)).toBe("Showing the latest 50 of 61.");
    expect(en.archive.restored("Tuesday Night")).toBe("Restored Tuesday Night");
    expect(fil.archive.settingsRow).toBe("Mga naka-archive na session");
    expect(fil.archive.pageTitle).toBe("Mga naka-archive na session");
    expect(fil.archive.empty).toBe("Walang naka-archive na session.");
    expect(fil.archive.findLater).toBe("Makikita mo ito sa Settings › Mga naka-archive na session.");
    expect(fil.archive.archivedMore(50, 61)).toBe("Ipinapakita ang huling 50 sa 61.");
    expect(fil.archive.restored("Tuesday Night")).toBe("Naibalik ang Tuesday Night");
    // The toast and the sheet point at the same place as the Settings row.
    expect(en.archive.findLater).toContain(en.archive.settingsRow);
    expect(fil.archive.findLater).toContain(fil.archive.settingsRow);
  });

  it("the not-ended error has its own message", () => {
    expect(en.archive.notEnded).toBe("Only ended sessions can be archived.");
    expect(fil.archive.notEnded).not.toBe(en.archive.notEnded);
  });
});

describe("Add players strings (D36)", () => {
  it("English and Taglish", () => {
    expect(en.live.addPlayers).toBe("Add players");
    expect(en.live.addWalkInLine).toBe("Add someone by name. They join the end of the line.");
    expect(en.live.addQrLine).toBe("Players scan it to check in on their own phone.");
    expect(fil.live.addPlayers).toBe("Magdagdag ng players");
    expect(fil.live.addWalkInLine).not.toBe(en.live.addWalkInLine);
    expect(fil.live.addQrLine).not.toBe(en.live.addQrLine);
  });
});
