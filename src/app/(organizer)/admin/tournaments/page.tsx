import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, ListGroup, ListRow, PageShell, RowText } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { DraftForm } from "./DraftForm";
import { TournamentSkeleton } from "./Skeleton";

export const metadata: Metadata = { title: en.tournament.title };
export default function TournamentsPage() {
  return <Suspense fallback={<TournamentSkeleton />}><Content /></Suspense>;
}
async function Content() {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const { data, error } = await db.rpc("admin_list_tournaments");
  if (error) throw new Error(t.tournament.loadError);
  return <PageShell title={t.tournament.title} top={<BackLink href="/admin" label={t.admin.title} />} subtitle={t.tournament.privacy}>
    <div className="flex flex-col gap-6">
      <DraftForm />
      {data?.length ? <ListGroup>{data.map((draft) => <ListRow key={draft.id} href={`/admin/tournaments/${draft.id}`}><RowText title={draft.name} detail={draft.status === "draft" ? t.tournament.draft : t.tournament.drawn} /></ListRow>)}</ListGroup> : <p className="text-muted">{t.tournament.empty}</p>}
    </div>
  </PageShell>;
}
