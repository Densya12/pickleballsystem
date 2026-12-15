"use client";

import { ListGroup, ListRow, RowText, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { Decision } from "@/lib/tournament/advancement/decisions";
import { poolLabel } from "@/lib/tournament/draw";

/**
 * T1 (TUX-05): "Needs a decision", across every pool. The knockout rules first (until confirmed), then
 * each row names the pool and opens where it is fixed: the pool's tie order or replacement on
 * Exceptions, the matches to review, or Courts for a match still to play. Nothing shows when empty.
 */
export function DecisionList({ items, base }: { items: Decision[]; base: string }) {
  const t = useT();
  const s = t.tournamentStandings;
  if (!items.length) return null;
  const where = (pool: number | null) => (pool === null ? t.tournamentFlow.steps.knockout : t.tournament.pool(poolLabel(pool - 1)));
  const exceptions = `${base}/standings/exceptions`;
  return (
    <Section id="needs-decision" label={s.needsDecision}>
      <ListGroup>
        {items.map((item) => {
          const key = item.kind === "rules" ? "rules" : `${item.kind}:${item.pool ?? "ko"}`;
          switch (item.kind) {
            case "rules":
              return <ListRow key={key} href={`${base}/standings/knockout?step=1`} data-decision="rules">
                <RowText title={s.knockoutRules.title} detail={s.knockoutRules.notConfirmed} detailTone="warn" />
              </ListRow>;
            case "tie":
              return <ListRow key={key} href={`${exceptions}#tie-order-${item.pool}`} data-decision="tie">
                <RowText title={`${where(item.pool)} · ${s.decision.tie}`} detail={item.teams.join(", ")} />
              </ListRow>;
            case "review":
              return <ListRow key={key} href={`${exceptions}#review-matches`} data-decision="review">
                <RowText title={`${where(item.pool)} · ${s.decision.review(item.count)}`} />
              </ListRow>;
            case "replacement":
              return <ListRow key={key} href={`${exceptions}#replacement-${item.pool}`} data-decision="replacement">
                <RowText title={`${where(item.pool)} · ${s.decision.replacement}`} />
              </ListRow>;
            case "left": {
              const shown = item.matches.slice(0, 2).map((m) => `${m.a} ${s.vs} ${m.b}`);
              const more = item.matches.length - shown.length;
              return <ListRow key={key} href={`${base}/desk`} data-decision="left">
                <RowText title={`${where(item.pool)} · ${s.decision.left(item.count)}`} detail={[...shown, ...(more > 0 ? [s.decision.more(more)] : [])].join(" · ")} />
              </ListRow>;
            }
          }
        })}
      </ListGroup>
    </Section>
  );
}
