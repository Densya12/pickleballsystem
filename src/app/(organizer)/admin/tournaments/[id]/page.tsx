import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink, Button, Card, ListGroup, ListRow, Notice, PageShell, RowText, StatusChip } from "@/components/ui";
import { en, type Dictionary } from "@/lib/i18n/dictionary";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { DeskState } from "@/lib/tournament/desk";
import { blockerText, matchPlace, matchPool } from "@/lib/tournament/court-labels";
import { blocker, canActOnCourt, heldArrivals, missingMatchTeams, suggestions, teamArrivalsHref } from "@/lib/tournament/courts";
import { forfeitQuery } from "@/lib/tournament/advancement/decisions";
import type { SavedDraw } from "@/lib/tournament/draw";
import { overviewNeeds } from "@/lib/tournament/overview";
import { cardNames } from "@/lib/tournament/public-board/names";
import type { RosterTeam } from "@/lib/tournament/roster";
import { EventIcon } from "@/components/nav/EventIcon";
import { poolsOnlyResult, type AdvancementState } from "@/lib/tournament/advancement/types";
import { STAGE_STEPS, tournamentStage, type NextAction } from "@/lib/tournament/stage";
import { OverviewNeeds, OverviewOnCourt, OverviewStepper } from "./OverviewDesk";
import { HomeSkeleton } from "../Skeleton";
import { DeskTabBar } from "../_desk/DeskFrame";
import { HeldArrivals } from "../_desk/HeldArrivals";
import { readEventSummary } from "../event-data";
import { TournamentEventMenu } from "../TournamentActions";

export const metadata: Metadata = { title: en.tournamentFlow.tabs.overview };
export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<HomeSkeleton />}><Content params={params} /></Suspense>;
}

function nextHref(id: string, next: NextAction): string {
  const base = `/admin/tournaments/${id}`;
  switch (next.kind) {
    case "add_teams": return `${base}/teams`;
    case "preview_draw": return `${base}/draw`;
    case "set_rules": return `${base}/setup/scoring`;
    case "pool_play":
    case "knockout": return `${base}/desk`;
    case "confirm_knockout":
    case "pool_results":
    case "review": return `${base}/standings`;
    case "champion": return `${base}/board`;
  }
}

function nextText(t: Dictionary, next: NextAction): string {
  const n = t.tournamentFlow.nextText;
  switch (next.kind) {
    case "preview_draw": return n.preview_draw(next.teams);
    case "pool_play": return n.pool_play(next.done, next.total, next.onCourt);
    case "knockout": return n.knockout(next.round ? t.advancement.labels[next.round] : t.tournamentFlow.steps.knockout, next.onCourt);
    case "champion": return n.champion(next.name);
    default: return n[next.kind];
  }
}

function teamText(full: string, compact: string) {
  if (full === compact) return full;
  return <>
    <span className="lg:sr-only">{full}</span>
    <span aria-hidden="true" className="hidden lg:inline">{compact}</span>
  </>;
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [db, t, locale, { id }] = await Promise.all([requireTournamentAdmin(), getT(), getLocale(), params]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [{ data, error }, summary] = await Promise.all([
    db.rpc("admin_get_tournament_state", { p_id: id }),
    readEventSummary(id),
  ]);
  if (error) throw new Error(t.tournament.loadError);
  const event = data?.[0];
  const management = summary;
  if (!event || !management) notFound();
  const archived = !!management.archived_at;
  const f = t.tournamentFlow;
  const teams = event.teams as RosterTeam[];
  const drawn = event.status !== "draft";
  const [desk, publication] = drawn
    ? await Promise.all([db.rpc("tournament_desk_state", { p_id: id }), db.rpc("admin_get_tournament_publication", { p_id: id })])
    : [null, null];
  const state = (desk?.data ?? null) as DeskState | null;
  const board = publication?.data as { enabled?: boolean; code?: string } | null;
  const published = board?.enabled ?? false;
  const draw = event.draw as SavedDraw | null;
  const poolsOnly = draw?.pool_count === 1 && draw.qualifiers_per_pool === 1;
  const standings = poolsOnly && management.phase === "finished"
    ? await db.rpc("admin_tournament_advancement", { p_id: id }) : null;
  const stage = tournamentStage({
    status: event.status,
    teamCount: teams.length,
    rulesConfirmed: state?.confirmed,
    advancementConfirmed: state?.advancement_confirmed,
    fixtures: state?.fixtures,
    poolResult: poolsOnlyResult((standings?.data ?? null) as AdvancementState | null, poolsOnly)
      ?? (poolsOnly && management.phase === "finished" ? { winner: null } : undefined),
  });

  const courts = state?.court_count ?? event.court_count;
  const date = event.event_date
    ? new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${event.event_date}T00:00:00Z`))
    : f.noDate;
  const base = `/admin/tournaments/${id}`;
  const o = f.overview;
  const d = o.desktop;
  const needs = state && !archived ? overviewNeeds(state, teams) : [];
  const shortName = cardNames(teams.map((team) => team.name));
  const onCourt = state?.fixtures.filter((match) => match.status === "called" || match.status === "playing") ?? [];
  const free = Math.max(0, (courts ?? 0) - onCourt.length);
  const arrived = state?.teams.filter((team) => team.arrived).length ?? 0;
  const held = state && !archived ? heldArrivals(state) : [];
  const notHere = teams.length - arrived;
  const playing = onCourt.filter((match) => match.status === "playing").length;
  const done = management.matches_done;
  const total = management.matches_total;
  const pendingPool = state?.fixtures.filter((match) =>
    (match.stage ?? "pool") === "pool" && match.status !== "finished" && match.ineligible !== "withdrawn") ?? [];
  const lastMatches = state && (stage.next.kind === "pool_play" || (stage.step === "pool" && stage.next.kind === "review"))
    && pendingPool.length > 0 && pendingPool.length <= 3
    ? pendingPool.map((match) => {
      const why = blocker(state, match);
      const missing = missingMatchTeams(state, match);
      function labels(name: (value: string) => string) {
        const reason = why?.kind === "rest"
          ? { ...why, names: why.names.map(name), releases: why.releases.map((r) => ({ ...r, name: name(r.name) })) }
          : why?.kind === "busy" || why?.kind === "arrival" ? { ...why, names: why.names.map(name) } : why;
        const detail = missing.length ? null : blockerText(t, locale, reason, true);
        const action = missing.length ? o.missingTeams(missing.map((team) => name(team.name)))
          : match.needs_review || why?.kind === "review" ? o.needsDecision
          : match.status === "called" || match.status === "playing" ? t.status[match.status]
          : detail ?? (free > 0 ? t.tournamentCourts.readyToCall : t.tournamentCourts.waitingCourt);
        const extra = detail !== action ? detail : null;
        const context = pendingPool.length === 1 ? extra : [matchPlace(t, match), action, extra].filter(Boolean).join(" · ");
        return { action, context, matchup: t.tournament.matchup(name(match.name_a), name(match.name_b)) };
      }
      return { match, missing, full: labels((name) => name), compact: labels(shortName) };
    })
    : [];
  const last = lastMatches.length === 1 ? lastMatches[0] : null;
  const firstHold = lastMatches.find(({ missing }) => missing.length > 0);
  const showNextButton = stage.next.kind !== "pool_play" || !lastMatches.length
    || lastMatches.some(({ match }) => canActOnCourt(match));
  const canCall = state && stage.next.kind === "pool_play" && !lastMatches.length && suggestions(state).size > 0;
  const description = nextText(t, stage.next);
  const lastHeadline = (pool: number, action: string) => `${o.matchesLeft(1)}: ${matchPool(t, pool)} · ${action}`;
  const headline = last ? teamText(lastHeadline(last.match.pool_number, last.full.action), lastHeadline(last.match.pool_number, last.compact.action))
    : lastMatches.length ? o.matchesLeft(lastMatches.length)
    : canCall ? o.free(free)
    : stage.next.kind === "champion" ? teamText(description, f.nextText.champion(shortName(stage.next.name))) : description;
  const label = stage.step === "results" ? f.chip.results
    : o.step(STAGE_STEPS.indexOf(stage.step) + 1, poolsOnly ? 4 : STAGE_STEPS.length, f.steps[stage.step]);

  return (
    <PageShell width="wide" className="lg:m-3 lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-[20px] lg:border lg:border-separator"
      eyebrow={`${date} · ${courts ? f.courtsCount(courts) : o.courtsNotSet}`}
      title={<span className="line-clamp-2 [overflow-wrap:anywhere]">{event.name}</span>}
      smallTitle={event.name}
      topInHeader
      top={<>
        <BackLink href="/admin/tournaments" label={t.tournament.title} className="lg:hidden" />
        <div className="ml-auto flex items-center gap-2">
          {published && board?.code && <Button className="hidden lg:inline-flex" href={`/t/${board.code}/tv?desk=${id}`} variant="secondary" size="md" target="_blank" rel="noopener noreferrer">{o.tv} ↗</Button>}
          <TournamentEventMenu event={management} />
        </div>
      </>}
      tabBar={drawn ? <DeskTabBar id={id} current="overview" /> : undefined}
    >
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <OverviewStepper t={t} stage={stage} fixtures={state?.fixtures ?? []}
          qualifiers={draw ? draw.pool_count * draw.qualifiers_per_pool : null} />
        {archived ? (
          <Notice kind="info" className="lg:col-span-2"><strong className="block">{t.tournament.management.tabs.archived}</strong><span>{t.tournament.management.readOnly}</span></Notice>
        ) : (
          <section className="flex min-w-0 flex-col gap-3 rounded-hero bg-hero p-5 text-on-hero [overflow-wrap:anywhere] lg:h-full" data-next={stage.next.kind}>
            <p className="flex items-center gap-2 text-footnote font-semibold text-on-hero/80">
              {drawn && stage.step !== "results" && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />}{label}
            </p>
            <h2 className="text-title2">{headline}</h2>
            {total > 0 && <Progress value={done} total={total} label={o.matches} hero />}
            {lastMatches.length > 0 && <ul className="space-y-2 text-body">
              {lastMatches.map(({ match, full, compact, missing }) => {
                return <li key={match.id}>
                  <span>{teamText(full.matchup, compact.matchup)}</span>
                  {full.context && <span className="block text-subhead text-on-hero/80">{teamText(full.context, compact.context ?? full.context)}</span>}
                  {missing.map((team) => (
                    <div key={team.id} className="mt-2 flex flex-wrap gap-2">
                      <Button href={teamArrivalsHref(id, team.id)} size="md"
                        variant={match === firstHold?.match && team === firstHold.missing[0] ? "lime" : "secondary"}>
                        {missing.length > 1 ? teamText(`${o.openArrivals} · ${team.name}`, `${o.openArrivals} · ${shortName(team.name)}`) : o.openArrivals}
                      </Button>
                      <Button href={`${base}/standings/exceptions?${forfeitQuery({ team: team.id, match: match.id })}`} variant="secondary" size="md">
                        {missing.length > 1 ? teamText(`${o.recordForfeit} · ${team.name}`, `${o.recordForfeit} · ${shortName(team.name)}`) : o.recordForfeit}
                      </Button>
                    </div>
                  ))}
                </li>;
              })}
            </ul>}
            {canCall && <p className="text-body text-on-hero/80">{description}. {o.callNext}</p>}
            {showNextButton && <Button href={nextHref(id, stage.next)} variant={firstHold ? "secondary" : "lime"} className="mt-auto w-full lg:w-auto lg:self-start">
              {f.nextButton[stage.next.kind]}
            </Button>}
          </section>
        )}
        <div className="grid min-w-0 auto-rows-fr grid-cols-2 gap-3 lg:order-first lg:col-span-2 lg:grid-cols-4">
          <Stat label={o.matches} desktopLabel={d.matchesDone} caption={f.steps[stage.step]} value={done} total={total} progress />
          <Stat label={d.courtsPlaying} caption={o.playingNow} value={playing} total={courts ?? 0} desktop />
          <Stat label={o.arrived} desktopLabel={d.teamsArrived} caption={notHere === 0 && teams.length > 0 ? o.everyoneHere : o.notHere(notHere)} value={arrived} total={teams.length} progress />
          <Stat label={d.needs} caption={d.openItems} value={needs.length} desktop />
        </div>
        {held.length > 0 && <div className="min-w-0 lg:hidden">
          <HeldArrivals eventId={id} teams={held} t={t} />
        </div>}
        <div>
          <ListGroup>
            <ListRow href={`${base}/teams`} icon={<EventIcon destination="teams" />} iconTone="ink">
              <RowText title={f.rows.teams} detail={drawn ? `${f.teamsCount(teams.length)} · ${f.locked}` : f.teamsCount(teams.length)} />
            </ListRow>
            <ListRow href={`${base}/draw`} icon={<EventIcon destination="draw" />} iconTone="ink">
              <RowText title={f.rows.draw} detail={draw ? f.poolsCount(draw.pool_count) : f.notDrawn} />
            </ListRow>
            {drawn && <ListRow href={`${base}/board`} icon={<EventIcon destination="board" />} iconTone="ink">
              <RowText title={f.rows.board} detail={published ? <StatusChip kind="live" look="dot" /> : f.notPublished} />
            </ListRow>}
            <ListRow href={`${base}/details`} icon={<EventIcon destination="details" />} iconTone="ink">
              <RowText title={f.rows.details} detail={date} />
            </ListRow>
          </ListGroup>
        </div>
        <OverviewNeeds t={t} id={id} shortName={shortName} items={needs} />
        <OverviewOnCourt t={t} id={id} shortName={shortName} matches={onCourt} />
      </div>
    </PageShell>
  );
}

function Progress({ value, total, label, hero }: { value: number; total: number; label: string; hero?: boolean }) {
  if (!total) return null;
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={value}
    className={`h-1 overflow-hidden rounded-full ${hero ? "bg-on-hero/20" : "bg-chip"}`}>
    <div className={`h-full rounded-full ${hero ? "bg-accent" : "bg-live"}`} style={{ width: `${100 * value / total}%` }} />
  </div>;
}

function Stat({ label, desktopLabel, caption, value, total, progress, desktop }: {
  label: string; desktopLabel?: string; caption: string; value: number; total?: number; progress?: boolean; desktop?: boolean;
}) {
  return <Card padding="none" className={`@container min-w-0 p-[12px] [overflow-wrap:anywhere] ${desktop ? "hidden lg:block" : ""}`}>
    <p className="text-footnote text-muted">{desktopLabel ? <>
      <span className="lg:hidden">{label}</span><span className="hidden lg:inline">{desktopLabel}</span>
    </> : label}</p>
    <p className="mt-1 text-title1 tabular-nums @max-[5em]:text-title3" data-overview-count="">{total === undefined ? value : <>{value}/{total}</>}</p>
    <p className="mt-1 text-footnote text-secondary">{caption}</p>
    {progress && total !== undefined && <div className="mt-2"><Progress label={label} value={value} total={total} /></div>}
  </Card>;
}
