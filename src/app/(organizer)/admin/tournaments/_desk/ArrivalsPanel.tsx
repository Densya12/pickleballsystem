"use client";

import { useId, useState } from "react";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { FloatingToast } from "@/components/session/FloatingToast";
import { SearchField, StatusChip } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { CheckIcon } from "@/components/ui/icons";
import { isActive } from "@/lib/tournament/courts";
import { poolLabel } from "@/lib/tournament/draw";
import { useDesk } from "./DeskContext";

export type RosterInfo = { id: string; players: string[]; pool: number | null };
const UNDO_MS = 30_000;
/** When an Undo offer made now ends (called from the change handler, not during render). */
const undoDeadline = () => Date.now() + UNDO_MS;

/** Search ignores case and accents ("Peña" matches "pena"), on team and player names. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function ArrivalsPanel({ roster, selected }: { roster: RosterInfo[]; selected?: string }) {
  const t = useT();
  const locale = useLocale();
  const c = t.tournamentCourts;
  const d = t.tournamentDesk;
  const searchId = useId();
  const { state, busy, online, act, archived } = useDesk();
  const selectedName = state?.teams.find((team) => team.id === selected)?.name ?? "";
  const [search, setSearch] = useState<string | null>(null);
  const [toast, setToast] = useState<{ team: string; arrived: boolean; text: string; deadline: number } | null>(null);
  // Show the pending check-in until the desk refreshes the saved roster.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  if (!state) return null;
  const info = new Map(roster.map((r) => [r.id, r]));
  const arrivalTime = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
  const q = fold((search ?? selectedName).trim());
  const shown = state.teams.filter((team) => {
    if (selected && search === null) return team.id === selected;
    if (!q) return true;
    return [team.name, ...(info.get(team.id)?.players ?? [])].some((name) => fold(name).includes(q));
  });
  const disabled = archived || busy || !online;

  async function mark(team: { id: string; name: string }, arrived: boolean) {
    setPending((p) => ({ ...p, [team.id]: arrived }));
    const error = await act("arrival", { team: team.id, arrived });
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== team.id)));
    if (!error) setToast({ team: team.id, arrived, text: arrived ? c.markedHere(team.name) : c.markedNotHere(team.name), deadline: undoDeadline() });
  }

  return (
    <div className="flex flex-col gap-4">
      <SearchField id={searchId} label={c.search} value={search ?? selectedName} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />

      {shown.length === 0 && <p className="text-muted">{c.noMatch}</p>}
      {([false, true] as const).map((arrived) => {
        const group = shown.filter((team) => !!team.arrived === arrived);
        const id = `${searchId}-${arrived ? "here" : "waiting"}`;
        return (
          <section key={id} aria-labelledby={id} className="flex flex-col gap-2">
            <h2 id={id} className="px-1 text-title3">{arrived ? c.here : c.notHere} · {group.length}</h2>
            {group.length > 0 && (
              <ul className="divide-y divide-hairline rounded-group bg-surface">
                {group.map((team) => {
                  const onCourt = state.fixtures.find((f) => isActive(f) && (f.team_a === team.id || f.team_b === team.id));
                  const details = info.get(team.id);
                  const pool = details?.pool;
                  const detail = [...(pool ? [t.tournament.pool(poolLabel(pool - 1))] : []), ...(details?.players ?? [])];
                  if (team.arrived) detail.push(c.arrivedAt(arrivalTime.format(Date.parse(team.arrived))));
                  const on = pending[team.id] ?? !!team.arrived;
                  return (
                    <li key={team.id} aria-label={team.name} className="flex items-center gap-3 px-4 py-3">
                      <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                        <span className="font-semibold">{team.name}</span>
                        {detail.length > 0 && <span className="text-footnote text-muted">{detail.join(" · ")}</span>}
                        {onCourt && (
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-footnote text-secondary">
                            <StatusChip kind={onCourt.status === "called" ? "called" : "playing"} />
                            {c.onCourt(onCourt.court_number)} · {c.busyHint}
                          </span>
                        )}
                      </div>
                      <label className="relative grid size-[44px] shrink-0 place-items-center has-[:disabled]:opacity-60">
                        <input
                          type="checkbox"
                          aria-label={c.hereFor(team.name)}
                          checked={on}
                          disabled={disabled || !!onCourt || team.id in pending}
                          onChange={(e) => void mark(team, e.target.checked)}
                          className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                        />
                        <span aria-hidden="true" className="pointer-events-none grid size-[28px] place-items-center rounded-full border border-field text-transparent peer-checked:border-transparent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
                          <CheckIcon className="size-4" />
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <div className="space-y-1 text-footnote text-muted">
        <p>{c.arrivalFootnote}</p>
        <p>{d.arrivalHint}</p>
      </div>

      <FloatingToast kind="arrival" aboveTabBar>
        {toast && (
          <FeedbackBanner
            key={toast.deadline}
            text={toast.text}
            onClose={() => setToast(null)}
            undo={{
              deadline: toast.deadline,
              disabled,
              onUndo: () => {
                const team = state.teams.find((x) => x.id === toast.team);
                setToast(null);
                if (team) void act("arrival", { team: team.id, arrived: !toast.arrived });
              },
            }}
          />
        )}
      </FloatingToast>
    </div>
  );
}
