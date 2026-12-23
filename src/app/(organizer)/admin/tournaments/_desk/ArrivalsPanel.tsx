"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { UndoButton } from "@/components/session/UndoButton";
import { useIsDesktop } from "@/components/shell/useIsDesktop";
import { FloatingToast } from "@/components/session/FloatingToast";
import { Button, IconButton, SearchField, SegmentedTabs } from "@/components/ui";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { arrivalOrder, attendanceState, presentPlayers, rosterPositions } from "@/lib/tournament/attendance";
import { isActive } from "@/lib/tournament/courts";
import { poolLabel } from "@/lib/tournament/draw";
import { cardNames } from "@/lib/tournament/public-board/names";
import { useDesk } from "./DeskContext";
import { useCompletionFold } from "./useCompletionFold";

export type RosterInfo = { id: string; players: string[]; pool: number | null };
type StatusFilter = ReturnType<typeof attendanceState> | "all" | "incomplete";
const ARRIVAL_COLUMNS = "grid grid-cols-[minmax(0,1fr)_minmax(0,.55fr)_minmax(0,.7fr)_minmax(0,1fr)_minmax(0,.8fr)] items-center gap-2";
const UNDO_MS = 30_000;
const undoDeadline = () => Date.now() + UNDO_MS;
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function ArrivalsPanel({ roster, selected }: { roster: RosterInfo[]; selected?: string }) {
  const t = useT();
  const c = t.tournamentCourts;
  const a = c.attendance;
  const { state, busy, online, act, archived } = useDesk();
  const [search, setSearch] = useState<string | null>(null);
  const [pool, setPool] = useState<number | null>(null);
  const desktop = useIsDesktop();
  const [statusChoice, setStatus] = useState<StatusFilter | null>(null);
  const status = statusChoice ?? (desktop ? "all" : "incomplete");
  const desktopStatus = status === "complete" || status === "incomplete" ? status : "all";
  const grouped = !desktop && status === "incomplete";
  const [completedOpen, setCompletedOpen] = useState<boolean | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const [blockedTeam, setBlockedTeam] = useState<string | null>(null);
  const [activity, setActivity] = useState(0);
  const [undo, setUndo] = useState<{ id: string; before: number[]; after: number[]; deadline: number } | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());
  const infos = new Map(roster.map((team) => [team.id, team]));
  const teams = (state?.teams ?? []).map((team) => {
    const info = infos.get(team.id);
    const players = info?.players ?? [];
    return { ...team, players, pool: info?.pool ?? null, present: presentPlayers(team, players) };
  });
  const presentCount = teams.reduce((total, team) => total + team.present.length, 0);
  const playerCount = teams.reduce((total, team) => total + team.players.length, 0);
  const complete = teams.filter((team) => attendanceState(team.present.length, team.players.length) === "complete").map((team) => team.id);
  const folded = useCompletionFold(complete, grouped, cards);
  const [order, setOrder] = useState(() => arrivalOrder(teams));
  const sort = useEffectEvent(() => setOrder(arrivalOrder(teams)));
  useEffect(() => {
    const timer = window.setInterval(() => sort(), UNDO_MS);
    return () => window.clearInterval(timer);
  }, [activity]);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), Math.max(0, undo.deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [undo]);

  const shortName = cardNames(teams.map((team) => team.name));
  const selectedName = teams.find((team) => team.id === selected)?.name ?? "";
  const query = fold((search ?? selectedName).trim());
  const positions = new Map(order.map((id, index) => [id, index]));
  const filtered = teams.filter((team) =>
    (pool === null || team.pool === pool)
    && (selected && search === null ? team.id === selected
      : [team.name, ...team.players].some((name) => fold(name).includes(query)))
  ).sort((left, right) => (positions.get(left.id) ?? Infinity) - (positions.get(right.id) ?? Infinity));
  const completed = grouped ? filtered.filter((team) => folded.has(team.id)) : [];
  const shown = filtered.filter((team) => {
    if (grouped) return !folded.has(team.id);
    const filter = desktop ? desktopStatus : status;
    if (filter === "all") return true;
    const kind = attendanceState(team.present.length, team.players.length);
    return filter === "incomplete" ? kind !== "complete" : kind === filter;
  });
  const showCompleted = completedOpen ?? Boolean(query);
  const pools = [...new Set(teams.flatMap((team) => team.pool === null ? [] : [team.pool]))].sort((left, right) => left - right);
  const disabled = archived || busy || !online;
  const filteredCompleteCount = filtered.filter((team) => attendanceState(team.present.length, team.players.length) === "complete").length;

  function choosePool(value: number | null) {
    setPool(value);
    setCompletedOpen(null);
    setOrder(arrivalOrder(teams));
  }

  function chooseStatus(value: StatusFilter) {
    setStatus(value);
    setCompletedOpen(null);
    setOrder(arrivalOrder(teams));
  }

  function togglePlayers(id: string) {
    setActivity((n) => n + 1);
    setBlockedTeam(null);
    setOpened((current) => current.includes(id) ? current.filter((open) => open !== id) : [...current, id]);
  }

  async function mark(id: string, before: number[], after: number[], offerUndo = true) {
    setActivity((value) => value + 1);
    const error = await act("attendance", { team: id, expected: before, present: after });
    if (!error) setUndo(offerUndo ? { id, before, after, deadline: undoDeadline() } : null);
  }

  const active = new Set((state?.fixtures ?? []).filter(isActive).flatMap((match) => [match.team_a, match.team_b]));
  const undoTeam = undo && teams.find((team) => team.id === undo.id);
  const offer = undo && undoTeam && {
    deadline: undo.deadline,
    disabled: disabled || (active.has(undo.id) && !undo.before.length) || String(undoTeam.present) !== String(undo.after),
    onUndo: () => void mark(undo.id, undo.after, undo.before, false),
  };
  const feedback = undoTeam && offer && (
    <FloatingToast kind="arrivals-undo">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-success px-3 py-2 text-on-accent-soft shadow-float">
        <p role="status" className="min-w-[min(100%,8rem)] flex-1 text-footnote font-medium [overflow-wrap:anywhere]">
          {a.desktop.saved(shortName(undoTeam.name), undoTeam.present.length, undoTeam.players.length)}
        </p>
        <UndoButton key={offer.deadline} {...offer} />
        <IconButton label={t.common.close} look="surface" onClick={() => setUndo(null)}>
          <CloseIcon className="size-4" />
        </IconButton>
      </div>
    </FloatingToast>
  );
  const compactUndo = undoTeam && offer && <>
    <span role="status" className="sr-only">{a.saved(undoTeam.name)}</span>
    <UndoButton key={offer.deadline} {...offer} />
  </>;
  const undoOffList = undo && !shown.some((team) => team.id === undo.id)
    && !(showCompleted && completed.some((team) => team.id === undo.id));

  if (!state) return null;
  function renderCard(team: typeof teams[number]) {
    const kind = attendanceState(team.present.length, team.players.length);
    const onCourt = active.has(team.id);
    const expanded = (!desktop && kind === "partial") || opened.includes(team.id);
    const players = rosterPositions(team.players);
    const missing = team.players.filter((_, index) => !team.present.includes(index + 1));
    const allHere = kind !== "complete" && <Button size="md" variant="lime" aria-label={a.allHereFor(team.name)}
      disabled={disabled || !players.length} onClick={() => void mark(team.id, team.present, players)}>{a.allHere}</Button>;
    const playerToggle = { "aria-label": a.details(team.name), "aria-expanded": expanded, onClick: () => togglePlayers(team.id) };
    return (
      <li key={team.id} aria-label={team.name} tabIndex={-1} data-attendance={kind}
        ref={(element) => { if (element) cards.current.set(team.id, element); else cards.current.delete(team.id); }}
        className="min-w-0 scroll-mt-16 rounded-group bg-surface px-3 [overflow-wrap:anywhere] focus-visible:outline-3 focus-visible:outline-focus lg:rounded-none lg:px-4 lg:first:rounded-t-group lg:last:rounded-b-group">
        {desktop ? <div className={cn(ARRIVAL_COLUMNS, "min-h-13 py-1")}>
          {kind === "complete" ? <span className="min-w-0 font-semibold"><span aria-hidden="true">{shortName(team.name)}</span><span className="sr-only">{team.name}</span></span>
            : <button type="button" {...playerToggle} className="min-h-11 min-w-0 rounded-control text-left font-semibold focus-visible:outline-3 focus-visible:outline-focus">{shortName(team.name)}</button>}
          <span className="text-subhead text-secondary">{team.pool === null ? "—" : t.tournament.pool(poolLabel(team.pool - 1))}</span>
          <span className="flex min-w-0 flex-wrap gap-1">
            <span className="sr-only">{a.desktop.here(team.present.length, players.length)}</span>
            {players.map((position) => <span key={position} aria-hidden="true" className={cn("size-2.5 rounded-full border", team.present.includes(position) ? "border-ink bg-primary" : "border-field")} />)}
          </span>
          <span className={cn("flex min-w-0 items-center gap-1 text-subhead", kind === "complete" ? "font-semibold text-ink" : kind === "partial" ? "rounded-control bg-warn px-2 py-1 text-warn" : "text-secondary")}>
            {kind === "complete" && <CheckIcon className="size-4 shrink-0" />}
            <span className="min-w-0">{kind === "complete" ? a.desktop.allHere(players.length) : kind === "partial"
              ? a.partial(team.present.length, players.length, missing) : a.label.absent}</span>
          </span>
          <div className="min-w-0 justify-self-end">
            {allHere || <Button size="md" variant="chip" {...playerToggle}>{a.desktop.players}</Button>}
          </div>
        </div> : <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label={a.details(team.name)} aria-expanded={expanded}
            className="min-h-11 min-w-[min(100%,7rem)] flex-1 rounded-control text-left"
            onClick={playerToggle.onClick}>
            <span className="block font-semibold">{shortName(team.name)}</span>
            <span className={cn("block text-footnote", kind === "complete" ? "font-semibold text-on-accent-soft" : "text-secondary")}>
              {team.pool ? `${t.tournament.pool(poolLabel(team.pool - 1))} · ` : ""}
              {kind === "partial" ? a.partial(team.present.length, players.length, missing)
                : <span className={kind === "complete" ? "rounded-full bg-success px-2" : undefined}>{team.present.length}/{players.length} · {a.label[kind]}</span>}
            </span>
          </button>
          {undo?.id === team.id && compactUndo}
          {allHere}
        </div>}
        {expanded && <div className="flex flex-wrap gap-1 pb-1 lg:grid lg:grid-cols-3 lg:gap-2 lg:border-t lg:border-hairline lg:py-2">
          {team.players.map((name, index) => {
            const position = index + 1;
            const here = team.present.includes(position);
            const next = here ? team.present.filter((n) => n !== position)
              : [...team.present, position].sort((left, right) => left - right);
            const preventRemoval = onCourt && here && team.present.length === 1;
            return <Button key={position} size="sm" variant={here ? "primary" : "chip"} aria-pressed={here}
              className={desktop ? "min-h-11 min-w-0 aria-disabled:opacity-50" : undefined}
              aria-disabled={desktop && preventRemoval ? true : undefined}
              disabled={disabled || (!desktop && preventRemoval)}
              onClick={() => {
                if (preventRemoval) {
                  setBlockedTeam(team.id);
                  return;
                }
                setBlockedTeam(null);
                void mark(team.id, team.present, next);
              }}>{here && <CheckIcon className="size-4 shrink-0" />}{name}</Button>;
          })}
          {desktop && <p className="col-span-3 text-footnote text-secondary">{a.desktop.playerHint}</p>}
          {onCourt && (!desktop || blockedTeam === team.id) && <p role={desktop ? "status" : undefined}
            className="w-full text-footnote text-secondary lg:col-span-3">{a.active}</p>}
        </div>}
      </li>
    );
  }

  const searchField = <SearchField label={c.search} value={search ?? selectedName} onChange={(event) => { setSearch(event.target.value); setCompletedOpen(null); setActivity((n) => n + 1); }} autoComplete="off"
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          const first = shown[0] ?? (showCompleted ? completed[0] : undefined);
          const card = first && cards.current.get(first.id);
          card?.focus({ preventScroll: true });
          card?.scrollIntoView({ block: "center" });
        }} />;

  return (
    <div className="@container flex min-w-0 flex-col gap-2 lg:gap-3 lg:pb-12" onPointerDownCapture={() => setActivity((n) => n + 1)}>
      <p className="text-headline" aria-live="polite">
        {desktop ? a.desktop.summary(complete.length, teams.length, presentCount, playerCount)
          : a.count(complete.length, teams.length, presentCount, playerCount)}
      </p>
      {desktop && <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-chip">
        <div className="h-full bg-primary" style={{ width: `${teams.length ? complete.length / teams.length * 100 : 0}%` }} />
      </div>}
      {desktop ? <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="min-w-[min(100%,13rem)] flex-1">{searchField}</div>
        <SegmentedTabs label={c.filter} value={desktopStatus} onValueChange={chooseStatus} options={[
          { value: "all", label: c.filters.all },
          { value: "incomplete", label: a.desktop.missing, count: filtered.length - filteredCompleteCount },
          { value: "complete", label: a.label.complete, count: filteredCompleteCount },
        ]} />
      </div> : searchField}
      {desktop ? <SegmentedTabs label={a.pools} value={pool === null ? "all" : String(pool)}
        onValueChange={(value) => choosePool(value === "all" ? null : Number(value))}
        options={[{ value: "all", label: c.filters.all }, ...pools.map((value) => ({ value: String(value), label: poolLabel(value - 1) }))]} />
        : <div className="flex min-w-0 flex-col items-start gap-2 @min-[20rem]:flex-row @min-[20rem]:items-center lg:flex-wrap lg:justify-between">
        <div role="group" aria-label={a.pools} className="flex w-full min-w-0 gap-1 overflow-x-auto p-1 @min-[20rem]:w-0 @min-[20rem]:flex-1 lg:w-auto lg:flex-none lg:flex-wrap lg:overflow-visible">
          {[null, ...pools].map((value) => <Button key={value ?? "all"} variant={value === pool ? "primary" : "chip"} size="sm"
            className="shrink-0 whitespace-nowrap" aria-pressed={value === pool} onClick={() => choosePool(value)}>
            {value === null ? a.allPools : poolLabel(value - 1)}
          </Button>)}
        </div>
        <div className="flex min-h-11 max-w-full shrink-0 flex-wrap items-center gap-2">
          <select aria-label={c.filter} value={status} onChange={(event) => chooseStatus(event.target.value as StatusFilter)} className="min-h-11 max-w-full rounded-control border border-field bg-surface px-3 text-subhead">
            {Object.entries(a.label).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {undoOffList && compactUndo}
        </div>
      </div>}
      {desktop && feedback}
      {shown.length === 0 && completed.length === 0 && <p className="text-muted">{c.noMatch}</p>}
      {desktop && shown.length > 0 && <div aria-hidden="true" className={cn(ARRIVAL_COLUMNS, "px-4 text-footnote font-semibold text-secondary [overflow-wrap:anywhere]")}>
        {a.desktop.columns.map((label, index) => <span key={label} className={index === 4 ? "justify-self-end" : undefined}>{label}</span>)}
      </div>}
      <ul className="grid grid-cols-1 items-start gap-0.5 lg:gap-0 lg:divide-y lg:divide-separator lg:rounded-group lg:bg-surface">
        {shown.map(renderCard)}
      </ul>
      {completed.length > 0 && <div className="min-w-0">
        <Button variant="chip" size="md" fullWidth aria-expanded={showCompleted} onClick={() => setCompletedOpen(!showCompleted)}>
          {a.completeCount(completed.length)}
        </Button>
        {showCompleted && <ul className="mt-2 grid min-w-0 gap-2">{completed.map(renderCard)}</ul>}
      </div>}
      <p className="text-footnote text-muted">{desktop ? a.desktop.footer : <>{a.hint} {t.tournamentDesk.arrivalHint}</>}</p>
    </div>
  );
}
