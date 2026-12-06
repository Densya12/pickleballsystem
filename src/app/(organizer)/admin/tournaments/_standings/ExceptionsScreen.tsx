"use client";

import { useState } from "react";
import { SavedToast, Section } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import type { AdvancementState, StandingPool } from "@/lib/tournament/advancement/types";
import { poolLabel } from "@/lib/tournament/draw";
import { useActor } from "../_desk/labels";
import { namesOf, ReviewBlock, scoreText } from "./parts";
import { SelectField } from "./RulesForm";
import { useAdvancement } from "./useAdvancement";
import { useReview } from "./useReview";

type Shared = { state: AdvancementState; onDone: (after: AdvancementState) => void };

/**
 * T7 step 12 (D46): Standings › Exceptions. Withdrawals, retirements and
 * forfeits, matches whose teams changed, the director's tie order and
 * replacements, then what was recorded and the decisions log. Each change is
 * the T4 preview → confirm, unchanged.
 */
export function ExceptionsScreen({ initial, qualifiersPerPool }: { initial: AdvancementState; qualifiersPerPool: number }) {
  const t = useT();
  const s = t.tournamentStandings;
  const d = t.advancement;
  const locale = useLocale();
  const actor = useActor();
  const { state, setState } = useAdvancement(initial);
  const [saved, setSaved] = useState<number | null>(null);
  const onDone = (after: AdvancementState) => { setState(after); setSaved(Date.now()); };
  const names = namesOf(state);
  const name = (id: string | null) => (id ? names.get(id) ?? "—" : "—");
  const when = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "medium", timeStyle: "short" });
  const toReview = state.matches.filter((m) => m.needs_review);

  return (
    <div className="flex flex-col gap-8 [overflow-wrap:anywhere]">
      <OutcomeSection state={state} onDone={onDone} />

      {toReview.length > 0 && <ReviewMatchesSection state={state} onDone={onDone} />}

      <Section id="tie-order" label={s.tieOrder}>
        <p className="mb-3 text-footnote text-muted">{s.tieHint}</p>
        <div className="flex flex-col gap-3">
          {state.pools.map((p) => <TieOrder key={`${p.id}:${p.basis}`} pool={p} state={state} onDone={onDone} />)}
        </div>
      </Section>

      {state.rules.replacement === "director" && (
        <Section id="replacement" label={s.replacement}>
          <p className="mb-3 text-footnote text-muted">{d.replaceHint}</p>
          <div className="flex flex-col gap-3">
            {state.pools.map((p) => <Replacement key={`${p.id}:${p.basis}`} pool={p} q={qualifiersPerPool} state={state} onDone={onDone} />)}
          </div>
        </Section>
      )}

      <Section id="recorded" label={s.recorded}>
        {state.exceptions.length || state.matches.some((m) => m.administrative_kind) ? (
          <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface text-footnote">
            {state.exceptions.map((e) => <li key={e.id} className="px-4 py-3">{name(e.team_id)} · {d[e.kind as "withdrawal"]} · {e.reason}</li>)}
            {state.matches.filter((m) => m.administrative_kind).map((m) => (
              <li key={m.id} className="px-4 py-3">
                {name(m.team_a)} vs {name(m.team_b)} · {d.administrative}: {d[m.administrative_kind!]}
                <br />{d.actual}: {scoreText(m.games)} · {d.awarded}: {scoreText(m.administrative_scores ?? [])}
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">{s.noneRecorded}</p>}
      </Section>

      <Section id="decisions-log" label={s.log}>
        {state.audit.length ? (
          <ol className="divide-y divide-hairline overflow-hidden rounded-group bg-surface text-footnote">
            {state.audit.map((a) => (
              <li key={a.request_id} className="flex flex-col gap-0.5 px-4 py-3">
                <p className="font-medium">{d.actions[a.payload.kind as keyof typeof d.actions] ?? a.payload.kind} · {a.payload.args.reason}</p>
                <p className="text-muted">{when.format(new Date(a.created_at))} · {actor(a.actor)}</p>
                {a.payload.args.director && <p>{d.resolution}: {a.payload.args.director}</p>}
              </li>
            ))}
          </ol>
        ) : <p className="text-muted">{s.logEmpty}</p>}
      </Section>
      <SavedToast message={s.saved} showKey={saved} />
    </div>
  );
}

function OutcomeSection({ state, onDone }: Shared) {
  const t = useT();
  const s = t.tournamentStandings;
  const d = t.advancement;
  const review = useReview(state.id, onDone);
  const names = namesOf(state);
  const [team, setTeam] = useState(state.pools[0]?.rows[0]?.team ?? "");
  const [kind, setKind] = useState<"withdrawal" | "retirement" | "forfeit">("withdrawal");
  const [stage, setStage] = useState<"pool" | "knockout">("pool");
  const matches = state.matches.filter((m) => m.team_a === team || m.team_b === team);
  const [match, setMatch] = useState("");
  const chosen = matches.some((m) => m.id === match) ? match : matches[0]?.id ?? "";
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); review.reset(); };
  const name = (id: string) => names.get(id) ?? "—";
  return (
    <Section id="outcome" label={s.outcome}>
      <div className="flex flex-col gap-4">
        <p className="text-footnote text-muted">{s.outcomeHint}</p>
        <SelectField label={d.team} value={team} onChange={edit(setTeam)}>
          {[...names].map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </SelectField>
        <SelectField label={d.kind} value={kind} onChange={edit((v: string) => setKind(v as typeof kind))}>
          {(["withdrawal", "retirement", "forfeit"] as const).map((k) => <option key={k} value={k}>{d[k]}</option>)}
        </SelectField>
        {kind === "withdrawal" && state.bracket_confirmed && (
          <SelectField label={d.stage} value={stage} onChange={edit((v: string) => setStage(v as typeof stage))}>
            <option value="pool">{d.labels.pool}</option>
            <option value="knockout">{d.bracket}</option>
          </SelectField>
        )}
        {kind !== "withdrawal" && (
          <SelectField label={d.match} value={chosen} onChange={edit(setMatch)}>
            {matches.map((m) => <option key={m.id} value={m.id}>{name(m.team_a)} vs {name(m.team_b)} · {d.labels[m.stage ?? "pool"]}</option>)}
          </SelectField>
        )}
        <ReviewBlock
          review={review}
          kind="exception"
          args={{ team, kind, stage: kind === "withdrawal" ? stage : (state.matches.find((m) => m.id === chosen)?.stage ?? "pool") === "pool" ? "pool" : "knockout", match: kind === "withdrawal" ? null : chosen }}
          previewLabel={s.previewOutcome}
          confirmLabel={s.confirmOutcome}
          currentToken={state.token}
        />
      </div>
    </Section>
  );
}

function ReviewMatchesSection({ state, onDone }: Shared) {
  const t = useT();
  const s = t.tournamentStandings;
  const review = useReview(state.id, onDone);
  const names = namesOf(state);
  return (
    <Section id="review-matches" label={s.reviewMatches}>
      <div className="flex flex-col gap-4">
        <p className="text-footnote text-muted">{s.reviewHint}</p>
        <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface text-footnote">
          {state.matches.filter((m) => m.needs_review).map((m) => (
            <li key={m.id} className="px-4 py-3">{names.get(m.team_a) ?? "—"} vs {names.get(m.team_b) ?? "—"} · {t.advancement.labels[m.stage ?? "pool"]}</li>
          ))}
        </ul>
        <ReviewBlock review={review} kind="review_matches" args={{}} previewLabel={s.previewReview} confirmLabel={s.confirmReview} currentToken={state.token} />
      </div>
    </Section>
  );
}

/** The director's order for a tie the tiebreakers can't settle (T4 'order'). */
function TieOrder({ pool, state, onDone }: Shared & { pool: StandingPool }) {
  const t = useT();
  const s = t.tournamentStandings;
  const review = useReview(state.id, onDone);
  const eligible = pool.rows.filter((r) => r.eligible);
  const [order, setOrder] = useState(eligible.map((r) => r.team));
  const title = t.tournament.pool(poolLabel(pool.number - 1));
  return (
    <details className="rounded-group bg-surface px-4 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{title} · {s.tieOrder}</summary>
      <div className="flex flex-col gap-3 pb-3">
        {!pool.complete && <p className="text-footnote text-muted">{s.poolIncomplete}</p>}
        {order.map((id, i) => (
          <SelectField key={i} label={s.position(i + 1)} value={id} onChange={(next) => {
            const swapped = [...order];
            const j = swapped.indexOf(next);
            [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
            setOrder(swapped);
            review.reset();
          }}>
            {eligible.map((r) => <option key={r.team} value={r.team}>{r.name}</option>)}
          </SelectField>
        ))}
        {pool.complete && <ReviewBlock review={review} kind="order" args={{ pool: pool.number, teams: order }} previewLabel={s.previewOrder} confirmLabel={s.confirmOrder} currentToken={state.token} />}
      </div>
    </details>
  );
}

/** Replacement qualifiers when the rules say the director picks them (T4 'replace'). */
function Replacement({ pool, q, state, onDone }: Shared & { pool: StandingPool; q: number }) {
  const t = useT();
  const s = t.tournamentStandings;
  const d = t.advancement;
  const review = useReview(state.id, onDone);
  const eligible = pool.rows.filter((r) => r.eligible);
  const [teams, setTeams] = useState(eligible.slice(0, q).map((r) => r.team));
  return (
    <details className="rounded-group bg-surface px-4 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{t.tournament.pool(poolLabel(pool.number - 1))} · {s.replacement}</summary>
      <div className="flex flex-col gap-3 pb-3">
        {Array.from({ length: q }, (_, i) => (
          <SelectField key={i} label={`${d.replace} ${i + 1}`} value={teams[i] ?? ""} onChange={(id) => { const next = [...teams]; next[i] = id; setTeams(next); review.reset(); }}>
            <option value="">—</option>
            {eligible.map((r) => <option key={r.team} value={r.team}>{r.name}</option>)}
          </SelectField>
        ))}
        {pool.complete ? <ReviewBlock review={review} kind="replace" args={{ pool: pool.number, teams }} previewLabel={s.previewReplacement} confirmLabel={s.confirmReplacement} currentToken={state.token} /> : <p className="text-footnote text-muted">{s.poolIncomplete}</p>}
      </div>
    </details>
  );
}
