"use client";

import { Wordmark } from "@/components/brand/Wordmark";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { MainTabBar } from "@/components/nav/MainTabBar";
import {
  BackLink,
  Button,
  ListGroup,
  ListRow,
  PageShell,
  Section,
  Skeleton,
  SkeletonCard,
  SkeletonCircle,
  SkeletonField,
  SkeletonLine,
  SkeletonRegion,
} from "@/components/ui";
import { ChevronRightIcon, PlusIcon, RepeatIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";

/*
 * First-load skeletons for the organizer screens outside a session. The page
 * shell (titles that don't depend on data, back links, tab bars, links that go
 * somewhere fixed) is real; only data becomes skeleton blocks.
 */

/**
 * Home (D40 (a)): only what is always there: the title, New session and Repeat
 * last, and the Upcoming and Past groups as neutral rows. No dark live card: a
 * club without a live session would see a card appear and vanish.
 */
export function HomeSkeleton() {
  const t = useT();
  return (
    <PageShell
      top={<Wordmark className="text-title3" />}
      eyebrow={<SkeletonLine size="inherit" width={150} />}
      titleSkeleton="62%"
      width="wide"
      tabBar={<MainTabBar current="home" />}
    >
      <SkeletonRegion className="flex flex-col gap-6">
        {/* Phase R: the two buttons stack when both labels don't fit (e.g. Taglish at 320 px). */}
        <div className="flex flex-wrap gap-2.5">
          <Button href="/sessions/new" variant="secondary" size="md" className="min-w-fit flex-1">
            <PlusIcon className="size-4" />
            {t.home.newSession}
          </Button>
          <Button variant="secondary" size="md" className="min-w-fit flex-1" disabled>
            <RepeatIcon className="size-4" />
            {t.home.repeatLast}
          </Button>
        </div>

        {[
          { id: "upcoming-loading", label: t.home.upcoming, rows: 1 },
          { id: "past-loading", label: t.home.past, rows: 2 },
        ].map((group) => (
          <Section key={group.id} id={group.id} label={group.label}>
            <ListGroup className="skeleton-card">
              {Array.from({ length: group.rows }, (_, i) => (
                <li key={i} className="flex min-h-14 items-center gap-3 px-4 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <SkeletonLine width={`${[56, 58, 46][i]}%`} />
                    <SkeletonLine size="footnote" width="40%" />
                  </span>
                </li>
              ))}
            </ListGroup>
          </Section>
        ))}
      </SkeletonRegion>
    </PageShell>
  );
}

/** Members: search field and member rows. */
export function MembersSkeleton() {
  const t = useT();
  return (
    <PageShell
      title={t.members.title}
      top={
        <>
          <span />
          <Button href="/members/new" size="pill" className="h-10 px-4 font-medium" aria-label={t.members.addMember}>
            <PlusIcon className="size-4" />
            {t.members.add}
          </Button>
        </>
      }
      width="wide"
      tabBar={<MainTabBar current="members" />}
    >
      <SkeletonRegion className="flex flex-col gap-3">
        <SkeletonField labelWidth={52} />
        <ListGroup className="skeleton-card">
          {[60, 48, 66, 52, 58, 44].map((w, i) => (
            <li key={i} className="flex min-h-13 items-center gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <SkeletonLine width={`${w}%`} />
                <SkeletonLine size="footnote" width="44%" />
              </span>
              <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
            </li>
          ))}
        </ListGroup>
      </SkeletonRegion>
    </PageShell>
  );
}

/** Member (new or edit): name, level chips, dues, notes, Save. */
export function MemberFormSkeleton({ edit }: { edit: boolean }) {
  const t = useT();
  return (
    <PageShell top={<BackLink href="/members" label={t.members.title} />} title={edit ? t.members.editTitle : t.members.newTitle}>
      <SkeletonRegion className="flex flex-col gap-3">
        <SkeletonCard className="flex flex-col gap-4">
          <SkeletonField labelWidth={48} />
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={40} />
            <div className="flex flex-wrap gap-1.5">
              {[78, 104, 88, 80].map((w) => (
                <Skeleton key={w} width={w} height={34} rounded="full" />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={40} />
            <Skeleton height={42} className="w-full" />
          </div>
          <SkeletonField labelWidth={110} />
        </SkeletonCard>
        <Skeleton height={52} rounded="button" className="mt-2 w-full" />
      </SkeletonRegion>
    </PageShell>
  );
}

/** Settings: the rows are real links; only their values are loading. */
export function SettingsSkeleton() {
  const t = useT();
  const value = (width: number) => (
    <span className="max-w-[45%]">
      <SkeletonLine size="footnote" width={width} />
    </span>
  );
  return (
    <PageShell title={t.settings.title} tabBar={<MainTabBar current="settings" />}>
      <SkeletonRegion className="flex flex-col gap-6">
        <Section id="club-loading" label={t.settings.club}>
          <ListGroup className="skeleton-card">
            <ListRow href="/settings/club" trailing={value(110)}>
              {t.settings.clubDetails}
            </ListRow>
            <ListRow href="/settings/qr">{t.settings.clubQr}</ListRow>
            <ListRow href="/settings/organizers" trailing={value(14)}>
              {t.settings.coOrganizers}
            </ListRow>
            <ListRow href="/settings/archived">{t.archive.settingsRow}</ListRow>
          </ListGroup>
        </Section>
        <Section id="app-loading" label={t.settings.app}>
          <ListGroup className="skeleton-card">
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span>{t.settings.language}</span>
              <LanguageSwitch look="full" label={t.settings.language} />
            </li>
            <li className="flex flex-col gap-2.5 px-4 py-3">
              <span>{t.appearance.title}</span>
              <ThemeSwitch />
              <span className="text-footnote text-muted">{t.appearance.systemHint}</span>
            </li>
            <li className="flex min-h-[72px] items-center gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <SkeletonLine width="44%" />
                <SkeletonLine size="footnote" width="70%" />
              </span>
              <Skeleton width={50} height={30} rounded="full" />
            </li>
          </ListGroup>
        </Section>
        <ListGroup>
          <ListRow href="/guide">{t.settings.guide}</ListRow>
        </ListGroup>
      </SkeletonRegion>
    </PageShell>
  );
}

/** A Settings sub-page (club details, club QR, co-organizers): fields and Save. */
export function SettingsFormSkeleton({
  page,
  fields = 3,
}: {
  page: "clubDetails" | "clubQr" | "coOrganizers";
  fields?: number;
}) {
  const t = useT();
  return (
    <PageShell top={<BackLink href="/settings" label={t.settings.title} />} title={t.settings[page]}>
      <SkeletonRegion className="flex flex-col gap-3">
        <SkeletonCard className="flex flex-col gap-4">
          {Array.from({ length: fields }, (_, i) => (
            <SkeletonField key={i} labelWidth={[90, 120, 70][i % 3]} />
          ))}
        </SkeletonCard>
        <Skeleton height={52} rounded="button" className="mt-2 w-full" />
      </SkeletonRegion>
    </PageShell>
  );
}

/** New session: the form's three cards and its two buttons. */
export function NewSessionSkeleton() {
  const t = useT();
  const segmented = (key: string | number) => <Skeleton key={key} height={42} className="w-full" />;
  return (
    <PageShell top={<BackLink href="/" label={t.nav.home} />} title={t.session.newTitle}>
      <SkeletonRegion className="flex flex-col gap-3">
        <SkeletonCard className="flex flex-col gap-4">
          <SkeletonField labelWidth={100} />
          <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2">
            <SkeletonField labelWidth={44} />
            <SkeletonField labelWidth={40} />
          </div>
        </SkeletonCard>
        <SkeletonCard className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={50} />
            <div className="flex items-center justify-between">
              <SkeletonCircle size={44} />
              <SkeletonLine size="title3" width={90} />
              <SkeletonCircle size={44} />
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <SkeletonLine size="footnote" width={120} />
            {[0, 1].map((i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <SkeletonLine size="footnote" width={54} />
                {segmented(i)}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={64} />
            {segmented("points")}
          </div>
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={100} />
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center gap-3 py-2.5">
                <SkeletonCircle size={20} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <SkeletonLine width="36%" />
                  <SkeletonLine size="footnote" width="62%" />
                </span>
              </div>
            ))}
          </div>
        </SkeletonCard>
        <SkeletonCard className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="flex min-w-0 flex-1 flex-col">
              <SkeletonLine width="48%" />
              <SkeletonLine size="footnote" width="56%" />
            </span>
            <Skeleton width={50} height={30} rounded="full" />
          </div>
          <SkeletonField labelWidth={120} />
          <Skeleton height={76} className="w-full" />
        </SkeletonCard>
        <div className="mt-2 flex flex-col gap-1">
          <Skeleton height={52} rounded="button" className="w-full" />
          <Skeleton height={44} rounded="button" className="mx-auto w-1/3" />
        </div>
      </SkeletonRegion>
    </PageShell>
  );
}

/** Organizer guide: the section cards. */
export function GuideSkeleton() {
  const t = useT();
  return (
    <PageShell width="narrow" top={<BackLink href="/settings" label={t.settings.title} />} title={t.guide.title} subtitle={t.guide.subtitle}>
      <SkeletonRegion className="flex flex-col gap-5">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} className="flex flex-col gap-2">
            <SkeletonLine size="headline" width="46%" className="" />
            {[92, 80, 86].map((w) => (
              <SkeletonLine key={w} width={`${w}%`} />
            ))}
          </SkeletonCard>
        ))}
      </SkeletonRegion>
    </PageShell>
  );
}

/** Admin (D32): the new-link card, then the links and organizers lists. */
export function AdminSkeleton() {
  const t = useT();
  return (
    <PageShell top={<BackLink href="/settings" label={t.settings.title} />} title={t.admin.title}>
      <SkeletonRegion className="flex flex-col gap-6">
        <Section id="new-link-loading" label={t.admin.newLinkTitle}>
          <SkeletonCard className="flex flex-col gap-4">
            <SkeletonField labelWidth={40} />
            <Skeleton height={44} rounded="button" className="w-full" />
          </SkeletonCard>
        </Section>
        {[t.admin.linksTitle, t.admin.organizersTitle].map((label) => (
          <Section key={label} id={`${label}-loading`} label={label}>
            <ListGroup className="skeleton-card">
              {[62, 48, 56].map((w) => (
                <li key={w} className="flex flex-col gap-1.5 px-4 py-3">
                  <SkeletonLine width={`${w}%`} />
                  <SkeletonLine size="footnote" width="40%" />
                </li>
              ))}
            </ListGroup>
          </Section>
        ))}
      </SkeletonRegion>
    </PageShell>
  );
}

/** Settings › Archived sessions (D35): rows with a name, a date line and Restore. */
export function ArchivedSessionsSkeleton() {
  const t = useT();
  return (
    <PageShell top={<BackLink href="/settings" label={t.settings.title} />} title={t.archive.pageTitle}>
      <SkeletonRegion>
        <ListGroup className="skeleton-card">
          {[58, 46, 64].map((w) => (
            <li key={w} className="flex items-center gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <SkeletonLine width={`${w}%`} />
                <SkeletonLine size="footnote" width="70%" />
              </span>
              <Skeleton width={84} height={44} rounded="full" />
            </li>
          ))}
        </ListGroup>
      </SkeletonRegion>
    </PageShell>
  );
}
