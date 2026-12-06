"use client";

import { useId } from "react";
import { useT } from "@/lib/i18n/client";
import { poolLabel, type Fixture, type Pool } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";

export function DrawView({ pools, fixtures, teams, onSwap }: {
  pools: Pool[];
  fixtures: Fixture[];
  teams: RosterTeam[];
  onSwap?: (pool: number, slot: number, teamId: string) => void;
}) {
  const { tournament: t } = useT();
  const fieldPrefix = useId();
  const names = new Map(teams.map((team) => [team.id, team.name]));
  return <div className="flex flex-col gap-6">
    {onSwap && <p className="text-footnote text-muted">{t.swapHint}</p>}
    {pools.map((pool, poolIndex) => {
      const label = poolLabel(pool.number - 1);
      const matches = fixtures.filter((f) => f.pool_number === pool.number);
      const rounds = [...new Set(matches.map((f) => f.round_number))].sort((a,b) => a-b);
      return <section key={pool.number} aria-label={t.pool(label)} className="rounded-card bg-surface p-4">
        <h3 className="text-headline font-semibold">{t.pool(label)}</h3>
        <p className="mt-1 text-footnote text-muted">{t.poolSummary(pool.team_ids.length, matches.length)}</p>
        <ul className="mt-3 flex flex-col gap-3">
          {pool.team_ids.map((teamId, slot) => <li key={slot} className="min-w-0 [overflow-wrap:anywhere]">
            {onSwap ? <>
              <label htmlFor={`${fieldPrefix}-pool-${pool.number}-slot-${slot}`} className="mb-1 block text-footnote text-secondary">{t.slot(label, slot + 1)}</label>
              <select id={`${fieldPrefix}-pool-${pool.number}-slot-${slot}`} value={teamId}
                className="min-h-11 w-full rounded-control border border-field bg-surface px-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus"
                onChange={(e) => onSwap(poolIndex, slot, e.target.value)}>
                {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </> : <span>{names.get(teamId)}</span>}
          </li>)}
        </ul>
        <details className="mt-4 border-t border-hairline pt-2">
          <summary className="min-h-11 cursor-pointer py-2 text-footnote font-semibold focus-visible:outline-3 focus-visible:outline-focus">{t.fixtures}</summary>
          <div className="flex flex-col gap-3 pt-2">
            {rounds.map((round) => {
              const current = matches.filter((f) => f.round_number === round);
              const playing = new Set(current.flatMap((f) => [f.team_a, f.team_b]));
              return <div key={round}>
                <h4 className="text-footnote font-semibold">{t.round(round)}</h4>
                <ul className="mt-1 flex flex-col gap-1 text-footnote [overflow-wrap:anywhere]">
                  {current.map((f) => <li key={`${f.team_a}-${f.team_b}`}>{t.matchup(names.get(f.team_a) ?? "", names.get(f.team_b) ?? "")}</li>)}
                  {pool.team_ids.filter((id) => !playing.has(id)).map((id) => <li key={id} className="text-muted">{t.idle(names.get(id) ?? "")}</li>)}
                </ul>
              </div>;
            })}
          </div>
        </details>
      </section>;
    })}
  </div>;
}
