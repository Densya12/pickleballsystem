import { describe, expect, it } from "vitest";
import { groupPastSessions, type PastRow } from "./archive";

const row = (id: string, endedAt: string, archivedAt: string | null = null): PastRow => ({
  id,
  name: `Session ${id}`,
  line: "Nov 28 · 8 players",
  trailing: "Free",
  endedAt,
  archivedAt,
});

const a = row("a", "2026-11-28T12:00:00Z");
const b = row("b", "2026-11-27T12:00:00Z");
const c = row("c", "2026-11-26T12:00:00Z");
const x = row("x", "2026-11-01T12:00:00Z", "2026-11-20T10:00:00Z");
const y = row("y", "2026-11-02T12:00:00Z", "2026-11-25T10:00:00Z");
const now = new Date("2026-11-29T09:00:00Z");
const ids = (rows: PastRow[]) => rows.map((r) => r.id);

describe("Home › Past and Archived (D35)", () => {
  it("without pending moves: the server's lists, newest first", () => {
    const groups = groupPastSessions({ past: [c, a, b], archived: [x, y], archivedCount: 2 }, {}, now);
    expect(ids(groups.past)).toEqual(["a", "b", "c"]);
    expect(ids(groups.archived)).toEqual(["y", "x"]);
    expect(groups.archivedCount).toBe(2);
  });

  it("archiving moves the row to the top of Archived at once and counts it", () => {
    const groups = groupPastSessions({ past: [a, b, c], archived: [x, y], archivedCount: 2 }, { b: "archive" }, now);
    expect(ids(groups.past)).toEqual(["a", "c"]);
    expect(ids(groups.archived)).toEqual(["b", "y", "x"]);
    expect(groups.archived[0].archivedAt).toBe(now.toISOString());
    expect(groups.archivedCount).toBe(3);
  });

  it("restoring moves the row back into Past, in its ended order", () => {
    const groups = groupPastSessions({ past: [a, c], archived: [row("b", b.endedAt, "2026-11-29T08:00:00Z"), y], archivedCount: 2 }, { b: "restore" }, now);
    expect(ids(groups.past)).toEqual(["a", "b", "c"]);
    expect(groups.past[1].archivedAt).toBeNull();
    expect(ids(groups.archived)).toEqual(["y"]);
    expect(groups.archivedCount).toBe(1);
  });

  it("once the server already shows the move, nothing moves twice", () => {
    // After archive + refresh: b is in the server's Archived list and its count.
    const archivedB = row("b", b.endedAt, "2026-11-29T08:59:00Z");
    const afterArchive = groupPastSessions({ past: [a, c], archived: [archivedB, y, x], archivedCount: 3 }, { b: "archive" }, now);
    expect(ids(afterArchive.past)).toEqual(["a", "c"]);
    expect(ids(afterArchive.archived)).toEqual(["b", "y", "x"]);
    expect(afterArchive.archivedCount).toBe(3);
    // After undo + refresh: b is back in the server's Past list.
    const afterUndo = groupPastSessions({ past: [a, b, c], archived: [y, x], archivedCount: 2 }, { b: "restore" }, now);
    expect(ids(afterUndo.past)).toEqual(["a", "b", "c"]);
    expect(afterUndo.archivedCount).toBe(2);
  });

  it("Archived can hold more than it lists: the count is the total", () => {
    const groups = groupPastSessions({ past: [a], archived: [y, x], archivedCount: 60 }, { a: "archive" }, now);
    expect(groups.archived).toHaveLength(3);
    expect(groups.archivedCount).toBe(61);
  });

  it("the count never goes below zero", () => {
    expect(groupPastSessions({ past: [], archived: [x], archivedCount: 0 }, { x: "restore" }, now).archivedCount).toBe(0);
  });
});
