"use client";

import { BackLink, Button, Notice, PageShell } from "@/components/ui";
import { PrinterIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { gameRules } from "@/lib/tournament/desk";
import { savedLineup } from "@/lib/tournament/lineups";
import { useDesk } from "./DeskContext";
import { useLineupGames } from "./LineupView";
import { usePlace } from "./labels";

/**
 * "Print line-ups" on a match: one A4 sheet for the referee with both teams' players for every game
 * (the whole-team game as two numbered columns). Names only: attendance stays on the desk and scorer.
 */
export function LineupPrint({ matchId }: { matchId: string }) {
  const t = useT();
  const l = t.lineups;
  const c = t.tournamentCourts;
  const place = usePlace();
  const { state } = useDesk();
  const games = useLineupGames(state);
  if (!state) return null;
  const m = state.fixtures.find((x) => x.id === matchId);
  const back = <BackLink href={`/admin/tournaments/${state.id}/matches/${matchId}`} label={c.openMatch} />;
  if (!m) return <PageShell title={l.printTitle} top={back}><Notice kind="error">{c.notFound}</Notice></PageShell>;
  const names = (team: string, game: number) => {
    const players = state.lineups?.teams[team]?.players ?? [];
    return (savedLineup(state.lineups, team, game)?.p ?? []).map((p) => players[p - 1] ?? `#${p}`);
  };
  const gameName = (n: number) => (m.scoring_rules ? gameRules(m.scoring_rules, n).name : undefined) ?? games.find((g) => g.game === n)?.name;
  const cell = "border border-hairline px-2 py-1.5 align-top text-left";

  return (
    <PageShell
      title={l.printTitle}
      top={back}
      className="print:bg-surface"
      footer={<Button fullWidth className="print:hidden" onClick={() => window.print()}><PrinterIcon className="size-[18px]" />{l.printNow}</Button>}
    >
      <style>{"@page { size: A4; margin: 12mm; }"}</style>
      <article data-print-sheet className="flex flex-col gap-4 rounded-card bg-surface p-4 text-ink [overflow-wrap:anywhere] print:rounded-none print:p-0">
        <header className="flex flex-col gap-1">
          <p className="text-footnote text-secondary">{state.name}</p>
          <h2 className="text-title2 font-semibold">{l.printFor(m.name_a, m.name_b)}</h2>
          <p className="text-subhead text-secondary">{[place(m), m.court_number ? c.court(m.court_number) : null].filter(Boolean).join(" · ")}</p>
          <p className="text-footnote text-secondary">{l.printReferee}</p>
        </header>
        {games.map((g) => {
          const a = names(m.team_a, g.game);
          const b = names(m.team_b, g.game);
          const rows = g.kind === "team" ? Math.max(a.length, b.length, 1) : 1;
          return (
            <section key={g.game} className="break-inside-avoid" data-print-game={g.game}>
              <h3 className="mb-1 text-headline">{l.gameLine(g.game, gameName(g.game))}</h3>
              <table className="w-full table-fixed border-collapse text-subhead">
                <thead>
                  <tr>
                    {/* Sized in em so "Order" never breaks inside the word, at any text size. */}
                    {g.kind === "team" && <th scope="col" className={`${cell} w-[5.5em]`}>{l.order}</th>}
                    <th scope="col" className={cell}>{m.name_a}</th>
                    <th scope="col" className={cell}>{m.name_b}</th>
                  </tr>
                </thead>
                <tbody>
                  {g.kind === "team"
                    ? Array.from({ length: rows }, (_, i) => (
                      <tr key={i}>
                        <td className={`${cell} tabular-nums`}>{i + 1}</td>
                        <td className={cell}>{a[i] ?? "—"}</td>
                        <td className={cell}>{b[i] ?? "—"}</td>
                      </tr>
                    ))
                    : (
                      <tr>
                        <td className={cell}>{a.length ? a.join(" & ") : l.noLineup}</td>
                        <td className={cell}>{b.length ? b.join(" & ") : l.noLineup}</td>
                      </tr>
                    )}
                </tbody>
              </table>
            </section>
          );
        })}
        <p className="mt-6 text-subhead">{l.printSign}: ________________________________</p>
      </article>
    </PageShell>
  );
}
