"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { EventIcon } from "@/components/nav/EventIcon";
import { BrandMark } from "@/components/brand/BrandMark";
import { AddPlayersSheet } from "@/components/session/AddPlayersSheet";
import { BackLink, Button, SkeletonLine, StatusChip } from "@/components/ui";
import { GearIcon, GridIcon, HomeIcon, ListIcon, MoreIcon, PlusIcon, UsersIcon, WalletIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { useSidebarEventValue, useSidebarSessionValue } from "./SidebarContext";
import { signOutAction } from "@/app/(organizer)/settings/actions";
import { initialOf, type ShellData, type SidebarEventInfo, type SidebarSessionInfo } from "./types";

const DESKTOP = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void): () => void {
  const media = window.matchMedia?.(DESKTOP);
  media?.addEventListener?.("change", onChange);
  return () => media?.removeEventListener?.("change", onChange);
}

/** True from 1024 px (false on the server and on phones/tablets). */
function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia?.(DESKTOP).matches ?? false, () => false);
}

const itemClass = (active: boolean) =>
  cn(
    "flex min-h-11 w-full items-center gap-3 rounded-full px-3 text-left text-body font-medium",
    "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    active ? "bg-primary text-on-primary" : "text-secondary hover:bg-subtle hover:text-ink",
  );

/** Which club item the path belongs to. */
export function mainItemFor(pathname: string): "home" | "members" | "settings" | "admin" | null {
  if (pathname === "/") return "home";
  if (pathname === "/members" || pathname.startsWith("/members/")) return "members";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  return null;
}

/** Which session item the path belongs to (Courts is the session's main page; ended: the summary). */
export function sessionItemFor(pathname: string, sessionId: string): "courts" | "queue" | "payments" | "games" | null {
  const base = `/s/${sessionId}`;
  if (pathname === base) return "courts";
  if (pathname === `${base}/queue`) return "queue";
  if (pathname === `${base}/payments`) return "payments";
  if (pathname === `${base}/games`) return "games";
  return null;
}

/** True for a key press that should open Add players: "N", not while typing, no modifiers, no dialog open. */
export function isAddPlayersShortcut(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "repeat" | "target">): boolean {
  if (event.key !== "n" && event.key !== "N") return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return false;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return false;
  return true;
}

/**
 * D39: the desktop sidebar (>= 1024 px), replacing the bottom tab bars. The
 * club (Home, Members, Settings, Admin for admins), the open session (live:
 * Add players, Courts, Queue, Payments, Games & standings, Session settings;
 * ended: the summary), and the signed-in organizer. `shell` is null while it
 * loads; an account without a club gets role "account", never null.
 */
export function DesktopSidebar({ shell }: { shell: ShellData | null }) {
  const t = useT();
  const pathname = usePathname() ?? "/";
  const session = useSidebarSessionValue();
  const registeredEvent = useSidebarEventValue();
  const event = registeredEvent && (pathname === `/admin/tournaments/${registeredEvent.id}` || pathname.startsWith(`/admin/tournaments/${registeredEvent.id}/`)) ? registeredEvent : null;
  const main = mainItemFor(pathname);
  // The session block (and its Add players dialog) only exists on desktop: the tab bar covers smaller screens.
  const desktop = useIsDesktop();

  return (
    <aside
      data-desktop-sidebar=""
      className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto border-r border-hairline bg-surface lg:flex print:hidden"
    >
      {event ? <EventBlock event={event} pathname={pathname} /> : <>
      <div className="flex items-center gap-3 px-5 pt-6 pb-5">
        <BrandMark size={32} />
        {shell ? (
          <span className="min-w-0 truncate text-headline font-semibold" data-sidebar-club="">
            {shell.clubName}
          </span>
        ) : (
          <SkeletonLine width={120} />
        )}
      </div>

      <nav aria-label={t.nav.mainMenu} className="px-3">
        <p className="section-label mb-1 px-3">{shell?.role === "admin" ? t.admin.title : shell?.role === "scorer" || shell?.role === "account" ? t.tournament.title : t.settings.club}</p>
        <ul className="flex flex-col gap-0.5">
          {/* An account without a club: Home only redirects to Create a club, so Tournaments comes first. */}
          {shell?.role !== "account" && <Item href="/" icon={<HomeIcon />} label={t.nav.home} active={main === "home"} />}
          {(!shell || shell.role === "owner" || shell.role === "organizer") && (
            <Item href="/members" icon={<UsersIcon />} label={t.nav.members} active={main === "members"} />
          )}
          {shell?.role !== "account" && (
            <Item href="/settings" icon={<GearIcon />} label={t.nav.settings} active={main === "settings"} />
          )}
          {(shell?.isScorer || shell?.role === "account") && !shell.isAdmin && (
            <Item href="/tournaments" icon={null} label={t.tournament.title} active={pathname.startsWith("/tournaments")} indent />
          )}
          {shell?.isAdmin && <>
            <Item href="/admin" icon={null} label={t.admin.settingsLink} active={pathname === "/admin"} indent />
            <Item href="/admin/tournaments" icon={null} label={t.tournament.title} active={pathname.startsWith("/admin/tournaments")} indent />
          </>}
        </ul>
      </nav>

      {session && desktop && <SessionBlock session={session} pathname={pathname} />}
      </>}

      <div className="mt-auto flex items-center gap-3 border-t border-hairline px-5 py-4" data-sidebar-user="">
        {shell ? (
          <>
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle font-semibold text-ink">
              {initialOf(shell.userLabel)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-footnote font-medium">{shell.userLabel}</span>
              {shell.role === "account" ? (
                shell.email && shell.email !== shell.userLabel && <span className="truncate text-footnote text-muted">{shell.email}</span>
              ) : (
                <span className="text-footnote text-muted">{shell.role === "admin" ? t.admin.title : shell.role === "owner" ? t.settings.owner : shell.role === "scorer" ? t.tournamentDesk.scorer : t.settings.organizer}</span>
              )}
            </span>
            {shell.role === "account" && (
              // No club, so Settings (and its Sign out) isn't reachable: Sign out lives here.
              <form action={signOutAction} className="shrink-0">
                <Button type="submit" variant="danger" size="sm">
                  {t.settings.signOut}
                </Button>
              </form>
            )}
          </>
        ) : (
          <SkeletonLine width={140} />
        )}
      </div>
    </aside>
  );
}

/** The active event section, including nested desk routes. */
export function eventItemFor(pathname: string, eventId: string): "overview" | "courts" | "arrivals" | "standings" | "setup" | "board" | "teams" | "draw" | "details" | null {
  const base = `/admin/tournaments/${eventId}`;
  if (pathname === base) return "overview";
  if (pathname === `${base}/desk` || pathname.startsWith(`${base}/matches/`)) return "courts";
  if (pathname === `${base}/desk/arrivals`) return "arrivals";
  if (pathname === `${base}/standings` || pathname.startsWith(`${base}/standings/`)) return "standings";
  if (pathname === `${base}/setup` || pathname.startsWith(`${base}/setup/`)) return "setup";
  if (pathname === `${base}/board`) return "board";
  if (pathname === `${base}/teams`) return "teams";
  if (pathname === `${base}/draw`) return "draw";
  if (pathname === `${base}/details`) return "details";
  return null;
}

/** D48, UD-13: desktop navigation stays within the event until Back to Tournaments. */
function EventBlock({ event, pathname }: { event: SidebarEventInfo; pathname: string }) {
  const t = useT();
  const f = t.tournamentFlow;
  const base = `/admin/tournaments/${event.id}`;
  const current = eventItemFor(pathname, event.id);
  return (
    <nav aria-label={f.deskMenu} className="px-3 pt-4 [&_a[aria-current=page]]:bg-selected [&_a[aria-current=page]]:text-ink" data-sidebar-event="">
      <BackLink href="/admin/tournaments" label={t.tournament.title} />
      <div className="mt-4 mb-3 flex flex-col items-start gap-1.5 px-3">
        <span className="inline-flex items-center rounded-full bg-chip px-2.5 py-[3px] text-footnote font-medium text-secondary">{event.stageLabel}</span>
        <Link href={base} className="line-clamp-2 rounded-control text-headline leading-tight font-semibold [overflow-wrap:anywhere] hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
          {event.name}
        </Link>
      </div>
      <ul className="flex flex-col gap-0.5">
        <Item href={base} icon={<EventIcon destination="overview" />} label={f.tabs.overview} active={current === "overview"} />
        {event.drawn && <>
        <Item href={`${base}/desk`} icon={<EventIcon destination="courts" />} label={f.tabs.courts} active={current === "courts"} />
        <Item href={`${base}/desk/arrivals`} icon={<EventIcon destination="arrivals" />} label={f.tabs.arrivals} active={current === "arrivals"} />
        <Item href={`${base}/standings`} icon={<EventIcon destination="standings" />} label={f.tabs.standings} active={current === "standings"} />
        <Item href={`${base}/setup`} icon={<EventIcon destination="setup" />} label={f.tabs.setup} active={current === "setup"} />
        </>}
      </ul>
      <p className="section-label mt-5 mb-1 px-3">{f.overview.event}</p>
      <ul className="flex flex-col gap-0.5">
        <Item href={`${base}/teams`} icon={<EventIcon destination="teams" />} label={f.rows.teams} active={current === "teams"} />
        <Item href={`${base}/draw`} icon={<EventIcon destination="draw" />} label={f.rows.draw} active={current === "draw"} />
        {event.drawn && <Item href={`${base}/board`} icon={<EventIcon destination="board" />} label={f.rows.board} active={current === "board"} />}
        <Item href={`${base}/details`} icon={<EventIcon destination="details" />} label={f.rows.details} active={current === "details"} />
      </ul>
    </nav>
  );
}

function SessionBlock({ session, pathname }: { session: SidebarSessionInfo; pathname: string }) {
  const t = useT();
  const [addOpen, setAddOpen] = useState(false);
  const current = sessionItemFor(pathname, session.id);
  const live = session.status === "live";

  // "N" opens Add players inside a live session, on desktop only.
  useEffect(() => {
    if (!live) return;
    function onKey(event: KeyboardEvent) {
      if (!isAddPlayersShortcut(event)) return;
      if (!window.matchMedia?.(DESKTOP).matches) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setAddOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live]);

  const base = `/s/${session.id}`;
  return (
    <nav aria-label={t.nav.session} className="mt-5 border-t border-hairline px-3 pt-5" data-sidebar-session={session.status}>
      <div className="mb-3 flex flex-col items-start gap-1.5 px-3">
        {live ? (
          // The same LIVE chip as Home's live card.
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-footnote font-semibold text-on-accent">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {t.home.live}
          </span>
        ) : (
          <StatusChip kind="ended" />
        )}
        <span className="text-headline leading-tight font-semibold [overflow-wrap:anywhere]">{session.name}</span>
      </div>
      {live ? (
        <>
          <Button variant="primary" size="md" fullWidth className="mb-2" aria-haspopup="dialog" aria-expanded={addOpen} onClick={() => setAddOpen(true)}>
            <PlusIcon className="size-4" />
            {t.live.addPlayers}
          </Button>
          <ul className="flex flex-col gap-0.5">
            <Item href={base} icon={<GridIcon />} label={t.nav.courts} active={current === "courts"} />
            <Item
              href={`${base}/queue`}
              icon={<ListIcon />}
              label={session.queueCount === null ? t.nav.queue : t.nav.queueCount(session.queueCount)}
              active={current === "queue"}
            />
            {session.showPayments && (
              <Item
                href={`${base}/payments`}
                icon={<WalletIcon />}
                label={t.nav.payments}
                active={current === "payments"}
                badge={session.paymentsBadge}
                badgeLabel={t.nav.needsAction(session.paymentsBadge)}
              />
            )}
            <Item href={`${base}/games`} icon={<ListIcon />} label={t.games.link} active={current === "games"} />
            {session.openSettings ? (
              <li>
                <button type="button" aria-haspopup="dialog" onClick={session.openSettings} className={itemClass(false)}>
                  <MoreIcon className="size-5 shrink-0" />
                  {t.live.sessionSettings}
                </button>
              </li>
            ) : (
              // Pages without the More contents (Games, Walk-in, QR): Courts opens them.
              <Item href={`${base}?settings=1`} icon={<MoreIcon />} label={t.live.sessionSettings} active={false} />
            )}
          </ul>
          <AddPlayersSheet open={addOpen} onClose={() => setAddOpen(false)} sessionId={session.id} />
        </>
      ) : (
        <ul className="flex flex-col gap-0.5">
          <Item href={base} icon={<GridIcon />} label={t.session.summaryTitle} active={current === "courts"} />
          <Item href={`${base}/games`} icon={<ListIcon />} label={t.games.link} active={current === "games"} />
        </ul>
      )}
    </nav>
  );
}

function Item({
  href,
  icon,
  label,
  active,
  indent = false,
  badge,
  badgeLabel,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  indent?: boolean;
  badge?: number;
  badgeLabel?: string;
}) {
  const named = badge && badgeLabel ? `${label}, ${badgeLabel}` : undefined;
  return (
    <li>
      <Link href={href} aria-current={active ? "page" : undefined} aria-label={named} data-nav-label={label} className={cn(itemClass(active), indent && "pl-11")}>
        {icon && <span className="flex size-5 shrink-0 items-center justify-center [&>svg]:size-5">{icon}</span>}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
        {badge ? (
          <span aria-hidden="true" className="flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-footnote font-semibold text-on-badge">
            {badge}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
