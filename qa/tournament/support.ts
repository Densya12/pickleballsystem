import { expect, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

import { localAdminRpc, sqlLiteral as q } from '../../e2e/support/tournament';
import type { DeskMatch, DeskState } from '../../src/lib/tournament/desk';
import type { AdvancementState } from '../../src/lib/tournament/advancement/types';

export { assertLocal } from './guard.mjs';
export const ref = (id: string) => createHash('md5').update(id).digest('hex');
export const deskState = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
export const advancement = (email: string, id: string) => localAdminRpc<AdvancementState>(email, `select public.admin_tournament_advancement(${q(id)})`);
export async function op(email: string, id: string, kind: string, args: unknown) {
  const state = await deskState(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
export async function score(email: string, id: string, mid: string, kind: string, args: unknown = {}) {
  const m = (await deskState(email, id)).fixtures.find(m => m.id === mid)!;
  return localAdminRpc<DeskMatch>(email, `select public.tournament_score(${q(mid)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);
}
/** Visible copies only: Next keeps earlier pages in the DOM, hidden (cacheComponents). */
export const visible = (locator: Locator) => locator.filter({ visible: true });
/**
 * T7 (PD-11): a reviewed change. Reason, then Preview; what changes shows; the
 * acknowledgment, then Confirm. `scope` is the form's container when a page has several.
 */
export async function review(scope: Page | Locator, reason: string, preview: string, confirm: string) {
  await visible(scope.getByLabel('Reason', { exact: true })).fill(reason);
  await visible(scope.getByRole('button', { name: preview, exact: true })).click();
  await expect(visible(scope.getByRole('region', { name: 'What changes', exact: true }))).toBeVisible();
  await visible(scope.getByLabel('I checked what changes and confirm it')).check();
  await visible(scope.getByRole('button', { name: confirm, exact: true })).click();
}
/** Standings › Confirm knockout, step 1 (the T4 rule confirmation), optionally changing the rules first. */
export async function confirmRules(page: Page, id: string, reason: string, edit?: () => Promise<void>) {
  await page.goto(`/admin/tournaments/${id}/standings/knockout?step=1`);
  await expect(visible(page.getByText('Step 1 of 3', { exact: true }))).toBeVisible();
  if (edit) {
    // "Change rules" opens the Rules sheet; Done closes it before the review below.
    await visible(page.getByRole('button', { name: 'Change rules', exact: true })).click(); await edit();
    await page.getByRole('dialog', { name: 'Rules', exact: true }).getByRole('button', { name: 'Done', exact: true }).click();
  }
  await review(page, reason, 'Preview rules', 'Confirm rules');
  await expect(visible(page.getByText('Step 2 of 3', { exact: true }))).toBeVisible();
}
/** Steps 2 and 3: the suggested cross-pool bracket, then its review. */
export async function confirmBracket(page: Page, reason: string) {
  await visible(page.getByRole('button', { name: 'Review the matchups', exact: true })).click();
  await expect(visible(page.getByText('Step 3 of 3', { exact: true }))).toBeVisible();
  await review(page, reason, 'Preview the bracket', 'Confirm knockout');
  await expect(visible(page.getByText('Knockout confirmed.', { exact: true }))).toBeVisible();
}
export async function seed(email: string, count = 32, pools = 8, qualifiers = 2, points = 99) {
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T6 LOCAL LOAD TEST — provisional rules',null,2))`);
  const teams = Array.from({ length: count }, (_, i) => ({ name: `T6 Barangay ${String(i + 1).padStart(2, '0')}`, players: [`Dummy ${i + 1} A`, `Dummy ${i + 1} B`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),${qualifiers},(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id' order by x->>'name')ids from(select x,ntile(${pools}) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await op(email, id, 'settings', { courts: 2, rest: 0, points, margin: 1, needed: 1, format: 'rally', confirmed: true });
  for (const t of (await deskState(email, id)).teams) await op(email, id, 'arrival', { team: t.id, arrived: true });
  return id;
}
export async function publish(email: string, id: string) {
  const p = await localAdminRpc<{ code: string }>(email, `select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
  return `/t/${p.code}`;
}
export const group = (page: Page, m: DeskMatch) => page.getByRole('group', { name: `${m.name_a} vs ${m.name_b}`, exact: true });
/** The T7 scorer screen's big buttons are named by team and current score. */
export const plus = (page: Page, name: string, now: number) => page.getByRole('button', { name: `Add a point for ${name}, now ${now}`, exact: true });
/** T7 scorer screen (step 11): Start match, the winning points one by one, then Send final result. */
export async function play(page: Page, m: DeskMatch, winningSide: 'a' | 'b', points = 3) {
  const name = winningSide === 'a' ? m.name_a : m.name_b;
  await expect(page.getByText(`${m.name_a} vs ${m.name_b}`, { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Start match', exact: true }).click();
  for (let n = 0; n < points; n++) {
    await plus(page, name, n).click();
    await expect(plus(page, name, n + 1)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Send final result', exact: true }).click();
  await page.getByRole('dialog', { name: 'Send the final result?' }).getByRole('button', { name: 'Send final result', exact: true }).click();
  await expect(page.getByText(/^Waiting for the desk to call the next match on Court \d+\.$/)).toBeVisible({ timeout: 15_000 });
}
export { percentile } from './metrics.mjs';
