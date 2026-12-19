import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, ListGroup, ListRow, Notice, PageShell, RowText } from "@/components/ui";
import { en } from "@/lib/i18n/dictionary";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { TournamentSkeleton } from "../../Skeleton";
import { EventDetailsForm } from "../../EventDetailsForm";

/**
 * T7: Event details. Editable while a draft (admin_update_tournament is
 * draft-only); after the draw it is read-only, reached from Setup, and the
 * number of courts changes in Setup › Number of courts.
 */
export const metadata: Metadata = { title: en.tournamentFlow.rows.details };
export default function DetailsPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<TournamentSkeleton />}><Content params={params} /></Suspense>;
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [db, t, locale, { id }] = await Promise.all([requireTournamentAdmin(), getT(), getLocale(), params]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data, error } = await db.rpc("admin_get_tournament_state", { p_id: id });
  if (error) throw new Error(t.tournament.loadError);
  const event = data?.[0];
  if (!event) notFound();
  const f = t.tournamentFlow;
  const draft = event.status === "draft";
  const back = draft
    ? <BackLink href={`/admin/tournaments/${id}`} label={event.name} />
    : <BackLink href={`/admin/tournaments/${id}/setup`} label={f.tabs.setup} />;
  if (draft) {
    return (
      <PageShell title={f.rows.details} top={back}>
        <EventDetailsForm draft={{ id, name: event.name, event_date: event.event_date, court_count: event.court_count, revision: event.revision }} />
      </PageShell>
    );
  }
  const date = event.event_date
    ? new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${event.event_date}T00:00:00Z`))
    : f.noDate;
  return (
    <PageShell title={f.rows.details} top={back}>
      <div className="flex flex-col gap-4">
        <ListGroup>
          <ListRow><RowText title={f.name} detail={event.name} /></ListRow>
          <ListRow><RowText title={f.date} detail={date} /></ListRow>
        </ListGroup>
        <Notice kind="info">{f.detailsLocked}</Notice>
      </div>
    </PageShell>
  );
}
