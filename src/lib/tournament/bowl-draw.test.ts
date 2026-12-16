import { describe, expect, it } from "vitest";
import {
  changeOrder, drawStorageKey, placeTeam, readDrawSnapshot, resumeDraw, returnTeam,
  saveDrawSnapshot, startDraw, swapPlaces, undoDraw,
} from "./bowl-draw";

const ids = ["A", "B", "C", "D", "E", "F", "G"];

describe("bowl draw", () => {
  it("fills pool by pool and can change to one per pool without moving placed teams", () => {
    let draw = placeTeam(startDraw(7, 3, 1), "A");
    expect(draw.cursor).toBe(1);
    draw = changeOrder(draw, "rotation");
    expect(draw.cursor).toBe(3);
    draw = placeTeam(draw, "B");
    expect(draw.cursor).toBe(5);
    draw = placeTeam(draw, "C");
    expect(draw.cursor).toBe(1);
    draw = ["D", "E", "F", "G"].reduce((current, team) => placeTeam(current, team), draw);
    expect(draw.slots).toEqual(["A", "D", "G", "B", "E", "C", "F"]);
    expect(draw.cursor).toBeNull();
  });

  it("honors a chosen place and undoes placement, return and swap", () => {
    const empty = { ...startDraw(7, 3, 1), cursor: 4 };
    const one = placeTeam(empty, "A");
    expect(one.slots[4]).toBe("A");
    expect(placeTeam(one, "A")).toBe(one);
    expect(undoDraw(one)).toEqual(expect.objectContaining(empty));
    const returned = returnTeam(one, 4);
    expect(returned.slots[4]).toBeNull();
    expect(returned.cursor).toBe(4);
    expect(undoDraw(returned)).toEqual(one);
    const two = placeTeam(one, "B");
    const swapped = swapPlaces(two, 5, 4);
    expect(swapped.slots[5]).toBe("A");
    expect(swapped.slots[4]).toBe("B");
    expect(undoDraw(swapped)).toEqual(two);
  });

  it("resumes the same draft and validates the current tournament revision, roster and slots", () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, raw: string) => { memory.set(key, raw); },
      removeItem: (key: string) => { memory.delete(key); },
    };
    const key = drawStorageKey("dummy-event");
    const draw = placeTeam(changeOrder(startDraw(7, 3, 1), "rotation"), "D");
    expect(saveDrawSnapshot(key, 9, draw, storage)).toBe(true);
    const raw = readDrawSnapshot(key, storage);
    expect(resumeDraw(raw, 9, ids)).toEqual(draw);
    expect(resumeDraw(raw, 10, ids)).toBeNull();
    expect(resumeDraw(raw, 9, ["X", "Y", "Z", "W", "S", "T", "U"])).toBeNull();
    expect(resumeDraw(JSON.stringify({ revision: 9, draw: { ...draw, slots: Array(7).fill("D") } }), 9, ids)).toBeNull();
    expect(resumeDraw("broken", 9, ids)).toBeNull();
    expect(readDrawSnapshot(drawStorageKey("other"), storage)).toBeNull();
    expect(saveDrawSnapshot(key, 9, null, storage)).toBe(true);
    expect(readDrawSnapshot(key, storage)).toBeNull();
  });

  it("publishes the newest placement and clears it on undo", () => {
    const first = placeTeam(startDraw(7, 3, 1), "A", 100);
    const next = placeTeam(first, "B", 200);
    expect(next.lastPlacement).toEqual({ index: 1, at: 200 });
    expect(changeOrder(next, "rotation").lastPlacement).toEqual(next.lastPlacement);
    expect(undoDraw(next).lastPlacement).toBeUndefined();
    expect(returnTeam(next, 1).lastPlacement).toBeUndefined();
  });

  it("handles unavailable browser storage", () => {
    const denied = () => { throw new Error("Denied"); };
    const storage = { getItem: denied, setItem: denied, removeItem: denied };
    expect(readDrawSnapshot("draw", storage)).toBeNull();
    expect(saveDrawSnapshot("draw", 9, startDraw(7, 3, 1), storage)).toBe(false);
    expect(saveDrawSnapshot("draw", 9, null, storage)).toBe(false);
  });
});
