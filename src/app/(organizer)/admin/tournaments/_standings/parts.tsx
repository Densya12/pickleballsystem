"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Card, FormFooter, Input, ListGroup, Notice } from "@/components/ui";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { avoidsSamePool, differentPositions, drawsEachRound } from "@/lib/tournament/advancement/rules";
import type { AdvancementState, BracketNode, StandingPool } from "@/lib/tournament/advancement/types";
import { poolLabel } from "@/lib/tournament/draw";
import type { Review } from "./useReview";

export const scoreText = (games: { a: number; b: number }[]) => games.map((g) => `${g.a}–${g.b}`).join(" · ") || "—";
export const namesOf = (state: Pick<AdvancementState, "pools">) => new Map(state.pools.flatMap((p) => p.rows.map((r) => [r.team, r.name] as const)));

const chip = "inline-flex shrink-0 items-center rounded-full px-2 py-[2px] text-footnote font-medium";

/**
 * The qualifier check has a text description. Tap a team for its tiebreak
 * detail, including game counts when the rules use game difference (RD-7).
 */
export function PoolTable({ pool, state, perPool, showTitle = true }: {
  pool: StandingPool;
  state: AdvancementState;
  perPool?: number;
  showTitle?: boolean;
}) {
  const t = useT();
  const d = t.advancement;
  const s = t.tournamentStandings;
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const qualified = new Set(state.qualifiers.map((q) => q.team));
  const title = t.tournament.pool(poolLabel(pool.number - 1));
  const byGames = state.rules.tiebreakers.includes("game_difference");
  const signed = (n: number) => (n > 0 ? `+${n}` : n);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-pool={pool.number}>
      {showTitle && <h3 className="text-title3">{title}</h3>}
      {/* Keep numeric columns legible at large text sizes by scrolling only the table. */}
      <div className="relative overflow-x-auto rounded-group bg-surface">
        <table className="w-full min-w-[16rem] table-fixed border-collapse text-left text-subhead">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-footnote text-muted [&>th]:py-2.5 [&>th]:font-medium">
              <th scope="col" className="w-10 pl-4">{s.table.rank}</th>
              <th scope="col">{s.table.team}</th>
              <th scope="col" className="w-11 text-right">{s.table.wl}</th>
              <th scope="col" className={cn("w-13 text-right", !byGames && "pr-4")}>{s.table.diff}</th>
              {byGames && <th scope="col" aria-label={s.table.gdLabel} className="w-13 pr-4 text-right">{s.table.gd}</th>}
            </tr>
          </thead>
          <tbody>
            {pool.rows.flatMap((r, index) => {
              const detail = open === r.team;
              const rows = [
                <tr key={r.team} data-testid={`standing-${r.team}`} className="border-t border-separator align-middle">
                  <td className="py-2.5 pl-4 tabular-nums text-muted">{r.rank ?? "—"}</td>
                  <td className="py-1">
                    <button
                      type="button"
                      aria-expanded={detail}
                      aria-label={s.detailFor(r.name)}
                      aria-describedby={qualified.has(r.team) ? `${id}-qualified-${index}` : undefined}
                      onClick={() => setOpen(detail ? null : r.team)}
                      className="touch-target flex min-h-9 w-full flex-col items-start gap-1 rounded-md text-left focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      <span className={cn("my-auto text-body [overflow-wrap:anywhere]", qualified.has(r.team) && "font-semibold")}>
                        <span data-team-name="">{r.name}</span>
                        {qualified.has(r.team) && <><CheckIcon className="ml-1 inline size-4 text-success" /><span id={`${id}-qualified-${index}`} className="sr-only">{s.qualifies}</span></>}
                      </span>
                      {(!r.eligible || r.unresolved) && (
                        <span className={cn("text-footnote [overflow-wrap:anywhere]", r.unresolved ? "text-warn" : "text-secondary")}>
                          {r.unresolved ? s.tieToDecide : s.notEligible}
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{s.record(r.wins, r.losses)}</td>
                  <td className={cn("py-2.5 text-right tabular-nums", !byGames && "pr-4")}>{signed(r.difference)}</td>
                  {byGames && <td className="py-2.5 pr-4 text-right tabular-nums">{signed(r.game_difference)}</td>}
                </tr>,
              ];
              if (detail) {
                rows.push(
                  <tr key={`${r.team}-detail`}>
                    <td colSpan={byGames ? 5 : 4} className="px-4 pb-3 text-footnote text-secondary">
                      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-control bg-subtle px-3 py-2 [overflow-wrap:anywhere]">
                        <dt>{d.played}</dt><dd>{r.played}</dd>
                        <dt>{d.scored}</dt><dd>{r.scored}</dd>
                        <dt>{d.conceded}</dt><dd>{r.conceded}</dd>
                        {byGames && <><dt>{s.games}</dt><dd>{s.record(r.games_won, r.games_lost)}</dd></>}
                        {r.eligible && !r.unresolved && <><dt>{d.decided}</dt><dd>{r.decided_by === "director" ? d.directorOrder : r.decided_by === "wins" ? d.wins : d.criteria[r.decided_by as keyof typeof d.criteria] ?? r.decided_by}</dd></>}
                        {state.rules.tiebreakers.map((key, i) => {
                          const metric = r.metrics[i];
                          const quotient = key === "point_quotient" || key === "game_quotient";
                          const value = metric === "Infinity" ? "∞" : quotient ? metric?.toFixed(3) : metric;
                          return <FragmentRow key={key} term={d.criteria[key]} value={value} />;
                        })}
                        {r.director_position && <><dt>{d.directorOrder}</dt><dd>{r.director_position}</dd></>}
                      </dl>
                    </td>
                  </tr>,
                );
              }
              if (index + 1 === perPool && index < pool.rows.length - 1) {
                rows.push(
                  <tr key="advance-line">
                    <td colSpan={byGames ? 5 : 4} className="px-4 py-1.5">
                      <span className="flex items-center gap-2 text-center text-footnote font-semibold text-success uppercase before:h-px before:flex-1 before:bg-success/50 after:h-px after:flex-1 after:bg-success/50">
                        {s.advanceLine}
                      </span>
                    </td>
                  </tr>,
                );
              }
              return rows;
            })}
          </tbody>
        </table>
      </div>
      {perPool !== undefined && <p className="px-4 text-footnote text-muted [overflow-wrap:anywhere]">
        {s.advanceRule(perPool)} {state.rules.tiebreakers.length > 0 && s.tiebreakOrder(state.rules.tiebreakers.map((key) => d.criteria[key]).join(" → "))}
      </p>}
    </div>
  );
}
function FragmentRow({ term, value }: { term: string; value: ReactNode }) {
  return <><dt>{term}</dt><dd>{value ?? "—"}</dd></>;
}

/** One grouped match list per round, stacked when there is less space. */
export function BracketView({ state, label }: { state: AdvancementState; label: string }) {
  const t = useT();
  const d = t.advancement;
  const s = t.tournamentStandings;
  const names = namesOf(state);
  const name = (id: string | null) => (id ? names.get(id) ?? "—" : "—");
  const entry = (id: string | null, source: BracketNode["source_a"], bye: boolean, round: number) => {
    if (id) return name(id);
    if (bye || source?.bye) return d.bye;
    if (source?.seed) return `${d.seed} ${source.seed}`;
    // T8 batch 3: a side that waits for this round's draw.
    if (source?.draw) {
      const before = state.nodes.find((n) => n.round_number === round - 1 && n.stage !== "third_place");
      return d.drawnAfter(d.roundsPlural[before?.stage ?? ""] ?? "");
    }
    const parent = state.nodes.find((n) => n.id === source?.node);
    return parent ? `${source?.outcome === "loser" ? d.loserOf : d.winnerOf} ${d.labels[parent.stage as keyof typeof d.labels]} ${parent.position}` : "—";
  };
  const rounds = [...new Set(state.nodes.map((n) => n.round_number))].sort((a, b) => a - b);
  if (!state.nodes.length) return <p className="text-muted">{s.noBracket}</p>;
  return (
    <div className="flex flex-col gap-3">
      {state.champion && <Notice kind="success">{s.champion(name(state.champion))}</Notice>}
      {state.qualification_resolution && (
        <Notice kind={state.qualification_resolution.pending ? "error" : "info"}>
          {d.resolution}: {state.qualification_resolution.reason ?? d.errors.director_resolution_required}
        </Notice>
      )}
      <div role="region" aria-label={label} className="grid min-w-0 gap-4 lg:grid-cols-2">
        {rounds.map((round) => {
          const nodes = state.nodes.filter((n) => n.round_number === round).sort((a, b) => a.position - b.position);
          return (
            <div key={round} className="flex min-w-0 flex-col gap-2">
              <h3 className="section-label px-4">{[...new Set(nodes.map((n) => d.labels[n.stage as keyof typeof d.labels]))].join(" · ")}</h3>
              <ListGroup>
                {nodes.map((n) => (
                  <li key={n.id} className="flex flex-col gap-1.5 px-4 py-3 [overflow-wrap:anywhere]" data-node={n.id}>
                    <p className="text-footnote text-muted">{d.labels[n.stage as keyof typeof d.labels]} · {n.position}</p>
                    {(["a", "b"] as const).map((side) => {
                      const team = side === "a" ? n.team_a : n.team_b;
                      const won = !!team && n.winner === team;
                      return (
                        <p key={side} className={cn("flex items-center justify-between gap-2", won && "font-semibold")}>
                          <span>{entry(team, side === "a" ? n.source_a : n.source_b, n.bye, n.round_number)}</span>
                          {won && <span className={cn(chip, "bg-accent-soft text-on-accent-soft")}><CheckIcon className="size-3" />{s.won}</span>}
                        </p>
                      );
                    })}
                    {n.match && n.match.games.length > 0 && <p className="text-footnote tabular-nums text-secondary">{scoreText(n.match.games)}</p>}
                    {n.match?.administrative_kind && <p className="text-footnote">{d.administrative}: {d[n.match.administrative_kind]}</p>}
                    {n.match?.needs_review && <p className="text-footnote font-medium text-danger">{d.reviewNeeded}</p>}
                    {n.director_override && <p className="text-footnote">{d.resolution}: {n.director_override.reason ?? d.errors.director_resolution_required}</p>}
                  </li>
                ))}
              </ListGroup>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** What a preview changes: rules, eligibility, qualifiers, match results and the bracket. Only what differs. */
export function ImpactSummary({ review }: { review: Review }) {
  const t = useT();
  const d = t.advancement;
  const s = t.tournamentStandings;
  if (!review.reviewed) return null;
  const { before, after } = review.reviewed.impact;
  const names = namesOf(after);
  const name = (id: string | null) => (id ? names.get(id) ?? "—" : "—");
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  const ruleRows: [string, string, string][] = [];
  const ruleText = (r: AdvancementState["rules"], k: "tiebreakers" | "exceptions" | "replacement" | "pairing" | "third_place" | "stages") =>
    k === "tiebreakers" ? r.tiebreakers.map((x) => d.criteria[x]).join(" → ")
      : k === "third_place" ? (r.third_place ? d.third : d.none)
        : k === "stages" ? Object.entries(r.stages).map(([st, x]) => `${d.labels[st as keyof typeof d.labels]}: ${x.points} · ${x.margin} · ${x.games} · ${d[x.format]}`).join("; ") || d.none
          : d[r[k]];
  for (const [k, label] of [["tiebreakers", d.ties], ["exceptions", d.exceptions], ["replacement", d.replacement], ["pairing", d.pairing], ["third_place", d.third], ["stages", d.stages]] as const) {
    if (!same(before.rules[k], after.rules[k])) ruleRows.push([label, ruleText(before.rules, k), ruleText(after.rules, k)]);
  }
  // T8 batch 3: the knockout options, by what they do.
  const onOff = (on: boolean) => (on ? d.on : d.off);
  for (const [label, text] of [
    [d.avoidSamePool, (r: AdvancementState["rules"]) => onOff(avoidsSamePool(r))],
    [d.differentPositions, (r: AdvancementState["rules"]) => onOff(differentPositions(r))],
    [d.laterRounds, (r: AdvancementState["rules"]) => (drawsEachRound(r) ? d.each_round : d.fixed)],
  ] as const) {
    if (text(before.rules) !== text(after.rules)) ruleRows.push([label, text(before.rules), text(after.rules)]);
  }
  const excluded = after.pools.flatMap((p) => p.rows.filter((r) => !r.eligible && before.pools.some((bp) => bp.rows.some((br) => br.team === r.team && br.eligible))));
  const qualifiersChanged = !same(before.qualifiers.map((q) => q.team), after.qualifiers.map((q) => q.team));
  const changedMatches = after.matches.filter((m) => {
    const old = before.matches.find((x) => x.id === m.id);
    return !old || !same(old.games, m.games) || !same(old.administrative_scores, m.administrative_scores) || old.winner !== m.winner || old.needs_review !== m.needs_review;
  });
  const bracketChanged = !same(before.nodes.map((n) => [n.team_a, n.team_b, n.winner]), after.nodes.map((n) => [n.team_a, n.team_b, n.winner])) || before.champion !== after.champion;
  const poolsChanged = after.pools.filter((p) => !same(before.pools.find((b) => b.id === p.id)?.rows.map((r) => [r.team, r.rank, r.eligible]), p.rows.map((r) => [r.team, r.rank, r.eligible])));
  const nothing = !ruleRows.length && !excluded.length && !qualifiersChanged && !changedMatches.length && !bracketChanged && !poolsChanged.length;

  return (
    <section aria-label={s.impact} className="flex flex-col gap-3 rounded-group bg-surface p-4 [overflow-wrap:anywhere]">
      <h2 className="text-title3">{s.impact}</h2>
      {review.reviewed.kind === "rules" && (
        ruleRows.length ? (
          <dl className="flex flex-col gap-2 text-footnote">
            {ruleRows.map(([label, from, to]) => (
              <div key={label}><dt className="font-medium">{label}</dt><dd className="text-secondary">{s.before}: {from}</dd><dd>{s.after}: {to}</dd></div>
            ))}
          </dl>
        ) : <p className="text-footnote">{d.differences}: {d.none}</p>
      )}
      {excluded.map((r) => <p key={r.team} className="text-footnote font-medium">{s.excluded(r.name)}</p>)}
      {qualifiersChanged && (
        <div className="text-footnote">
          <p className="font-medium">{s.qualifiers}</p>
          <p className="text-secondary">{s.before}: {before.qualifiers.map((q) => q.name).join(" · ") || "—"}</p>
          <p>{s.after}: {after.qualifiers.map((q) => q.name).join(" · ") || "—"}</p>
        </div>
      )}
      {poolsChanged.map((p) => <PoolTable key={p.id} pool={p} state={after} />)}
      {changedMatches.length > 0 && (
        <div className="text-footnote">
          <p className="font-medium">{s.changedMatches}</p>
          <ul className="flex flex-col gap-1">
            {changedMatches.map((m) => {
              const old = before.matches.find((x) => x.id === m.id);
              return (
                <li key={m.id}>
                  {name(m.team_a)} vs {name(m.team_b)}: {scoreText(old?.games ?? [])} → {scoreText(m.games)}
                  {m.administrative_scores && <> · {d.awarded}: {scoreText(m.administrative_scores)}</>}
                  {m.needs_review && <> · {d.reviewNeeded}</>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {bracketChanged && <><p className="text-footnote font-medium">{s.bracketAfter}</p><BracketView state={after} label={s.bracketAfter} /></>}
      {nothing && <p className="text-footnote">{s.nothingElse}</p>}
    </section>
  );
}

/**
 * The bottom of every reviewed change (PD-11): what changes, the reason,
 * the acknowledgment and one main button (Preview, then Confirm), with any
 * error right above it. A form, so Enter works and errors get focus.
 */
export function ReviewBlock({ review, kind, args, previewLabel, confirmLabel, currentToken, sticky = false, before }: {
  review: Review;
  kind: string;
  args: Record<string, unknown>;
  previewLabel: string;
  confirmLabel: string;
  /** The live state's token: a preview made before a newer save is stale. */
  currentToken?: string;
  sticky?: boolean;
  /** Checked on press, before the server is asked (e.g. slots must be complete). */
  before?: () => string | null;
}) {
  const t = useT();
  const s = t.tournamentStandings;
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [localError, setLocalError] = useState<{ text: string; key: number } | null>(null);
  const previewed = review.previewed(kind, args);
  const stale = previewed && !!currentToken && review.reviewed?.impact.before.token !== currentToken;
  const confirmStep = previewed && !stale;
  const formError = localError?.text ?? review.errors.form ?? null;
  useFocusFirstError(formRef, localError?.key ?? review.tried, !!(formError || review.errors.reason || review.errors.ack));

  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = before?.() ?? null;
    if (problem) { setLocalError({ text: problem, key: Date.now() }); return; }
    setLocalError(null);
    void review.press(kind, args, stale);
  }

  const button = <Button type="submit" size="lg" fullWidth disabled={review.busy}>{review.busy ? t.common.saving : confirmStep ? confirmLabel : previewLabel}</Button>;
  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-4" aria-label={confirmStep ? confirmLabel : previewLabel}>
      {previewed && <ImpactSummary review={review} />}
      {stale && <Notice kind="error">{s.stale}</Notice>}
      <Card className="flex min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
        {review.prefilled ? (
          <ReasonArea id={`${id}-reason`} label={s.reason} hint={s.reasonPrefilledHint} value={review.reason} onChange={review.setReason} error={review.errors.reason} />
        ) : (
          <Input id={`${id}-reason`} label={s.reason} hint={s.reasonHint} maxLength={500} value={review.reason} onChange={(e) => review.setReason(e.target.value)} error={review.errors.reason} />
        )}
        {review.askDirector && (
          <label className="flex items-start gap-3 text-body">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={review.director} onChange={(e) => review.setDirector(e.target.checked)} />
            <span className="flex flex-col"><span>{s.director}</span><span className="text-footnote text-muted">{s.directorHint}</span></span>
          </label>
        )}
        {confirmStep && (
          <div className="flex flex-col gap-1">
            <label className="flex items-start gap-3 text-body">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0 accent-ink"
                checked={review.ack}
                aria-invalid={review.errors.ack ? true : undefined}
                aria-describedby={review.errors.ack ? `${id}-ack` : undefined}
                onChange={(e) => review.setAck(e.target.checked)}
              />
              <span>{s.ack}</span>
            </label>
            {review.errors.ack && <p id={`${id}-ack`} className="text-footnote font-medium text-danger">{review.errors.ack}</p>}
          </div>
        )}
      </Card>
      {sticky ? (
        <FormFooter error={formError}>{button}</FormFooter>
      ) : (
        <div className="flex flex-col gap-3">
          {formError && <Notice kind="error" data-form-error>{formError}</Notice>}
          {button}
        </div>
      )}
    </form>
  );
}


/**
 * A prefilled reason (Confirm knockout): a few lines, so the whole sentence
 * shows on a phone and is easy to edit. Same label, hint and error as Input.
 */
function ReasonArea({ id, label, hint, value, onChange, error }: { id: string; label: string; hint: string; value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-footnote font-medium text-secondary">{label}</label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ")}
        className={cn(
          "w-full rounded-control border bg-surface px-3.5 py-3 text-body text-ink",
          "focus:border-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus",
          error ? "border-danger" : "border-field",
        )}
      />
      <p id={`${id}-hint`} className="text-footnote text-muted">{hint}</p>
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-footnote font-medium text-danger">
          <AlertIcon className="mt-px size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
