"use client";

import { useId, useState } from "react";
import { Button, Card, Section } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { OutboxItem } from "@/lib/outbox/rules";
import type { Json } from "@/lib/supabase/database.types";
import { announcementText, createSpeaker } from "@/lib/tagatawag/announce";
import type { DeskMatch, DeskState } from "@/lib/tournament/desk";
import { poolLabel } from "@/lib/tournament/draw";
import { ScoreCard } from "./ScoreCard";

const field = "min-h-11 w-full rounded-control border border-field bg-surface px-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus";
const active = (m: DeskMatch) => m.status === "called" || m.status === "playing";

/**
 * The Courts tab (and, until step 11, the scorer's screen): one card per
 * court, the matches waiting to play and the finished ones. The court a match
 * is called to is picked right here (T7-04: it used to come from the scorer
 * form). The full court-card redesign is T7 step 9.
 */
export function CourtsPanel({ state, items, busy, online, score, discard, act }: {
  state: DeskState;
  items: OutboxItem[];
  busy: boolean;
  online: boolean;
  score: (m: DeskMatch, kind: string, args?: Json) => void;
  discard: (id: string) => void;
  /** Desk actions (admin only). */
  act?: (kind: string, args: Json) => Promise<string | null>;
}) {
  const t = useT();
  const d = t.tournamentDesk;
  const f = t.tournamentFlow;
  const locale = useLocale();
  const callId = useId();
  const courts = Array.from({ length: state.court_count ?? 0 }, (_, i) => i + 1);
  const firstFree = courts.find((c) => !state.fixtures.some((m) => m.court_number === c && active(m))) ?? 1;
  const [picked, setPicked] = useState<number | null>(null);
  const court = picked ?? firstFree;
  const disabled = busy || !online;
  const advancement = state.advancement_confirmed ? state.id : undefined;
  const place = (m: DeskMatch) => (m.stage && m.stage !== "pool" ? t.advancement.labels[m.stage] : t.tournament.pool(poolLabel(m.pool_number - 1)));
  const scorerOf = (c: number) => state.assignments.find((s) => s.court === c);

  function speak(m: DeskMatch) {
    if ("speechSynthesis" in window) createSpeaker(window.speechSynthesis, window.SpeechSynthesisUtterance, locale)(announcementText(`${d.court} ${m.court_number}`, [m.name_a, m.name_b], t), () => {});
  }

  return (
    <div className="flex flex-col gap-6">
      <Section id="tournament-courts" label={d.courtsTitle}>
        <div className="grid gap-4 lg:grid-cols-2">
          {courts.filter((c) => state.admin || state.assignments.some((s) => s.court === c)).map((c) => {
            const match = state.fixtures.find((m) => m.court_number === c && active(m));
            const scorer = scorerOf(c);
            return (
              <Card key={c} className="flex min-w-0 flex-col gap-3">
                <h2 className="font-display text-xl">{d.court} {c}</h2>
                {/* PD-9: platform admins see who scores this court; never a user ID. */}
                {state.admin && <p className="text-sm text-muted [overflow-wrap:anywhere]">{f.setupRows.scorers}: {scorer ? scorer.email ?? f.scorerAccount : f.noScorer}</p>}
                {match ? <>
                  <ScoreCard match={match} admin={state.admin} advancement={advancement} items={items} score={score} discard={discard} />
                  {state.admin && match.status === "called" && act && <Button size="md" variant="danger-outline" disabled={disabled} onClick={() => void act("cancel", { match: match.id })}>{d.cancel}</Button>}
                  <Button size="md" variant="outline" onClick={() => speak(match)}>{d.speak}</Button>
                </> : <p>{d.free}</p>}
              </Card>
            );
          })}
        </div>
      </Section>

      {state.admin && act && (
        <Section id="scheduled-fixtures" label={d.scheduled}>
          {courts.length > 0 && (
            <div className="mb-3 flex flex-col gap-1.5">
              <label htmlFor={callId} className="text-sm font-medium text-secondary">{f.callCourt}</label>
              <select id={callId} value={court} onChange={(e) => setPicked(Number(e.target.value))} className={field}>
                {courts.map((c) => <option key={c} value={c}>{d.court} {c}</option>)}
              </select>
            </div>
          )}
          <div className="divide-y divide-hairline">
            {state.fixtures.filter((m) => m.status === "scheduled").map((m) => (
              <div key={m.id} className="flex flex-col gap-2 py-3 [overflow-wrap:anywhere]" data-testid={`fixture-${m.id}`}>
                <p className="font-medium">{m.name_a} · {m.name_b}</p>
                {state.fixtures.find((x) => x.status === "scheduled" && !x.ineligible)?.id === m.id && <p className="font-semibold">{d.suggested}</p>}
                <p className="text-sm text-muted">{place(m)} · {d.round} {m.round_number}</p>
                {m.ineligible ? <p>{d.reasons[m.ineligible as keyof typeof d.reasons] ?? d.error}</p> : (
                  <Button variant="outline" size="md" disabled={disabled || !courts.length || state.fixtures.some((x) => x.court_number === court && active(x))} onClick={() => void act("call", { match: m.id, court })}>
                    {d.call} · {d.court} {court}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section id="finished-fixtures" label={d.finished}>
        <div className="flex flex-col gap-4">
          {state.fixtures.filter((m) => m.status === "finished").map((m) => <ScoreCard key={m.id} match={m} admin={state.admin} advancement={advancement} items={items} score={score} discard={discard} />)}
        </div>
      </Section>
      {!state.admin && !state.fixtures.length && <p>{d.noMatches}</p>}
    </div>
  );
}
