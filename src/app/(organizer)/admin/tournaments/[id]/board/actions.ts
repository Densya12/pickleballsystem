'use server';
import { isLocale } from '@/lib/i18n/locale';
import { requireTournamentAdmin } from '@/lib/tournament/admin';
export async function savePublication(id: string, revision: number, enabled: boolean, players: boolean, confirmNames: boolean) {
  const db = await requireTournamentAdmin();
  const { error } = await db.rpc('admin_set_tournament_publication', { p_id: id, p_revision: revision, p_enabled: enabled, p_show_players: players, p_confirm_names: confirmNames });
  return { ok: !error };
}
/** UD-9 (D48): the board's language and theme. The RPC re-checks the admin, the values and the revision. */
export async function saveBoardDisplay(id: string, revision: number, locale: string, theme: string) {
  const db = await requireTournamentAdmin();
  if (!isLocale(locale) || (theme !== 'light' && theme !== 'dark')) return { ok: false };
  const { error } = await db.rpc('admin_set_tournament_board_display', { p_id: id, p_revision: revision, p_locale: locale, p_theme: theme });
  return { ok: !error };
}
