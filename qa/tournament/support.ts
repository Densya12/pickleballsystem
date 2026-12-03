import { expect, type Page } from '@playwright/test';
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
export async function confirmImpact(page: Page) {
  const region = page.getByRole('region', { name: 'Impact review', exact: true });
  await expect(region).toBeVisible();
  await region.getByLabel('I reviewed the consequences and confirm this change').check();
  await region.getByRole('button', { name: 'Confirm reviewed change', exact: true }).click();
  await expect(region).toHaveCount(0);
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
export async function play(page: Page, m: DeskMatch, winningSide: 'a' | 'b', points = 3) {
  const g = group(page, m);
  await g.getByRole('button', { name: 'Start play', exact: true }).click();
  await expect(g.getByText('Playing', { exact: true })).toBeVisible();
  for (let n = 1; n <= points; n++) {
    await g.getByRole('button', { name: `Add 1 point: ${winningSide === 'a' ? m.name_a : m.name_b}`, exact: true }).click();
    await expect(page.getByTestId(`score-${m.id}-0`)).toHaveText(`Game 1: ${winningSide === 'a' ? n : 0} – ${winningSide === 'b' ? n : 0}`);
  }
  page.once('dialog', d => d.accept());
  await g.getByRole('button', { name: 'Finalize match and release court' }).click();
  await expect(g.getByText('Finished', { exact: true })).toBeVisible();
}
export { percentile } from './metrics.mjs';
