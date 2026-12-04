"use client";

import { useId, useState } from "react";
import { Button, Input, Notice } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { OutboxItem } from "@/lib/outbox/rules";
import type { Json } from "@/lib/supabase/database.types";
import { gameWinner, matchWinner, type DeskMatch } from "@/lib/tournament/desk";

/** One match: its score, the scorer's buttons and, for the desk, the result fix (T3/T4 rules unchanged). */
export function ScoreCard({ match: m, admin, advancement, items, score, discard }: {
  match: DeskMatch;
  admin: boolean;
  /** The event id once the knockout is confirmed: result fixes go through Standings (T4 preview). */
  advancement?: string;
  items: OutboxItem[];
  score: (m: DeskMatch, kind: string, args?: Json) => void;
  discard: (id: string) => void;
}) {
  const t = useT();
  const d = t.tournamentDesk;
  const uid = useId();
  const [correcting, setCorrecting] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const queue = items.filter((i) => i.args.match === m.id);
  const blocked = queue.find((i) => i.args.blocked);
  const g = m.games.at(-1);
  const r = m.scoring_rules;
  const blockReason = blocked ? Object.entries(d.errors).find(([code]) => String(blocked.args.blocked).includes(code))?.[1] : null;
  const won = r ? matchWinner(m.games, r) : null;
  const complete = g && r ? gameWinner(g, r) : null;
  return (
    <div className="flex flex-col gap-3 [overflow-wrap:anywhere]" role="group" aria-label={`${m.name_a} vs ${m.name_b}`}>
      <h3 className="font-semibold">{m.name_a} · {m.name_b}</h3>
      <p>{d[m.status]}</p>
      {r && <p className="text-sm text-muted">{d.rules}: {d.points} {r.points} · {d.margin} {r.margin} · {d.needed} {r.games} · {r.format === "rally" ? d.rally : d.side_out}</p>}
      {m.games.map((game, i) => <p key={i} data-testid={`score-${m.id}-${i}`}>{d.game} {i + 1}: {game.a} – {game.b}</p>)}
      {m.winner && <p className="font-semibold">{d.winner}: {m.winner === m.team_a ? m.name_a : m.name_b}</p>}
      {!!queue.length && <p role="status">{d.pending}: {queue.length}</p>}
      {blocked && (
        <Notice kind="error">
          <p>{d.conflict}</p>
          {blockReason && <p>{blockReason}</p>}
          <Button size="md" variant="outline" className="whitespace-normal" onClick={() => discard(m.id)}>{d.discard}</Button>
        </Notice>
      )}
      {m.status === "called" && <Button variant="outline" disabled={!!blocked || !!queue.length} onClick={() => score(m, "start")}>{d.start}</Button>}
      {m.status === "playing" && <>
        <p>{d.game} {m.games.length}</p>
        <div className="grid grid-cols-2 gap-3">
          {(["a", "b"] as const).map((side) => {
            const name = side === "a" ? m.name_a : m.name_b;
            return <div key={side} className="flex min-w-0 flex-col gap-2">
              <p className="font-medium">{name}</p>
              <Button className="min-h-20 whitespace-normal" size="lg" variant="lime" disabled={!!blocked || !!complete} aria-label={`${d.plus}: ${name}`} onClick={() => score(m, "point", { side, delta: 1 })}>+1</Button>
              <Button variant="outline" size="md" disabled={!!blocked || (!queue.length && (g?.[side] ?? 0) === 0)} aria-label={`${d.minus}: ${name}`} onClick={() => score(m, "point", { side, delta: -1 })}>−1</Button>
            </div>;
          })}
        </div>
        {complete && !won && <Button variant="outline" size="md" disabled={!!blocked || !!queue.length} onClick={() => score(m, "next")}>{d.next}</Button>}
        {won && <Button disabled={!!blocked || !!queue.length} variant="outline" size="md" className="whitespace-normal" onClick={() => { if (window.confirm(d.finalConfirm)) score(m, "finalize"); }}>{d.finalize}</Button>}
      </>}
      {m.administrative_kind && <p>{t.advancement.administrative}: {t.advancement[m.administrative_kind]}</p>}
      {admin && m.status === "finished" && advancement && !m.administrative_kind && (
        // QA-03: a short label, and it may wrap on a 320 px screen.
        <Button variant="outline" size="md" className="whitespace-normal" href={`/admin/tournaments/${advancement}/standings?match=${m.id}`}>{t.advancement.corrections}</Button>
      )}
      {admin && m.status === "finished" && !advancement && !m.administrative_kind && <>
        <Button size="md" variant="outline" className="whitespace-normal" onClick={() => setCorrecting(!correcting)}>{d.correction}</Button>
        {correcting && (
          <form className="flex flex-col gap-3" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const rows = String(f.get("scores")).trim().split("\n");
            if (!rows.every((row) => /^\s*\d+\s*,\s*\d+\s*$/.test(row))) { setInvalid(true); return; }
            setInvalid(false);
            score(m, "correct", { games: rows.map((row) => { const [a, b] = row.split(",").map(Number); return { a, b }; }), reason: String(f.get("reason")) });
            setCorrecting(false);
          }}>
            <p className="text-sm text-muted">{d.correctionHint}</p>
            <label htmlFor={`${uid}-scores`}>{d.result}</label>
            <textarea id={`${uid}-scores`} name="scores" required className="min-h-24 rounded-control border border-field bg-surface p-3" defaultValue={m.games.map((x) => `${x.a}, ${x.b}`).join("\n")} />
            <Input name="reason" label={d.reason} required maxLength={500} />
            {invalid && <Notice kind="error">{d.errors.invalid_score}</Notice>}
            <Button disabled={!!blocked || !!queue.length} size="md" variant="outline" type="submit">{d.correct}</Button>
          </form>
        )}
      </>}
    </div>
  );
}
