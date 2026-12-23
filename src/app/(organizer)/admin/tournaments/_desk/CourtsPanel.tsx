"use client";

import { useState } from "react";
import { Button, ListGroup, ListRow, RowText, Section, SegmentedTabs } from "@/components/ui";
import { PauseIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { blocker, callOrder, courtNumbers, courtStatus, heldArrivals, latestResults, matchOnCourt, resultLine, suggestions, waitingToPlay } from "@/lib/tournament/courts";
import { cardNames } from "@/lib/tournament/public-board/names";
import { ChooseMatchSheet } from "./ChooseMatchSheet";
import { CourtCard } from "./CourtCard";
import { useDesk } from "./DeskContext";
import { HeldArrivals } from "./HeldArrivals";
import { useBlockerText, useCompactBlockerText, useCompactPlace, useNow, usePlace } from "./labels";

const PREVIEW = 5;
const FILTERS = ["all", "free", "playing", "called"] as const;
type Filter = typeof FILTERS[number];

/**
 * T7 step 9 (D46, PD-2): the Courts tab. One card per court, in court order;
 * each free court suggests a different match. Below: what is waiting to play
 * (with why, by name) and the latest results. D2-1 uses a full-width laptop grid.
 */
export function CourtsPanel() {
  const t = useT();
  const c = t.tournamentCourts;
  const { state, archived } = useDesk();
  const place = usePlace();
  const compactPlace = useCompactPlace();
  const reason = useBlockerText();
  const compactReason = useCompactBlockerText();
  const now = useNow();
  const [choosing, setChoosing] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  if (!state) return null;
  const shortName = cardNames(state.teams.map((team) => team.name));
  const courts = courtNumbers(state).map((number) => ({ number, match: matchOnCourt(state, number) }));
  const visible = courts.filter(({ match }) => filter === "all" || courtStatus(match) === filter);
  const suggested = archived ? new Map() : suggestions(state);
  const callQueue = callOrder(state);
  const waiting = waitingToPlay(state, suggested.values());
  const absent = archived ? [] : heldArrivals(state);
  const hasFreeCourt = courts.some(({ match }) => !match);
  const results = latestResults(state);
  const base = `/admin/tournaments/${state.id}`;

  return (
    <div className="@container flex flex-col gap-4">
      {absent.length > 0 && <div className="lg:order-last"><HeldArrivals eventId={state.id} teams={absent} t={t} shortName={shortName} /></div>}
      <SegmentedTabs label={c.filterCourts} value={filter} onValueChange={setFilter}
        className="max-sm:w-full [&>button]:flex-auto [&>button]:px-2"
        options={FILTERS.map((value) => ({ value, label: value === "all" ? c.filters.all : c.status[value] }))} />
      <div className="grid min-w-0 grid-cols-1 gap-6 max-lg:@min-[61em]:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
        <div className="min-w-0">
          {visible.length > 0 ? (
            <div data-court-grid="" className={visible.length === 1
              ? "grid grid-cols-1 gap-4"
              : "grid grid-cols-1 gap-4 max-lg:@min-[38em]:grid-cols-2 max-lg:@min-[50em]:grid-cols-3 lg:grid-cols-3 lg:gap-3 xl:grid-cols-4"}>
              {visible.map(({ number, match }) => (
                <CourtCard key={number} court={number} match={match} waiting={callQueue} shortName={shortName}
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

        <div className="flex min-w-0 flex-col gap-6 [overflow-wrap:anywhere] lg:grid lg:grid-cols-2 lg:items-start">
          <Section id="waiting-to-play" label={<><span className="lg:hidden">{c.waiting}</span><span className="hidden lg:inline">{c.compact.waiting}</span></>}>
            {waiting.length ? <>
              <ListGroup>
                {(all ? waiting : waiting.slice(0, PREVIEW)).map((m, index) => {
                  const hold = blocker(state, m, now);
                  const why = m.ineligible ? c.held(reason(hold, true) ?? c.reasons.other)
                    : archived ? null : hasFreeCourt ? c.readyToCall : c.waitingCourt;
                  const fullMatch = c.vs(m.name_a, m.name_b);
                  return <ListRow key={m.id} data-testid={`waiting-${m.id}`} className="lg:[&>div]:gap-2 lg:[&>div]:pl-11"
                    trailing={why && <span role="note" aria-label={why} title={why}
                      className={cn("hidden max-w-[45%] items-center gap-1 rounded-full px-2 py-1 text-footnote leading-tight font-medium lg:inline-flex", hold ? "bg-warn text-warn" : "bg-accent-soft text-on-accent-soft")}>
                      {hold && <PauseIcon className="size-3 shrink-0" />}
                      <span aria-hidden="true" className="truncate">{hold ? compactReason(hold, shortName) : c.compact.ready}</span>
                    </span>}>
                    <span className="absolute left-4 hidden text-footnote text-muted tabular-nums lg:block">{index + 1}</span>
                    <div className="flex flex-col lg:hidden"><RowText title={fullMatch} detail={[place(m), why].filter(Boolean).join(" · ")} /></div>
                    <div className="hidden min-w-0 lg:block">
                      <p className="relative truncate text-subhead font-semibold" title={fullMatch}>
                        <span className="sr-only">{fullMatch}</span>
                        <span aria-hidden="true">{c.vs(shortName(m.name_a), shortName(m.name_b))}</span>
                      </p>
                      <p title={place(m)} className="truncate text-footnote text-muted">{compactPlace(m)}</p>
                    </div>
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

          <div className="flex min-w-0 flex-col gap-6">
          <Section id="court-card-key" label={c.compact.legend} className="hidden lg:flex">
            <ListGroup>
              <ListRow><RowText title={c.compact.legendScores} /></ListRow>
              <ListRow><RowText title={c.compact.legendScorer} /></ListRow>
            </ListGroup>
          </Section>
          <Section id="latest-results" label={c.latest}>
            {results.length ? <>
              <ListGroup>
                {results.slice(0, PREVIEW).map((m) => {
                  const title = c.vs(m.name_a, m.name_b);
                  const detail = resultLine(m, c);
                  const shortMatch = { ...m, name_a: shortName(m.name_a), name_b: shortName(m.name_b) };
                  return (
                    <ListRow key={m.id} href={`${base}/matches/${m.id}`}>
                      <span className="contents lg:hidden">
                        <RowText title={title} detail={detail} />
                      </span>
                      <span className="hidden lg:contents">
                        <span className="sr-only">{title}{detail && ` ${detail}`}</span>
                        <span aria-hidden="true" className="contents">
                          <RowText title={c.vs(shortMatch.name_a, shortMatch.name_b)} detail={resultLine(shortMatch, c)} />
                        </span>
                      </span>
                    </ListRow>
                  );
                })}
              </ListGroup>
              <Button variant="ghost" size="md" className="mt-2 self-start" href={`${base}/standings`}>{c.seeAllResults}</Button>
            </> : <p className="text-muted">{c.noResults}</p>}
          </Section>
          </div>
        </div>
      </div>
      <ChooseMatchSheet court={archived ? null : choosing} onClose={() => setChoosing(null)} />
    </div>
  );
}

