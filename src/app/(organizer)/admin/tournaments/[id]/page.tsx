import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, Button, Notice, PageShell, Section } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import type { RosterTeam } from "@/lib/tournament/roster";
import { DraftForm } from "../DraftForm";
import { RosterEditor } from "../RosterEditor";
import { TournamentSkeleton } from "../Skeleton";

export const metadata: Metadata = { title: en.tournament.details };
export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<TournamentSkeleton />}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [db, t, { id }] = await Promise.all([requireTournamentAdmin(), getT(), params]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data, error } = await db.rpc("admin_get_tournament_state", { p_id: id });
  if (error) throw new Error(t.tournament.loadError);
  const draft = data?.[0];
  if (!draft) notFound();
  const teams = draft.teams as RosterTeam[];
  return <PageShell title={draft.name} subtitle={draft.status === "draft" ? t.tournament.draft : t.tournament.drawn} top={<BackLink href="/admin/tournaments" label={t.tournament.title} />}>
    <div key={draft.revision} className="flex flex-col gap-6">
      <Button href={`/admin/tournaments/${id}/draw`} variant="outline" size="md">{t.tournament.drawTitle}</Button>
      {draft.status === "draft" ? <>
        <DraftForm draft={draft} />
        <RosterEditor tournamentId={id} revision={draft.revision} teams={teams} />
      </> : <>
        <Button href={`/admin/tournaments/${id}/board`} variant="outline">{t.publicBoard.title}</Button>
        <Button href={`/admin/tournaments/${id}/desk`} variant="outline">{t.tournamentDesk.title}</Button>
        <Button href={`/admin/tournaments/${id}/advancement`} variant="outline">{t.advancement.title}</Button>
        <Notice kind="info">{t.tournament.locked}</Notice>
        <Section id="locked-roster" label={`${t.tournament.roster} · ${t.tournament.count(teams.length)}`}>
          <ul className="divide-y divide-hairline">{teams.map((team) => <li key={team.id} className="py-3 [overflow-wrap:anywhere]">
            <p className="font-medium">{team.name}</p><p className="text-sm text-muted">{team.players.join(" · ")}</p>
          </li>)}</ul>
        </Section>
      </>}
    </div>
  </PageShell>;
}
