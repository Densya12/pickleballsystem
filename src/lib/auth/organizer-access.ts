import "server-only";
import { cache } from "react";
import { getCurrentMembership } from "./dal";
import { createClient } from "@/lib/supabase/server";

export { canUseTournaments, type TournamentAccess } from "./tournament-access";

type ScorerEvent = { id: string; name: string };

/** Signed-in Home and Settings access, shared with the desktop shell for this request. */
export const getOrganizerAccess = cache(async (userId: string) => {
  const db = await createClient();
  const [membership, admin, scorer] = await Promise.all([
    getCurrentMembership(userId),
    db.rpc("is_platform_admin"),
    db.rpc("tournament_scorer_events"),
  ]);

  return {
    membership,
    isAdmin: admin.data === true,
    scorerEvents: Array.isArray(scorer.data) ? scorer.data as ScorerEvent[] : [],
  };
});
