import { Button, Card, StatusChip } from "@/components/ui";
import { AlertIcon, CheckIcon, ClockIcon, UserPlusIcon, UsersIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { bracketSize } from "@/lib/tournament/advancement/rules";
import { matchPool } from "@/lib/tournament/court-labels";
import { teamArrivalsHref } from "@/lib/tournament/courts";
import type { DeskMatch } from "@/lib/tournament/desk";
import type { OverviewNeed } from "@/lib/tournament/overview";
import { currentKnockoutRound, type TournamentStage } from "@/lib/tournament/stage";

const rounds = [
  [64, "round_64"], [32, "round_32"], [16, "round_16"],
  [8, "quarterfinal"], [4, "semifinal"], [2, "final"],
] as const;

export function OverviewStepper({ t, stage, fixtures, qualifiers }: {
  t: Dictionary;
  stage: TournamentStage;
  fixtures: DeskMatch[];
  qualifiers: number | null;
}) {
  const f = t.tournamentFlow;
  const d = f.overview.desktop;
  const size = bracketSize(qualifiers ?? 0);
  const knockout = rounds.filter(([teams, round]) => teams <= size || fixtures.some((match) => match.stage === round));
  const steps = [
    { key: "teams", label: d.setup },
    { key: "draw", label: f.steps.draw },
    { key: "pool", label: f.steps.pool },
    ...knockout.map(([, round]) => ({ key: round, label: round === "final" ? d.finals : t.advancement.labels[round] })),
    ...(!knockout.length && qualifiers !== 1 ? [{ key: "knockout", label: f.steps.knockout }] : []),
    { key: "results", label: f.steps.results },
  ];
  const round = currentKnockoutRound(fixtures);
  const current = stage.step === "knockout" && knockout.length
    ? (round === "third_place" ? "final" : round ?? knockout[0][1])
    : stage.step;
  const currentIndex = steps.findIndex((step) => step.key === current);
  return (
    <ol aria-label={f.stage} className="hidden min-w-0 flex-wrap gap-2 lg:order-first lg:col-span-2 lg:flex" data-overview-stepper="">
      {steps.map(({ key, label }, index) => {
        const active = key === current;
        const complete = index < currentIndex || (active && stage.done.includes("results"));
        return (
          <li key={key} aria-current={active ? "step" : undefined}
            className={cn("flex min-w-0 items-center gap-2 rounded-control px-3 py-2 [overflow-wrap:anywhere]",
              complete ? "bg-success text-on-accent-soft" : active ? "bg-accent text-on-accent" : "bg-chip text-secondary")}>
            {complete && <CheckIcon className="size-4 shrink-0" />}
            <span className="text-subhead font-semibold">{label}</span>
            <span className="text-footnote">{complete ? d.done : active ? d.current : d.upcoming}</span>
          </li>
        );
      })}
    </ol>
  );
}

type DeskView = { t: Dictionary; id: string; shortName: (name: string) => string };

export function OverviewNeeds({ t, id, shortName, items }: DeskView & { items: OverviewNeed[] }) {
  const o = t.tournamentFlow.overview;
  const d = o.desktop;
  const c = t.tournamentCourts;
  const base = `/admin/tournaments/${id}`;
  return (
    <Card className="hidden min-w-0 lg:block">
      <section aria-labelledby="overview-needs">
        <h2 id="overview-needs" className="text-title3">{d.needs}</h2>
        {items.length ? <ul className="mt-2 divide-y divide-separator">
          {items.map((item) => {
            let key: string;
            let title: string;
            let fullTitle: string;
            let detail: string;
            let action: string;
            let href: string;
            let Icon;
            switch (item.kind) {
              case "scorer":
                key = String(item.court);
                title = fullTitle = c.court(item.court);
                detail = d.scorerMissing;
                action = d.assignScorer;
                href = `${base}/setup/scorers`;
                Icon = UserPlusIcon;
                break;
              case "arrival":
                key = item.team;
                title = shortName(item.name);
                fullTitle = item.name;
                detail = `${d.lineupMissing} · ${c.attendance.desktop.here(item.here, item.total)}`;
                action = o.openArrivals;
                href = teamArrivalsHref(id, item.team);
                Icon = UsersIcon;
                break;
              case "call":
              case "review":
                key = item.match.id;
                title = t.tournament.matchup(shortName(item.match.name_a), shortName(item.match.name_b));
                fullTitle = t.tournament.matchup(item.match.name_a, item.match.name_b);
                detail = item.kind === "call" ? c.calledAgo(item.minutes) : d.reviewDetail;
                action = item.kind === "call" ? t.tournamentFlow.nextButton.pool_play : d.reviewMatch;
                href = item.kind === "call" ? `${base}/desk` : `${base}/matches/${item.match.id}`;
                Icon = item.kind === "call" ? ClockIcon : AlertIcon;
                break;
            }
            return <li key={`${item.kind}-${key}`} data-overview-need={item.kind}
              className="flex flex-wrap items-center gap-2 py-2 [overflow-wrap:anywhere]">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-icon bg-warn text-warn">
                <Icon className="size-5" />
              </span>
              <div className="min-w-[min(100%,9rem)] flex-1">
                <span className="sr-only">{fullTitle}</span>
                <p title={fullTitle} aria-hidden="true" className="truncate font-semibold">{title}</p>
                <p title={detail} className="truncate text-subhead text-secondary">{detail}</p>
              </div>
              <Button href={href} aria-label={`${action} · ${fullTitle}`} variant="outline" size="md" className="ml-auto lg:border-field">{action}</Button>
            </li>;
          })}
        </ul> : <p className="mt-1 text-muted">{d.emptyNeeds}</p>}
      </section>
    </Card>
  );
}

export function OverviewOnCourt({ t, id, shortName, matches }: DeskView & { matches: DeskMatch[] }) {
  const o = t.tournamentFlow.overview;
  const d = o.desktop;
  const c = t.tournamentCourts;
  const ordered = [...matches].sort((a, b) => (a.court_number ?? Infinity) - (b.court_number ?? Infinity));
  return (
    <Card className="hidden min-w-0 lg:block lg:self-start">
      <section aria-labelledby="overview-on-court">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="overview-on-court" className="text-title3">{o.onCourt}</h2>
          <Button href={`/admin/tournaments/${id}/desk`} variant="ghost" size="md">{d.allCourts}</Button>
        </div>
        {ordered.length ? <ul className="mt-2 divide-y divide-separator">
          {ordered.map((match) => {
            const matchup = t.tournament.matchup(match.name_a, match.name_b);
            const visibleMatchup = t.tournament.matchup(shortName(match.name_a), shortName(match.name_b));
            const place = match.stage && match.stage !== "pool" ? c.compact.stage[match.stage] : matchPool(t, match.pool_number);
            const score = match.games.at(-1);
            return <li key={match.id} className="flex flex-wrap items-center gap-2 py-2 text-subhead [overflow-wrap:anywhere]">
              {match.court_number !== null && <span className="rounded-control bg-chip px-2 py-1 font-semibold">
                <span className="sr-only">{c.court(match.court_number)}</span>
                <span aria-hidden="true">{d.court(match.court_number)}</span>
              </span>}
              <span className="min-w-[min(100%,8rem)] flex-1">
                <span className="sr-only">{matchup} · {place} · {t.tournamentDesk.game} {Math.max(match.games.length, 1)}</span>
                <span aria-hidden="true" title={matchup} className="block truncate">{visibleMatchup} · {place} · {c.compact.game(Math.max(match.games.length, 1))}</span>
              </span>
              <StatusChip look="dot" kind={match.status === "called" ? "called" : "playing"} />
              {score && <span className="font-semibold tabular-nums">{score.a}–{score.b}</span>}
            </li>;
          })}
        </ul> : <p className="mt-1 text-muted">{o.noneOnCourt}</p>}
      </section>
    </Card>
  );
}
