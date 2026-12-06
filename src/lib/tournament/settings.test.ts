import { describe, expect, it } from "vitest";
import { cleanGameRules, gameCount, presetOf, restChoiceOf, rulesOutside, sameSettings, settingsOf, settingsSave, wholeIn, withGameRule } from "./settings";

const saved = { court_count: 4, rest: 600, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: true, revision: 7 };

describe("settingsOf", () => {
  it("fills the T3 defaults for a desk never set up", () => {
    expect(settingsOf({ court_count: null, rest: 0, points: null, margin: null, needed: null, format: null, confirmed: false })).toEqual({
      courts: 1, rest: 0, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: false, confirm_end: false, per_game: [],
    });
  });
});

describe("settingsSave (Setup forms change only their own fields)", () => {
  const base = settingsOf(saved);
  it("sends every field, with the form's change, at the latest revision", () => {
    expect(settingsSave({ ...saved, revision: 9 }, base, { rest: 300 })).toEqual({
      args: { courts: 4, rest: 300, points: 11, margin: 2, needed: 2, format: "side_out", confirmed: true, confirm_end: false, per_game: [] },
      revision: 9,
    });
  });
  it("refuses when the settings changed since the form opened", () => {
    expect(settingsSave({ ...saved, points: 15, revision: 9 }, base, { rest: 300 })).toBeNull();
  });
  it("T8: sends the saved per-game rules and Game over? setting with any form, and notices when they changed", () => {
    const withRules = { ...saved, confirm_end: true, per_game: [{ game: 3, name: "Deciding game" }] };
    const b = settingsOf(withRules);
    expect(settingsSave({ ...withRules, revision: 9 }, b, { rest: 300 })?.args).toMatchObject({ confirm_end: true, per_game: [{ game: 3, name: "Deciding game" }] });
    expect(settingsSave({ ...withRules, per_game: [{ game: 3, name: "Final game" }], revision: 9 }, b, { rest: 300 })).toBeNull();
    expect(sameSettings(b, settingsOf({ ...withRules, per_game: [{ game: 3, name: "Deciding game" }] }))).toBe(true);
  });
});

describe("presetOf (PD-4)", () => {
  it.each([
    [{ points: 11, margin: 2, needed: 2 }, "bo3_11"],
    [{ points: 11, margin: 2, needed: 3 }, "bo5_11"],
    [{ points: 11, margin: 2, needed: 1 }, "g11"],
    [{ points: 15, margin: 2, needed: 1 }, "g15"],
    [{ points: 21, margin: 2, needed: 1 }, "g21"],
    [{ points: 11, margin: 1, needed: 2 }, "custom"],
    [{ points: 3, margin: 1, needed: 1 }, "custom"],
  ] as const)("%j is %s", (rules, preset) => expect(presetOf(rules)).toBe(preset));
});

describe("rest in minutes (PD-3)", () => {
  it.each([
    [0, { choice: "0", minutes: "0" }],
    [300, { choice: "5", minutes: "5" }],
    [900, { choice: "15", minutes: "15" }],
    [1200, { choice: "other", minutes: "20" }],
    [90, { choice: "other", minutes: "2" }],
  ] as const)("%d s shows %j", (seconds, shown) => expect(restChoiceOf(seconds)).toEqual(shown));
});

describe("wholeIn", () => {
  it("takes whole numbers in range only", () => {
    expect(wholeIn("12", 1, 99)).toBe(12);
    expect(wholeIn(" 5 ", 1, 10)).toBe(5);
    expect(wholeIn("0", 1, 99)).toBeNull();
    expect(wholeIn("2.5", 1, 10)).toBeNull();
    expect(wholeIn("", 0, 10)).toBeNull();
    expect(wholeIn("100", 1, 99)).toBeNull();
  });
});

describe("T8 game rules (Setup › Scoring › Games)", () => {
  it("counts the games a match can take", () => {
    expect([1, 2, 3].map(gameCount)).toEqual([1, 3, 5]);
  });
  it("keeps only keys that say something, trims names, sorts by game and drops empty entries", () => {
    expect(cleanGameRules([{ game: 5, name: "  Deciding game ", points: 21 }, { game: 2, name: "  " }, { game: 1, confirm_end: false }])).toEqual([
      { game: 1, confirm_end: false },
      { game: 5, name: "Deciding game", points: 21 },
    ]);
  });
  it("replaces or removes one game's entry", () => {
    const rules = [{ game: 1, name: "Open Doubles" }, { game: 3, name: "Deciding game" }];
    expect(withGameRule(rules, { game: 3, name: "Final game", points: 15 })).toEqual([{ game: 1, name: "Open Doubles" }, { game: 3, name: "Final game", points: 15 }]);
    expect(withGameRule(rules, { game: 1 })).toEqual([{ game: 3, name: "Deciding game" }]);
  });
  it("finds rules for games the match can no longer reach", () => {
    expect(rulesOutside([{ game: 5, name: "Deciding game" }, { game: 2, name: "Mixed" }], 2)).toEqual([{ game: 5, name: "Deciding game" }]);
    expect(rulesOutside([{ game: 5, name: "Deciding game" }], 3)).toEqual([]);
  });
});
