"use client";

import { Button, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { useDesk } from "./DeskContext";

/** The Arrivals tab: who is here (T3 arrival only). Search, filters and Undo come in T7 step 10. */
export function ArrivalsPanel() {
  const d = useT().tournamentDesk;
  const { state, busy, online, act } = useDesk();
  if (!state) return null;
  const disabled = busy || !online;
  return (
    <Section id="arrival" label={d.arrival}>
      <p className="mb-3 text-sm text-muted">{d.arrivalHint}</p>
      <ul className="divide-y divide-hairline">
        {state.teams.map((team) => (
          <li key={team.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            {/* QA-01: a long team name wraps instead of widening the page. */}
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p className="font-medium">{team.name}</p>
              <p className="text-sm text-muted">{team.arrived ? d.arrived : d.absent}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || state.fixtures.some((f) => ["called", "playing"].includes(f.status) && [f.team_a, f.team_b].includes(team.id))}
              onClick={() => void act("arrival", { team: team.id, arrived: !team.arrived })}
            >
              {team.arrived ? d.unmark : d.mark}
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
