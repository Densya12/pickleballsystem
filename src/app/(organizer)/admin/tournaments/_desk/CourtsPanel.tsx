"use client";

import { useState } from "react";
import { Button, ListGroup, ListRow, RowText, Section, SegmentedTabs } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { callOrder, courtNumbers, courtStatus, heldArrivals, latestResults, matchOnCourt, resultLine, suggestions, waitingToPlay } from "@/lib/tournament/courts";
import { ChooseMatchSheet } from "./ChooseMatchSheet";
import { CourtCard } from "./CourtCard";
import { useDesk } from "./DeskContext";
import { HeldArrivals } from "./HeldArrivals";
import { usePlace, useReason } from "./labels";

const PREVIEW = 5;
const FILTERS = ["all", "free", "playing", "called"] as const;
type Filter = typeof FILTERS[number];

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
  const reason = useReason(true);
  const [choosing, setChoosing] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  if (!state) return null;
  const courts = courtNumbers(state).map((number) => ({ number, match: matchOnCourt(state, number) }));
  const visible = courts.filter(({ match }) => filter === "all" || courtStatus(match) === filter);
  const suggested = archived ? new Map() : suggestions(state);
  const callQueue = callOrder(state);
  const waiting = waitingToPlay(state, suggested.values());
  const hasFreeCourt = courts.some(({ match }) => !match);
  const results = latestResults(state);
  const base = `/admin/tournaments/${state.id}`;

  return (
    <div className="@container flex flex-col gap-4">
      {!archived && <HeldArrivals eventId={state.id} teams={heldArrivals(state)} t={t} />}
      <SegmentedTabs label={c.filterCourts} value={filter} onValueChange={setFilter}
        className="max-sm:w-full [&>button]:flex-auto [&>button]:px-2"
        options={FILTERS.map((value) => ({ value, label: value === "all" ? c.filters.all : c.status[value] }))} />
      <div className="grid min-w-0 grid-cols-1 gap-6 @min-[61em]:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
        <div className="min-w-0">
          {visible.length > 0 ? (
            <div data-court-grid="" className={visible.length === 1
              ? "grid grid-cols-1 gap-4"
              : "grid grid-cols-1 gap-4 @min-[38em]:grid-cols-2 @min-[50em]:grid-cols-3"}>
              {visible.map(({ number, match }) => (
                <CourtCard key={number} court={number} match={match} waiting={callQueue}
                  suggestion={suggested.get(number) ?? null} onChoose={() => setChoosing(number)} />
              ))}
            </div>
          ) : courts.length ? (
            <p className="text-muted">{c.noCourtsMatch}</p>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <p>{t.tournamentFlow.notSet}</p>
              <Button href={`${base}/setup/courts`} variant="outline" size="md">{t.tournamentFlow.setupRows.courts}</Button>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6 [overflow-wrap:anywhere]">
          <Section id="waiting-to-play" label={c.waiting}>
            {waiting.length ? <>
              <ListGroup>
                {(all ? waiting : waiting.slice(0, PREVIEW)).map((m) => {
                  const why = m.ineligible ? c.held(reason(m) ?? c.reasons.other)
                    : archived ? null : hasFreeCourt ? c.readyToCall : c.waitingCourt;
                  return <ListRow key={m.id} data-testid={`waiting-${m.id}`}>
                    <RowText title={c.vs(m.name_a, m.name_b)} detail={[place(m), why].filter(Boolean).join(" · ")} />
                  </ListRow>;
                })}
              </ListGroup>
              {waiting.length > PREVIEW && (
                <Button variant="ghost" size="md" className="mt-2 self-start" aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? c.showFewer : c.seeAll(waiting.length)}
                </Button>
              )}
            </> : <p className="text-muted">{suggested.size ? c.waitingOnCards : c.noneWaiting}</p>}
          </Section>

          <Section id="latest-results" label={c.latest}>
            {results.length ? <>
              <ListGroup>
                {results.slice(0, PREVIEW).map((m) => (
                  <ListRow key={m.id} href={`${base}/matches/${m.id}`}>
                    <RowText
                      title={c.vs(m.name_a, m.name_b)}
                      detail={resultLine(m, c)}
                    />
                  </ListRow>
                ))}
              </ListGroup>
              <Button variant="ghost" size="md" className="mt-2 self-start" href={`${base}/standings`}>{c.seeAllResults}</Button>
            </> : <p className="text-muted">{c.noResults}</p>}
          </Section>
        </div>
      </div>
      <ChooseMatchSheet court={archived ? null : choosing} onClose={() => setChoosing(null)} />
    </div>
  );
}

