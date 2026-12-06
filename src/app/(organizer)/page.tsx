import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import { MainTabBar } from "@/components/nav/MainTabBar";
import { Button, EmptyState, ListGroup, PageShell, Section } from "@/components/ui";
import { ArrowRightIcon, ChevronRightIcon, PlusIcon, RepeatIcon } from "@/components/ui/icons";
import { requireClub, requireUser, getCurrentMembership } from "@/lib/auth/dal";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { getLocale, getT } from "@/lib/i18n/server";
import { getLiveState } from "@/lib/queue/data";
import { getHomeSessions, type Session } from "@/lib/session/data";
import { dateBadge, dayPart, formatShortDate, formatTime, formatTimeRange } from "@/lib/session/time";
import { HomeSkeleton } from "@/components/skeletons/OrganizerSkeletons";
import { toPastRow } from "@/lib/session/past-row";
import { HomePast } from "./_components/HomePast";

/**
 * Home (D19): the live session as a dark card (hero, dark in both themes, D34), New session / Repeat last,
 * then upcoming and past sessions (each can be archived, D35; the archived
 * ones are in Settings › Archived sessions).
 * Members and Settings are in the tab bar.
 */
export default function Home() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const signedIn = await requireUser();
  if (!await getCurrentMembership(signedIn.id)) {
    const db = await createClient();
    const { data: admin } = await db.rpc("is_platform_admin");
    if (admin === true) redirect("/admin/tournaments");
    const { data: assignments } = await db.rpc("tournament_scorer_events");
    if (Array.isArray(assignments) && assignments.length) redirect("/tournaments");
  }
  const [{ user, club }, t, locale] = await Promise.all([requireClub(), getT(), getLocale()]);
  const { live, drafts, ended, endedStats, lastRepeatable } = await getHomeSessions(club.id);
  const liveState = live ? await getLiveState(live.id, { withPreview: false }) : null;
  const firstName = user.name?.split(/\s+/)[0];

  return (
    <PageShell
      top={<Wordmark className="text-title3" />}
      eyebrow={t.home.greetingName(t.home.greeting[dayPart(new Date())], firstName)}
      title={club.name}
      width="wide"
      tabBar={<MainTabBar current="home" />}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          {live && liveState && <LiveCard session={live} state={liveState} t={t} locale={locale} />}
          {/* Phase R: the two buttons stack when both labels don't fit (e.g. Taglish at 320 px). */}
          <div className="flex flex-wrap gap-2.5">
            <Button href="/sessions/new" variant="secondary" size="md" className="min-w-fit flex-1">
              <PlusIcon className="size-4" />
              {t.home.newSession}
            </Button>
            {lastRepeatable && (
              // D18: same settings as last time, on the next date; then one tap on Start.
              <Button
                href={`/sessions/new?ulitin=${lastRepeatable.id}`}
                variant="secondary"
                size="md"
                className="min-w-fit flex-1"
                aria-label={t.home.repeatLastOf(lastRepeatable.name)}
              >
                <RepeatIcon className="size-4" />
                {t.home.repeatLast}
              </Button>
            )}
          </div>
        </div>

        <Section id="upcoming" label={t.home.upcoming}>
          {drafts.length > 0 ? (
            <ListGroup>
              {drafts.map((session) => (
                <UpcomingRow key={session.id} session={session} t={t} locale={locale} />
              ))}
            </ListGroup>
          ) : (
            <EmptyState>{t.home.noUpcoming}</EmptyState>
          )}
        </Section>

        <HomePast past={ended.map((session) => toPastRow(session, endedStats.get(session.id), t, locale))} />
      </div>
    </PageShell>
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
      className="block rounded-[22px] border border-hero bg-hero p-[18px] text-on-hero focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
  return (
    <li>
      <Link
        href={`/s/${session.id}`}
        className="flex min-h-14 items-center gap-3.5 px-4 py-3 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
      >
        <span aria-hidden="true" className="flex w-11 shrink-0 flex-col items-center leading-tight">
          <span className="text-footnote font-semibold text-muted">{badge.month}</span>
          <span className="text-title3 font-semibold">{badge.day}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium [overflow-wrap:anywhere]">{session.name}</span>
          <span className="text-footnote text-muted">
            <span className="sr-only">{formatShortDate(startsAt, locale)}, </span>
            {formatTimeRange(startsAt, new Date(session.ends_at), locale)} · {t.common.courts(session.courts_count)}
          </span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
      </Link>
    </li>
  );
}
