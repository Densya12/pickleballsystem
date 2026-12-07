"use client";

import { useState } from "react";
import { Button, ListGroup, ListRow, RowText, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { callOrder, courtNumbers, latestResults, matchOnCourt, suggestions } from "@/lib/tournament/courts";
import { ChooseMatchSheet } from "./ChooseMatchSheet";
import { CourtCard } from "./CourtCard";
import { useDesk } from "./DeskContext";
import { usePlace, useReason } from "./labels";

const PREVIEW = 5;

/**
 * T7 step 9 (D46, PD-2): the Courts tab. One card per court, in court order;
 * each free court suggests a different match. Below: what is waiting to play
 * (with why, by name) and the latest results. Desktop: cards in a grid with
 * the two lists in a right column.
 */
export function CourtsPanel() {
  const t = useT();
  const c = t.tournamentCourts;
  const { state, archived } = useDesk();
  const place = usePlace();
  const reason = useReason();
  const [choosing, setChoosing] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  if (!state) return null;
  const courts = courtNumbers(state);
  const suggested = suggestions(state);
  const waiting = callOrder(state);
  const results = latestResults(state);
  const base = `/admin/tournaments/${state.id}`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-4 sm:grid-cols-2">
        {courts.length ? courts.map((court) => (
          <CourtCard key={court} court={court} match={matchOnCourt(state, court)} suggestion={archived ? null : suggested.get(court) ?? null} onChoose={() => setChoosing(court)} />
        )) : (
          <div className="flex flex-col items-start gap-3 sm:col-span-2">
            <p>{t.tournamentFlow.notSet}</p>
            <Button href={`${base}/setup/courts`} variant="outline" size="md">{t.tournamentFlow.setupRows.courts}</Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-6">
        <Section id="waiting-to-play" label={c.waiting}>
          {waiting.length ? <>
            <ListGroup>
              {(all ? waiting : waiting.slice(0, PREVIEW)).map((m) => (
                <ListRow key={m.id} data-testid={`waiting-${m.id}`}>
                  <RowText title={c.vs(m.name_a, m.name_b)} detail={`${place(m)}${m.ineligible ? ` · ${reason(m)}` : ""}`} />
                </ListRow>
              ))}
            </ListGroup>
            {waiting.length > PREVIEW && (
              <Button variant="ghost" size="md" className="mt-2 self-start" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? c.showFewer : c.seeAll(waiting.length)}
              </Button>
            )}
          </> : <p className="text-muted">{c.noneWaiting}</p>}
        </Section>

        <Section id="latest-results" label={c.latest}>
          {results.length ? <>
            <ListGroup>
              {results.slice(0, PREVIEW).map((m) => (
                <ListRow key={m.id} href={`${base}/matches/${m.id}`}>
                  <RowText
                    title={c.vs(m.name_a, m.name_b)}
                    detail={`${m.games.map((g) => `${g.a}–${g.b}`).join(" · ")}${m.winner ? ` · ${c.won}: ${m.winner === m.team_a ? m.name_a : m.name_b}` : ""}`}
                  />
                </ListRow>
              ))}
            </ListGroup>
            <Button variant="ghost" size="md" className="mt-2 self-start" href={`${base}/standings`}>{c.seeAllResults}</Button>
          </> : <p className="text-muted">{c.noResults}</p>}
        </Section>
      </div>

      <ChooseMatchSheet court={archived ? null : choosing} onClose={() => setChoosing(null)} />
    </div>
  );
}
