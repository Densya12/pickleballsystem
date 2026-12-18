"use client";

import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { gameRules, type DeskMatch, type DeskState } from "@/lib/tournament/desk";
import { lineupGames, sideFor, type LineupGame, type ShownSide } from "@/lib/tournament/lineups";

/*
 * Line-ups on the scorer and the desk's match screen: both teams' players for a game, with who isn't
 * checked in (T3 attendance) and "Changed after lock". The public board shows names only (see
 * public-board): never these marks.
 */

/** The games with a line-up, from the event's Setup › Scoring. */
export const useLineupGames = (state: DeskState | null): LineupGame[] => (state ? lineupGames(state.per_game, state.needed) : []);

/** Who of a team is here, as positions: the desk reads its own attendance; the scorer gets it with the line-ups. */
export function presentFor(state: DeskState, team: string): number[] | undefined {
  if (!state.admin) return undefined;
  const t = state.teams.find((x) => x.id === team);
  const size = state.lineups?.teams[team]?.players.length ?? 0;
  if (!t) return undefined;
  return t.present_players ?? (t.arrived ? Array.from({ length: size }, (_, i) => i + 1) : []);
}

/** The game's name for this match (its stage's rules), else the event's. */
const nameOf = (match: DeskMatch, game: LineupGame) => (match.scoring_rules ? gameRules(match.scoring_rules, game.game).name : undefined) ?? game.name;

/** One game: "Game 1 · Intermediate Doubles", then "Juan & Pedro vs Ana & Ben" (or the two orders). */
export function GameLineup({ state, match, game, current = false, className }: { state: DeskState; match: DeskMatch; game: LineupGame; current?: boolean; className?: string }) {
  const t = useT();
  const l = t.lineups;
  const a = sideFor(state.lineups, match.team_a, game.game, presentFor(state, match.team_a));
  const b = sideFor(state.lineups, match.team_b, game.game, presentFor(state, match.team_b));
  const changed = !!(a?.changed || b?.changed);
  const team = game.kind === "team";
  return (
    <div className={cn("flex flex-col gap-1 [overflow-wrap:anywhere]", className)} data-lineup-game={game.game} data-current={current || undefined}>
      <p className="text-footnote font-medium text-secondary">
        {l.gameLine(game.game, nameOf(match, game))}
        {changed && <span className="ml-2 inline-block rounded-full bg-selected px-2 text-footnote text-ink" data-changed-after-lock>{l.changedAfterLock}</span>}
      </p>
      {team ? (
        <div className="grid grid-cols-2 gap-3">
          <TeamOrder name={match.name_a} side={a} />
          <TeamOrder name={match.name_b} side={b} />
        </div>
      ) : (
        <p className={cn(current ? "text-headline" : "text-body")}>
          <Pair side={a} /> <span className="font-normal text-muted">{l.versus}</span> <Pair side={b} />
        </p>
      )}
    </div>
  );
}

/** "Juan & Pedro", each one not checked in marked in words. */
function Pair({ side }: { side: ShownSide }) {
  const l = useT().lineups;
  if (!side) return <span className="font-normal text-muted">{l.noLineup}</span>;
  return (
    <span>
      {side.names.map((name, i) => (
        <span key={i}>
          {i > 0 && " & "}
          {name}
          {side.away[i] && <span className="text-footnote font-normal text-warn" data-not-here> ({l.notHere})</span>}
        </span>
      ))}
    </span>
  );
}

/** The whole team in playing order, 1 to 6. */
function TeamOrder({ name, side }: { name: string; side: ShownSide }) {
  const l = useT().lineups;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="text-footnote font-semibold">{name}</p>
      {side ? (
        <ol className="flex flex-col gap-0.5 text-subhead">
          {side.names.map((player, i) => (
            <li key={i} className="flex gap-1.5">
              <span className="w-5 shrink-0 text-right tabular-nums text-muted">{i + 1}</span>
              <span className="min-w-0">
                {player}
                {side.away[i] && <span className="block text-footnote text-warn" data-not-here>{l.notHere}</span>}
              </span>
            </li>
          ))}
        </ol>
      ) : <p className="text-subhead text-muted">{l.noLineup}</p>}
    </div>
  );
}

/** Every game's line-up for a match (the desk's match screen; the scorer's "All games"). */
export function MatchLineups({ state, match, games }: { state: DeskState; match: DeskMatch; games: LineupGame[] }) {
  return (
    <ol className="flex flex-col divide-y divide-hairline overflow-hidden rounded-group bg-surface">
      {games.map((g) => (
        <li key={g.game} className="px-4 py-3"><GameLineup state={state} match={match} game={g} /></li>
      ))}
    </ol>
  );
}
