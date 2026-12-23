import { ListGroup, ListRow, RowText, Section } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { matchPool } from "@/lib/tournament/court-labels";
import { heldArrivals, teamArrivalsHref } from "@/lib/tournament/courts";

export function HeldArrivals({ eventId, teams, t, shortName }: {
  eventId: string;
  teams: ReturnType<typeof heldArrivals>;
  t: Dictionary;
  shortName?: (name: string) => string;
}) {
  if (!teams.length) return null;
  const c = t.tournamentCourts;
  return (
    <Section id="held-arrivals" label={c.heldArrivals}>
      <ListGroup>
        {teams.map(({ id, name, pools, matches }) => {
          const short = shortName?.(name) ?? name;
          const title = short === name ? name : <>
            <span className="lg:hidden">{name}</span>
            <span className="hidden lg:contents">
              <span className="sr-only">{name}</span>
              <span aria-hidden="true">{short}</span>
            </span>
          </>;
          return (
            <ListRow key={id} href={teamArrivalsHref(eventId, id)}>
              <RowText title={title} detail={[...Array.from(pools, (pool) => matchPool(t, pool)), c.heldMatches(matches)].join(" · ")} />
            </ListRow>
          );
        })}
      </ListGroup>
    </Section>
  );
}
