import { expect, it } from "vitest";
import { arrivalOrder, attendanceState, presentPlayers } from "./attendance";

const players = ["Ana", "Bea", "Cai"];

it("recognizes zero, partial and complete attendance for the actual roster size", () => {
  expect([0, 1, 3].map((count) => attendanceState(count, players.length))).toEqual(["absent", "partial", "complete"]);
  expect(attendanceState(1, 1)).toBe("complete");
  expect(presentPlayers({ arrived: null }, players)).toEqual([]);
  expect(presentPlayers({ arrived: "yesterday" }, players)).toEqual([1, 2, 3]);
  expect(presentPlayers({ arrived: "today", present_players: [2] }, players)).toEqual([2]);
});

it("places partial cards first and preserves the source order for cards in the same state", () => {
  const teams = [
    { id: "complete", present: [1, 2, 3], players },
    { id: "absent-a", present: [], players },
    { id: "partial", present: [1], players },
    { id: "absent-b", present: [], players },
  ];
  const order = arrivalOrder(teams);
  expect(order).toEqual(["partial", "absent-a", "absent-b", "complete"]);
  teams[2].present = [1, 2, 3];
  expect(order[0]).toBe("partial");
  expect(arrivalOrder(teams)).toEqual(["absent-a", "absent-b", "complete", "partial"]);
});
