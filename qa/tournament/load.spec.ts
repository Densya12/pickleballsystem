import { expect, test, type Request as PWRequest } from '@playwright/test';
import { setTimeout as pause } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';
import { cpus, totalmem, platform } from 'node:os';
import { makePlatformAdmin } from '../../e2e/support/db';
import { signInFrom, uniqueEmail } from '../../e2e/support/organizer';
import { assertLocal, deskState, group, op, percentile, publish, ref, seed } from './support';

type Viewer = { requests: number; errors: number; snapshots: number; unchanged: number; sawChange: boolean; latencies: number[] };
const counts = (process.env.T6_VIEWERS ?? '10,50,100').split(',').map(Number);
const seconds = Number(process.env.T6_SECONDS ?? 30);
if (!counts.length || counts.some(n => !Number.isInteger(n) || n < 2 || n > 500) || !Number.isInteger(seconds) || seconds < 20 || seconds > 600) throw new Error('Use T6_VIEWERS=10,50,100 (2–500) and T6_SECONDS=30 (20–600).');

for (const viewers of counts) test(`T6 spectator load: ${viewers} viewers for ${seconds}s`, async ({ page, browser, baseURL }, info) => {
  test.setTimeout((seconds + 180) * 1000); // Include setup/drain beyond the requested active window.
  assertLocal(baseURL);
  const email = uniqueEmail('t6-load-admin'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await seed(email), path = await publish(email, id);
  const contexts = await Promise.all([0, 1, 2, 3].map(i => browser.newContext(i === 3 ? { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false } : { viewport: { width: 390, height: 844 } })));
  const [s1, s2, phone, tv] = await Promise.all(contexts.map(c => c.newPage()));
  const audience: Viewer[] = Array.from({ length: viewers }, () => ({ requests: 0, errors: 0, snapshots: 0, unchanged: 0, sawChange: false, latencies: [] }));
  const render = { phone: [] as number[], tv: [] as number[], desk: [] as number[] }, scoreWrites: number[] = [];
  const failures: string[] = [], backendErrors: string[] = [], browserWork: Promise<void>[] = [];
  const browserInFlight: Map<PWRequest, number>[] = [];
  let start = 0, end = 0;
  try {
    const emails = [uniqueEmail('t6-load-s1'), uniqueEmail('t6-load-s2')]; await Promise.all([signInFrom(s1, '/tournaments', emails[0]), signInFrom(s2, '/tournaments', emails[1])]);
    const matches = (await deskState(email, id)).fixtures.filter(m => m.round_number === 1).slice(0, 2);
    for (let i = 0; i < 2; i++) { await op(email, id, 'assign', { court: i + 1, email: emails[i] }); await op(email, id, 'call', { match: matches[i].id, court: i + 1 }); }
    await Promise.all([s1.goto(`/tournaments/${id}`), s2.goto(`/tournaments/${id}`)]);
    await Promise.all([s1, s2].map((s, i) => group(s, matches[i]).getByRole('button', { name: 'Start play', exact: true }).click()));
    for (let i = 0; i < 2; i++) await expect(group([s1, s2][i], matches[i]).getByText('Playing', { exact: true })).toBeVisible();
    const record = (v: Viewer, ms: number, body: { kind?: string; board?: { matches?: { games: { a: number }[] }[] } }, error = false) => {
      v.requests++; v.latencies.push(ms);
      if (error) v.errors++;
      else if (body.kind === 'unchanged') v.unchanged++;
      else if (body.kind === 'snapshot') { v.snapshots++; if (body.board?.matches?.some(m => m.games.some(g => g.a > 0))) v.sawChange = true; }
      else v.errors++;
    };
    [phone, tv].forEach((screen, i) => {
      const times = new Map<PWRequest, number>(); browserInFlight.push(times);
      screen.on('request', request => { if (request.url().includes(`${path}/data?`) && start && Date.now() < end) times.set(request, Date.now()); });
      screen.on('requestfailed', request => { const at = times.get(request); if (at) { times.delete(request); record(audience[i], Date.now() - at, {}, true); } });
      screen.on('response', response => {
        const at = times.get(response.request()); if (!at) return; times.delete(response.request());
        browserWork.push((async () => { try { const body = await response.json(); record(audience[i], Date.now() - at, body, !response.ok()); } catch { record(audience[i], Date.now() - at, {}, true); } })());
      });
      screen.on('pageerror', error => failures.push(`${i === 0 ? 'phone' : 'tv'}: ${error.message}`));
    });
    await Promise.all([phone.goto(path), tv.goto(`${path}/tv`), page.goto(`/admin/tournaments/${id}/desk`)]);
    await Promise.all([phone, tv].map(screen => expect(screen.getByRole('status')).toHaveText('Updates connected')));
    const initial = await (await fetch(`${baseURL}${path}/data`, { redirect: 'error' })).json();
    start = Date.now(); end = start + seconds * 1000;
    // Real phone + TV account for two viewers. The remaining viewers run the same closed-loop cadence.
    const clients = audience.slice(2).map(async (v, index) => {
      let known = initial.version;
      await pause((index * 37) % 2000);
      while (Date.now() < end) {
        const at = Date.now();
        try {
          const response = await fetch(`${baseURL}${path}/data?known=${known}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
          const body = await response.json();
          record(v, Date.now() - at, body, !response.ok);
          if (!response.ok) backendErrors.push(`App HTTP ${response.status}`);
          if (response.ok && body.kind === 'snapshot') known = body.version;
        } catch (e) { record(v, Date.now() - at, {}, true); backendErrors.push(String(e)); }
        await pause(Math.min(2000, Math.max(0, end - Date.now())));
      }
    });
    const mutations = (async () => {
      await pause(2500);
      for (let point = 1; Date.now() < end - 6000; point++) {
        await Promise.all([s1, s2].map(async (scorer, i) => {
          const accepted = scorer.waitForResponse(r => r.url().includes('/rpc/tournament_score') && r.request().postDataJSON()?.p_kind === 'point');
          const expectedPoint = point % 2;
          const began = Date.now(); await group(scorer, matches[i]).getByRole('button', { name: `${expectedPoint ? 'Add 1 point' : 'Correct −1 point'}: ${matches[i].name_a}`, exact: true }).click();
          const response = await accepted; await response.finished();
          expect(response.ok()).toBe(true); const at = Date.now(); scoreWrites.push(at - began);
          await Promise.all([[phone, 'phone'], [tv, 'tv'], [page, 'desk']].map(async ([screen, label]) => {
            try {
              const view = screen as typeof phone;
              if (label === 'desk') {
                await expect(view.getByTestId(`score-${matches[i].id}-0`)).toHaveText(`Game 1: ${expectedPoint} – 0`, { timeout: 10000 });
              } else {
                await expect(view.getByTestId(`public-match-${ref(matches[i].id)}`).locator('[data-score-tone]')).toHaveText([String(expectedPoint), '0'], { timeout: 10000 });
              }
              render[label as 'phone' | 'tv' | 'desk'].push(Date.now() - at);
            }
            catch { failures.push(`${label}: accepted score ${point} on court ${i + 1} was not rendered`); }
          }));
        }));
        await pause(Math.min(4000, Math.max(0, end - Date.now())));
      }
    })();
    await Promise.all([...clients, mutations, pause(seconds * 1000)]);
    await expect.poll(() => browserInFlight.every(m => m.size === 0), { timeout: 15000 }).toBe(true);
    await Promise.all(browserWork);
    const activeSeconds = seconds, drainedSeconds = (Date.now() - start) / 1000;
    const all = audience.flatMap(v => v.latencies), requests = audience.reduce((n, v) => n + v.requests, 0), errors = audience.reduce((n, v) => n + v.errors, 0);
    // Independent database read verifies that load did not lose any accepted score.
    const saved = await deskState(email, id);
    for (const m of matches) expect(saved.fixtures.find(f => f.id === m.id)?.games[0].a).toBe((scoreWrites.length / 2) % 2);
    for (const screen of [phone, tv]) expect(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
    await tv.screenshot({ path: info.outputPath('tv.png'), animations: 'disabled' });
    const summary = (a: number[]) => ({ samples: a.length, p50ms: percentile(a, .5), p95ms: percentile(a, .95), maxMs: a.length ? Math.max(...a) : null });
    const report = { viewers, successfulViewers: audience.filter(v => v.requests && !v.errors && v.sawChange && v.unchanged).length,
      syntheticViewers: viewers - 2, browserViewers: 2, operatorBrowsers: 3, activeSeconds, drainedSeconds,
      requests, requestsPerSecond: requests / activeSeconds, errors, errorRate: requests ? errors / requests : 1,
      snapshots: audience.reduce((n, v) => n + v.snapshots, 0), unchanged: audience.reduce((n, v) => n + v.unchanged, 0),
      response: summary(all), acceptedScoreToRender: { phone: summary(render.phone), tv: summary(render.tv), desk: summary(render.desk) }, scoreAction: summary(scoreWrites),
      failures, backendErrors, environment: { platform: platform(), cpu: cpus()[0]?.model, cores: cpus().length, ramGB: Math.round(totalmem() / 2 ** 30), node: process.version, app: baseURL, localOnly: true },
      scorePattern: 'Both scorer phones alternate +1 and correction -1 on side A; bounded scores permit longer runs',
      cadence: '2 seconds after each response; synthetic starts staggered over first 2 seconds; includes unchanged and changing versions; initial navigation/warmup excluded', audience };
    await writeFile(info.outputPath('load.json'), JSON.stringify(report, null, 2)); await info.attach('load', { body: JSON.stringify(report), contentType: 'application/json' });
    console.log('T6 LOAD', JSON.stringify({ ...report, audience: undefined }));
    expect(errors).toBe(0); expect(failures).toEqual([]); expect(report.successfulViewers).toBe(viewers);
    expect(report.unchanged).toBeGreaterThan(0); expect(report.snapshots).toBeGreaterThan(0); expect(scoreWrites.length).toBeGreaterThanOrEqual(4);
  } finally { await Promise.all(contexts.map(c => c.close())); }
});
