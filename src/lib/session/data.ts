import "server-only";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

/**
 * Reads sessions as the signed-in user; RLS limits rows to the user's clubs.
 * Every query names its columns: display_token is not granted to clients, so
 * `select *` would be refused. join_code stays unread until check-in (Phase 4).
 */
const COLUMNS =
  "id, club_id, name, starts_at, ends_at, status, courts_count, court_formats, points_to, rotation, matchmaking, call_mode, pay_first, fee, gcash_name, gcash_number, payment_method, payment_method_other, cash_accepted, created_at, started_at, ended_at, archived_at";

export type SessionStatus = "draft" | "live" | "ended";
export type Session = Pick<
  Database["public"]["Tables"]["sessions"]["Row"],
  | "id"
  | "club_id"
  | "name"
  | "starts_at"
  | "ends_at"
  | "courts_count"
  | "court_formats"
  | "points_to"
  | "rotation"
  | "matchmaking"
  | "call_mode"
  | "pay_first"
  | "fee"
  | "gcash_name"
  | "gcash_number"
  | "payment_method"
  | "payment_method_other"
  | "cash_accepted"
  | "created_at"
  | "started_at"
  | "ended_at"
  | "archived_at"
> & { status: SessionStatus };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PAST_SESSIONS_LIMIT = 10;
/** Settings › Archived sessions (D35) lists the most recently archived; the count covers all of them. */
export const ARCHIVED_SESSIONS_LIMIT = 50;

/**
 * Home lists: the live session (BR1: at most one), drafts by start, recent
 * ended sessions that aren't archived (D35), and the session to repeat.
 */
export async function getHomeSessions(clubId: string) {
  const supabase = await createClient();
  const base = () => supabase.from("sessions").select(COLUMNS).eq("club_id", clubId);

  const [live, drafts, ended, last] = await Promise.all([
    base().eq("status", "live").maybeSingle(),
    base().eq("status", "draft").order("starts_at", { ascending: true }),
    base().eq("status", "ended").is("archived_at", null).order("ended_at", { ascending: false }).limit(PAST_SESSIONS_LIMIT),
    // "Ulitin" (D18): the most recently created ended or draft session (archived ones too: it copies settings).
    base().in("status", ["draft", "ended"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  for (const result of [live, drafts, ended, last]) {
    if (result.error) throw new Error(`Could not load sessions: ${result.error.message}`);
  }

  const endedSessions = (ended.data ?? []) as Session[];
  return {
    live: (live.data as Session | null) ?? null,
    drafts: (drafts.data ?? []) as Session[],
    ended: endedSessions,
    endedStats: await getEndedStats(endedSessions.map((s) => s.id)),
    lastRepeatable: (last.data as Session | null) ?? null,
  };
}

/** Settings › Archived sessions (D35): newest archive first, the total, and players/collected per session. */
export async function getArchivedSessions(clubId: string) {
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("sessions")
    .select(COLUMNS, { count: "exact" })
    .eq("club_id", clubId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(ARCHIVED_SESSIONS_LIMIT);
  if (error) throw new Error(`Could not load archived sessions: ${error.message}`);
  const sessions = (data ?? []) as Session[];
  return { sessions, count: count ?? sessions.length, stats: await getEndedStats(sessions.map((s) => s.id)) };
}

/** The number on Settings › Archived sessions. */
export async function countArchivedSessions(clubId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .eq("club_id", clubId)
    .not("archived_at", "is", null);
  if (error) throw new Error(`Could not count archived sessions: ${error.message}`);
  return count ?? 0;
}

/** "{players} players · ₱{collected} nakolekta" for past sessions (confirmed payments only). */
async function getEndedStats(sessionIds: string[]): Promise<Map<string, { players: number; collected: number }>> {
  const stats = new Map(sessionIds.map((id) => [id, { players: 0, collected: 0 }]));
  if (sessionIds.length === 0) return stats;
  const supabase = await createClient();
  const [players, payments] = await Promise.all([
    supabase.from("session_players").select("session_id").in("session_id", sessionIds),
    supabase.from("payments").select("session_id, amount").in("session_id", sessionIds).eq("status", "confirmed"),
  ]);
  if (players.error) throw new Error(`Could not load session players: ${players.error.message}`);
  if (payments.error) throw new Error(`Could not load payments: ${payments.error.message}`);
  for (const row of players.data ?? []) stats.get(row.session_id)!.players += 1;
  for (const row of payments.data ?? []) stats.get(row.session_id)!.collected += row.amount;
  return stats;
}

/** A session the user may see (staff of its club), or null. */
export async function getSession(id: string): Promise<Session | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("sessions").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load session: ${error.message}`);
  return data as Session | null;
}
