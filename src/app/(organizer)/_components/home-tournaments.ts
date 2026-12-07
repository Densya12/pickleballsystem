import "server-only";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { createClient } from "@/lib/supabase/server";
import type { DeskState } from "@/lib/tournament/desk";
import { tournamentStage } from "@/lib/tournament/stage";

export async function getAdminTournamentCards(t: Dictionary) {
  const db = await createClient();
  const [total, live] = await Promise.all([
    db.rpc("admin_list_tournaments", {}, { count: "exact", head: true }),
    getLiveTournament(db, t),
  ]);
  return { count: total.count, live };
}

async function getLiveTournament(db: Awaited<ReturnType<typeof createClient>>, t: Dictionary) {
  const pageSize = 50;
  for (let offset = 0; ; offset += pageSize) {
    const { data: candidates } = await db.rpc("admin_list_tournaments", {}, { get: true })
      .select("id, name, status, created_at, rules_confirmed")
      .eq("status", "drawn")
      .is("archived_at", null)
      .eq("rules_confirmed", true)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (!candidates?.length) return null;

    // The saved draft/drawn flag cannot distinguish an active event from a completed final.
    // Reuse the event's stage model and stop as soon as one hero is available.
    for (let start = 0; start < candidates.length; start += 4) {
      const batch = await Promise.all(candidates.slice(start, start + 4).map(async (event) => {
        const { data } = await db.rpc("tournament_desk_state", { p_id: event.id });
        if (!data) return null;
        const state = data as DeskState;
        const stage = tournamentStage({
          status: event.status,
          teamCount: state.teams.length,
          rulesConfirmed: state.confirmed,
          advancementConfirmed: state.advancement_confirmed,
          fixtures: state.fixtures,
        });
        if (stage.step === "results" || !state.confirmed) return null;

        const fixtures = state.fixtures.filter((match) => {
          const pool = !match.stage || match.stage === "pool";
          const withdrawn = match.status === "scheduled" && match.ineligible === "withdrawn";
          return !withdrawn && pool === (stage.step === "pool" || stage.next.kind === "confirm_knockout");
        });
        return {
          name: event.name,
          href: `/admin/tournaments/${event.id}`,
          courts: state.court_count,
          phase: t.tournamentFlow.steps[stage.step],
          done: fixtures.filter((match) => match.status === "finished").length,
          total: fixtures.length,
        };
      }));
      const live = batch.find((event) => event !== null);
      if (live) return live;
    }
    if (candidates.length < pageSize) return null;
  }
}

export async function getSingleScorerCourt(event: { id: string; name: string }, userId: string) {
  const db = await createClient();
  const { data } = await db.rpc("tournament_desk_state", { p_id: event.id });
  const state = data as DeskState | null;
  const courts = [...new Set(state?.assignments.filter((item) => item.user === userId).map((item) => item.court))];
  if (courts.length !== 1) return null;
  const [court] = courts;
  return { name: event.name, court, href: `/tournaments/${event.id}?court=${court}` };
}
