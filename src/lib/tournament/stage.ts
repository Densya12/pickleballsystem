import type { DeskMatch } from "./desk";

/*
 * T7 (D46, PD-20): the tournament's stage, worked out from saved data only.
 * No status column: the draft/drawn status, the team count, the desk's
 * scoring confirmation, the knockout confirmation and the matches say where
 * the event is. The home's stepper, its Next card, the list's chip and the
 * sidebar all read this one function.
 */

export const STAGE_STEPS = ["teams", "draw", "pool", "knockout", "results"] as const;
export type StageStep = (typeof STAGE_STEPS)[number];

/** A pool draw needs at least this many teams (T2: 4–64). */
export const MIN_TEAMS = 4;

export type KnockoutRound = Exclude<NonNullable<DeskMatch["stage"]>, "pool">;
const KNOCKOUT_ORDER: KnockoutRound[] = ["round_64", "round_32", "round_16", "quarterfinal", "semifinal", "third_place", "final"];

export type StageMatch = Pick<DeskMatch, "stage" | "status" | "winner" | "team_a" | "team_b" | "name_a" | "name_b"> &
  Partial<Pick<DeskMatch, "needs_review" | "ineligible">>;

export type StageInput = {
  /** "draft" until the draw is confirmed, then "drawn". */
  status: string;
  teamCount: number;
  /** The desk's "Organizers confirmed these rules" (tournaments.scoring_confirmed). */
  rulesConfirmed?: boolean;
  /** The knockout bracket is saved (bracket_slots). */
  advancementConfirmed?: boolean;
  fixtures?: StageMatch[];
  poolResult?: { winner: string | null };
};

export type NextAction =
  | { kind: "add_teams" }
  | { kind: "preview_draw"; teams: number }
  | { kind: "set_rules" }
  | { kind: "pool_play"; done: number; total: number; onCourt: number }
  | { kind: "confirm_knockout" }
  | { kind: "knockout"; round: KnockoutRound | null; onCourt: number }
  | { kind: "champion"; name: string }
  | { kind: "pool_results" }
  | { kind: "review" };

export type TournamentStage = {
  /** The step the event is on. "results" once the final has a winner (then every step is done). */
  step: StageStep;
  done: StageStep[];
  next: NextAction;
};

const onCourt = (matches: StageMatch[]) => matches.filter((m) => m.status === "called" || m.status === "playing").length;
const isPool = (m: StageMatch) => (m.stage ?? "pool") === "pool";

/** A scheduled pool match of a withdrawn team is never played (T4), so it doesn't hold pool play open. */
const neverPlayed = (m: StageMatch) => m.status === "scheduled" && m.ineligible === "withdrawn";

/** The earliest knockout round still being played, else the latest one there is. */
export function currentKnockoutRound(matches: StageMatch[]): KnockoutRound | null {
  const knockout = matches.filter((m) => !isPool(m)) as (StageMatch & { stage: KnockoutRound })[];
  const rank = (m: { stage: KnockoutRound }) => KNOCKOUT_ORDER.indexOf(m.stage);
  const open = knockout.filter((m) => m.status !== "finished").sort((a, b) => rank(a) - rank(b));
  if (open.length) return open[0].stage;
  const last = [...knockout].sort((a, b) => rank(b) - rank(a))[0];
  return last?.stage ?? null;
}

export function tournamentStage({ status, teamCount, rulesConfirmed = false, advancementConfirmed = false, fixtures = [], poolResult }: StageInput): TournamentStage {
  const at = (step: StageStep, next: NextAction): TournamentStage => {
    const index = STAGE_STEPS.indexOf(step);
    return { step, next, done: [...STAGE_STEPS.slice(0, index), ...(step === "results" ? (["results"] as const) : [])] };
  };

  if (status === "draft") {
    return teamCount < MIN_TEAMS ? at("teams", { kind: "add_teams" }) : at("draw", { kind: "preview_draw", teams: teamCount });
  }

  const pool = fixtures.filter(isPool);
  const knockout = fixtures.filter((m) => !isPool(m));
  const final = knockout.find((m) => m.stage === "final" && m.status === "finished" && m.winner);

  let stage: TournamentStage;
  if (final) {
    stage = at("results", { kind: "champion", name: final.winner === final.team_a ? final.name_a : final.name_b });
  } else if (poolResult) {
    stage = at("results", poolResult.winner ? { kind: "champion", name: poolResult.winner } : { kind: "pool_results" });
  } else if (advancementConfirmed) {
    stage = at("knockout", { kind: "knockout", round: currentKnockoutRound(knockout), onCourt: onCourt(knockout) });
  } else if (!rulesConfirmed) {
    stage = at("pool", { kind: "set_rules" });
  } else {
    const counted = pool.filter((m) => !neverPlayed(m));
    const finished = counted.filter((m) => m.status === "finished").length;
    stage = finished < counted.length
      ? at("pool", { kind: "pool_play", done: finished, total: counted.length, onCourt: onCourt(pool) })
      : at("knockout", { kind: "confirm_knockout" });
  }

  // T4: a changed participant must be reviewed before anything else is called.
  if (fixtures.some((m) => m.needs_review)) stage = { ...stage, next: { kind: "review" } };
  return stage;
}
