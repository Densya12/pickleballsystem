import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, ListGroup, ListRow, Notice, PageShell, RowText, Section } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { poolLabel, type SavedDraw } from "@/lib/tournament/draw";
import { compositionCheck, eventCategories, playersText, rosterEventSize, type RosterTeam } from "@/lib/tournament/roster";
import { CompositionChip } from "../../CategoryFields";
import { TeamsScreen } from "../../RosterEditor";
import { ListSkeleton } from "../../Skeleton";

/** T7 (D46): the team list, split from the home. A draft adds, pastes and uploads; after the draw it is read-only, by pool (A–H). */
export const metadata: Metadata = { title: en.tournamentFlow.rows.teams };
export default function TeamsPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<ListSkeleton />}><Content params={params} /></Suspense>;
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [db, t, { id }] = await Promise.all([requireTournamentAdmin(), getT(), params]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data, error } = await db.rpc("admin_get_tournament_state", { p_id: id });
  if (error) throw new Error(t.tournament.loadError);
  const event = data?.[0];
  if (!event) notFound();
  // This existing admin-only RPC includes the event's categories and optional rule (T8 batch 5).
  const settings = await db.rpc("admin_list_tournaments").eq("id", id).select("player_categories, team_composition").maybeSingle();
  if (settings.error) throw new Error(t.tournament.loadError);
  const categories = eventCategories(settings.data?.player_categories, settings.data?.team_composition);
  const f = t.tournamentFlow;
  const draft = event.status === "draft";
  const teams = event.teams as RosterTeam[];
  const draw = event.draw as SavedDraw | null;
  const byId = new Map(teams.map((team) => [team.id, team]));
  return (
    <PageShell title={f.rows.teams} subtitle={draft ? t.tournamentTeams.uploadSubtitle : f.teamsCount(teams.length)} top={<BackLink href={`/admin/tournaments/${id}${draft ? "" : "/setup"}`} label={draft ? f.tabs.overview : f.tabs.setup} />}>
      {event.status === "draft" ? (
        <TeamsScreen tournamentId={id} revision={event.revision} teams={teams} expectedPlayers={rosterEventSize(settings.data?.team_composition)} categories={categories} />
      ) : (
        <div className="flex flex-col gap-6">
          <Notice kind="info">{f.teamsLocked}</Notice>
          {(draw?.pools ?? []).map((pool) => (
            <Section key={pool.number} id={`pool-${pool.number}`} label={t.tournament.pool(poolLabel(pool.number - 1))}>
              <ListGroup>
                {pool.team_ids.map((teamId) => {
                  const team = byId.get(teamId);
                  if (!team) return null;
                  const check = compositionCheck(team, categories);
                  return <ListRow key={teamId} aria-label={team.name}>
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5 py-1"><RowText title={team.name} detail={playersText(team)} />{check && <CompositionChip check={check} />}</span>
                  </ListRow>;
                })}
              </ListGroup>
            </Section>
          ))}
        </div>
      )}
    </PageShell>
  );
}
