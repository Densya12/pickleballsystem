import { describe, expect, it, vi } from "vitest";
import { SharedBoards } from "./shared";
import type { BoardResponse, PublicBoard } from "./types";

const CODE = "a".repeat(32);
const board = (version: number) => ({ code: CODE, version } as unknown as PublicBoard);
/** A fake database: the board is at `version`; "unchanged" when asked with that version. */
function database(start = 5) {
  const db = { version: start, published: true, asked: [] as number[] };
  const read = vi.fn(async (code: string, known: number): Promise<BoardResponse | null> => {
    db.asked.push(known);
    if (!db.published) return null;
    return known === db.version ? { kind: "unchanged", code, version: db.version } : { kind: "snapshot", code, version: db.version, board: board(db.version) };
  });
  return { db, read };
}

describe("SharedBoards: one copy per server (Batch C)", () => {
  it("each change comes from the database once; every other phone gets the copy", async () => {
    const { db, read } = database();
    const boards = new SharedBoards(read);
    expect((await boards.get(CODE, -1))).toMatchObject({ source: "db", data: { kind: "snapshot", version: 5 } });
    // A second phone, first poll: the database only says "unchanged" to the server; the phone gets the copy.
    expect((await boards.get(CODE, -1))).toMatchObject({ source: "cache", data: { kind: "snapshot", version: 5 } });
    expect(db.asked).toEqual([-1, 5]);
    // A phone already at 5: unchanged, as before.
    expect((await boards.get(CODE, 5))).toEqual({ source: "cache", data: { kind: "unchanged", code: CODE, version: 5 } });
    db.version = 6;
    expect((await boards.get(CODE, 5))).toMatchObject({ source: "db", data: { kind: "snapshot", version: 6 } });
    expect((await boards.get(CODE, 5))).toMatchObject({ source: "cache", data: { kind: "snapshot", version: 6 } });
    expect((await boards.get(CODE, 6))).toMatchObject({ source: "cache", data: { kind: "unchanged", version: 6 } });
  });

  it("the phone that asked for the new version itself gets unchanged", async () => {
    const { db, read } = database();
    const boards = new SharedBoards(read);
    await boards.get(CODE, -1);
    db.version = 7;
    expect(await boards.get(CODE, 7)).toEqual({ source: "db", data: { kind: "unchanged", code: CODE, version: 7 } });
  });

  it("unpublishing takes effect on the next poll and drops the copy", async () => {
    const { db, read } = database();
    const boards = new SharedBoards(read);
    await boards.get(CODE, -1);
    db.published = false;
    expect(await boards.get(CODE, 5)).toEqual({ source: "db", data: null });
    db.published = true;
    expect(await boards.get(CODE, 5)).toMatchObject({ source: "db", data: { kind: "unchanged" } });
    expect(db.asked.at(-1)).toBe(5);
  });

  it("keeps at most `max` boards, dropping the least recently changed", async () => {
    const { read } = database();
    const boards = new SharedBoards(read, 2);
    const codes = ["b", "c", "d"].map((x) => x.repeat(32));
    for (const code of codes) await boards.get(code, -1);
    read.mockClear();
    await boards.get(codes[0], -1);
    expect(read).toHaveBeenLastCalledWith(codes[0], -1);
    await boards.get(codes[2], -1);
    expect(read).toHaveBeenLastCalledWith(codes[2], 5);
  });
});
