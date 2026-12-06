"use client";

import { useId, useState } from "react";
import { FeedbackBanner } from "@/components/session/FeedbackBanner";
import { FloatingToast } from "@/components/session/FloatingToast";
import { Input, StatusChip, switchClassName } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/cn";
import { isActive } from "@/lib/tournament/courts";
import { poolLabel } from "@/lib/tournament/draw";
import { useDesk } from "./DeskContext";

export type RosterInfo = { id: string; players: string[]; pool: number | null };
type Filter = "all" | "notHere" | "here";
const UNDO_MS = 30_000;
/** When an Undo offer made now ends (called from the change handler, not during render). */
const undoDeadline = () => Date.now() + UNDO_MS;

/** Search ignores case and accents ("Peña" matches "pena"), on team and player names. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * T7 step 10 (D46): who is here. Search, "28 of 32 here", All · Not here ·
 * Here, grouped by pool (A–H). One switch per team; a team on court can't
 * change (the database says team_busy) and says why. Each change offers Undo.
 * Arrival only: registration and payment stay outside the app (T3).
 */
export function ArrivalsPanel({ roster }: { roster: RosterInfo[] }) {
  const t = useT();
  const c = t.tournamentCourts;
  const d = t.tournamentDesk;
  const searchId = useId();
  const { state, busy, online, act } = useDesk();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [toast, setToast] = useState<{ team: string; arrived: boolean; text: string; deadline: number } | null>(null);
  // The switch flips at once while the change is being saved, then follows the saved state.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  if (!state) return null;
  const info = new Map(roster.map((r) => [r.id, r]));
  const here = state.teams.filter((team) => team.arrived).length;
  const q = fold(query.trim());
  const shown = state.teams.filter((team) => {
    if (filter === "here" && !team.arrived) return false;
    if (filter === "notHere" && team.arrived) return false;
    if (!q) return true;
    return [team.name, ...(info.get(team.id)?.players ?? [])].some((name) => fold(name).includes(q));
  });
  const pools = [...new Set(shown.map((team) => info.get(team.id)?.pool ?? null))].sort((a, b) => (a ?? 99) - (b ?? 99));
  const disabled = busy || !online;

  async function mark(team: { id: string; name: string }, arrived: boolean) {
    setPending((p) => ({ ...p, [team.id]: arrived }));
    const error = await act("arrival", { team: team.id, arrived });
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== team.id)));
    if (!error) setToast({ team: team.id, arrived, text: arrived ? c.markedHere(team.name) : c.markedNotHere(team.name), deadline: undoDeadline() });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-footnote text-muted">{d.arrivalHint}</p>
      <Input id={searchId} type="search" label={c.search} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold" aria-live="polite">{c.hereCount(here, state.teams.length)}</p>
        <div role="group" aria-label={c.filter} className="flex max-w-full min-w-0 gap-1 rounded-full bg-chip p-1">
          {(["all", "notHere", "here"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "touch-target min-h-8 min-w-0 rounded-full px-3 py-1 text-footnote leading-tight font-medium [overflow-wrap:anywhere] focus-visible:outline-3 focus-visible:outline-focus",
                filter === key ? "bg-surface text-ink shadow-sm" : "text-secondary",
              )}
            >
              {c.filters[key]}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 && <p className="text-muted">{c.noMatch}</p>}
      {pools.map((pool) => (
        <section key={pool ?? "none"} aria-labelledby={`arrivals-pool-${pool ?? "none"}`} className="flex flex-col">
          <h2 id={`arrivals-pool-${pool ?? "none"}`} className="section-label mx-4 mb-2">{pool ? t.tournament.pool(poolLabel(pool - 1)) : c.noPool}</h2>
          <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface">
            {shown.filter((team) => (info.get(team.id)?.pool ?? null) === pool).map((team) => {
              const onCourt = state.fixtures.find((f) => isActive(f) && (f.team_a === team.id || f.team_b === team.id));
              const players = info.get(team.id)?.players ?? [];
              const on = pending[team.id] ?? !!team.arrived;
              return (
                <li key={team.id} aria-label={team.name} className="flex items-center gap-3 px-4 py-3">
                  {/* QA-01: a long team name wraps instead of widening the page. */}
                  <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                    <span className="font-medium">{team.name}</span>
                    {players.length > 0 && <span className="text-footnote text-muted">{players.join(" · ")}</span>}
                    {onCourt && (
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-footnote text-secondary">
                        <StatusChip kind="playing" />
                        {c.onCourt(onCourt.court_number)} · {c.busyHint}
                      </span>
                    )}
                  </div>
                  <label className="flex shrink-0 cursor-pointer items-center gap-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                    <span className={cn("text-footnote font-medium", on ? "text-ink" : "text-muted")}>{on ? c.here : c.notHere}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={c.hereFor(team.name)}
                      checked={on}
                      disabled={disabled || !!onCourt || team.id in pending}
                      onChange={(e) => void mark(team, e.target.checked)}
                      className={switchClassName}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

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
