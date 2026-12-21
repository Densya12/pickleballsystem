"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { EventIcon } from "@/components/nav/EventIcon";
import { BrandMark } from "@/components/brand/BrandMark";
import { AddPlayersSheet } from "@/components/session/AddPlayersSheet";
import { BackLink, Button, SkeletonLine, StatusChip } from "@/components/ui";
import { ArrowRightIcon, GearIcon, GridIcon, HomeIcon, ListIcon, MoreIcon, PlusIcon, SidebarIcon, UserPlusIcon, UsersIcon, WalletIcon } from "@/components/ui/icons";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { useSidebarEventValue, useSidebarSessionValue } from "./SidebarContext";
import { signOutAction } from "@/app/(organizer)/settings/actions";
import { DESKTOP, useIsDesktop } from "./useIsDesktop";
import { isSidebarCollapsed, isSidebarShortcut, setSidebarCollapsed } from "./sidebar-state";
import { useSidebarCollapsed } from "./useSidebarCollapsed";
import { initialOf, type ShellData, type SidebarEventInfo, type SidebarSessionInfo } from "./types";

const itemClass = (active: boolean) =>
  cn(
    "flex min-h-11 w-full items-center gap-3 rounded-full px-3 text-left text-body font-medium",
    "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    // Section G, collapsed: a 44 px round icon button in the middle of the rail.
    "sidebar-collapsed:relative sidebar-collapsed:mx-auto sidebar-collapsed:size-11 sidebar-collapsed:min-h-0 sidebar-collapsed:justify-center sidebar-collapsed:gap-0 sidebar-collapsed:px-0",
    active ? "bg-primary text-on-primary" : "text-secondary hover:bg-subtle hover:text-ink",
  );

/** A group's heading; on the rail a short line takes its place (the words stay for screen readers). */
function GroupLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <>
    <p className={cn("section-label mb-1 px-3 sidebar-collapsed:sr-only", className)}>{children}</p>
    <span aria-hidden="true" className="mx-auto mb-2 hidden h-px w-8 bg-separator sidebar-collapsed:block" />
  </>;
}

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
 * D39: the desktop sidebar (>= 1024 px), replacing the bottom tab bars. Section G (Kenji, Dec 21):
 * the brand, groups "Club" (Home, Members, Settings) and "Platform admin" (Admin, Tournaments ·
 * Beta), the open session (live: Add players, Courts, Queue, Payments, Games & standings, Session
 * settings; ended: the summary) or event, and the signed-in organizer. It collapses to a 76 px icon
 * rail (toggle at the top, or Cmd/Ctrl+\\): icons only, each with a tooltip on hover and focus and its
 * full name for screen readers. `shell` is null while it loads; an account without a club gets
 * role "account", never null.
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
  const collapsed = useSidebarCollapsed();
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const admin = !!shell?.isAdmin;
  const tournaments = !!shell && (shell.canUseTournaments ?? shell.isAdmin);
  const role = shell && (shell.role === "admin" ? t.admin.title : shell.role === "owner" ? t.settings.owner : shell.role === "scorer" ? t.tournamentDesk.scorer : t.settings.organizer);
  const firstGroup = !shell || shell.role === "owner" || shell.role === "organizer" ? t.nav.club
    : shell.role === "scorer" || shell.role === "account" ? t.tournament.title : null;

  // Cmd/Ctrl+\ collapses or expands the sidebar (desktop only, never while typing).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!isSidebarShortcut(e) || !window.matchMedia?.(DESKTOP).matches) return;
      e.preventDefault();
      setSidebarCollapsed(!isSidebarCollapsed());
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // On the rail, an item's label shows beside it on hover and on keyboard focus. It is fixed (not
  // clipped by the rail's scrolling) and aria-hidden: the item's own name already says it.
  function showTip(target: EventTarget | null, rail: HTMLElement) {
    const item = collapsed ? (target as Element | null)?.closest?.<HTMLElement>("[data-tip]") : null;
    if (!item) return setTip(null);
    const box = item.getBoundingClientRect();
    setTip({ label: item.dataset.tip ?? "", top: box.top + box.height / 2, left: rail.getBoundingClientRect().right + 8 });
  }

  return (
    <aside
      id="desktop-sidebar"
      data-desktop-sidebar=""
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-x-hidden overflow-y-auto border-r border-hairline bg-surface lg:flex print:hidden",
        "transition-[width] duration-200 motion-reduce:transition-none sidebar-collapsed:w-19",
      )}
      onMouseOver={(e) => showTip(e.target, e.currentTarget)}
      onMouseLeave={() => setTip(null)}
      onFocus={(e) => showTip(e.target, e.currentTarget)}
      onBlur={() => setTip(null)}
      onKeyDown={(e) => { if (e.key === "Escape") setTip(null); }}
      onScroll={() => setTip(null)}
    >
      <div className="flex items-center gap-3 px-4 pt-5 pb-4 sidebar-collapsed:flex-col sidebar-collapsed:px-0" data-sidebar-top="">
        <BrandMark size={32} />
        <span className="flex min-w-0 flex-1 flex-col sidebar-collapsed:hidden">
          <span className="text-headline font-semibold">{APP_NAME}</span>
          {!shell ? <SkeletonLine size="footnote" width={110} />
            : shell.role !== "account" && (
              <span className="truncate text-footnote text-secondary" data-sidebar-club="">{shell.clubName}</span>
            )}
        </span>
        <button
          type="button"
          aria-controls="desktop-sidebar"
          aria-expanded={!collapsed}
          aria-label={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
          data-tip={collapsed ? t.nav.expandSidebar : undefined}
          data-sidebar-toggle=""
          onClick={() => { setTip(null); setSidebarCollapsed(!collapsed); }}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle hover:text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <SidebarIcon className="size-5" />
        </button>
      </div>

      {event ? <EventBlock event={event} pathname={pathname} /> : <>
      <nav aria-label={t.nav.mainMenu} className="px-3 sidebar-collapsed:px-0">
        {firstGroup ? <GroupLabel>{firstGroup}</GroupLabel> : null}
        <ul className="flex flex-col gap-0.5">
          {/* An account without a club: Home only redirects to Create a club, so Tournaments comes first. */}
          {shell?.role !== "account" && <Item href="/" icon={<HomeIcon />} label={t.nav.home} active={main === "home"} />}
          {(!shell || shell.role === "owner" || shell.role === "organizer") && (
            <Item href="/members" icon={<UsersIcon />} label={t.nav.members} active={main === "members"} />
          )}
          {shell?.role !== "account" && (
            <Item href="/settings" icon={<GearIcon />} label={t.nav.settings} active={main === "settings"} />
          )}
          {(shell?.isScorer || shell?.role === "account") && !tournaments && (
            <Item href="/tournaments" icon={<GridIcon />} label={t.tournament.title} active={pathname.startsWith("/tournaments")} />
          )}
        </ul>
        {(admin || tournaments) && <>
          <GroupLabel className="mt-5">{t.nav.platformAdmin}</GroupLabel>
          <ul className="flex flex-col gap-0.5">
            {admin && <Item href="/admin" icon={<UserPlusIcon />} label={t.admin.settingsLink} active={pathname === "/admin"} />}
            {tournaments && <Item href="/admin/tournaments" icon={<GridIcon />} label={t.tournament.title}
              active={pathname.startsWith("/admin/tournaments")} tag={t.nav.beta} />}
          </ul>
        </>}
      </nav>

      {session && desktop && <SessionBlock session={session} pathname={pathname} />}
      </>}

      <div className="mt-auto flex items-center gap-3 border-t border-hairline px-5 py-4 sidebar-collapsed:flex-col sidebar-collapsed:px-0" data-sidebar-user="">
        {shell ? (
          <>
            <span aria-hidden="true" data-tip={`${shell.userLabel}${role && shell.role !== "account" ? ` · ${role}` : ""}`}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle font-semibold text-ink">
              {initialOf(shell.userLabel)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col sidebar-collapsed:sr-only">
              <span className="truncate text-footnote font-medium">{shell.userLabel}</span>
              {shell.role === "account" ? (
                shell.email && shell.email !== shell.userLabel && <span className="truncate text-footnote text-muted">{shell.email}</span>
              ) : (
                <span className="text-footnote text-muted">
                  <span>{role}</span>
                  {admin && shell.role !== "admin" && <span> · {t.nav.platformAdmin}</span>}
                </span>
              )}
            </span>
            {shell.role === "account" && (
              // No club, so Settings (and its Sign out) isn't reachable: Sign out lives here.
              <form action={signOutAction} className="shrink-0">
                <Button type="submit" variant="danger" size="sm" data-tip={t.settings.signOut} className="sidebar-collapsed:mx-auto sidebar-collapsed:flex sidebar-collapsed:size-11 sidebar-collapsed:px-0">
                  <ArrowRightIcon className="hidden size-5 shrink-0 sidebar-collapsed:block" />
                  <span className="sidebar-collapsed:sr-only">{t.settings.signOut}</span>
                </Button>
              </form>
            )}
          </>
        ) : (
          <SkeletonLine width={140} />
        )}
      </div>
      {tip && collapsed && (
        <span aria-hidden="true" data-sidebar-tip="" style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 rounded-control bg-hero px-2.5 py-1.5 text-footnote font-semibold whitespace-nowrap text-on-hero shadow-float">
          {tip.label}
        </span>
      )}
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
    <nav aria-label={f.deskMenu} className="px-3 [&_a[aria-current=page]]:bg-selected [&_a[aria-current=page]]:text-ink sidebar-collapsed:px-0" data-sidebar-event="">
      {/* On the rail Back is a round chevron; its name stays "Tournaments". */}
      <BackLink href="/admin/tournaments" label={t.tournament.title} data-tip={`‹ ${t.tournament.title}`}
        className="sidebar-collapsed:mx-auto sidebar-collapsed:flex sidebar-collapsed:size-11 sidebar-collapsed:justify-center sidebar-collapsed:px-0 sidebar-collapsed:[&>span]:sr-only" />
      <div className="mt-4 mb-3 flex flex-col items-start gap-1.5 px-3 sidebar-collapsed:hidden">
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
      <GroupLabel className="mt-5">{f.overview.event}</GroupLabel>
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
    <nav aria-label={t.nav.session} className="mt-5 border-t border-hairline px-3 pt-5 sidebar-collapsed:px-0" data-sidebar-session={session.status}>
      <div className="mb-3 flex flex-col items-start gap-1.5 px-3 sidebar-collapsed:sr-only">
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
          {/* On the rail the same button is a round + (its name stays "Add players"). */}
          <Button variant="primary" size="md" fullWidth data-tip={t.live.addPlayers} aria-haspopup="dialog" aria-expanded={addOpen} onClick={() => setAddOpen(true)}
            className="mb-2 sidebar-collapsed:mx-auto sidebar-collapsed:flex sidebar-collapsed:size-11 sidebar-collapsed:min-h-0 sidebar-collapsed:px-0">
            <PlusIcon className="size-4 shrink-0 sidebar-collapsed:size-5" />
            <span className="sidebar-collapsed:sr-only">{t.live.addPlayers}</span>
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
                <button type="button" aria-haspopup="dialog" onClick={session.openSettings} className={itemClass(false)} data-tip={t.live.sessionSettings}>
                  <MoreIcon className="size-5 shrink-0" />
                  <span className="sidebar-collapsed:sr-only">{t.live.sessionSettings}</span>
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
  badge,
  badgeLabel,
  tag,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  badge?: number;
  badgeLabel?: string;
  /** A small lime word after the label, e.g. "Beta": its description, so the name stays the label. */
  tag?: string;
}) {
  const named = badge && badgeLabel ? `${label}, ${badgeLabel}` : undefined;
  const tagId = useId();
  return (
    <li>
      <Link href={href} aria-current={active ? "page" : undefined} aria-label={named} aria-describedby={tag ? tagId : undefined}
        data-nav-label={label} data-tip={tag ? `${label} · ${tag}` : label} className={itemClass(active)}>
        <span className="flex size-5 shrink-0 items-center justify-center [&>svg]:size-5">{icon}</span>
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere] sidebar-collapsed:sr-only">{label}</span>
        {tag && (
          <span id={tagId} aria-hidden="true" className="shrink-0 rounded-full bg-accent px-2 py-px text-footnote font-semibold text-on-accent sidebar-collapsed:hidden">
            {tag}
          </span>
        )}
        {badge ? (
          <span aria-hidden="true" className="flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-footnote font-semibold text-on-badge sidebar-collapsed:absolute sidebar-collapsed:-top-0.5 sidebar-collapsed:-right-0.5">
            {badge}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
