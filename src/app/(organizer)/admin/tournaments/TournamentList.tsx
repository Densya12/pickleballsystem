"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button, EmptyState, IconButton, ListGroup, SearchField, SegmentedTabs, StatusChip } from "@/components/ui";
import { CalendarIcon, MoreIcon } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { useLocale, useT } from "@/lib/i18n/client";
import { SwipeRow } from "./SwipeRow";
import { manageKind, TournamentActionMenu, TournamentActionSheet, type ManageEvent, type ManageKind } from "./TournamentActions";

export type TournamentListEvent = ManageEvent & {
  event_date: string | null;
  court_count: number | null;
  /** From admin_tournament_list (no new data): finished and all fixtures. */
  matches_done?: number | null;
  matches_total?: number | null;
};
const views = ["active", "drafts", "archived"] as const;
type View = typeof views[number];
type Phase = "draft" | "ready" | "live" | "finished";
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const categoryOf = (event: TournamentListEvent): View => event.archived_at ? "archived" : event.phase === "draft" ? "drafts" : "active";
const phaseOf = (event: TournamentListEvent): Phase =>
  event.phase === "draft" || event.phase === "live" || event.phase === "finished" ? event.phase : "ready";

/**
 * Section G: a row's one meta line, "<stage> · <done> of <total> matches · <teams> teams · <courts> courts",
 * with only the parts that exist (no matches before the draw, no courts when not set).
 */
export function tournamentMeta(event: TournamentListEvent, t: Dictionary): string {
  const phase = phaseOf(event);
  const total = event.matches_total ?? 0;
  return [
    t.tournament.management.stage[phase],
    phase !== "draft" && total > 0 ? t.home.matchProgress(event.matches_done ?? 0, total) : null,
    event.team_count > 0 ? t.tournament.count(event.team_count) : null,
    event.court_count ? t.tournamentFlow.courtsCount(event.court_count) : null,
  ].filter(Boolean).join(" · ");
}

/** Today in Manila as YYYY-MM-DD, to tell "Starts Jan 24" from a date already past. */
function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

export function TournamentList({ events }: { events: TournamentListEvent[] }) {
  const t = useT();
  const m = t.tournament.management;
  const f = t.tournamentFlow;
  const locale = useLocale();
  const [view, setView] = useState<View>("active");
  const [query, setQuery] = useState("");
  const [swipe, setSwipe] = useState<string | null>(null);
  const [menu, setMenu] = useState<TournamentListEvent | null>(null);
  const [action, setAction] = useState<{ event: TournamentListEvent; kind: ManageKind } | null>(null);
  const panelId = useId();
  const search = fold(query.trim());
  const found = events.filter((event) => fold(event.name).includes(search));
  const shown = found.filter((event) => categoryOf(event) === view);
  const counts = Object.fromEntries(views.map((v) => [v, found.filter((event) => categoryOf(event) === v).length])) as Record<View, number>;
  const today = manilaToday();
  const thisYear = today.slice(0, 4);
  const formatDate = (date: string) => new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    month: "short", day: "numeric", ...(date.slice(0, 4) === thisYear ? {} : { year: "numeric" }), timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  function select(event: TournamentListEvent, kind: ManageKind) {
    setSwipe(null);
    setAction({ event, kind });
  }

  function pill(event: TournamentListEvent): ReactNode {
    const phase = phaseOf(event);
    if (phase === "ready" && event.event_date && event.event_date >= today) {
      return <span data-status="starts" className="inline-flex shrink-0 items-center rounded-full bg-chip px-2.5 py-[3px] text-footnote font-medium text-secondary">
        {m.starts(formatDate(event.event_date))}
      </span>;
    }
    return <StatusChip kind={phase} className="max-w-full" />;
  }

  return <div className="flex flex-col gap-3">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="min-w-0 lg:flex-1">
        <SearchField label={m.search} value={query} onChange={(e) => { setQuery(e.target.value); setSwipe(null); }} autoComplete="off" />
      </div>
      <SegmentedTabs className="w-full @max-[19em]:flex-col @max-[19em]:rounded-group [&>button]:px-1 lg:w-auto lg:[&>button]:px-4" label={m.filter} value={view} panelId={panelId}
        options={views.map((value) => ({ value, label: m.tabs[value], count: counts[value] }))}
        onValueChange={(value) => { setView(value); setSwipe(null); }} />
    </div>
    <div role="tabpanel" aria-label={m.tabs[view]} id={panelId} className="mt-3">
      {shown.length > 0 ? <>
        <ListGroup>{shown.map((event) => {
          const kind = manageKind(event);
          const phase = phaseOf(event);
          const base = `/admin/tournaments/${event.id}`;
          const drawn = phase !== "draft";
          const total = event.matches_total ?? 0;
          const progress = phase === "live" && total > 0 ? Math.min(1, (event.matches_done ?? 0) / total) : null;
          return <SwipeRow key={event.id} open={swipe === event.id}
            onOpenChange={(open) => setSwipe(open ? event.id : null)}
            action={kind === "restore" ? undefined :
              <Button variant={kind === "delete" ? "danger" : "primary"} size="md"
                className="max-w-[35%] rounded-none px-2" onClick={() => select(event, kind)}>{m[kind]}</Button>}>
            <div data-tournament-row={event.id} className="@container flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3 py-3 pl-4">
              <div className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={base} data-tournament-name=""
                    className="min-w-0 rounded-control text-headline font-semibold [overflow-wrap:anywhere] hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
                    {event.name}
                  </Link>
                  {pill(event)}
                </div>
                <p data-tournament-meta="" className="text-subhead text-secondary [overflow-wrap:anywhere]">{tournamentMeta(event, t)}</p>
                {!event.event_date && !event.archived_at && (
                  <p data-date-missing="" className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 self-start rounded-control bg-warn px-2.5 py-1 text-footnote font-semibold text-warn">
                    <CalendarIcon className="size-4 shrink-0" />
                    <span>{f.noDate} ·</span>{" "}
                    <Link href={`${base}/details`} aria-label={m.setDateFor(event.name)}
                      className="touch-target rounded-control underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">{m.setDate}</Link>
                  </p>
                )}
                {progress !== null && (
                  <div aria-hidden="true" data-progress="" className="mt-1 h-1 rounded-full bg-chip">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
                  </div>
                )}
              </div>
              {/* At 200 % text the label wraps rather than pushing ••• off the screen. */}
              <div className="flex min-w-0 max-w-full items-center gap-2">
                <Button href={drawn ? `${base}/desk` : base} variant="primary" size="sm" className="min-w-0"
                  aria-label={drawn ? m.openDeskFor(event.name) : m.continueSetupFor(event.name)}>
                  {drawn ? m.openDesk : m.continueSetup}
                </Button>
                <IconButton label={m.actions(event.name)} look="surface" aria-haspopup="dialog" className="shrink-0"
                  onClick={() => { setSwipe(null); setMenu(event); }}><MoreIcon className="size-5" /></IconButton>
              </div>
            </div>
          </SwipeRow>;
        })}</ListGroup>
        {view !== "archived" && <>
          {/* Swipe is a touch shortcut (UD-16): the hint only shows with a coarse pointer. */}
          <p data-hint="swipe" className="mx-4 mt-2 hidden text-footnote text-muted pointer-coarse:block">{m.footer}</p>
          <p data-hint="menu" className="mx-4 mt-2 text-footnote text-muted pointer-coarse:hidden">{m.footerMenu}</p>
        </>}
      </> : <EmptyState>{search ? m.noMatches : m.empty[view]}</EmptyState>}
    </div>
    {menu && <TournamentActionMenu event={menu} onClose={() => setMenu(null)} onSelect={(kind) => select(menu, kind)} />}
    {action && <TournamentActionSheet {...action} onClose={() => setAction(null)} />}
  </div>;
}
