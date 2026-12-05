import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { makePlatformAdmin } from './support/db';
import { signInFrom, uniqueEmail } from './support/organizer';
import { localAdminRpc, sqlLiteral as q } from './support/tournament';
import type { DeskMatch, DeskState } from '../src/lib/tournament/desk';
import type { PublicBoard } from '../src/lib/tournament/public-board/types';
import type { AdvancementState } from '../src/lib/tournament/advancement/types';
import { PRESET, suggestSlots } from '../src/lib/tournament/advancement/rules';
const ref = (s: string) => createHash('md5').update(s).digest('hex');
/** The scorer screen's big buttons are named by team and current score (T7 step 11). */
const plus = (page: Page, name: string, now: number) => page.getByRole('button', { name: `Add a point for ${name}, now ${now}`, exact: true });
const state = (e: string, id: string) => localAdminRpc<DeskState>(e, `select public.tournament_desk_state(${q(id)})`);
async function desk(e: string, id: string, kind: string, args: unknown) {
  const s = await state(e, id);
  return localAdminRpc(e, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
async function score(e: string, id: string, mid: string, kind: string, args: unknown = {}) {
  const m = (await state(e, id)).fixtures.find(m => m.id === mid)!;
  return localAdminRpc<DeskMatch>(e, `select public.tournament_score(${q(mid)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);
}
async function setup(page: Page, n = 4, pools = 2, needed = 2) {
  const email = uniqueEmail('t5-admin'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T5 dummy public cup',null,2))`);
  const teams = Array.from({ length: n }, (_, i) => ({ name: `Barangay ${String(i + 1).padStart(2, '0')} Ñ`, players: [`Private Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(${pools}) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await desk(email, id, 'settings', { courts: 2, rest: 0, points: 2, margin: 1, needed, format: 'rally', confirmed: true });
  for (const team of (await state(email, id)).teams) await desk(email, id, 'arrival', { team: team.id, arrived: true });
  return { email, id };
}
async function publish(page: Page, id: string) {
  await page.goto(`/admin/tournaments/${id}/board`); await page.getByLabel('Public board enabled', { exact: true }).check();
  await page.getByRole('button', { name: 'Save publication settings' }).click();
  await expect(page.getByRole('img', { name: 'Scan to open the public tournament board' })).toBeVisible();
  const url = await page.getByRole('link', { name: 'Open phone board', exact: true }).getAttribute('href');
  expect(await page.getByRole('img').locator('svg').count()).toBe(1);
  return new URL(url!).pathname;
}
async function advance(email: string, id: string, kind: string, args: unknown) {
  const a = { ...(args as object), reason: 'Dummy T5 director review' };
  const p = await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},${q(kind)},${q(JSON.stringify(a))}::jsonb)`);
  return localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(p.token)},gen_random_uuid(),${q(kind)},${q(JSON.stringify(a))}::jsonb,true)`);
}

test('T5: two scorers, signed-out phone/TV live points, correction, game transition, results, reconnect and unpublish', async ({ page, browser }) => {
  test.setTimeout(180000);
  const { email, id } = await setup(page), path = await publish(page, id);
  const contexts = await Promise.all(Array.from({ length: 4 }, (_, i) => browser.newContext({ viewport: i === 3 ? { width: 1920, height: 1080 } : { width: 390, height: 844 }, ...(i === 3 ? { deviceScaleFactor: 1, isMobile: false, hasTouch: false } : {}) })));
  const [scorer1, scorer2, phone, tv] = await Promise.all(contexts.map(c => c.newPage()));
  const latency: { screen: string; ms: number }[] = [];
  try {
    const emails = [uniqueEmail('t5-score1'), uniqueEmail('t5-score2')];
    await Promise.all([signInFrom(scorer1, '/tournaments', emails[0]), signInFrom(scorer2, '/tournaments', emails[1])]);
    const matches = (await state(email, id)).fixtures;
    for (let i = 0; i < 2; i++) { await desk(email, id, 'assign', { court: i + 1, email: emails[i] }); await desk(email, id, 'call', { match: matches[i].id, court: i + 1 }); }
    await Promise.all([scorer1.goto(`/tournaments/${id}`), scorer2.goto(`/tournaments/${id}`), phone.goto(path), tv.goto(`${path}/tv`)]);
    await expect(phone.getByText('Private Player', { exact: false })).toHaveCount(0);
    await expect(phone.getByRole('heading', { name: 'T5 dummy public cup' })).toBeVisible();
    await expect(tv.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
    await Promise.all([scorer1.getByRole('button', { name: 'Start match', exact: true }).click(), scorer2.getByRole('button', { name: 'Start match', exact: true }).click()]);
    for (let i = 0; i < 2; i++) {
      const scorer = [scorer1, scorer2][i], m = matches[i];
      const accepted = scorer.waitForResponse(r => r.url().includes('/rpc/tournament_score') && r.request().postDataJSON()?.p_kind === 'point' && r.ok());
      await plus(scorer, m.name_a, 0).click(); await accepted; const since = Date.now();
      await Promise.all([[phone, 'phone'], [tv, 'tv']].map(async ([screen, label]) => {
        await expect((screen as Page).getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 1: 1 – 0'); latency.push({ screen: label as string, ms: Date.now() - since });
      }));
    }
    const m = matches[0];
    await scorer1.getByRole('button', { name: 'Fix score', exact: true }).click(); await scorer1.getByRole('button', { name: `Remove a point from ${m.name_a}`, exact: true }).click();
    await expect(plus(scorer1, m.name_a, 0)).toBeVisible(); await scorer1.getByRole('button', { name: 'Done fixing', exact: true }).click();
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 1: 0 – 0');
    for (let n = 0; n < 2; n++) { await plus(scorer1, m.name_a, n).click(); await expect(plus(scorer1, m.name_a, n + 1)).toBeVisible(); }
    await expect(scorer1.getByText(`Game 1 to ${m.name_a}, 2–0`)).toBeVisible(); await scorer1.getByRole('button', { name: 'Start game 2', exact: true }).click(); await expect(plus(scorer1, m.name_a, 0)).toBeVisible();
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 0 – 0'); await expect(tv.getByText('Games won: 1 – 0', { exact: true })).toBeVisible();
    await contexts[2].setOffline(true);
    for (let n = 0; n < 2; n++) { await plus(scorer1, m.name_a, n).click(); await expect(plus(scorer1, m.name_a, n + 1)).toBeVisible(); }
    await expect(phone.getByRole('status')).toHaveText('Updates delayed — showing last saved view');
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 0 – 0');
    await contexts[2].setOffline(false); await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 2 – 0');
    await scorer1.getByRole('button', { name: 'Send final result', exact: true }).click();
    const sheet = scorer1.getByRole('dialog', { name: 'Send the final result?' }); await expect(sheet).toContainText('Game 1: 2 – 0'); await expect(sheet).toContainText('Game 2: 2 – 0');
    await sheet.getByRole('button', { name: 'Send final result', exact: true }).click();
    await phone.getByRole('button', { name: 'Results', exact: true }).click(); await tv.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(phone.getByText(`Match winner: ${m.name_a}`, { exact: true })).toBeVisible(); await expect(tv.getByText(`Match winner: ${m.name_a}`, { exact: true })).toBeVisible();
    await phone.reload(); await phone.getByRole('button', { name: 'Results', exact: true }).click(); await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 2 – 0');
    for (const width of [320, 360, 390, 430]) { await phone.setViewportSize({ width, height: 844 }); for (const label of ['Courts', 'Up next', 'Results', 'Standings', 'Bracket']) { await phone.getByRole('button', { name: label, exact: true }).click(); expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width); } }
    await tv.getByRole('button', { name: 'Courts', exact: true }).click(); expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await tv.screenshot({ path: 'test-results/t5-tv-1080.png', animations: 'disabled' }); await phone.screenshot({ path: 'test-results/t5-phone.png', animations: 'disabled' });
    await page.getByLabel('Public board enabled', { exact: true }).uncheck(); await page.getByRole('button', { name: 'Save publication settings' }).click();
    await expect(phone.getByRole('heading', { name: 'This board is not available' })).toBeVisible(); await expect(tv.getByRole('heading', { name: 'This board is not available' })).toBeVisible();
    expect((await phone.request.get(`${path}/data`)).status()).toBe(404);
    await phone.goto('/t/not-a-valid-code'); await expect(phone.getByRole('heading', { name: 'This board is not available' })).toBeVisible();
    console.log('T5 accepted RPC response → public render latency (ms):', JSON.stringify(latency));
  } finally { await Promise.all(contexts.map(c => c.close())); }
});

test('T5: T4 qualifiers, knockout bye, third place, champion and administrative scores remain authoritative', async ({ page, browser }) => {
  test.setTimeout(180000);
  const { email, id } = await setup(page, 6, 3, 1), path = await publish(page, id);
  for (const m of (await state(email, id)).fixtures) { await desk(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start'); for (let i = 0; i < 2; i++) await score(email, id, m.id, 'point', { side: 'a', delta: 1 }); await score(email, id, m.id, 'finalize'); }
  await advance(email, id, 'rules', { rules: { ...PRESET, third_place: true } });
  const model = () => localAdminRpc<AdvancementState>(email, `select public.admin_tournament_advancement(${q(id)})`);
  await advance(email, id, 'bracket', { slots: suggestSlots((await model()).qualifiers) });
  const context = await browser.newContext({ viewport: { width: 320, height: 844 } }); const phone = await context.newPage();
  try {
    await phone.goto(path); await phone.getByRole('button', { name: 'Standings', exact: true }).click(); await expect(phone.getByText('Qualified', { exact: true })).toHaveCount(3);
    await phone.getByRole('button', { name: 'Bracket', exact: true }).click(); await expect(phone.getByText('Bye — advances without a played score', { exact: true })).toBeVisible();
    for (let round = 0; round < 3; round++) {
      const fixtures = (await state(email, id)).fixtures.filter(m => m.stage !== 'pool' && m.status === 'scheduled');
      for (const m of fixtures) { await desk(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start'); for (let i = 0; i < 2; i++) await score(email, id, m.id, 'point', { side: 'a', delta: 1 }); await score(email, id, m.id, 'finalize'); }
    }
    const s = await model(), final = s.matches.find(m => m.stage === 'final')!;
    await expect(phone.getByText(`Champion: ${s.pools.flatMap(p => p.rows).find(r => r.team === s.champion)!.name}`, { exact: true })).toBeVisible();
    await phone.getByLabel('Round', { exact: true }).selectOption('2'); await expect(phone.getByRole('heading', { name: 'Third place 2' })).toBeVisible();
    await advance(email, id, 'exception', { team: final.team_a, match: final.id, kind: 'forfeit' });
    await phone.getByRole('button', { name: 'Results', exact: true }).click();
    await expect(phone.getByText('Administrative outcome: Forfeit', { exact: true })).toBeVisible();
    await expect(phone.getByText('Actual played scores: 2–0', { exact: true })).toBeVisible();
    await expect(phone.getByText('Administrative reported scores: 0–2', { exact: true })).toBeVisible();
    const response = await phone.request.get(`${path}/data`), data = (await response.json()).board as PublicBoard;
    expect(data.champion).toBe(ref(final.team_b)); expect(data.matches.find(m => m.ref === ref(final.id))?.games).toEqual([{ a: 2, b: 0 }]);
    expect(JSON.stringify(data)).not.toMatch(/Private Player|request_id|actor|assignments|reason|tournament_id/);
  } finally { await context.close(); }
});

test('T5: eight-pool TV paging, isolation, name opt-in and public stale response protection', async ({ page, browser }) => {
  test.setTimeout(120000); const { email, id } = await setup(page, 32, 8, 1);
  await desk(email, id, 'settings', { courts: 8, rest: 0, points: 2, margin: 1, needed: 1, format: 'rally', confirmed: true });
  const path = await publish(page, id);
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }); const tv = await context.newPage();
  try {
    await tv.goto(`${path}/tv`); await expect(tv.getByText('Page 1 / 4', { exact: true })).toBeVisible();
    await tv.getByRole('button', { name: 'Next page', exact: true }).click(); await expect(tv.getByRole('heading', { name: 'Court 3', exact: true })).toBeVisible();
    await tv.getByRole('button', { name: 'Standings', exact: true }).click();
    await expect(tv.getByText('Page 1 / 8', { exact: true })).toBeVisible(); await tv.getByRole('button', { name: 'Next page', exact: true }).click();
    await expect(tv.getByRole('heading', { name: 'Pool B · 1/2', exact: true })).toBeVisible();
    expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await page.getByLabel('Show player names publicly', { exact: true }).check(); await expect(page.getByRole('button', { name: 'Save publication settings' })).toBeDisabled();
    await page.getByLabel('I confirm these player names may be displayed publicly').check(); await page.getByRole('button', { name: 'Save publication settings' }).click();
    await tv.getByRole('button', { name: 'Up next', exact: true }).click(); await expect(tv.getByText('Private Player 1', { exact: true })).toBeVisible();
    const response = await tv.request.get(`${path}/data`); const snapshot = await response.json();
    // A retained champion must never hide pending qualification/director review on the default courts view.
    await tv.route(`**${path}/data?*`, r => r.fulfill({ json: { ...snapshot, version: snapshot.version + 1, board: { ...snapshot.board, version: snapshot.version + 1, qualification_pending: true } } }));
    await tv.getByRole('button', { name: 'Courts', exact: true }).click(); await tv.getByRole('button', { name: 'Check now', exact: true }).click();
    await expect(tv.getByText('Director review required', { exact: true })).toBeVisible();
    await tv.unrouteAll(); await tv.reload();
    await tv.route(`**${path}/data?*`, r => r.fulfill({ json: { ...snapshot, version: 0, board: { ...snapshot.board, event: { ...snapshot.board.event, name: 'OUTDATED EVENT' } } } }));
    await tv.getByRole('button', { name: 'Check now', exact: true }).click(); await expect(tv.getByRole('status')).toHaveText('Updates delayed — showing last saved view');
    await expect(tv.getByRole('heading', { name: 'T5 dummy public cup', exact: true })).toBeVisible();
    await tv.unrouteAll(); await tv.getByRole('button', { name: 'Check now', exact: true }).click(); await expect(tv.getByRole('status')).toHaveText('Updates connected');
    expect((await tv.request.get(`/t/${'b'.repeat(32)}/data`)).status()).toBe(404);
    const privateResult = await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`); expect(path.endsWith(privateResult.code)).toBe(true);
  } finally { await context.close(); }
});
