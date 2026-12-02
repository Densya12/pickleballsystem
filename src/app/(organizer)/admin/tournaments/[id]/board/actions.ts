'use server';
import { requireTournamentAdmin } from '@/lib/tournament/admin';
export async function savePublication(id: string, revision: number, enabled: boolean, players: boolean, confirmNames: boolean) {
  const db = await requireTournamentAdmin();
  const { error } = await db.rpc('admin_set_tournament_publication', { p_id: id, p_revision: revision, p_enabled: enabled, p_show_players: players, p_confirm_names: confirmNames });
  return { ok: !error };
}
