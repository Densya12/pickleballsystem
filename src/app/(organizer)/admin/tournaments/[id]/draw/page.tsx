import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, Notice, PageShell } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { RosterTeam } from "@/lib/tournament/roster";
import type { SavedDraw } from "@/lib/tournament/draw";
import { DrawEditor } from "../../DrawEditor";
import { DrawView } from "../../DrawView";
import { TournamentSkeleton } from "../../Skeleton";

export const metadata: Metadata = { title: en.tournament.drawTitle };
export default function DrawPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<TournamentSkeleton />}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [db, t, { id }] = await Promise.all([requireTournamentAdmin(), getT(), params]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data, error } = await db.rpc("admin_get_tournament_state", { p_id: id });
  if (error) throw new Error(t.tournament.loadError);
  const state = data?.[0];
  if (!state) notFound();
  const teams = state.teams as RosterTeam[];
  const draw = state.draw as SavedDraw | null;
  return <PageShell title={t.tournament.drawTitle} subtitle={state.name}
    top={<BackLink href={`/admin/tournaments/${id}`} label={state.name} />}>
    {draw ? <div className="flex flex-col gap-4">
      <Notice kind="success">{t.tournament.locked}</Notice>
      <p className="text-footnote font-semibold">{t.tournament.drawSummary(draw.fixtures.length, draw.pool_count * draw.qualifiers_per_pool)}</p>
      <DrawView pools={draw.pools} fixtures={draw.fixtures} teams={teams} />
    </div> : <DrawEditor key={state.revision} id={id} revision={state.revision} teams={teams} />}
  </PageShell>;
}
