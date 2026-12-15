import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, ListGroup, ListRow, Notice, PageShell, RowText } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { differences } from "@/lib/tournament/advancement/rules";
import type { AdvancementState } from "@/lib/tournament/advancement/types";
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
  // T1 (TUX-01, PD-A): the knockout rules can be confirmed as soon as the draw is saved. Never blocks the draw.
  const advancement = draw ? await db.rpc("admin_tournament_advancement", { p_id: id }) : null;
  const rules = advancement && !advancement.error && advancement.data ? (advancement.data as unknown as AdvancementState) : null;
  const k = t.tournamentStandings.knockoutRules;
  const knockoutRow = (
    <ListGroup>
      {rules ? (
        <ListRow href={`/admin/tournaments/${id}/standings/knockout?step=1&from=draw`} data-knockout-rules={rules.rules_confirmed ? "confirmed" : "pending"}>
          <RowText title={k.title} detail={`${differences(rules.rules).length ? k.changed : k.standard} · ${rules.rules_confirmed ? t.tournamentFlow.confirmed : k.notConfirmed}`} detailTone={rules.rules_confirmed ? "muted" : "warn"} />
        </ListRow>
      ) : (
        <ListRow data-knockout-rules="pending"><RowText title={k.title} detail={`${k.notConfirmed} · ${k.afterDraw}`} /></ListRow>
      )}
    </ListGroup>
  );
  return <PageShell title={t.tournament.drawTitle} subtitle={state.name}
    top={<BackLink href={`/admin/tournaments/${id}`} label={state.name} />}>
    {draw ? <div className="flex flex-col gap-4">
      <Notice kind="success">{t.tournament.locked}</Notice>
      <p className="text-footnote font-semibold">{t.tournament.drawSummary(draw.fixtures.length, draw.pool_count * draw.qualifiers_per_pool)}</p>
      {knockoutRow}
      <DrawView pools={draw.pools} fixtures={draw.fixtures} teams={teams} />
    </div> : <div className="flex flex-col gap-6">
      <DrawEditor key={state.revision} id={id} revision={state.revision} teams={teams} />
      {knockoutRow}
    </div>}
  </PageShell>;
}
