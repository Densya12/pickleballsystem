import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Button, ListGroup, PageShell } from "@/components/ui";
import { ArrowRightIcon, ChevronRightIcon, GridIcon, PlusIcon, UsersIcon } from "@/components/ui/icons";
import { requireUser } from "@/lib/auth/dal";
import { canUseTournaments, getOrganizerAccess } from "@/lib/auth/organizer-access";
import { initialOf } from "@/components/shell/types";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { getLocale, getT } from "@/lib/i18n/server";
import { countClubMembers } from "@/lib/members/data";
import { getLiveState } from "@/lib/queue/data";
import { getHomeSessions, type Session } from "@/lib/session/data";
import { dateBadge, formatHomeDate, formatShortDate, formatTime, formatTimeRange, toManilaLocal } from "@/lib/session/time";
import { HomeSkeleton } from "@/components/skeletons/OrganizerSkeletons";
import { toPastRow } from "@/lib/session/past-row";
import { HomePast } from "./_components/HomePast";
import { HomeTile, HomeTileGrid, TileTag } from "./_components/HomeActions";
import { HomeSection } from "./_components/HomeSection";
import { getAdminTournamentCards, getSingleScorerCourt } from "./_components/home-tournaments";

/** D48 / UD-1–3: one signed-in Home, with tiles and cards for the user's roles. */
export default function Home() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const user = await requireUser();
  const [{ membership, isAdmin, scorerEvents }, t, locale] = await Promise.all([
    getOrganizerAccess(user.id), getT(), getLocale(),
  ]);
  if (!membership && !isAdmin && !scorerEvents.length) redirect("/club/new");
  const club = membership?.club;
  // Section G: one rule for the Tournaments tile and the sidebar item (today: platform admins).
  const runsTournaments = canUseTournaments({ isAdmin });
  const [sessions, tournaments, singleCourt, memberCount] = await Promise.all([
    club ? getHomeSessions(club.id) : null,
    runsTournaments ? getAdminTournamentCards(t) : null,
    scorerEvents.length === 1 ? getSingleScorerCourt(scorerEvents[0], user.id) : null,
    club ? countClubMembers(club.id) : 0,
  ]);
  const liveSession = sessions?.live;
  const liveState = liveSession ? await getLiveState(liveSession.id, { withPreview: false }) : null;
  const liveTournament = tournaments?.live;
  const adminTournamentDetail = tournaments?.count == null
    ? undefined
    : t.home.tournamentCount(Boolean(liveTournament), tournaments.count);
  const showTournaments = runsTournaments || scorerEvents.length > 0;
  const today = new Date();
  const greeting = t.home.greeting(user.name?.split(/\s+/)[0]);

  return (
    <PageShell
      eyebrow={<time dateTime={toManilaLocal(today).slice(0, 10)}>{formatHomeDate(today, locale)}</time>}
      title={
        <>
          <span className="line-clamp-2" aria-hidden="true">{greeting}</span>
          <span className="sr-only">{t.home.greeting(user.name ?? undefined)}</span>
        </>
      }
      smallTitle={greeting}
      subtitle={club && <span data-home-club="">{club.name}</span>}
      trailing={
        <Link href="/settings" aria-label={t.settings.title}
          className="flex size-[44px] items-center justify-center rounded-full bg-primary text-footnote font-semibold text-on-primary hover:bg-primary/90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
          {initialOf(user.name ?? user.email ?? "")}
        </Link>
      }
      width="wide"
    >
      <div className="flex flex-col gap-7">
        <div className="flex flex-col gap-3">
          {liveSession && liveState && <LiveCard session={liveSession} state={liveState} t={t} locale={locale} />}
          {liveTournament && <TournamentHero event={liveTournament} t={t} />}
          {singleCourt && (
            <Link href={singleCourt.href}
              className="flex items-center gap-3 rounded-card bg-surface p-4 hover:bg-info focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block text-footnote font-semibold uppercase text-secondary">{t.home.yourCourt}</span>
                <span className="block text-headline font-semibold">{t.tournamentCourts.court(singleCourt.court)}</span>
                <span className="block text-subhead text-secondary">{singleCourt.name}</span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-chevron" />
            </Link>
          )}
          <HomeTileGrid>
            {club && <>
              <HomeTile href="/sessions/new" label={t.home.newSession} detail={t.home.newSessionDetail()} icon={<PlusIcon />} />
              <HomeTile href="/members" label={t.nav.members} detail={t.home.memberCount(memberCount)} icon={<UsersIcon />} />
            </>}
            {showTournaments && <HomeTile
              href={runsTournaments ? "/admin/tournaments" : singleCourt?.href ?? "/tournaments"}
              label={t.tournament.title}
              detail={runsTournaments ? adminTournamentDetail : t.home.assignedEvents(scorerEvents.length)}
              icon={<GridIcon />}
              tags={runsTournaments ? <><TileTag tone="lime">{t.nav.beta}</TileTag><TileTag tone="quiet">{t.home.adminsOnly}</TileTag></> : undefined}
              fullWidth
            />}
          </HomeTileGrid>
        </div>

        {sessions && <>
          {sessions.drafts.length > 0 && (
            <HomeSection id="upcoming" title={t.home.upcoming}>
              <ListGroup>
                {sessions.drafts.map((session) => (
                  <UpcomingRow key={session.id} session={session} t={t} locale={locale} />
                ))}
              </ListGroup>
            </HomeSection>
          )}
          <HomePast
            past={sessions.ended.map((session) => toPastRow(session, sessions.endedStats.get(session.id), t, locale))}
          />
        </>}
      </div>
    </PageShell>
  );
}

function TournamentHero({ event, t }: {
  event: NonNullable<Awaited<ReturnType<typeof getAdminTournamentCards>>["live"]>;
  t: Dictionary;
}) {
  return (
    <section data-home-live-tournament="" className="flex flex-col gap-3 rounded-hero bg-hero p-5 text-on-hero">
      <div className="flex flex-wrap items-center justify-between gap-2 text-footnote text-on-dark-muted">
        <span className="flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
          {t.home.liveTournament}
        </span>
        {event.courts !== null && <span>{t.common.courts(event.courts)}</span>}
      </div>
      <h2 className="text-title2 [overflow-wrap:anywhere]">{event.name}</h2>
      {event.total > 0 && <div aria-hidden="true" className="h-1 rounded-full bg-on-hero/20">
        <div className="h-full rounded-full bg-accent" style={{ width: `${event.done / event.total * 100}%` }} />
      </div>}
      <p className="text-subhead text-on-dark-muted">{event.phase}{event.total > 0 && ` · ${t.home.matchProgress(event.done, event.total)}`}</p>
      <Button href={event.href} variant="lime" fullWidth>{t.home.openTournament}</Button>
    </section>
  );
}

function LiveCard({
  session,
  state,
  t,
  locale,
}: {
  session: Session;
  state: Awaited<ReturnType<typeof getLiveState>>;
  t: Dictionary;
  locale: Locale;
}) {
  const started = session.started_at ? new Date(session.started_at) : new Date(session.starts_at);
  return (
    <Link
      href={`/s/${session.id}`}
      aria-label={t.home.openSession(session.name)}
      className="block rounded-card border border-hero bg-hero p-[18px] text-on-hero focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-footnote font-semibold text-on-accent">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {t.home.live}
        </span>
        <span className="text-footnote text-on-dark-muted">{t.home.startedAt(formatTime(started, locale))}</span>
      </div>
      <p className="mt-3.5 text-title3 font-semibold [overflow-wrap:anywhere]">{session.name}</p>
      <div className="mt-3.5 flex items-end gap-5">
        <Stat value={String(session.courts_count)} label={t.home.courtsLabel} />
        <Stat value={String(state.queue.length)} label={t.home.queueLabel} />
        {session.fee > 0 && <Stat value={`${state.payments.paid}/${state.payments.total}`} label={t.home.paidLabel} />}
        <span aria-hidden="true" className="ml-auto flex size-9 items-center justify-center self-center rounded-full bg-accent text-on-accent">
          <ArrowRightIcon className="size-[18px]" />
        </span>
      </div>
    </Link>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-title3 font-semibold">{value}</span>
      <span className="text-footnote text-on-dark-muted">{label}</span>
    </span>
  );
}

function UpcomingRow({ session, t, locale }: { session: Session; t: Dictionary; locale: Locale }) {
  const startsAt = new Date(session.starts_at);
  const badge = dateBadge(startsAt, locale);
  const shortDate = formatShortDate(startsAt, locale);
  return (
    <li className="@container">
      <Link
        href={`/s/${session.id}`}
        className="flex min-h-15 w-full items-center gap-[12px] px-[16px] py-3 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
      >
        <time dateTime={session.starts_at} aria-hidden="true" className="hidden w-11 shrink-0 flex-col items-center leading-tight @min-[16em]:flex">
          <span className="text-footnote font-semibold text-muted">{badge.month}</span>
          <span className="text-title3 font-semibold">{badge.day}</span>
        </time>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{session.name}</span>
          <span className="text-footnote text-muted">
            <span className="sr-only">{shortDate}, </span>
            <span aria-hidden="true" className="@min-[16em]:hidden">{shortDate}, </span>
            {formatTimeRange(startsAt, new Date(session.ends_at), locale)} · {t.common.courts(session.courts_count)}
          </span>
        </span>
        <ChevronRightIcon className="size-[16px] shrink-0 text-chevron" />
      </Link>
    </li>
  );
}
