import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, ListGroup, ListRow, PageShell, RowText } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { NewTournament } from "./NewTournament";
import { TournamentSkeleton } from "./Skeleton";

export const metadata: Metadata = { title: en.tournament.title };
export default function TournamentsPage() {
  return <Suspense fallback={<TournamentSkeleton />}><Content /></Suspense>;
}
async function Content() {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const { data, error } = await db.rpc("admin_list_tournaments");
  if (error) throw new Error(t.tournament.loadError);
  const f = t.tournamentFlow;
  // T7 (PD-20): a coarse stage chip from the list's own columns (one query for the whole list).
  // The exact stage, including Done, is on each event's home.
  const rows = (data ?? []).map((event) => ({
    event,
    chip: event.status === "draft" ? f.chip.teams : event.bracket_slots ? f.chip.knockout : f.chip.pool,
  }));
  return <PageShell title={t.tournament.title} top={<><BackLink href="/admin" label={t.admin.title} /><NewTournament /></>} subtitle={t.tournament.privacy}>
    <div className="flex flex-col gap-6">
      {rows.length ? <ListGroup>{rows.map(({ event, chip }) => (
        <ListRow key={event.id} href={`/admin/tournaments/${event.id}`} trailing={<span className="inline-flex shrink-0 items-center rounded-full bg-chip px-2.5 py-[3px] text-footnote font-medium text-secondary">{chip}</span>}>
          <RowText title={event.name} detail={event.event_date ?? undefined} />
        </ListRow>
      ))}</ListGroup> : <p className="text-muted">{t.tournament.empty}</p>}
    </div>
  </PageShell>;
}
