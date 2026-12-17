import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { localAdminRpc, sqlLiteral as q } from '../../e2e/support/tournament';
import { makePlatformAdmin } from '../../e2e/support/db';
import { signInFrom, uniqueEmail } from '../../e2e/support/organizer';
import { advancement, assertLocal, confirmBracket, confirmRules, deskState, op, play, plus, ref, review, visible } from './support';
import type { PublicBoard } from '../../src/lib/tournament/public-board/types';
import type { DeskMatch } from '../../src/lib/tournament/desk';

test('T6: 32-team normal-screen rehearsal, 48 pool + 15 knockout fixtures, independent standings and champion', async ({ page, browser, baseURL }, info) => {
  assertLocal(baseURL);
  const began = Date.now(), email = uniqueEmail('t6-desk'); makePlatformAdmin(email);
  await signInFrom(page, '/admin/tournaments', email);
  const name = `T6 COMPRESSED TEST — 32 teams ${Date.now()}`;
  // "New tournament" (the + icon button) opens a short sheet; the draft opens on its home.
  await page.getByRole('button', { name: 'New tournament', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'New tournament draft' });
  await sheet.getByLabel('Tournament name', { exact: true }).fill(name);
  await sheet.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  const home = `/admin/tournaments/${id}`;
  // Teams: Paste a list, preview, Save 32 teams (T7 step 13; same import RPC).
  const roster = Array.from({ length: 32 }, (_, i) => `T6 Barangay ${String(i + 1).padStart(2, '0')} | Dummy ${i + 1} A | Dummy ${i + 1} B`).join('\n');
  await page.getByRole('link', { name: 'Add teams', exact: true }).click();
  await page.getByRole('tab', { name: 'Paste', exact: true }).click();
  await page.getByLabel('Roster text', { exact: true }).fill(roster);
  await page.getByRole('button', { name: 'Preview roster', exact: true }).click();
  await expect(page.getByRole('form', { name: 'Check the teams' }).getByText('32 teams · 64 players · 0 problems', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save 32 teams', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Teams · 32 teams', exact: true })).toBeVisible();
  // Draw: 8 pools, 2 advancing, enter the dummy bowl order, then lock.
  await page.goto(`${home}/draw`);
  await page.getByRole('spinbutton', { name: 'Number of pools', exact: true }).fill('8');
  await page.getByRole('spinbutton', { name: 'Teams advancing per pool', exact: true }).fill('2');
  await page.getByRole('button', { name: 'Enter the bowl draw', exact: true }).click();
  for (const row of roster.split('\n')) await page.getByRole('button', { name: `Place ${row.split(' | ')[0]}`, exact: true }).click();
  await expect(visible(page.getByRole('status')).filter({ hasText: 'placed' })).toHaveText('32/32 placed');
  await page.getByRole('button', { name: 'Review the draw', exact: true }).click();
  await page.getByRole('button', { name: 'Lock the draw', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lock this draw?' }).getByRole('button', { name: 'Confirm and lock draw', exact: true }).click();
  await expect(page.getByRole('link', { name: /Confirm the knockout rules/ }).filter({ visible: true })).toBeVisible();
  await page.goto(home);
  await expect(visible(page.getByText('Set the scoring rules before the first match.', { exact: true }))).toBeVisible();
  // Setup (T7 step 8): Custom scoring 3 / win by 1 / 1 game, no rest, 2 courts.
  await page.goto(`${home}/setup/scoring`);
  await page.getByRole('radio', { name: /^Custom/ }).check();
  for (const [label, value] of [['Points to win a game', '3'], ['Win by', '1'], ['Games to win the match', '1']]) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel('Organizers confirmed these rules').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.goto(`${home}/setup/rest`);
  await page.getByRole('radio', { name: 'No rest', exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(visible(page.getByRole('status')).filter({ hasText: 'Rest time saved.' })).toBeVisible();
  await page.goto(`${home}/setup/courts`);
  const courtCount = async () => Number(/\d+/.exec((await visible(page.locator('main output')).first().textContent()) ?? '')?.[0]);
  for (let i = 0; i < 64 && (await courtCount()) !== 2; i++)
    await page.getByRole('button', { name: (await courtCount()) < 2 ? 'More courts' : 'Fewer courts', exact: true }).click();
  expect(await courtCount()).toBe(2);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(visible(page.getByRole('status')).filter({ hasText: 'Court settings saved.' })).toBeVisible();
  const settings = await deskState(email, id);
  expect([settings.court_count, settings.rest, settings.points, settings.margin, settings.needed, settings.confirmed]).toEqual([2, 0, 3, 1, 1, true]);
  // Arrivals (T7 step 10): every team marked here, one checkbox each.
  await page.goto(`${home}/desk/arrivals`);
  for (const team of settings.teams) await visible(page.getByRole('button', { name: `All here: ${team.name}`, exact: true })).click();
  await expect.poll(async () => (await deskState(email, id)).teams.filter(t => t.arrived).length).toBe(32);
  const initial = await advancement(email, id), initialDesk = await deskState(email, id);
  // T7: the knockout rules are confirmed in Standings › Confirm knockout, after pool play.
  expect(initial.rules_confirmed).toBe(false);
  expect(initial.pools).toHaveLength(8); expect(initial.matches).toHaveLength(48);
  for (const pool of initial.pools) {
    expect(pool.rows).toHaveLength(4);
    const members = pool.rows.map(r => r.team), matches = initialDesk.fixtures.filter(m => m.pool_number === pool.number);
    const expectedPairs = members.flatMap((a, i) => members.slice(i + 1).map(b => [a, b].sort().join('/'))).sort();
    expect(matches.map(m => [m.team_a, m.team_b].sort().join('/')).sort()).toEqual(expectedPairs);
    for (let round = 1; round <= 3; round++) expect(new Set(matches.filter(m => m.round_number === round).flatMap(m => [m.team_a, m.team_b])).size).toBe(4);
  }
  const contexts = await Promise.all([0, 1, 2, 3].map(i => browser.newContext(i === 3 ? { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false } : { viewport: { width: 390, height: 844 } })));
  const [s1, s2, phone, tv] = await Promise.all(contexts.map(c => c.newPage()));
  const ledger: { id: string; a: string; b: string; winner: string; side: 'a' | 'b'; stage: string }[] = [];
  try {
    const emails = [uniqueEmail('t6-scorer1'), uniqueEmail('t6-scorer2')];
    await Promise.all([signInFrom(s1, '/tournaments', emails[0]), signInFrom(s2, '/tournaments', emails[1])]);
    // Setup › Scorers (PD-9): one email per court.
    await page.goto(`/admin/tournaments/${id}/setup/scorers`);
    for (let i = 0; i < 2; i++) {
      const row = visible(page.getByRole('listitem', { name: `Court ${i + 1}`, exact: true }));
      await row.getByRole('button', { name: 'Assign', exact: true }).click();
      await row.getByLabel('Scorer’s email').fill(emails[i]);
      await row.getByRole('button', { name: 'Save scorer', exact: true }).click();
      await expect(row).toContainText(emails[i]);
      await expect.poll(async () => (await deskState(email, id)).assignments.length).toBe(i + 1);
    }
    // Board page (T7 step 14): the Published switch saves at once; the QR sits in its own sheet.
    await page.goto(`/admin/tournaments/${id}/board`); await page.getByRole('switch', { name: 'Published', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Board published.' })).toBeVisible();
    await page.getByRole('button', { name: 'Show QR code', exact: true }).click();
    const qr = page.getByRole('dialog', { name: 'Board QR code', exact: true });
    await expect(qr.getByRole('img', { name: 'Scan to open the public tournament board', exact: true })).toBeVisible();
    await qr.getByRole('button', { name: 'Close', exact: true }).click();
    const path = new URL((await page.getByRole('link', { name: 'Open TV view (opens in a new tab)', exact: true }).getAttribute('href'))!).pathname.replace(/\/tv$/, '');
    await Promise.all([s1.goto(`/tournaments/${id}`), s2.goto(`/tournaments/${id}`), phone.goto(path), tv.goto(`${path}/tv`)]);
    async function runStage(pool: boolean) {
      let firstBatch = true;
      for (;;) {
        const state = await deskState(email, id);
        const scheduled = state.fixtures.filter(m => (m.stage === 'pool') === pool && m.status === 'scheduled' && !m.ineligible);
        if (!scheduled.length) { expect(state.fixtures.filter(m => (m.stage === 'pool') === pool && m.status !== 'finished')).toHaveLength(0); break; }
        const first = scheduled[0], batch = [first];
        const second = scheduled.find(m => ![first.team_a, first.team_b].includes(m.team_a) && ![first.team_a, first.team_b].includes(m.team_b));
        if (second) batch.push(second);
        if (firstBatch) {
          // Courts (T7 step 9): ⋯ More › Choose another match › Call to Court N, for the planned match.
          await page.goto(`/admin/tournaments/${id}/desk`);
          for (let i = 0; i < batch.length; i++) {
            const court = visible(page.getByRole('region', { name: `Court ${i + 1}`, exact: true }));
            const choose = page.getByRole('dialog', { name: `Court ${i + 1}`, exact: true });
            const pick = court.getByRole('button', { name: 'Choose match', exact: true });
            if (await pick.isVisible()) await pick.click();
            else { await court.getByRole('button', { name: `More for Court ${i + 1}`, exact: true }).click(); await choose.getByRole('button', { name: 'Choose another match', exact: true }).click(); }
            await choose.locator('li').filter({ hasText: batch[i].name_a }).filter({ hasText: batch[i].name_b }).getByRole('button', { name: `Call to Court ${i + 1}`, exact: true }).click();
            await expect(court).toHaveAttribute('data-state', 'called');
            expect((await deskState(email, id)).fixtures.find(f => f.id === batch[i].id)?.status).toBe('called');
          }
          firstBatch = false;
        } else for (let i = 0; i < batch.length; i++) await op(email, id, 'call', { match: batch[i].id, court: i + 1 });
        await Promise.all(batch.map(async (m, i) => {
          const side = m.name_a.localeCompare(m.name_b) < 0 ? 'a' : 'b';
          await play([s1, s2][i], m, side);
          ledger.push({ id: m.id, a: m.team_a, b: m.team_b, winner: side === 'a' ? m.team_a : m.team_b, side, stage: m.stage ?? 'pool' });
        }));
      }
    }
    await runStage(true);
    // Standings › Confirm knockout (T7 step 12), step 1: the rules. Qualifiers are computed once they're confirmed.
    await confirmRules(page, id, 'T6 COMPRESSED TEST ONLY: one game to 3, margin 1, zero rest. Not approved event rules.');
    expect((await advancement(email, id)).rules_confirmed).toBe(true);
    const pools = await advancement(email, id);
    // Independent arithmetic from our planned ledger. No production ranking/generation helper is imported.
    for (const pool of pools.pools) {
      const ordered = [...pool.rows].sort((a, b) => a.name.localeCompare(b.name));
      for (const [i, row] of ordered.entries()) {
        const games = ledger.filter(g => g.stage === 'pool' && [g.a, g.b].includes(row.team));
        const wins = games.filter(g => g.winner === row.team).length;
        expect({ played: row.played, wins: row.wins, losses: row.losses, scored: row.scored, conceded: row.conceded, rank: row.rank, unresolved: row.unresolved })
          .toEqual({ played: 3, wins, losses: 3 - wins, scored: wins * 3, conceded: (3 - wins) * 3, rank: i + 1, unresolved: false });
      }
      expect(pools.qualifiers.filter(q => q.pool === pool.number).map(q => q.team)).toEqual(ordered.slice(0, 2).map(r => r.team));
    }
    // Steps 2 and 3: the suggested cross-pool seeds, then the review.
    await confirmBracket(page, 'T6 test: independently checked 48 results and 16 qualifiers');
    await runStage(false);
    const final = await advancement(email, id);
    expect(ledger.filter(g => g.stage === 'pool')).toHaveLength(48); expect(ledger.filter(g => g.stage !== 'pool')).toHaveLength(15);
    expect(final.matches).toHaveLength(63); expect(final.nodes).toHaveLength(15);
    expect(final.matches.every(m => m.status === 'finished')).toBe(true);
    for (const m of final.matches) expect(m.winner).toBe(ledger.find(g => g.id === m.id)!.winner);
    const names = new Map(final.pools.flatMap(p => p.rows.map(r => [r.team, r.name] as const)));
    expect(names.get(final.champion!)).toBe('T6 Barangay 01');
    for (const n of final.nodes) {
      expect(n.settled).toBe(true);
      for (const [source, actual] of [[n.source_a, n.team_a], [n.source_b, n.team_b]] as const)
        if (source?.node) expect(actual).toBe(final.nodes.find(parent => parent.id === source.node)!.winner);
    }
    await expect(phone.getByText('Champion: T6 Barangay 01', { exact: true })).toBeVisible();
    await expect(tv.getByText('Champion: T6 Barangay 01', { exact: true })).toBeVisible();
    const publicData = (await (await phone.request.get(`${path}/data`)).json()).board as PublicBoard;
    expect(publicData.matches).toHaveLength(63); expect(publicData.champion).toBe(ref(final.champion!));
    for (const m of publicData.matches) expect(m.winner).toBe(ref(ledger.find(g => ref(g.id) === m.ref)!.winner));
    // T7 phone board: Latest results sit under Courts.
    await expect(phone.getByRole('region', { name: 'Latest results', exact: true }).getByText('Match winner: T6 Barangay 01', { exact: true }).first()).toBeVisible();
    const report = { event: id, roster: 32, poolFixtures: 48, knockoutFixtures: 15, qualifiers: 16, champion: 'T6 Barangay 01', elapsedSeconds: (Date.now() - began) / 1000, rules: 'COMPRESSED TEST ONLY: 1 game to 3, margin 1, zero rest', independentLedger: ledger };
    await writeFile(info.outputPath('rehearsal.json'), JSON.stringify(report, null, 2)); await info.attach('rehearsal', { body: JSON.stringify(report), contentType: 'application/json' });
    console.log('T6 REHEARSAL', JSON.stringify({ ...report, independentLedger: undefined }));
  } finally { await Promise.all(contexts.map(c => c.close())); }
});

test('T6: queued points survive reload; revoked replay remains blocked after reassignment', async ({ page, browser, baseURL }) => {
  assertLocal(baseURL);
  const email = uniqueEmail('t6-recovery-admin'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const { seed, score } = await import('./support');
  const id = await seed(email, 4, 1, 1, 3), context = await browser.newContext(), scorer = await context.newPage();
  try {
    const who = uniqueEmail('t6-offline'); await signInFrom(scorer, '/tournaments', who);
    await op(email, id, 'assign', { court: 1, email: who }); const m = (await deskState(email, id)).fixtures[0];
    const beforeCalls = await deskState(email, id), overlap = beforeCalls.fixtures.find(f => f.id !== m.id && [f.team_a, f.team_b].includes(m.team_a))!;
    const calls = await Promise.allSettled([m, overlap].map((f, i) => localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${beforeCalls.revision},'call',${q(JSON.stringify({ match: f.id, court: i + 1 }))}::jsonb))`)));
    expect(calls.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const reserved = (await deskState(email, id)).fixtures.filter(f => f.status === 'called'); expect(reserved).toHaveLength(1);
    await op(email, id, 'cancel', { match: reserved[0].id });
    await op(email, id, 'call', { match: m.id, court: 1 }); await scorer.goto(`/tournaments/${id}?court=1`);
    // T7 scorer screen (step 11): one court, big buttons named by team and score.
    await expect(scorer.getByRole('heading', { level: 1, name: 'Court 1' })).toBeVisible();
    await scorer.getByRole('button', { name: 'Start match', exact: true }).click(); await expect(plus(scorer, m.name_a, 0)).toBeVisible();
    await context.setOffline(true); await plus(scorer, m.name_a, 0).click();
    await expect(scorer.getByText('1 point not sent yet', { exact: true })).toBeVisible();
    // Re-enable document navigation, but keep score delivery unavailable while reloading.
    // A fully offline hard reload cannot fetch this app's HTML: there is no offline page cache.
    await context.route('**/rest/v1/rpc/tournament_score', route => route.abort('internetdisconnected'));
    await context.setOffline(false); await scorer.reload();
    await expect(scorer.getByText('1 point not sent yet', { exact: true })).toBeVisible();
    await expect(plus(scorer, m.name_a, 1)).toHaveAttribute('data-unsent', 'true');
    expect((await deskState(email, id)).fixtures.find(f => f.id === m.id)?.games).toEqual([{ a: 0, b: 0 }]);
    await context.unrouteAll();
    await expect(scorer.getByText('1 point not sent yet', { exact: true })).toHaveCount(0);
    await expect(plus(scorer, m.name_a, 1)).not.toHaveAttribute('data-unsent');
    await expect.poll(async () => (await deskState(email, id)).fixtures.find(f => f.id === m.id)?.games).toEqual([{ a: 1, b: 0 }]);
    await context.setOffline(true); await plus(scorer, m.name_a, 1).click();
    await op(email, id, 'assign', { court: 1, email: '' }); await context.setOffline(false);
    await expect(scorer.getByText('Access is unavailable or was revoked. Pending score actions have stopped.')).toBeVisible();
    expect((await deskState(email, id)).fixtures.find(f => f.id === m.id)?.games).toEqual([{ a: 1, b: 0 }]);
    await op(email, id, 'assign', { court: 1, email: who }); await scorer.reload();
    // The revoked point stays stopped after reassignment: said in words, with the saved score shown.
    await expect(scorer.getByText('1 point from this phone wasn’t saved because the desk changed the score. The score shown is the saved one. Check it and add the points again if they’re missing.')).toBeVisible();
    await expect(plus(scorer, m.name_a, 1)).toBeDisabled();
    await scorer.getByRole('button', { name: 'Show the saved score', exact: true }).click();
    await expect(scorer.getByText(/wasn’t saved because the desk changed the score/)).toHaveCount(0);
    await expect(plus(scorer, m.name_a, 1)).toBeEnabled();
    expect((await deskState(email, id)).fixtures.find(f => f.id === m.id)?.games).toEqual([{ a: 1, b: 0 }]);
    // The next intentional action is authorized again, without resurrecting the revoked queued point.
    const saved = await score(who, id, m.id, 'point', { side: 'b', delta: 1 }); expect(saved.games).toEqual([{ a: 1, b: 1 }]);
  } finally { await context.close(); }
});

test('T6: actual third-place contest uses semifinal losers, independent of the final', async ({ page, browser, baseURL }) => {
  assertLocal(baseURL);
  const { seed, score, publish } = await import('./support');
  const email = uniqueEmail('t6-bronze'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await seed(email, 8, 4, 1, 3);
  async function finish(mid: string, court: number, side: 'a' | 'b' = 'a') {
    await op(email, id, 'call', { match: mid, court }); await score(email, id, mid, 'start');
    for (let n = 0; n < 3; n++) await score(email, id, mid, 'point', { side, delta: 1 });
    return score(email, id, mid, 'finalize');
  }
  for (const m of (await deskState(email, id)).fixtures) await finish(m.id, 1);
  await confirmRules(page, id, 'T6 separate bronze exercise — provisional test rules', async () => { await visible(page.getByLabel('Play a match for third place')).check(); });
  expect((await advancement(email, id)).rules.third_place).toBe(true);
  await confirmBracket(page, 'T6 separate bronze exercise — provisional test rules');
  const semis = (await deskState(email, id)).fixtures.filter(m => m.stage === 'semifinal');
  // Calls use event revisions; accepted results on different courts can finalize concurrently.
  const completed = [];
  for (let i = 0; i < semis.length; i++) completed.push(await finish(semis[i].id, i + 1));
  const medals = (await deskState(email, id)).fixtures;
  const final = medals.find(m => m.stage === 'final')!, bronze = medals.find(m => m.stage === 'third_place')!;
  expect([final.team_a, final.team_b].sort()).toEqual(completed.map(m => m.winner!).sort());
  expect([bronze.team_a, bronze.team_b].sort()).toEqual(completed.map(m => m.winner === m.team_a ? m.team_b : m.team_a).sort());
  await finish(final.id, 1); await finish(bronze.id, 2, 'b');
  const state = await advancement(email, id); expect(state.champion).toBe(final.team_a); expect(state.matches.find(m => m.id === bronze.id)?.winner).toBe(bronze.team_b);
  const path = await publish(email, id), context = await browser.newContext(), phone = await context.newPage();
  try {
    // T7 phone board: rounds side by side; the third-place contest is its own card.
    await phone.goto(path); await phone.getByRole('tab', { name: 'Bracket', exact: true }).click();
    await expect(phone.getByRole('region', { name: 'Bracket', exact: true }).getByText('Third place · 2', { exact: true })).toBeVisible();
    const data = (await (await phone.request.get(`${path}/data`)).json()).board as PublicBoard;
    expect(data.matches.filter(m => m.stage !== 'pool')).toHaveLength(4); expect(data.matches.find(m => m.stage === 'third_place')?.winner).toBe(ref(bronze.team_b));
  } finally { await context.close(); }
});

test('T6: exact circular ties remain public until explicit director decisions settle qualification', async ({ page, browser, baseURL }) => {
  assertLocal(baseURL);
  const { seed, score, publish } = await import('./support');
  const email = uniqueEmail('t6-ties'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await seed(email, 6, 2, 1, 3), initial = await advancement(email, id);
  for (const m of (await deskState(email, id)).fixtures) {
    const ids = initial.pools.find(p => p.number === m.pool_number)!.rows.sort((a, b) => a.name.localeCompare(b.name)).map(r => r.team);
    const winner = (ids.indexOf(m.team_a) + 1) % 3 === ids.indexOf(m.team_b) ? m.team_a : m.team_b;
    await op(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start');
    for (let n = 0; n < 3; n++) await score(email, id, m.id, 'point', { side: winner === m.team_a ? 'a' : 'b', delta: 1 });
    await score(email, id, m.id, 'finalize');
  }
  await confirmRules(page, id, 'T6 exact circular-tie test and explicit director review');
  expect((await advancement(email, id)).qualification_issue).toBe('pool_unsettled');
  const path = await publish(email, id), context = await browser.newContext(), phone = await context.newPage();
  try {
    await phone.goto(path); await phone.getByRole('tab', { name: 'Pools', exact: true }).click();
    await expect(phone.getByText('Unresolved tie — director decision required', { exact: true })).toHaveCount(6);
    // Standings › Exceptions › Pool A/B · Tie order (T7 step 12), each a reviewed change.
    await page.goto(`/admin/tournaments/${id}/standings/exceptions`);
    for (let pool = 1; pool <= 2; pool++) {
      const detail = visible(page.locator('details').filter({ hasText: `Pool ${'AB'[pool - 1]} · Tie order` }));
      await detail.locator('summary').click();
      const ordered = [...initial.pools.find(p => p.number === pool)!.rows].sort((a, b) => a.name.localeCompare(b.name));
      for (let i = 0; i < ordered.length; i++) await detail.getByLabel(`Position ${i + 1}`, { exact: true }).selectOption(ordered[i].team);
      await review(detail, 'T6 exact circular-tie test and explicit director review', 'Preview tie order', 'Confirm tie order');
      await expect.poll(async () => (await advancement(email, id)).audit.filter(a => a.payload.kind === 'order').length).toBe(pool);
    }
    const saved = await advancement(email, id);
    expect(saved.qualification_issue).toBeNull(); expect(saved.qualifiers.map(q => q.name)).toEqual(['T6 Barangay 01', 'T6 Barangay 04']);
    await expect(phone.getByText('Unresolved tie — director decision required', { exact: true })).toHaveCount(0);
    await expect(phone.getByText('Qualifies', { exact: true })).toHaveCount(2);
    expect(saved.audit.filter(a => a.payload.kind === 'order')).toHaveLength(2);
  } finally { await context.close(); }
});

test('T6: qualifier-changing corrections cancel unstarted calls and require director retention after play starts', async ({ page, baseURL }) => {
  assertLocal(baseURL);
  const { seed, score } = await import('./support');
  const email = uniqueEmail('t6-correct'); makePlatformAdmin(email); await signInFrom(page, '/admin/tournaments', email);
  const id = await seed(email, 4, 2, 1, 3), poolMatches = (await deskState(email, id)).fixtures;
  for (const m of poolMatches) {
    await op(email, id, 'call', { match: m.id, court: 1 }); await score(email, id, m.id, 'start');
    for (let n = 0; n < 3; n++) await score(email, id, m.id, 'point', { side: 'a', delta: 1 }); await score(email, id, m.id, 'finalize');
  }
  await confirmRules(page, id, 'T6 correction impact test — provisional test settings');
  await confirmBracket(page, 'T6 correction impact test — provisional test settings');
  let final = (await deskState(email, id)).fixtures.find(m => m.stage === 'final')!;
  await op(email, id, 'call', { match: final.id, court: 1 });
  // Match details › Fix result (T7 step 9): with a knockout, a fix goes through the reviewed preview.
  const fix = visible(page.getByRole('region', { name: 'Fix result', exact: true }));
  async function setScore(m: DeskMatch, a: number, b: number) {
    await page.goto(`/admin/tournaments/${id}/matches/${m.id}`);
    await expect(fix).toBeVisible();
    const now = (await deskState(email, id)).fixtures.find(f => f.id === m.id)!.games[0];
    for (const [side, name, target] of [['a', m.name_a, a], ['b', m.name_b, b]] as const)
      for (let n = now[side]; n !== target; n += n < target ? 1 : -1)
        await fix.getByRole('button', { name: `${n < target ? 'More' : 'Fewer'} points for ${name}, game 1`, exact: true }).click();
  }
  await setScore(poolMatches[0], 0, 3);
  await review(fix, 'T6: correct source before downstream play', 'Preview the change', 'Save fixed result');
  await expect.poll(async () => (await deskState(email, id)).fixtures.find(m => m.id === poolMatches[0].id)?.winner).toBe(poolMatches[0].team_b);
  final = (await deskState(email, id)).fixtures.find(m => m.stage === 'final')!;
  expect(final.status).toBe('scheduled'); expect(final.needs_review).toBe(true);
  expect([final.team_a, final.team_b]).toContain(poolMatches[0].team_b);
  // Standings › Exceptions › Matches to review: the changed final is acknowledged before it can be called.
  await page.goto(`/admin/tournaments/${id}/standings/exceptions`);
  await review(visible(page.getByRole('region', { name: 'Matches to review', exact: true })), 'T6: updated final participants checked', 'Preview', 'Mark as reviewed');
  await expect.poll(async () => (await deskState(email, id)).fixtures.find(m => m.id === final.id)?.needs_review).toBe(false);
  await op(email, id, 'call', { match: final.id, court: 1 }); await score(email, id, final.id, 'start');
  const started = (await deskState(email, id)).fixtures.find(m => m.id === final.id)!;
  await setScore({ ...poolMatches[0] }, 3, 0);
  // Preview is non-mutating; the guarded confirmation rejects a change to a started contest without a director decision.
  await review(fix, 'T6 director explicitly retains the already-started final', 'Preview the change', 'Save fixed result');
  await expect(fix.getByText('Downstream play has started. Preview and explicitly record a director resolution.', { exact: true })).toBeVisible();
  expect((await deskState(email, id)).fixtures.find(m => m.id === poolMatches[0].id)?.winner).toBe(poolMatches[0].team_b);
  await fix.getByRole('checkbox', { name: /^Record as a director decision/ }).check();
  await review(fix, 'T6 director explicitly retains the already-started final', 'Preview the change', 'Save fixed result');
  await expect.poll(async () => (await deskState(email, id)).fixtures.find(m => m.id === poolMatches[0].id)?.winner).toBe(poolMatches[0].team_a);
  const model = await advancement(email, id), retained = (await deskState(email, id)).fixtures.find(m => m.id === final.id)!;
  expect([retained.team_a, retained.team_b, retained.games, retained.scoring_rules]).toEqual([started.team_a, started.team_b, started.games, started.scoring_rules]);
  expect(model.qualification_resolution?.pending).toBe(false);
  expect(model.qualification_resolution?.expected).not.toEqual(model.qualification_resolution?.retained);
  expect(model.audit.some(a => a.payload.kind === 'correct' && a.payload.args.director)).toBe(true);
  for (let n = 0; n < 3; n++) await score(email, id, final.id, 'point', { side: 'a', delta: 1 }); await score(email, id, final.id, 'finalize');
  expect((await advancement(email, id)).champion).toBe(retained.team_a);
});

test('Quotient rehearsal: point quotient settles a three-way pool tie and selects the qualifiers', async ({ page, baseURL }) => {
  assertLocal(baseURL);
  const { seed, score } = await import('./support');
  const email = uniqueEmail('quotient-rehearsal');
  makePlatformAdmin(email);
  await signInFrom(page, '/admin/tournaments', email);
  const id = await seed(email, 4, 1, 2, 11);
  const { teams, fixtures } = await deskState(email, id);
  const teamIds = [...teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => t.id);
  // A, B, and C each win twice. B has the greater point gap (+9 vs +8),
  // but A's 22/14 beats B's 25/16. C has the highest quotient at 22/11.
  const results = [[0, 1, 3], [1, 2, 0], [2, 0, 0], [0, 3, 0], [1, 3, 5], [2, 3, 0]];
  for (const [winner, loser, lostPoints] of results) {
    const match = fixtures.find(f => [f.team_a, f.team_b].includes(teamIds[winner]) && [f.team_a, f.team_b].includes(teamIds[loser]))!;
    await op(email, id, 'call', { match: match.id, court: 1 });
    const started = await score(email, id, match.id, 'start');
    const side = match.team_a === teamIds[winner] ? 'a' : 'b';
    const points = [...Array<'a' | 'b'>(lostPoints).fill(side === 'a' ? 'b' : 'a'), ...Array<'a' | 'b'>(11).fill(side)];
    const save = (revision: number, kind: string, args: object) =>
      `select public.tournament_score(${q(match.id)},${revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`;
    await localAdminRpc(email, [
      ...points.map((side, i) => save(started.score_revision + i, 'point', { side, delta: 1 })),
      save(started.score_revision + points.length, 'finalize', {}),
    ].join(';\n'));
  }
  const standard = await advancement(email, id);
  expect(standard.pools[0].rows.map(r => r.team)).toEqual([teamIds[2], teamIds[1], teamIds[0], teamIds[3]]);

  const args = q(JSON.stringify({ rules: { ...standard.rules, tiebreakers: ['point_quotient'] }, reason: 'Dummy point quotient rehearsal' }));
  const preview = await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},'rules',${args}::jsonb)`);
  await localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},gen_random_uuid(),'rules',${args}::jsonb,true)`);
  const saved = await advancement(email, id);
  expect(saved.pools[0].rows.slice(0, 3).map(r => [r.team, r.decided_by])).toEqual(
    [2, 0, 1].map(i => [teamIds[i], 'point_quotient']),
  );
  expect(saved.qualifiers.map(q => q.team)).toEqual([teamIds[2], teamIds[0]]);
});
