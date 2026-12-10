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
/**
 * Screen 11 (v22-9): the Published switch saves at once; Share then offers Copy link, Show QR code
 * (a sheet) and Open TV view ↗ (with ?desk=, so an admin gets Back to event). No phone preview.
 */
async function publish(page: Page, id: string) {
  await page.goto(`/admin/tournaments/${id}/board`);
  await page.getByRole('switch', { name: 'Published', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Board published.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Copy link/ })).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  const tv = await page.getByRole('link', { name: 'Open TV view (opens in a new tab)', exact: true }).getAttribute('href');
  expect(new URL(tv!).search).toBe(`?desk=${id}`);
  await page.getByRole('button', { name: 'Show QR code', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Board QR code' });
  await expect(sheet.getByRole('img', { name: 'Scan to open the public tournament board' })).toBeVisible();
  expect(await sheet.getByRole('img').locator('svg').count()).toBe(1);
  await sheet.getByRole('button', { name: 'Close' }).click();
  return new URL(tv!).pathname.replace(/\/tv$/, '');
}
/** UD-9: the board's own language and theme (Public board › Display), saved by the admin RPC. */
async function boardDisplay(email: string, id: string, locale: 'en' | 'fil', theme: 'light' | 'dark') {
  const p = await localAdminRpc<{ revision: number }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
  await localAdminRpc(email, `select public.admin_set_tournament_board_display(${q(id)},${p.revision},${q(locale)},${q(theme)})`);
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
/**
 * T7-QA-01 and the v15 TV board: every court card, pool table, bracket card and
 * section on screen (the Follow view's QR section too) sits fully inside the
 * viewport (1920×1080 or 1280×720), shows all its content (nothing cut off
 * inside it), and stays clear of the header, the footer and the controls row.
 */
async function expectSlideFits(tv: Page) {
  const { width, height } = tv.viewportSize()!;
  // Measure at rest: the Now calling banner slides in with a CSS transition (real time, not the test clock).
  await tv.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => null))));
  const slideName = await tv.locator('main').getAttribute('data-view');
  const header = await tv.locator('main > header').boundingBox();
  const footer = await tv.locator('main > footer').boundingBox();
  // v22 §6: the controls row is always there, at the bottom.
  const bar = await tv.getByRole('navigation', { name: /^(TV controls|Mga control ng TV)$/ }).boundingBox();
  const cards = tv.locator('main').locator('[data-court], [data-bracket-node], section[aria-label]');
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  const clear = (box: { x: number; y: number; width: number; height: number }, other: typeof box | null) =>
    !other || box.x + box.width <= other.x || box.y + box.height <= other.y || box.x >= other.x + other.width || box.y >= other.y + other.height;
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const box = await card.boundingBox();
    expect(box, `${slideName} ${width}×${height} card ${i} has no box: ${(await card.evaluate(el => el.outerHTML)).slice(0, 300)}`).not.toBeNull();
    if (!box) return;
    const where = `${slideName} ${width}×${height} card ${i} (${await card.getAttribute('aria-label')}): ${JSON.stringify(box)}`;
    expect(box.x, where).toBeGreaterThanOrEqual(0); expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, where).toBeLessThanOrEqual(width); expect(box.y + box.height, where).toBeLessThanOrEqual(height);
    expect(clear(box, header), `${where} overlaps the header`).toBe(true);
    expect(clear(box, footer), `${where} overlaps the footer`).toBe(true);
    expect(clear(box, bar), `${where} is covered by the controls`).toBe(true);
    const inner = await card.evaluate(el => ({ scroll: [el.scrollWidth, el.scrollHeight], client: [el.clientWidth, el.clientHeight] }));
    expect(inner.scroll[1] <= inner.client[1] + 1 && inner.scroll[0] <= inner.client[0] + 1, `${where} cuts off its content: ${JSON.stringify(inner)}`).toBe(true);
  }
  expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
}
/** The TV's page of a view with pages, e.g. "Pools · 1 / 2", in the footer. */
const indicator = (tv: Page) => tv.getByTestId('tv-page');
/**
 * A TV in a given size. The device's own language and theme are set to the opposite of the board's
 * (`theme`, `locale`): the TV must still show the board's (UD-9).
 */
async function tvContext(browser: import('@playwright/test').Browser, origin: string, size: { width: number; height: number }, theme: 'light' | 'dark', locale: 'en' | 'fil') {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  await context.addCookies([{ name: 'opq-lang', value: locale === 'fil' ? 'en' : 'fil', url: origin }]);
  await context.addInitScript(t => { try { localStorage.setItem('pilaball-theme', t); } catch { /* none */ } }, theme === 'dark' ? 'light' : 'dark');
  return context;
}
/** Where the TV is: its view and, when the view has pages, the page ("pools|Pools · 1 / 2"). */
const where = async (tv: Page) => `${await tv.locator('main').getAttribute('data-view')}|${(await indicator(tv).count()) ? await indicator(tv).textContent() : ''}`;
/** The order the views came in, each view once: e.g. courts, pools, qr, bracket. */
const order = (views: string[]) => views.filter((v, i) => v !== views[i - 1]);
const TV_SIZES = [
  { size: { width: 1920, height: 1080 }, theme: 'light', locale: 'en' },
  { size: { width: 1920, height: 1080 }, theme: 'dark', locale: 'fil' },
  { size: { width: 1280, height: 720 }, theme: 'dark', locale: 'en' },
  { size: { width: 1280, height: 720 }, theme: 'light', locale: 'fil' },
] as const;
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
    // v22 §6 (UD-12, supersedes PD-12): the TV opens on Courts with its controls row always there; nothing rotates.
    const controls = tv.getByRole('navigation', { name: 'TV controls' });
    await expect(controls.getByRole('button', { name: 'Courts', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(controls.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
    await expect(tv.getByRole('button', { name: /^(Play|Pause)$/ })).toHaveCount(0);
    await Promise.all([scorer1.getByRole('button', { name: 'Start match', exact: true }).click(), scorer2.getByRole('button', { name: 'Start match', exact: true }).click()]);
    for (let i = 0; i < 2; i++) {
      const scorer = [scorer1, scorer2][i], m = matches[i];
      const accepted = scorer.waitForResponse(r => r.url().includes('/rpc/tournament_score') && r.request().postDataJSON()?.p_kind === 'point' && r.ok());
      await plus(scorer, m.name_a, 0).click(); await accepted; const since = Date.now();
      await Promise.all([
        (async () => { await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 1: 1 – 0'); latency.push({ screen: 'phone', ms: Date.now() - since }); })(),
        (async () => { await expect(tv.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 1 · Games 0–0'); await expect(tv.getByTestId(`public-match-${ref(m.id)}`).getByText('1', { exact: true })).toBeVisible(); latency.push({ screen: 'tv', ms: Date.now() - since }); })(),
      ]);
    }
    const m = matches[0];
    await scorer1.getByRole('button', { name: 'Fix score', exact: true }).click(); await scorer1.getByRole('button', { name: `Remove a point from ${m.name_a}`, exact: true }).click();
    await expect(plus(scorer1, m.name_a, 0)).toBeVisible(); await scorer1.getByRole('button', { name: 'Done fixing', exact: true }).click();
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 1: 0 – 0');
    for (let n = 0; n < 2; n++) { await plus(scorer1, m.name_a, n).click(); await expect(plus(scorer1, m.name_a, n + 1)).toBeVisible(); }
    await expect(scorer1.getByText(`Game 1 to ${m.name_a}, 2–0`)).toBeVisible(); await scorer1.getByRole('button', { name: 'Start game 2', exact: true }).click(); await scorer1.getByRole('dialog', { name: 'Start game 2' }).getByRole('button', { name: 'Start game 2', exact: true }).click(); await expect(plus(scorer1, m.name_a, 0)).toBeVisible();
    await expect(phone.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2: 0 – 0'); await expect(tv.getByTestId(`public-score-${ref(m.id)}`)).toHaveText('Game 2 · Games 1–0');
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
    for (const width of [320, 360, 390, 430]) { await phone.setViewportSize({ width, height: 844 }); for (const label of ['Courts', 'Pools', 'Bracket']) { await phone.getByRole('tab', { name: label, exact: true }).click(); await expect(phone.getByRole('tab', { name: label, exact: true })).toHaveAttribute('aria-selected', 'true'); expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width); } }
    await controls.getByRole('button', { name: 'Pools', exact: true }).click(); await expect(tv.locator('main')).toHaveAttribute('data-view', 'pools');
    await expect(tv.getByRole('region', { name: 'Pool A', exact: true }).or(tv.getByRole('region', { name: 'Pool B', exact: true })).getByText('1–0', { exact: true }).first()).toBeVisible();
    await controls.getByRole('button', { name: 'Courts', exact: true }).click(); expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await controls.getByRole('button', { name: 'Follow on your phone', exact: true }).click();
    await expect(tv.getByRole('region', { name: 'Follow on your phone', exact: true })).toContainText(path);
    await tv.screenshot({ path: 'test-results/t5-tv-1080.png', animations: 'disabled' }); await phone.screenshot({ path: 'test-results/t5-phone.png', animations: 'disabled' });
    await page.getByRole('switch', { name: 'Published', exact: true }).click(); await expect(page.getByRole('status').filter({ hasText: 'Board unpublished.' })).toBeVisible();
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
    await phone.goto(path); await phone.getByRole('tab', { name: 'Pools', exact: true }).click(); await expect(phone.getByText('Qualifies', { exact: true })).toHaveCount(3);
    await phone.getByRole('tab', { name: 'Bracket', exact: true }).click(); await expect(phone.getByText('Bye — advances without a played score', { exact: true })).toBeVisible();
    for (let round = 0; round < 3; round++) {
      const fixtures = (await state(email, id)).fixtures.filter(m => m.stage !== 'pool' && m.status === 'scheduled');
      for (const m of fixtures) { await desk(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start'); for (let i = 0; i < 2; i++) await score(email, id, m.id, 'point', { side: 'a', delta: 1 }); await score(email, id, m.id, 'finalize'); }
    }
    const s = await model(), final = s.matches.find(m => m.stage === 'final')!;
    await expect(phone.getByText(`Champion: ${s.pools.flatMap(p => p.rows).find(r => r.team === s.champion)!.name}`, { exact: true })).toBeVisible();
    // Rounds sit side by side (a sideways scroll on a phone); the third-place match is its own card.
    await phone.getByRole('tab', { name: 'Bracket', exact: true }).click(); await expect(phone.getByRole('region', { name: 'Bracket', exact: true }).getByText('Third place · 2', { exact: true })).toBeVisible();
    await advance(email, id, 'exception', { team: final.team_a, match: final.id, kind: 'forfeit' });
    await phone.getByRole('tab', { name: 'Courts', exact: true }).click();
    await expect(phone.getByRole('region', { name: 'Latest results', exact: true }).getByText('Administrative outcome: Forfeit', { exact: true })).toBeVisible();
    await expect(phone.getByText('Actual played scores: 2–0', { exact: true })).toBeVisible();
    await expect(phone.getByText('Administrative reported scores: 0–2', { exact: true })).toBeVisible();
    const response = await phone.request.get(`${path}/data`), data = (await response.json()).board as PublicBoard;
    expect(data.champion).toBe(ref(final.team_b)); expect(data.matches.find(m => m.ref === ref(final.id))?.games).toEqual([{ a: 2, b: 0 }]);
    expect(JSON.stringify(data)).not.toMatch(/Private Player|request_id|actor|assignments|reason|tournament_id/);
  } finally { await context.close(); }
});

test('T5/T7: eight-pool TV views by buttons and keys, isolation, name opt-in and public stale response protection', async ({ page, browser }) => {
  test.setTimeout(120000); const { email, id } = await setup(page, 32, 8, 1);
  await desk(email, id, 'settings', { courts: 8, rest: 0, points: 2, margin: 1, needed: 1, format: 'rally', confirmed: true });
  const path = await publish(page, id);
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }); const tv = await context.newPage();
  const details = async () => { if (!(await tv.getByRole('button', { name: 'Check now', exact: true }).isVisible())) await tv.getByRole('button', { name: /Update details$/ }).click(); };
  try {
    // v22 §6 (UD-12): no auto-slide. All 8 courts on one screen (4 × 2); ← → step through the views and pages.
    // The test clock only times the Now calling banner (10 s); time still flows for the polls.
    await tv.clock.install(); await tv.goto(`${path}/tv`);
    await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts');
    for (let n = 1; n <= 8; n++) await expect(tv.getByRole('article', { name: `Court ${n}`, exact: true })).toBeVisible();
    await expect(indicator(tv)).toHaveCount(0); await expectSlideFits(tv);
    await tv.keyboard.press('ArrowRight'); await expect(indicator(tv)).toHaveText('Pools · 1 / 2');
    await expect(tv.getByRole('region', { name: 'Pool A', exact: true })).toBeVisible();
    await tv.keyboard.press('ArrowRight'); await expect(indicator(tv)).toHaveText('Pools · 2 / 2');
    await expect(tv.getByRole('region', { name: 'Pool H', exact: true })).toBeVisible();
    expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await tv.screenshot({ path: 'test-results/t7-tv-pools-1080.png', animations: 'disabled' });
    // The ‹ › page buttons do the same as the keys.
    await expect(tv.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
    await tv.getByRole('button', { name: 'Previous page', exact: true }).click(); await expect(indicator(tv)).toHaveText('Pools · 1 / 2');
    await tv.keyboard.press('ArrowRight'); await tv.keyboard.press('ArrowRight');
    // Then Follow on your phone: the big QR on its own view.
    await expect(tv.locator('main')).toHaveAttribute('data-view', 'qr');
    await expect(tv.getByRole('region', { name: 'Follow on your phone', exact: true }).getByRole('img', { name: 'Scan to open the public tournament board' })).toBeVisible();
    await tv.keyboard.press('Home'); await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts');

    // Names opt-in, same rule as before: turning names on needs the confirmation (asked for after Save).
    await page.getByRole('switch', { name: 'Player names', exact: true }).click();
    await page.getByRole('button', { name: 'Save player names', exact: true }).click();
    await expect(page.getByText('Tick the box to confirm the players agreed.', { exact: true })).toBeVisible();
    await page.getByLabel('I confirm these player names may be displayed publicly').check(); await page.getByRole('button', { name: 'Save player names', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Player names are shown.' })).toBeVisible();
    await desk(email, id, 'call', { match: (await state(email, id)).fixtures[0].id, court: 1 });
    await details(); await tv.getByRole('button', { name: 'Check now', exact: true }).click();
    // The call shows over the courts for 10 s without changing the view, then the names show under the teams.
    await expect(tv.getByRole('region', { name: 'Now calling', exact: true })).toBeVisible();
    await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts');
    await tv.clock.runFor(10_000); await expect(tv.getByRole('region', { name: 'Now calling', exact: true })).toHaveCount(0);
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

test('T7-QA-01: a 32-team, 16-qualifier TV bracket is paged so every match fits 1080p and 720p, both themes, both languages, with the Follow QR view', async ({ page, browser }) => {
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
  for (const { size, theme, locale } of TV_SIZES) {
    // UD-9: the board's language and theme; the TV's device is set to the opposite (tvContext).
    await boardDisplay(email, id, locale, theme);
    const context = await tvContext(browser, new URL(page.url()).origin, size, theme, locale);
    const tv = await context.newPage();
    try {
      await tv.goto(`${path}/tv`);
      await expect(tv.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(tv.locator('html')).toHaveAttribute('lang', locale);
      const bracket: number[] = [], views: string[] = [];
      // ← steps through every view and page once (it wraps back to Courts at the end).
      for (let step = 0; step < 12; step++) {
        const view = (await tv.locator('main').getAttribute('data-view'))!;
        if (step && view === 'courts') break;
        views.push(view);
        await expectSlideFits(tv);
        // Pools pages tell spectators how many go on, and to which round (8 pools × 2 → Round of 16).
        if (view === 'pools') await expect(tv.locator('main > footer')).toContainText(locale === 'fil' ? 'Top 2 ng bawat pool ang papasok sa Round of 16' : 'Top 2 of each pool advance to the Round of 16');
        if (view === 'bracket') {
          bracket.push(await tv.locator('[data-bracket-node]').count());
          await tv.screenshot({ path: `test-results/t7-qa01-tv-bracket-${size.width}-${theme}-${locale}-${bracket.length}.png`, animations: 'disabled' });
        }
        const before = await where(tv);
        await tv.keyboard.press('ArrowRight');
        await expect.poll(() => where(tv)).not.toBe(before);
      }
      expect(order(views)).toEqual(['courts', 'pools', 'qr', 'bracket']);
      // Round of 16 on its own page, then Quarterfinal to Final with the third-place match: all 16 matches shown.
      expect(bracket).toEqual([8, 8]);
    } finally { await context.close(); }
  }
});

test('T7 TV board (v15, v22 §6): scoreboard courts, Now calling over the view, Pools and progress, the Follow QR view and the key order at 1080p and 720p, in the board\'s theme and language', async ({ page, browser }) => {
  test.setTimeout(240000);
  const { email, id } = await setup(page, 32, 8, 1);
  await desk(email, id, 'settings', { courts: 6, rest: 0, points: 11, margin: 2, needed: 1, format: 'rally', confirmed: true });
  // Four matches with no team in two of them: courts 1–2 playing with a score, courts 3–4 called, courts 5–6 free.
  const used = new Set<string>(), picked: DeskMatch[] = [];
  for (const m of (await state(email, id)).fixtures) {
    if (picked.length === 6) break;
    if (used.has(m.team_a) || used.has(m.team_b)) continue;
    used.add(m.team_a); used.add(m.team_b); picked.push(m);
  }
  for (let i = 0; i < 4; i++) await desk(email, id, 'call', { match: picked[i].id, court: i + 1 });
  for (let i = 0; i < 2; i++) { await score(email, id, picked[i].id, 'start'); for (let n = 0; n < 3 + i; n++) await score(email, id, picked[i].id, 'point', { side: 'a', delta: 1 }); }
  const path = await publish(page, id);
  const origin = new URL(page.url()).origin;
  // The QR and the short link are the canonical production URL, never the address the TV was opened from (127.0.0.1 here).
  const canonical = `${(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')}${path}`.replace(/^https?:\/\//, '');
  const tvUrl = `${origin.replace('localhost', '127.0.0.1')}${path}/tv`;
  const calls = [{ match: picked[4], court: 5 }, { match: picked[5], court: 6 }];
  for (const [n, { size, theme, locale }] of TV_SIZES.entries()) {
    // UD-9: the TV shows the board's language and theme; its device is set to the opposite (tvContext).
    await boardDisplay(email, id, locale, theme);
    const context = await tvContext(browser, origin.replace('localhost', '127.0.0.1'), size, theme, locale);
    const tv = await context.newPage();
    const tl = locale === 'fil';
    try {
      // The test clock only times the Now calling banner (10 s); time still flows for the polls.
      await tv.clock.install(); await tv.goto(tvUrl);
      await expect(tv.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(tv.locator('html')).toHaveAttribute('lang', locale);
      const views: string[] = [];
      const seen = async () => views.push((await tv.locator('main').getAttribute('data-view'))!);
      // Rendered size in px (the TV scales its 1280×720 layout to the screen: 1.5× on 1080p).
      const px = async (l: import('@playwright/test').Locator) => (await l.boundingBox())!.height;
      const scale = size.height / 720;
      // Courts: 6 courts on one 3 × 2 page; no QR in the header; Live · Pool play · progress; Up next below.
      await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts'); await seen();
      await expect(indicator(tv)).toHaveCount(0);
      await expect(tv.locator('main > header').getByRole('img')).toHaveCount(0);
      await expect(tv.locator('[data-court]')).toHaveCount(6);
      await expect(tv.locator('main > header')).toContainText(tl ? /Pool play · 0 sa 48 laban/ : /Pool play · 0 of 48 matches/);
      const one = tv.getByTestId(`public-match-${ref(picked[0].id)}`);
      await expect(one.getByText(tl ? 'Naglalaro' : 'Playing', { exact: true })).toBeVisible();
      const scoreText = one.getByText('3', { exact: true });
      await expect(scoreText).toBeVisible();
      // Scores 64 px on 720p, 96 px on 1080p; the event title 30 / 45 px.
      expect(await scoreText.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(64);
      expect(await px(scoreText)).toBeGreaterThanOrEqual(60 * scale);
      expect(await px(tv.locator('main h1'))).toBeGreaterThanOrEqual(30 * scale);
      await expect(tv.getByTestId(`public-score-${ref(picked[0].id)}`)).toHaveText('Game 1 · Games 0–0');
      await expect(tv.getByTestId(`public-match-${ref(picked[2].id)}`).getByText(tl ? 'Magsisimula na' : 'Starting soon', { exact: true })).toBeVisible();
      const free = tv.getByRole('article', { name: 'Court 6', exact: true });
      await expect(free.getByText(tl ? 'Bakante' : 'Free', { exact: true })).toBeVisible();
      // Never a dash for a score, on any court.
      for (const court of await tv.locator('[data-court]').all()) await expect(court).not.toContainText('—');
      await expect(tv.locator('main > footer')).toContainText(tl ? 'Susunod ·' : 'Up next ·');
      await expectSlideFits(tv);
      await tv.screenshot({ path: `test-results/t7-tv-courts-${size.width}-${theme}-${locale}.png`, animations: 'disabled' });

      // Now calling (the first and last TV), while Pools shows: the desk's call shows over it and the view stays (UD-12).
      if (n === 0 || n === TV_SIZES.length - 1) {
        await tv.keyboard.press('ArrowRight');
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'pools');
        const { match, court } = calls[n === 0 ? 0 : 1];
        await desk(email, id, 'call', { match: match.id, court });
        const banner = tv.getByRole('region', { name: tl ? 'Tinatawag na' : 'Now calling', exact: true });
        await expect(banner).toBeVisible();
        await expect(banner).toContainText(`${match.name_a} vs ${match.name_b}`);
        await expect(banner).toContainText(tl ? `Pumunta na sa Court ${court}` : `Go to Court ${court}`);
        await expect(tv.locator('[aria-live="polite"]').filter({ has: banner })).toHaveCount(1);
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'pools');
        // The loudest thing on screen: its court number is bigger than a court's score (64 px on 720p).
        expect(await px(banner.getByText(String(court), { exact: true }))).toBeGreaterThan(64 * scale);
        await expectSlideFits(tv);
        await tv.screenshot({ path: `test-results/t7-tv-now-calling-${size.width}-${theme}-${locale}.png`, animations: 'disabled' });
        // After 10 s it hides; the view never changed.
        await tv.clock.runFor(10_000); await expect(banner).toHaveCount(0);
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'pools');
        await tv.keyboard.press('Home');
      }

      // Pools and progress: the stage bar, Live courts, Pools A–D, then E–H.
      await tv.keyboard.press('ArrowRight');
      await expect(indicator(tv)).toHaveText(tl ? 'Mga pool · 1 / 2' : 'Pools · 1 / 2'); await seen();
      // Every stage from the draw setting (8 pools × 1 → Quarterfinal), before the rules are confirmed (20261211120000).
      await expect(tv.getByRole('region', { name: tl ? 'Mga yugto ng tournament' : 'Tournament stages', exact: true }).getByRole('listitem')).toHaveText(['Pool play · 0 / 48', 'Quarterfinal', 'Semifinal', 'Final']);
      await expect(tv.locator('main > footer')).toContainText(tl ? 'Top 1 ng bawat pool ang papasok sa Quarterfinal' : 'Top 1 of each pool advance to the Quarterfinal');
      await expect(tv.getByRole('region', { name: tl ? 'Mga laban ngayon' : 'Live courts', exact: true }).getByRole('listitem')).toHaveCount(6);
      for (const pool of ['A', 'B', 'C', 'D']) await expect(tv.getByRole('region', { name: `Pool ${pool}`, exact: true })).toBeVisible();
      // No "1" for every team at 0–0: no place before a finished match.
      await expect(tv.getByRole('region', { name: 'Pool A', exact: true }).getByRole('row').nth(1).getByRole('cell').first()).toHaveText('–');
      await expectSlideFits(tv);
      await tv.screenshot({ path: `test-results/t7-tv-pools-${size.width}-${theme}-${locale}.png`, animations: 'disabled' });
      await tv.keyboard.press('ArrowRight');
      await expect(indicator(tv)).toHaveText(/ · 2 \/ 2$/); await seen();
      for (const pool of ['E', 'F', 'G', 'H']) await expect(tv.getByRole('region', { name: `Pool ${pool}`, exact: true })).toBeVisible();
      await expectSlideFits(tv);

      // Follow on your phone: a QR about half the screen tall, the canonical short link (never 127.0.0.1) and one line.
      await tv.keyboard.press('ArrowRight');
      await expect(tv.locator('main')).toHaveAttribute('data-view', 'qr'); await seen();
      await expect(tv.getByRole('navigation', { name: tl ? 'Mga control ng TV' : 'TV controls' }).getByRole('button', { name: tl ? 'I-follow sa phone' : 'Follow on your phone', exact: true })).toHaveAttribute('aria-pressed', 'true');
      const follow = tv.getByRole('region', { name: tl ? 'I-follow sa phone' : 'Follow on your phone', exact: true });
      const qr = follow.locator('[role="img"]');
      await expect(qr).toBeVisible();
      expect(await px(qr)).toBeGreaterThanOrEqual(size.height * 0.42);
      await expect(follow.getByText(canonical, { exact: true })).toBeVisible();
      await expect(follow).toContainText(tl ? 'Live na score, court at standings sa phone mo. Walang sign-in.' : 'Live scores, courts and standings on your phone. No sign-in.');
      await expectSlideFits(tv);
      await tv.screenshot({ path: `test-results/t7-tv-qr-${size.width}-${theme}-${locale}.png`, animations: 'disabled' });
      // No bracket yet: → goes back to Courts; ← from Courts goes to the last view.
      await tv.keyboard.press('ArrowRight');
      await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts'); await seen();
      expect(order(views)).toEqual(['courts', 'pools', 'qr', 'courts']);
      await tv.keyboard.press('ArrowLeft');
      await expect(tv.locator('main')).toHaveAttribute('data-view', 'qr');

      // The TV has no theme or language switch: the board's display decides (UD-9).
      const controls = tv.getByRole('navigation', { name: tl ? 'Mga control ng TV' : 'TV controls' });
      await expect(controls.locator('[data-theme-toggle]')).toHaveCount(0);
      await expect(controls.getByRole('radiogroup')).toHaveCount(0);
    } finally { await context.close(); }
  }
});
