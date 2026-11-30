import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, PageShell } from "@/components/ui";
import { ArchivedSessionsSkeleton } from "@/components/skeletons/OrganizerSkeletons";
import { requireClub } from "@/lib/auth/dal";
import { en } from "@/lib/i18n/dictionary";
import { getLocale, getT } from "@/lib/i18n/server";
import { getArchivedSessions } from "@/lib/session/data";
import { toPastRow } from "@/lib/session/past-row";
import { ArchivedList } from "./ArchivedList";

export const metadata: Metadata = {
  title: en.archive.pageTitle,
};

/**
 * Settings › Archived sessions (D35): newest archive first (the latest 50),
 * each opening its summary, with Restore. Any staff of the club (RLS and the
 * RPCs decide).
 */
export default function ArchivedSessionsPage() {
  return (
    <Suspense fallback={<ArchivedSessionsSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const [{ club }, t, locale] = await Promise.all([requireClub("/settings/archived"), getT(), getLocale()]);
  const { sessions, count, stats } = await getArchivedSessions(club.id);
  return (
    <PageShell top={<BackLink href="/settings" label={t.settings.title} />} title={t.archive.pageTitle} titleSize="xl">
      <ArchivedList rows={sessions.map((session) => toPastRow(session, stats.get(session.id), t, locale))} total={count} />
    </PageShell>
  );
}
