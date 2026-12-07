"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Button, EmptyState, IconButton, ListGroup, RowText, SearchField, SegmentedTabs, StatusChip } from "@/components/ui";
import { ChevronRightIcon, MoreIcon } from "@/components/ui/icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { SwipeRow } from "./SwipeRow";
import { manageKind, TournamentActionMenu, TournamentActionSheet, type ManageEvent, type ManageKind } from "./TournamentActions";

export type TournamentListEvent = ManageEvent & { event_date: string | null; court_count: number | null };
const views = ["active", "drafts", "archived"] as const;
type View = typeof views[number];
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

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
  const shown = events.filter((event) => {
    const category = event.archived_at ? "archived" : event.phase === "draft" ? "drafts" : "active";
    return view === category && fold(event.name).includes(search);
  });
  const formatDate = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  function select(event: TournamentListEvent, kind: ManageKind) {
    setSwipe(null);
    setAction({ event, kind });
  }

  return <div className="flex flex-col gap-3">
    <SearchField label={m.search} value={query} onChange={(e) => { setQuery(e.target.value); setSwipe(null); }} autoComplete="off" />
    <SegmentedTabs className="w-full @max-[19em]:flex-col @max-[19em]:rounded-group [&>button]:px-1" label={m.filter} value={view} panelId={panelId}
      options={views.map((value) => ({ value, label: m.tabs[value] }))}
      onValueChange={(value) => { setView(value); setSwipe(null); }} />
    <div role="tabpanel" aria-label={m.tabs[view]} id={panelId} className="mt-3">
      {shown.length > 0 ? <>
        <ListGroup>{shown.map((event) => {
          const kind = manageKind(event);
          const status = event.phase === "draft" || event.phase === "live" || event.phase === "finished" ? event.phase : "ready";
          const date = event.event_date ? formatDate.format(new Date(`${event.event_date}T00:00:00Z`)) : f.noDate;
          const courts = event.court_count ? f.courtsCount(event.court_count) : m.noCourts;
          return <SwipeRow key={event.id} open={swipe === event.id}
            onOpenChange={(open) => setSwipe(open ? event.id : null)}
            action={kind === "restore" ? undefined :
              <Button variant={kind === "delete" ? "danger" : "primary"} size="md"
                className="max-w-[35%] rounded-none px-2" onClick={() => select(event, kind)}>{m[kind]}</Button>}>
            <Link href={`/admin/tournaments/${event.id}`}
              className="flex min-h-15 min-w-0 flex-1 items-center gap-2 py-2.5 pr-1 pl-4 hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex min-w-[min(100%,9rem)] flex-1 flex-col [overflow-wrap:anywhere]">
                  <RowText title={event.name} detail={`${date} · ${courts}`} />
                </span>
                <StatusChip kind={status} look="dot" className="max-w-full shrink [overflow-wrap:anywhere]" />
              </span>
              <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
            </Link>
            <IconButton label={m.actions(event.name)} look="surface" aria-haspopup="dialog"
              onClick={() => { setSwipe(null); setMenu(event); }}><MoreIcon className="size-5" /></IconButton>
          </SwipeRow>;
        })}</ListGroup>
        {view !== "archived" && <p className="mx-4 mt-2 text-footnote text-muted">{m.footer}</p>}
      </> : <EmptyState>{search ? m.noMatches : m.empty[view]}</EmptyState>}
    </div>
    {menu && <TournamentActionMenu event={menu} onClose={() => setMenu(null)} onSelect={(kind) => select(menu, kind)} />}
    {action && <TournamentActionSheet {...action} onClose={() => setAction(null)} />}
  </div>;
}
