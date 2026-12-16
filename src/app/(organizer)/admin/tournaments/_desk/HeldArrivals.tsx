import { ListGroup, ListRow, RowText, Section } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { matchPool } from "@/lib/tournament/court-labels";
import { heldArrivals, teamArrivalsHref } from "@/lib/tournament/courts";

export function HeldArrivals({ eventId, teams, t }: {
  eventId: string;
  teams: ReturnType<typeof heldArrivals>;
  t: Dictionary;
}) {
  if (!teams.length) return null;
  const c = t.tournamentCourts;
  return (
    <Section id="held-arrivals" label={c.heldArrivals}>
      <ListGroup>
        {teams.map(({ id, name, pools, matches }) => (
          <ListRow key={id} href={teamArrivalsHref(eventId, id)}>
            <RowText title={name} detail={[...Array.from(pools, (pool) => matchPool(t, pool)), c.heldMatches(matches)].join(" · ")} />
          </ListRow>
        ))}
      </ListGroup>
    </Section>
  );
}
