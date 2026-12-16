"use client";

import { useT } from "@/lib/i18n/client";
import { poolLabel, type Fixture, type Pool } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";

export function DrawView({ pools, fixtures, teams }: {
  pools: Pool[];
  fixtures: Fixture[];
  teams: RosterTeam[];
}) {
  const { tournament: t } = useT();
  const names = new Map(teams.map((team) => [team.id, team.name]));
  return <div className="flex flex-col gap-6">
    {pools.map((pool) => {
      const label = poolLabel(pool.number - 1);
      const matches = fixtures.filter((f) => f.pool_number === pool.number);
      return <section key={pool.number} aria-label={t.pool(label)} className="rounded-card bg-surface p-4">
        <h3 className="text-headline font-semibold">{t.pool(label)}</h3>
        <p className="mt-1 text-footnote text-muted">{t.poolSummary(pool.team_ids.length, matches.length)}</p>
        <ul className="mt-3 flex flex-col gap-3">
          {pool.team_ids.map((teamId, slot) => <li key={slot} className="min-w-0 [overflow-wrap:anywhere]">
            {names.get(teamId)}
          </li>)}
        </ul>
        <PoolFixtures matches={matches} teamIds={pool.team_ids} name={(id) => names.get(id) ?? ""} />
      </section>;
    })}
  </div>;
}

export function PoolFixtures({ matches, teamIds, name }: {
  matches: Fixture[]; teamIds: string[]; name: (id: string) => string;
}) {
  const { tournament: t } = useT();
  const rounds = [...new Set(matches.map((fixture) => fixture.round_number))].sort((a, b) => a - b);
  return <details className="mt-2 border-t border-hairline">
    <summary className="min-h-11 cursor-pointer py-2 text-footnote font-semibold focus-visible:outline-3 focus-visible:outline-focus">{t.fixtures}</summary>
    <div className="flex flex-col gap-3 pb-2">
      {rounds.map((round) => {
        const current = matches.filter((fixture) => fixture.round_number === round);
        const playing = new Set(current.flatMap((fixture) => [fixture.team_a, fixture.team_b]));
        return <div key={round}>
          <h4 className="text-footnote font-semibold">{t.round(round)}</h4>
          <ul className="mt-1 flex flex-col gap-1 text-footnote [overflow-wrap:anywhere]">
            {current.map((fixture) => <li key={`${fixture.team_a}-${fixture.team_b}`}>{t.matchup(name(fixture.team_a), name(fixture.team_b))}</li>)}
            {teamIds.filter((id) => !playing.has(id)).map((id) => <li key={id} className="text-muted">{t.idle(name(id))}</li>)}
          </ul>
        </div>
      })}
    </div>
  </details>;
}
