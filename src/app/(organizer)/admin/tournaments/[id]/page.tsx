import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink, Button, Card, ListGroup, ListRow, Notice, PageShell, RowText, StatusChip } from "@/components/ui";
import { en, type Dictionary } from "@/lib/i18n/dictionary";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { DeskState } from "@/lib/tournament/desk";
import type { SavedDraw } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";
import { EventIcon } from "@/components/nav/EventIcon";
import { poolsOnlyResult, type AdvancementState } from "@/lib/tournament/advancement/types";
import { STAGE_STEPS, tournamentStage, type NextAction } from "@/lib/tournament/stage";
import { HomeSkeleton } from "../Skeleton";
import { DeskTabBar } from "../_desk/DeskFrame";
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
  const onCourt = state?.fixtures.filter((match) => match.status === "called" || match.status === "playing") ?? [];
  const free = Math.max(0, (courts ?? 0) - onCourt.length);
  const arrived = state?.teams.filter((team) => team.arrived).length ?? 0;
  const notHere = teams.length - arrived;
  const playing = onCourt.filter((match) => match.status === "playing").length;
  const done = management.matches_done;
  const total = management.matches_total;
  const canCall = stage.next.kind === "pool_play" && free > 0;
  const description = nextText(t, stage.next);
  const label = stage.step === "results" ? f.chip.results
    : o.step(STAGE_STEPS.indexOf(stage.step) + 1, poolsOnly ? 4 : STAGE_STEPS.length, f.steps[stage.step]);

  return (
    <PageShell width="wide" className="lg:m-3 lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-[20px] lg:border lg:border-separator"
      eyebrow={`${date} · ${courts ? f.courtsCount(courts) : o.courtsNotSet}`}
      title={<span className="line-clamp-2 [overflow-wrap:anywhere]">{event.name}</span>}
      smallTitle={event.name}
      top={<>
        <BackLink href="/admin/tournaments" label={t.tournament.title} className="lg:invisible" />
        <div className="flex items-center gap-2">
          {published && board?.code && <Button className="hidden lg:inline-flex" href={`/t/${board.code}/tv?desk=${id}`} variant="secondary" size="md" target="_blank" rel="noopener noreferrer">{o.tv} ↗</Button>}
          <TournamentEventMenu event={management} />
        </div>
      </>}
      tabBar={drawn ? <DeskTabBar id={id} current="overview" /> : undefined}
    >
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {archived ? (
          <Notice kind="info" className="lg:col-span-2"><strong className="block">{t.tournament.management.tabs.archived}</strong><span>{t.tournament.management.readOnly}</span></Notice>
        ) : (
          <section className="flex min-w-0 flex-col gap-3 rounded-[26px] bg-hero p-5 text-on-hero [overflow-wrap:anywhere] lg:h-full" data-next={stage.next.kind}>
            <p className="flex items-center gap-2 text-footnote font-semibold text-on-hero/80">
              {drawn && stage.step !== "results" && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />}{label}
            </p>
            <h2 className="text-title2">{canCall ? o.free(free) : description}</h2>
            {total > 0 && <Progress value={done} total={total} label={o.matches} hero />}
            {canCall && <p className="text-body text-on-hero/80">{description}. {o.callNext}</p>}
            <Button href={nextHref(id, stage.next)} variant="lime" className="mt-auto w-full lg:w-auto lg:self-start">
              {f.nextButton[stage.next.kind]}
            </Button>
          </section>
        )}
        <div className={`grid min-w-0 auto-rows-fr grid-cols-2 gap-3 ${archived ? "lg:col-span-2 lg:grid-cols-4" : ""}`}>
          <Stat label={o.matches} caption={f.steps[stage.step]} value={done} total={total} progress />
          <Stat label={o.arrived} caption={notHere === 0 && teams.length > 0 ? o.everyoneHere : o.notHere(notHere)} value={arrived} total={teams.length} progress />
          <Stat label={f.tabs.courts} caption={o.playingNow} value={playing} total={courts ?? 0} desktop />
          <Stat label={f.setupRows.scorers} caption={o.assigned} value={state?.assignments.length ?? 0} total={courts ?? 0} desktop />
        </div>
        <Card className="hidden min-w-0 lg:block">
          <h2 className="text-title3">{o.onCourt}</h2>
          {onCourt.length ? <ul className="mt-2 divide-y divide-separator">
            {onCourt.map((match) => <li key={match.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 [overflow-wrap:anywhere]">
              <span className="text-subhead text-muted">{match.court_number && f.court(match.court_number)}</span>
              <span className="min-w-0 flex-1">{t.tournament.matchup(match.name_a, match.name_b)}
                {match.games.length > 0 && <span className="block text-subhead text-secondary tabular-nums">{match.games.map((game) => `${game.a}–${game.b}`).join(" · ")}</span>}
              </span>
              <StatusChip look="dot" kind={match.status === "called" ? "called" : "playing"} />
            </li>)}
          </ul> : <p className="mt-1 text-muted">{o.noneOnCourt}</p>}
        </Card>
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

function Stat({ label, caption, value, total, progress, desktop }: { label: string; caption: string; value: number; total: number; progress?: boolean; desktop?: boolean }) {
  return <Card padding="none" className={`@container min-w-0 p-[12px] [overflow-wrap:anywhere] ${desktop ? "hidden lg:block" : ""}`}>
    <p className="text-footnote text-muted">{label}</p>
    <p className="mt-1 text-title1 tabular-nums @max-[5em]:text-title3" data-overview-count="">{value}/{total}</p>
    <p className="mt-1 text-footnote text-secondary">{caption}</p>
    {progress && <div className="mt-2"><Progress label={label} value={value} total={total} /></div>}
  </Card>;
}
