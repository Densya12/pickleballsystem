"use server";

import { refresh } from "next/cache";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { getT } from "@/lib/i18n/server";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { entryErrors, entryPayload, type RosterEntry } from "@/lib/tournament/roster";

export type TournamentResult = { error?: string; id?: string };
export type DraftInput = { name: string; date: string; courts: string };

function errorMessage(message: string, t: Dictionary) {
  if (message.includes("tournament_stale")) return t.tournament.stale;
  if (message.includes("tournament_archived")) return t.tournament.management.readOnly;
  if (message.includes("invalid_player_categories")) return t.tournamentTeams.categoriesRefused;
  if (message.includes("invalid_team_composition")) return t.tournamentTeams.ruleRefused;
  if (message.includes("tournament_roster_limit")) return t.tournament.limit;
  if (message.includes("not_draft")) return t.tournament.locked;
  if (message.includes("not_found")) return t.tournament.notFound;
  if (message.includes("invalid_tournament_roster")) return t.tournament.importInvalid;
  return t.tournament.error;
}

export async function saveDraftAction(id: string | null, revision: number, input: DraftInput): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  if (!input.name.trim() || [...input.name.trim()].length > 120) return { error: t.tournament.invalidName };
  if (input.courts && (!/^\d+$/.test(input.courts) || +input.courts < 1 || +input.courts > 64)) return { error: t.tournament.invalidCourts };
  if (input.date && (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date)) || new Date(input.date).toISOString().slice(0, 10) !== input.date)) return { error: t.tournament.invalidDate };
  const args = { p_name: input.name.trim(), p_event_date: input.date || undefined, p_court_count: input.courts ? +input.courts : undefined };
  if (id) {
    const { error } = await db.rpc("admin_update_tournament", { ...args, p_id: id, p_revision: revision });
    if (error) return { error: errorMessage(error.message, t) };
  } else {
    const { data, error } = await db.rpc("admin_create_tournament", args);
    if (error || !data) return { error: errorMessage(error?.message ?? "", t) };
    refresh();
    return { id: data };
  }
  refresh();
  return {};
}

export async function saveTeamAction(tournamentId: string, revision: number, entry: RosterEntry, teamId?: string): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  if (entryErrors(entry).length) return { error: t.tournament.importInvalid };
  const payload = entryPayload(entry);
  const { error } = await db.rpc("admin_save_tournament_team", {
    p_tournament_id: tournamentId, p_revision: revision, p_name: payload.name,
    // T8 batch 5: one category (or null) per player; without any, the team keeps none.
    p_players: payload.players, p_team_id: teamId, p_player_categories: payload.categories as string[] | undefined,
  });
  if (error) return { error: errorMessage(error.message, t) };
  refresh();
  return {};
}

export async function removeTeamAction(tournamentId: string, revision: number, teamId: string): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const { error } = await db.rpc("admin_remove_tournament_team", { p_tournament_id: tournamentId, p_revision: revision, p_team_id: teamId });
  if (error) return { error: errorMessage(error.message, t) };
  refresh();
  return {};
}

export async function importRosterAction(tournamentId: string, revision: number, entries: RosterEntry[]): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  if (!entries.length || entries.length > 64) return { error: t.tournament.limit };
  if (entries.some((e) => entryErrors(e).length)) return { error: t.tournament.importInvalid };
  const { error } = await db.rpc("admin_import_tournament_teams", { p_tournament_id: tournamentId, p_revision: revision,
    p_rows: entries.map(entryPayload),
  });
  if (error) return { error: errorMessage(error.message, t) };
  refresh();
  return {};
}

export type CategoriesInput = {
  /** Each label as typed, with the saved label it renames (null: a new one). */
  labels: { from: string | null; label: string }[];
  /** "Each team has…", or null for no rule. */
  rule: Record<string, number> | null;
};

/**
 * T8 batch 5 (RD-13): the event's categories and rule, through the event settings RPC with the
 * saved name, date and courts. The revision guards against another screen's change.
 */
export async function saveCategoriesAction(id: string, revision: number, input: CategoriesInput): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const labels = input.labels.map((x) => ({ from: x.from, label: x.label.trim() }));
  const keys = labels.map((x) => x.label.toLowerCase());
  if (labels.length > 8 || labels.some((x) => ![...x.label].length || [...x.label].length > 40) || new Set(keys).size !== keys.length) {
    return { error: t.tournamentTeams.categoriesRefused };
  }
  const rule = input.rule && Object.keys(input.rule).length ? input.rule : null;
  if (rule && (Object.entries(rule).some(([label, n]) => !labels.some((x) => x.label === label) || !Number.isInteger(n) || n < 1 || n > 64)
    || Object.values(rule).reduce((a, b) => a + b, 0) > 64)) return { error: t.tournamentTeams.ruleRefused };
  const { data, error: readError } = await db.rpc("admin_get_tournament_state", { p_id: id });
  const event = data?.[0];
  if (readError || !event) return { error: t.tournament.notFound };
  const renames = Object.fromEntries(labels.filter((x) => x.from !== null && x.from !== x.label).map((x) => [x.from as string, x.label]));
  const { error } = await db.rpc("admin_update_tournament", {
    p_id: id, p_revision: revision, p_name: event.name, p_event_date: event.event_date ?? undefined, p_court_count: event.court_count ?? undefined,
    p_player_categories: labels.map((x) => x.label), p_team_composition: rule ?? undefined,
    p_category_renames: Object.keys(renames).length ? renames : undefined,
  });
  if (error) return { error: errorMessage(error.message, t) };
  refresh();
  return {};
}

/** D44/T2: the database validates coverage/configuration and generates all fixtures atomically. */
export async function confirmDrawAction(id: string, revision: number, requestId: string, qualifiers: number, pools: string[][]): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const { error } = await db.rpc("admin_confirm_tournament_draw", {
    p_id: id, p_revision: revision, p_request_id: requestId, p_qualifiers: qualifiers, p_pools: pools,
  });
  if (error) {
    if (error.message.includes("invalid_tournament_draw")) return { error: t.tournament.configError };
    if (error.message.includes("tournament_draw_conflict")) return { error: t.tournament.drawConflict };
    if (error.message.includes("tournament_stale")) return { error: t.tournament.stale };
    if (error.message.includes("tournament_not_draft")) return { error: t.tournament.locked };
    return { error: t.tournament.drawError };
  }
  refresh();
  return {};
}

/** T1b review boundary; the existing import RPC remains the only atomic roster writer. */
export async function importUploadedRosterAction(id: string, revision: number, rows: import("@/lib/tournament/upload/types").UploadRow[], duplicatesReviewed: boolean): Promise<TournamentResult> {
  const [db,t] = await Promise.all([requireTournamentAdmin(),getT()]);
  const {validReviewPayload,reviewError} = await import("@/lib/tournament/upload/types");
  if (!validReviewPayload(rows)) return {error:t.tournament.importInvalid};
  const {data,error} = await db.rpc("admin_get_tournament_state",{p_id:id});
  if (error || !data?.[0]) return {error:t.tournament.notFound};
  const state = data[0];
  if (state.status !== "draft") return {error:t.tournament.locked};
  if (state.revision !== revision) return {error:t.tournament.stale};
  const problem = reviewError(rows,state.teams as RosterEntry[],duplicatesReviewed === true);
  if (problem === "limit") return {error:t.tournament.limit};
  if (problem === "invalid") return {error:t.tournament.importInvalid};
  if (problem === "issues") return {error:t.rosterUpload.reviewRequired};
  if (problem === "duplicates") return {error:t.rosterUpload.duplicatesRequired};
  return importRosterAction(id,revision,rows.map((r) => r.entry));
}

/** D48, UD-6 and UD-7. Database RPCs recheck admin, revision and current tournament state. */
export async function manageTournamentAction(
  kind: "delete" | "archive" | "restore",
  id: string,
  revision: number,
): Promise<TournamentResult> {
  const [db, t] = await Promise.all([requireTournamentAdmin(), getT()]);
  const m = t.tournament.management;
  const args = { p_id: id, p_revision: revision };
  if (kind !== "delete" && kind !== "archive" && kind !== "restore") return { error: t.tournament.error };
  const { error } = kind === "delete"
    ? await db.rpc("admin_delete_tournament", args)
    : await db.rpc("admin_archive_tournament", { ...args, p_archive: kind === "archive" });
  refresh();
  if (!error) return {};
  switch (error.message) {
    case "tournament_stale": return { error: m.stale };
    case "tournament_busy": return { error: m.busy };
    case "tournament_not_drawn": return { error: m.needsDraw };
    case "tournament_not_found": return { error: m.missing };
    case "tournament_archived": return { error: m.readOnly };
    default: return { error: errorMessage(error.message, t) };
  }
}
