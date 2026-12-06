"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { SessionTabBar, type SessionTab } from "@/components/nav/SessionTabBar";
import {
  BackLink,
  IconLink,
  ListGroup,
  PageShell,
  Section,
  Skeleton,
  SkeletonCard,
  SkeletonCircle,
  SkeletonCourt,
  SkeletonField,
  SkeletonLine,
  SkeletonRegion,
} from "@/components/ui";
import { DownloadIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { GamesStandingsLink } from "./LiveHeader";

/*
 * First-load skeletons for a live session's screens (D19). The page shell is
 * real: "‹ Home", the QR and "+ Walk-in" buttons and the tab bar links work
 * (the session id comes from the URL). Only data becomes skeleton blocks; the
 * queue count shows once loaded and More waits for the session.
 */

function useSessionId(): string {
  return String(useParams<{ id: string }>().id ?? "");
}

function SessionTabSkeleton({
  tab,
  title,
  titleSkeleton,
  subtitle,
  actions,
  children,
}: {
  tab: SessionTab;
  /** A static title ("Queue"), or the session's name when it is already known. */
  title?: string;
  titleSkeleton?: number | string;
  subtitle?: ReactNode;
  /** Courts: Games & standings; Queue: nothing; Payments: Download. */
  actions: "courts" | "queue" | "payments";
  children: ReactNode;
}) {
  const t = useT();
  const id = useSessionId();
  return (
    <PageShell
      top={
        <>
          <BackLink href="/" label={t.live.homeLink} />
          <div className="flex items-center gap-2">
            {actions === "courts" ? (
              <GamesStandingsLink sessionId={id} t={t} />
            ) : actions === "payments" ? (
              <IconLink href={`/s/${id}/export`} label={t.payments.downloadList} prefetch={false}>
                <DownloadIcon className="size-[18px]" />
              </IconLink>
            ) : null}
          </div>
        </>
      }
      title={title}
      titleSkeleton={title ? undefined : titleSkeleton}
      subtitle={subtitle}
      width="wide"
      tabBar={<SessionTabBar sessionId={id} current={tab} queueCount={null} paymentsBadge={0} showPayments />}
    >
      <SkeletonRegion className="flex flex-col gap-4">{children}</SkeletonRegion>
    </PageShell>
  );
}

/** Courts: three court cards (title, court, the "Done" pill), then "Up next". */
export function CourtsSkeleton({ sessionName }: { sessionName?: string }) {
  const t = useT();
  return (
    <SessionTabSkeleton
      tab="courts"
      title={sessionName}
      titleSkeleton="72%"
      subtitle={<SkeletonLine size="inherit" width={190} />}
      actions="courts"
    >
      <div className="flex flex-col gap-2.5">
        {[0, 1, 2].map((i) => (
          <SkeletonCard key={i} padding="p-3.5" className="flex flex-col gap-2.5">
            {/* Centred, not baseline: two placeholder lines would add ~2px to the row. */}
            <div className="flex items-center justify-between gap-3">
              <SkeletonLine size="headline" width={68} />
              <SkeletonLine size="footnote" width={96} />
            </div>
            <SkeletonCourt />
            <div className="flex justify-end">
              <Skeleton width={86} height={40} rounded="full" />
            </div>
          </SkeletonCard>
        ))}
        <p className="flex items-baseline gap-x-2.5 px-1.5 pt-1 text-footnote">
          <span className="text-muted">{t.live.upNext}</span>
          <SkeletonLine size="inherit" width={170} />
        </p>
      </div>
    </SessionTabSkeleton>
  );
}

/**
 * A neutral list: a label-sized line, then rows of a name and a short line.
 * Queue and Payments sections ("Up next", "On hold", "To check", "Unpaid") only
 * show when they have rows, so the skeleton doesn't name them (D40 (a)).
 */
function NeutralRows({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-2">
      <SkeletonLine size="footnote" width={90} className="mx-1" />
      <ListGroup className="skeleton-card">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="flex min-h-13 items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <SkeletonLine width={`${[62, 48, 70, 55, 66, 50][i % 6]}%`} />
            </span>
            <SkeletonLine size="footnote" width={64} />
          </li>
        ))}
      </ListGroup>
    </div>
  );
}

/** Queue: one neutral list (the real sections depend on who is waiting). */
export function QueueSkeleton() {
  const t = useT();
  return (
    <SessionTabSkeleton tab="queue" title={t.live.queueTitle} subtitle={<SkeletonLine size="inherit" width={210} />} actions="queue">
      <NeutralRows count={6} />
    </SessionTabSkeleton>
  );
}

/** Payments: the summary card, a neutral list, then the Paid row (always there). */
export function PaymentsSkeleton() {
  const t = useT();
  return (
    <SessionTabSkeleton tab="payments" title={t.payments.title} actions="payments">
      <div className="flex flex-col gap-5">
        <SkeletonCard>
          <div className="flex items-baseline gap-1.5">
            <SkeletonLine size="title1" width={140} />
            <SkeletonLine size="footnote" width={70} />
          </div>
          <Skeleton height={6} rounded="full" className="mt-3 w-full" />
          <SkeletonLine size="footnote" width="78%" className="mt-2.5" />
        </SkeletonCard>
        <NeutralRows count={4} />
        <div className="skeleton-card flex min-h-13 items-center justify-between rounded-group bg-surface px-4 py-3.5">
          <span className="font-medium">{t.payments.paid}</span>
          <SkeletonLine size="footnote" width={28} />
        </div>
      </div>
    </SessionTabSkeleton>
  );
}

/** Walk-in: the form's two cards and its main button. */
export function WalkInSkeleton() {
  const t = useT();
  const id = useSessionId();
  return (
    <PageShell top={<BackLink href={`/s/${id}/queue`} label={t.nav.queue} />} title={t.live.walkInTitle} subtitle={t.live.walkInSubtitle}>
      <SkeletonRegion className="flex flex-col gap-3">
        <SkeletonCard className="flex flex-col gap-4">
          <SkeletonField labelWidth={100} />
          <SkeletonField labelWidth={48} />
          <div className="flex flex-col gap-1.5">
            <SkeletonLine size="footnote" width={40} />
            <div className="flex flex-wrap gap-1.5">
              {[78, 104, 88, 80].map((w) => (
                <Skeleton key={w} width={w} height={34} rounded="full" />
              ))}
            </div>
          </div>
        </SkeletonCard>
        <SkeletonCard className="flex flex-col gap-3">
          <SkeletonLine size="footnote" width={110} />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 py-2">
              <SkeletonCircle size={20} />
              <SkeletonLine width={`${[40, 30, 36][i]}%`} />
            </div>
          ))}
        </SkeletonCard>
        <Skeleton height={52} rounded="button" className="mt-2 w-full" />
      </SkeletonRegion>
    </PageShell>
  );
}

/** Session QR: the QR card, the steps and the link box; share buttons at the bottom. */
export function SessionQrSkeleton() {
  const t = useT();
  const id = useSessionId();
  return (
    <PageShell
      top={<BackLink href={`/s/${id}`} label={t.nav.courts} />}
      titleSkeleton="64%"
      subtitle={t.live.scanToJoin}
      footer={
        <div className="flex flex-col gap-2">
          <Skeleton height={52} rounded="button" className="w-full" />
          <Skeleton height={44} rounded="button" className="w-full" />
        </div>
      }
    >
      <SkeletonRegion className="flex flex-col gap-4">
        <SkeletonCard padding="p-5" className="flex flex-col items-center gap-3">
          <Skeleton rounded="control" className="aspect-square w-full max-w-64" />
          <div className="flex flex-col items-center">
            <SkeletonLine size="footnote" width={64} />
            <SkeletonLine size="large-title" width={150} />
          </div>
        </SkeletonCard>
        <div className="flex flex-col gap-1 px-1">
          {[70, 55, 85].map((w) => (
            <SkeletonLine key={w} size="footnote" width={`${w}%`} />
          ))}
        </div>
        <SkeletonCard rounded="group" padding="px-4 py-3">
          <SkeletonLine size="footnote" width={60} />
          <SkeletonLine width="80%" />
        </SkeletonCard>
      </SkeletonRegion>
    </PageShell>
  );
}

/** Games & standings (D27): the match log rows and the standings table. */
export function GamesSkeleton() {
  const t = useT();
  const id = useSessionId();
  return (
    <PageShell top={<BackLink href={`/s/${id}`} label={t.nav.courts} />} title={t.games.pageTitle}>
      <SkeletonRegion className="flex flex-col gap-5">
        <Section id="match-log-loading" label={t.games.logTitle}>
          <ListGroup className="skeleton-card">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <SkeletonLine size="footnote" width="55%" />
                  <SkeletonLine width="80%" />
                  <SkeletonLine size="footnote" width="40%" />
                </span>
                <Skeleton width={76} height={36} rounded="full" />
              </li>
            ))}
          </ListGroup>
        </Section>
        <Section id="standings-loading" label={t.games.standingsTitle}>
          <SkeletonLine size="footnote" width="85%" className="mx-1 mb-2" />
          <ListGroup className="skeleton-card">
            {[60, 48, 66, 52].map((w) => (
              <li key={w} className="flex items-center gap-3 px-4 py-3">
                <SkeletonLine width={16} />
                <SkeletonLine width={`${w}%`} />
              </li>
            ))}
          </ListGroup>
        </Section>
      </SkeletonRegion>
    </PageShell>
  );
}
