/**
 * Who may run tournaments (admin polish, Kenji Dec 21): today, platform admins only. The Home
 * tile and the sidebar item ask this one helper, so a future paid plan changes the rule here.
 * It only decides what the UI shows: the server checks (requireTournamentAdmin and the
 * database's private.assert_platform_admin()) are unchanged and remain the real guard.
 */
export type TournamentAccess = { isAdmin: boolean };

export function canUseTournaments(access: TournamentAccess): boolean {
  return access.isAdmin;
}
