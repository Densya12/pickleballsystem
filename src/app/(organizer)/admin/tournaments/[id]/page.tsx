import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SidebarEvent } from "@/components/shell/SidebarContext";
import { BackLink, Button, Card, ListGroup, ListRow, Notice, PageShell, RowText } from "@/components/ui";
import { en, type Dictionary } from "@/lib/i18n/dictionary";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { DeskState } from "@/lib/tournament/desk";
import type { SavedDraw } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";
import { tournamentStage, type NextAction } from "@/lib/tournament/stage";
import { HomeSkeleton } from "../Skeleton";
import { StageSteps } from "../StageSteps";
import { TournamentEventMenu } from "../TournamentActions";

/*
 * T7 (D46, PD-20): the tournament home. It always says where the event is
 * (the stage, worked out from saved data) and what to do next (one Next card
 * with the one main button), then rows for the event's screens. The team list
 * moved to Teams.
 */

export const metadata: Metadata = { title: en.tournament.details };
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
    db.rpc("admin_tournament_list", {}, { get: true }).eq("id", id).maybeSingle(),
  ]);
  if (error || summary.error) throw new Error(t.tournament.loadError);
  const event = data?.[0];
  const management = summary.data;
  if (!event || !management) notFound();
  const archived = !!management.archived_at;
  const f = t.tournamentFlow;
  const teams = event.teams as RosterTeam[];
  const drawn = event.status !== "draft";
  const [desk, publication] = drawn
    ? await Promise.all([db.rpc("tournament_desk_state", { p_id: id }), db.rpc("admin_get_tournament_publication", { p_id: id })])
    : [null, null];
  const state = (desk?.data ?? null) as DeskState | null;
  const published = (publication?.data as { enabled?: boolean } | null)?.enabled ?? false;
  const draw = event.draw as SavedDraw | null;
  const stage = tournamentStage({
    status: event.status,
    teamCount: teams.length,
    rulesConfirmed: state?.confirmed,
    advancementConfirmed: state?.advancement_confirmed,
    fixtures: state?.fixtures,
  });

  const courts = state?.court_count ?? event.court_count;
  const date = event.event_date
    ? new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${event.event_date}T00:00:00Z`))
    : f.noDate;
  const meta = [date, courts ? f.courtsCount(courts) : null, f.teamsCount(teams.length)].filter(Boolean).join(" · ");
  const base = `/admin/tournaments/${id}`;

  return (
    <PageShell title={event.name} subtitle={meta} top={<><BackLink href="/admin/tournaments" label={t.tournament.title} /><TournamentEventMenu event={management} /></>}>
      {drawn && <SidebarEvent info={{ id, name: event.name, stageLabel: archived ? t.tournament.management.tabs.archived : f.chip[stage.step] }} />}
      <div className="flex flex-col gap-6">
        <StageSteps stage={stage} t={t} />
        {archived ? <Notice kind="info">{t.tournament.management.readOnly}</Notice> : <Card className="flex flex-col gap-3" data-next={stage.next.kind}>
          <h2 className="section-label">{f.next}</h2>
          <p className="text-headline font-semibold [overflow-wrap:anywhere]">{nextText(t, stage.next)}</p>
          <Button href={nextHref(id, stage.next)} fullWidth>{f.nextButton[stage.next.kind]}</Button>
        </Card>}
        <ListGroup>
          <ListRow href={`${base}/teams`}>
            <RowText title={f.rows.teams} detail={drawn ? `${f.teamsCount(teams.length)} · ${f.locked}` : f.teamsCount(teams.length)} />
          </ListRow>
          <ListRow href={`${base}/draw`}>
            <RowText title={f.rows.draw} detail={draw ? f.poolsCount(draw.pool_count) : f.notDrawn} />
          </ListRow>
          {drawn ? <>
            <ListRow href={`${base}/desk`}><RowText title={f.rows.desk} detail={f.rows.deskDetail} /></ListRow>
            <ListRow href={`${base}/board`}><RowText title={f.rows.board} detail={published ? f.published : f.notPublished} /></ListRow>
          </> : (
            <ListRow href={`${base}/details`}><RowText title={f.rows.details} detail={meta} /></ListRow>
          )}
        </ListGroup>
      </div>
    </PageShell>
  );
}
