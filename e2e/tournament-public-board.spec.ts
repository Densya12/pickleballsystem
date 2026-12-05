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
async function setup(page: Page, n = 4, pools = 2, needed = 2, qualifiers = 1) {
  const email = uniqueEmail('t5-admin'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T5 dummy public cup',null,2))`);
  const teams = Array.from({ length: n }, (_, i) => ({ name: `Barangay ${String(i + 1).padStart(2, '0')} Ñ`, players: [`Private Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),${qualifiers},(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(${pools}) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await desk(email, id, 'settings', { courts: 2, rest: 0, points: 2, margin: 1, needed, format: 'rally', confirmed: true });
  for (const team of (await state(email, id)).teams) await desk(email, id, 'arrival', { team: team.id, arrived: true });
  return { email, id };
}
/** T7 step 14: the board page's Publish switch saves at once, then shows the QR, Copy link and the two Open buttons. */
async function publish(page: Page, id: string) {
  await page.goto(`/admin/tournaments/${id}/board`);
  await page.getByRole('switch', { name: 'Publish the board', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Board published.' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Scan to open the public tournament board' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open TV display', exact: true })).toBeVisible();
  await expect(page.frameLocator('iframe[title="Phone board preview"]').getByRole('heading', { name: 'T5 dummy public cup' })).toBeVisible();
  const url = await page.getByRole('link', { name: 'Open phone board', exact: true }).getAttribute('href');
  expect(await page.getByRole('img').locator('svg').count()).toBe(1);
  return new URL(url!).pathname;
}
/**
 * Call, start, two points and finalize one match, in one local transaction (fast setup for big events).
 * The winner follows a fixed order (the lower team name), so pools never end in a circular tie.
 */
async function finish(e: string, id: string, m: DeskMatch) {
  const mid = m.id, side = m.name_a.localeCompare(m.name_b) < 0 ? 'a' : 'b';
  const revision = `(public.tournament_desk_state(${q(id)})->>'revision')::int`;
  const scoreRevision = `(select (f->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f where f->>'id'=${q(mid)})`;
  const score = (kind: string, args: unknown = {}) => `select public.tournament_score(${q(mid)},${scoreRevision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`;
  await localAdminRpc(e, [
    `select to_jsonb(public.admin_tournament_desk(${q(id)},${revision},'call',${q(JSON.stringify({ match: mid, court: 1 }))}::jsonb))`,
    score('start'), score('point', { side, delta: 1 }), score('point', { side, delta: 1 }), score('finalize'),
  ].join(';\n'));
}
/** T7-QA-01: every card of the slide on screen sits fully inside the 1920×1080 TV and clear of the QR column. */
async function expectSlideFits(tv: Page) {
  const qr = await tv.getByRole('complementary', { name: /./ }).boundingBox();
  const cards = tv.locator('main').locator('[data-court], [data-bracket-node], section[aria-label]');
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = (await cards.nth(i).boundingBox())!;
    const where = `${await tv.locator('main').getAttribute('data-slide')} card ${i}: ${JSON.stringify(box)}`;
    expect(box.x, where).toBeGreaterThanOrEqual(0); expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, where).toBeLessThanOrEqual(1920); expect(box.y + box.height, where).toBeLessThanOrEqual(1080);
    if (qr) expect(box.x + box.width <= qr.x || box.y + box.height <= qr.y || box.x >= qr.x + qr.width || box.y >= qr.y + qr.height, `${where} overlaps the QR`).toBe(true);
  }
}
async function advance(email: string, id: string, kind: string, args: unknown) {
  const a = { ...(args as object), reason: 'Dummy T5 director review' };
  const p = await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},${q(kind)},${q(JSON.stringify(a))}::jsonb)`);
  return localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(p.token)},gen_random_uuid(),${q(kind)},${q(JSON.stringify(a))}::jsonb,true)`);
}

test('T5: two scorers, signed-out phone/TV live points, correction, game transition, results, reconnect and unpublish', async ({ page, browser }) => {
  test.setTimeout(180000);
  const { email, id } = await setup(page), path = await publish(page, id);
  const contexts = await Promise.all(Array.from({ length: 4 }, (_, i) => browser.newContext({ viewport: i === 3 ? { width: 1920, height: 1080 } : { width: 390, height: 844 }, ...(i === 3 ? { deviceScaleFactor: 1, isMobile: false, hasTouch: false, reducedMotion: 'reduce' as const } : {}) })));
  const [scorer1, scorer2, phone, tv] = await Promise.all(contexts.map(c => c.newPage()));
  const latency: { screen: string; ms: number }[] = [];
  try {
    const emails = [uniqueEmail('t5-score1'), uniqueEmail('t5-score2')];
    await Promise.all([signInFrom(scorer1, '/tournaments', emails[0]), signInFrom(scorer2, '/tournaments', emails[1])]);
    const matches = (await state(email, id)).fixtures;
    for (let i = 0; i < 2; i++) { await desk(email, id, 'assign', { court: i + 1, email: emails[i] }); await desk(email, id, 'call', { match: matches[i].id, court: i + 1 }); }
    // T7: My tournaments says which court is the scorer's own ("T5 dummy public cup · Court 1"), never another scorer's (PD-9).
    await Promise.all([scorer1.goto('/tournaments'), scorer2.goto('/tournaments')]);
    await expect(scorer1.getByRole('link', { name: /^T5 dummy public cup/ })).toContainText('Court 1');
    await expect(scorer2.getByRole('link', { name: /^T5 dummy public cup/ })).toContainText('Court 2');
    await expect(scorer2.getByRole('link', { name: /^T5 dummy public cup/ })).not.toContainText('Court 1');
    await Promise.all([scorer1.goto(`/tournaments/${id}`), scorer2.goto(`/tournaments/${id}`), phone.goto(path), tv.goto(`${path}/tv`)]);
    await expect(phone.getByText('Private Player', { exact: false })).toHaveCount(0);
    await expect(phone.getByRole('heading', { name: 'T5 dummy public cup' })).toBeVisible();
    // PD-13: a quiet Live line; details and Check now behind a tap.
    await expect(phone.getByRole('status')).toHaveText(/^(Live · updated |Checking for updates…)/);
    await expect(phone.getByRole('button', { name: 'Check now', exact: true })).toHaveCount(0);
    await phone.getByRole('button', { name: /Update details$/ }).click(); await expect(phone.getByRole('button', { name: 'Check now', exact: true })).toBeVisible();
    // PD-12: no TV controls until the mouse moves; reduced motion starts the rotation paused.
    await expect(tv.locator('[data-tv-controls]')).toHaveAttribute('data-tv-controls', 'hidden');
    await tv.mouse.move(400, 300);
    await expect(tv.locator('[data-tv-controls]')).toHaveAttribute('data-tv-controls', 'shown');
    await expect(tv.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
    await expect(tv.getByRole('button', { name: 'Play', exact: true })).toHaveAttribute('aria-pressed', 'false');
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
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 0 – 0'); await expect(tv.getByTestId(`public-match-${ref(m.id)}`).getByText(/· Games won: 1 – 0$/)).toBeVisible();
    await contexts[2].setOffline(true);
    for (let n = 0; n < 2; n++) { await plus(scorer1, m.name_a, n).click(); await expect(plus(scorer1, m.name_a, n + 1)).toBeVisible(); }
    await expect(phone.getByRole('status')).toHaveText('Updates delayed — showing last saved view');
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 0 – 0');
    await contexts[2].setOffline(false); await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 2 – 0');
    await scorer1.getByRole('button', { name: 'Send final result', exact: true }).click();
    const sheet = scorer1.getByRole('dialog', { name: 'Send the final result?' }); await expect(sheet).toContainText('Game 1: 2 – 0'); await expect(sheet).toContainText('Game 2: 2 – 0');
    await sheet.getByRole('button', { name: 'Send final result', exact: true }).click();
    // Courts: the court frees up and the result moves to Latest results; the TV's court frees up too.
    const latest = phone.getByRole('region', { name: 'Latest results', exact: true });
    await expect(latest.getByText(`Match winner: ${m.name_a}`, { exact: true })).toBeVisible();
    await expect(tv.getByTestId(`public-match-${ref(m.id)}`)).toHaveCount(0);
    await phone.reload(); await expect(latest.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 2 – 0');
    for (const width of [320, 360, 390, 430]) { await phone.setViewportSize({ width, height: 844 }); for (const label of ['Courts', 'Pools', 'Bracket']) { await phone.getByRole('button', { name: label, exact: true }).click(); await expect(phone.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'true'); expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width); } }
    await tv.mouse.move(500, 300); await tv.getByRole('button', { name: 'Pools', exact: true }).click(); await expect(tv.locator('main')).toHaveAttribute('data-slide', 'pools');
    await expect(tv.getByRole('region', { name: 'Pool A', exact: true }).or(tv.getByRole('region', { name: 'Pool B', exact: true })).getByText('1–0', { exact: true }).first()).toBeVisible();
    await tv.getByRole('button', { name: 'Courts', exact: true }).click(); expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await expect(tv.getByRole('complementary', { name: 'Scan to follow on your phone' })).toContainText(path);
    await tv.screenshot({ path: 'test-results/t5-tv-1080.png', animations: 'disabled' }); await phone.screenshot({ path: 'test-results/t5-phone.png', animations: 'disabled' });
    await page.getByRole('switch', { name: 'Publish the board', exact: true }).click(); await expect(page.getByRole('status').filter({ hasText: 'Board unpublished.' })).toBeVisible();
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
    await phone.goto(path); await phone.getByRole('button', { name: 'Pools', exact: true }).click(); await expect(phone.getByText('Qualifies', { exact: true })).toHaveCount(3);
    await phone.getByRole('button', { name: 'Bracket', exact: true }).click(); await expect(phone.getByText('Bye — advances without a played score', { exact: true })).toBeVisible();
    for (let round = 0; round < 3; round++) {
      const fixtures = (await state(email, id)).fixtures.filter(m => m.stage !== 'pool' && m.status === 'scheduled');
      for (const m of fixtures) { await desk(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start'); for (let i = 0; i < 2; i++) await score(email, id, m.id, 'point', { side: 'a', delta: 1 }); await score(email, id, m.id, 'finalize'); }
    }
    const s = await model(), final = s.matches.find(m => m.stage === 'final')!;
    await expect(phone.getByText(`Champion: ${s.pools.flatMap(p => p.rows).find(r => r.team === s.champion)!.name}`, { exact: true })).toBeVisible();
    // Rounds sit side by side (a sideways scroll on a phone); the third-place match is its own card.
    await phone.getByRole('button', { name: 'Bracket', exact: true }).click(); await expect(phone.getByRole('region', { name: 'Bracket', exact: true }).getByText('Third place · 2', { exact: true })).toBeVisible();
    await advance(email, id, 'exception', { team: final.team_a, match: final.id, kind: 'forfeit' });
    await phone.getByRole('button', { name: 'Courts', exact: true }).click();
    await expect(phone.getByRole('region', { name: 'Latest results', exact: true }).getByText('Administrative outcome: Forfeit', { exact: true })).toBeVisible();
    await expect(phone.getByText('Actual played scores: 2–0', { exact: true })).toBeVisible();
    await expect(phone.getByText('Administrative reported scores: 0–2', { exact: true })).toBeVisible();
    const response = await phone.request.get(`${path}/data`), data = (await response.json()).board as PublicBoard;
    expect(data.champion).toBe(ref(final.team_b)); expect(data.matches.find(m => m.ref === ref(final.id))?.games).toEqual([{ a: 2, b: 0 }]);
    expect(JSON.stringify(data)).not.toMatch(/Private Player|request_id|actor|assignments|reason|tournament_id/);
  } finally { await context.close(); }
});

test('T5/T7: eight-pool TV rotation and Pause, isolation, name opt-in and public stale response protection', async ({ page, browser }) => {
  test.setTimeout(120000); const { email, id } = await setup(page, 32, 8, 1);
  await desk(email, id, 'settings', { courts: 8, rest: 0, points: 2, margin: 1, needed: 1, format: 'rally', confirmed: true });
  const path = await publish(page, id);
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }); const tv = await context.newPage();
  const details = async () => { if (!(await tv.getByRole('button', { name: 'Check now', exact: true }).isVisible())) await tv.getByRole('button', { name: /Update details$/ }).click(); };
  try {
    // PD-12: auto-rotate is on by default: 4 courts a page for 20 s, then pools 10 s a page.
    await tv.clock.install(); await tv.goto(`${path}/tv`);
    await expect(tv.getByText('Courts · 1 / 4', { exact: true })).toBeVisible();
    await expect(tv.getByRole('article', { name: 'Court 4', exact: true })).toBeVisible(); await expect(tv.getByRole('article', { name: 'Court 5', exact: true })).toHaveCount(0);
    await expect(tv.locator('[data-tv-controls]')).toHaveAttribute('data-tv-controls', 'hidden');
    await expect(tv.getByRole('complementary', { name: 'Scan to follow on your phone' }).getByRole('img', { name: 'Scan to open the public tournament board' })).toBeVisible();
    await tv.clock.runFor(20_000); await expect(tv.getByText('Courts · 2 / 4', { exact: true })).toBeVisible();
    await expect(tv.getByRole('article', { name: 'Court 5', exact: true })).toBeVisible();
    await tv.clock.runFor(20_000); await expect(tv.getByText('Pools · 3 / 4', { exact: true })).toBeVisible();
    await expect(tv.getByRole('region', { name: 'Pool A', exact: true })).toBeVisible();
    await tv.clock.runFor(10_000); await expect(tv.getByText('Pools · 4 / 4', { exact: true })).toBeVisible();
    await expect(tv.getByRole('region', { name: 'Pool H', exact: true })).toBeVisible();
    expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await tv.screenshot({ path: 'test-results/t7-tv-pools-1080.png', animations: 'disabled' });
    await tv.mouse.move(600, 400); await expect(tv.locator('[data-tv-controls]')).toHaveAttribute('data-tv-controls', 'shown');
    await tv.getByRole('button', { name: 'Pause', exact: true }).click(); await expect(tv.getByRole('button', { name: 'Play', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await tv.locator('main h1').click(); await tv.clock.runFor(60_000);
    await expect(tv.getByText('Pools · 4 / 4', { exact: true })).toBeVisible();
    await expect(tv.locator('[data-tv-controls]')).toHaveAttribute('data-tv-controls', 'hidden');
    await tv.mouse.move(700, 400); await tv.getByRole('button', { name: 'Courts', exact: true }).click(); await expect(tv.getByText('Courts · 1 / 4', { exact: true })).toBeVisible();

    // Names opt-in, same rule as before: turning names on needs the confirmation (asked for after Save).
    await page.getByRole('switch', { name: 'Show player names', exact: true }).click();
    await page.getByRole('button', { name: 'Save player names', exact: true }).click();
    await expect(page.getByText('Tick the box to confirm the players agreed.', { exact: true })).toBeVisible();
    await page.getByLabel('I confirm these player names may be displayed publicly').check(); await page.getByRole('button', { name: 'Save player names', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Player names are shown.' })).toBeVisible();
    await desk(email, id, 'call', { match: (await state(email, id)).fixtures[0].id, court: 1 });
    await details(); await tv.getByRole('button', { name: 'Check now', exact: true }).click();
    await expect(tv.getByRole('article', { name: 'Court 1', exact: true }).getByText(/^Private Player \d+$/).first()).toBeVisible();
    const response = await tv.request.get(`${path}/data`); const snapshot = await response.json();
    // A retained champion must never hide pending qualification/director review on the default courts view.
    await tv.route(`**${path}/data?*`, r => r.fulfill({ json: { ...snapshot, version: snapshot.version + 1, board: { ...snapshot.board, version: snapshot.version + 1, qualification_pending: true } } }));
    await tv.getByRole('button', { name: 'Check now', exact: true }).click();
    await expect(tv.getByText('Director review required', { exact: true })).toBeVisible();
    await tv.unrouteAll(); await tv.reload();
    await tv.route(`**${path}/data?*`, r => r.fulfill({ json: { ...snapshot, version: 0, board: { ...snapshot.board, event: { ...snapshot.board.event, name: 'OUTDATED EVENT' } } } }));
    await details(); await tv.getByRole('button', { name: 'Check now', exact: true }).click(); await expect(tv.getByRole('status')).toHaveText('Updates delayed — showing last saved view');
    await expect(tv.getByRole('heading', { name: 'T5 dummy public cup', exact: true })).toBeVisible();
    await tv.unrouteAll(); await details(); await tv.getByRole('button', { name: 'Check now', exact: true }).click(); await expect(tv.getByRole('status')).toHaveText(/^Live · updated /);
    expect((await tv.request.get(`/t/${'b'.repeat(32)}/data`)).status()).toBe(404);
    const privateResult = await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`); expect(path.endsWith(privateResult.code)).toBe(true);
  } finally { await context.close(); }
});

test('T7-QA-01: a 32-team, 16-qualifier TV bracket is paged so every match fits 1080p, clear of the QR', async ({ page, browser }) => {
  test.setTimeout(300000);
  const { email, id } = await setup(page, 32, 8, 1, 2);
  for (const m of (await state(email, id)).fixtures) await finish(email, id, m);
  await advance(email, id, 'rules', { rules: { ...PRESET, third_place: true } });
  const model = () => localAdminRpc<AdvancementState>(email, `select public.admin_tournament_advancement(${q(id)})`);
  await advance(email, id, 'bracket', { slots: suggestSlots((await model()).qualifiers) });
  for (let round = 0; round < 6; round++) {
    const open = (await state(email, id)).fixtures.filter(m => m.stage !== 'pool' && m.status === 'scheduled');
    if (!open.length) break;
    for (const m of open) await finish(email, id, m);
  }
  expect((await model()).champion).not.toBeNull();
  const path = await publish(page, id);
  for (const locale of ['en', 'fil']) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
    await context.addCookies([{ name: 'opq-lang', value: locale, url: new URL(page.url()).origin }]);
    const tv = await context.newPage();
    try {
      await tv.clock.install(); await tv.goto(`${path}/tv`);
      const indicator = tv.locator('header p').filter({ hasText: / · 1 \/ \d+$/ });
      const total = Number((await indicator.textContent())!.split('/ ')[1]);
      const bracket: number[] = [];
      for (let slide = 1; slide <= total; slide++) {
        await expect(tv.locator('header p').filter({ hasText: new RegExp(` · ${slide} / ${total}$`) })).toBeVisible();
        const view = (await tv.locator('main').getAttribute('data-slide'))!;
        await expectSlideFits(tv);
        if (view === 'bracket') {
          bracket.push(await tv.locator('[data-bracket-node]').count());
          await tv.screenshot({ path: `test-results/t7-qa01-tv-bracket-${locale}-${bracket.length}.png`, animations: 'disabled' });
        }
        // Bracket pages keep the 10 s rotation (PD-12).
        await tv.clock.runFor({ courts: 20, pools: 10, bracket: 10 }[view as 'courts']! * 1000);
      }
      // Round of 16 on its own page, then Quarterfinal to Final with the third-place match: all 16 matches shown.
      expect(bracket).toEqual([8, 8]);
    } finally { await context.close(); }
  }
});
