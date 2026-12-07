import { describe, expect, it } from "vitest";
import { currentKnockoutRound, tournamentStage, type StageMatch } from "./stage";

let n = 0;
function match(stage: StageMatch["stage"], status: StageMatch["status"], extra: Partial<StageMatch> = {}): StageMatch {
  n += 1;
  return { stage, status, winner: status === "finished" ? `a${n}` : null, team_a: `a${n}`, team_b: `b${n}`, name_a: `Team A${n}`, name_b: `Team B${n}`, ...extra };
}

describe("tournamentStage (T7, PD-20)", () => {
  it("a draft with fewer than 4 teams asks for teams", () => {
    expect(tournamentStage({ status: "draft", teamCount: 3 })).toEqual({ step: "teams", done: [], next: { kind: "add_teams" } });
  });

  it("a draft with 4 or more teams is ready for the draw", () => {
    expect(tournamentStage({ status: "draft", teamCount: 32 })).toEqual({ step: "draw", done: ["teams"], next: { kind: "preview_draw", teams: 32 } });
  });

  it("drawn without confirmed scoring rules asks for the rules", () => {
    const stage = tournamentStage({ status: "drawn", teamCount: 4, fixtures: [match("pool", "scheduled")] });
    expect(stage).toEqual({ step: "pool", done: ["teams", "draw"], next: { kind: "set_rules" } });
  });

  it("pool play counts finished matches and matches on court", () => {
    const fixtures = [match("pool", "finished"), match("pool", "playing"), match("pool", "called"), match("pool", "scheduled")];
    expect(tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: true, fixtures }).next).toEqual({ kind: "pool_play", done: 1, total: 4, onCourt: 2 });
  });

  it("a withdrawn team's unplayed pool match doesn't hold pool play open", () => {
    const fixtures = [match("pool", "finished"), match("pool", "scheduled", { ineligible: "withdrawn" })];
    expect(tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: true, fixtures })).toEqual({
      step: "knockout",
      done: ["teams", "draw", "pool"],
      next: { kind: "confirm_knockout" },
    });
  });

  it("a match waiting for arrival or rest still counts as not done", () => {
    const fixtures = [match("pool", "finished"), match("pool", "scheduled", { ineligible: "rest" })];
    expect(tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: true, fixtures }).next.kind).toBe("pool_play");
  });

  it("the knockout names the earliest round still being played", () => {
    const fixtures = [match("pool", "finished"), match("quarterfinal", "finished"), match("quarterfinal", "playing"), match("semifinal", "scheduled")];
    expect(tournamentStage({ status: "drawn", teamCount: 8, rulesConfirmed: true, advancementConfirmed: true, fixtures })).toEqual({
      step: "knockout",
      done: ["teams", "draw", "pool"],
      next: { kind: "knockout", round: "quarterfinal", onCourt: 1 },
    });
  });

  it("the final with a winner is the results step, with every step done", () => {
    const final = match("final", "finished", { winner: "b-final", team_b: "b-final", name_b: "Brgy. Burgos" });
    const stage = tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: true, advancementConfirmed: true, fixtures: [match("semifinal", "finished"), final] });
    expect(stage).toEqual({ step: "results", done: ["teams", "draw", "pool", "knockout", "results"], next: { kind: "champion", name: "Brgy. Burgos" } });
  });

  it("a completed pools-only event names its pool winner without a final", () => {
    const stage = tournamentStage({ status: "drawn", teamCount: 4, poolResult: { winner: "Dummy A" } });
    expect(stage.step).toBe("results");
    expect(stage.next).toEqual({ kind: "champion", name: "Dummy A" });
  });

  it("a completed pools-only event with a tie leads to standings", () => {
    const stage = tournamentStage({ status: "drawn", teamCount: 4, poolResult: { winner: null } });
    expect(stage.next).toEqual({ kind: "pool_results" });
  });

  it("a match that needs review takes over the Next card, keeping the step", () => {
    const fixtures = [match("pool", "finished"), match("semifinal", "scheduled", { needs_review: true })];
    const stage = tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: true, advancementConfirmed: true, fixtures });
    expect(stage.step).toBe("knockout");
    expect(stage.next).toEqual({ kind: "review" });
  });

  it("unconfirming the rules mid-event asks for them again", () => {
    const fixtures = [match("pool", "finished"), match("pool", "scheduled")];
    expect(tournamentStage({ status: "drawn", teamCount: 4, rulesConfirmed: false, fixtures }).next).toEqual({ kind: "set_rules" });
  });
});

describe("currentKnockoutRound", () => {
  it("is null with no knockout matches", () => expect(currentKnockoutRound([match("pool", "scheduled")])).toBeNull());
  it("is the latest round once all are finished", () => {
    expect(currentKnockoutRound([match("semifinal", "finished"), match("final", "finished")])).toBe("final");
  });
});
