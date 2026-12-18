import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { dictionaries } from '../../src/lib/i18n/dictionary';
import { gameRules, type DeskMatch, type DeskState, type Rules } from '../../src/lib/tournament/desk';
import { makePlatformAdmin } from '../../e2e/support/db';
import { signInFrom, uniqueEmail } from '../../e2e/support/organizer';
import { localAdminRpc, sqlLiteral as q } from '../../e2e/support/tournament';
import { expectSlideFits } from '../../e2e/support/tv';
import { advancement, assertLocal, percentile, plus, ref, review, visible } from './support';

/*
 * Batch B: the Kapatid Cup scale rehearsal (docs/qa/2026-12-scale-32.md).
 *
 * One event the size of the real one, run the way the real day runs:
 * - 32 teams × 6 players (3 Intermediate + 3 Beginner), uploaded as a CSV through Teams.
 * - The Pool draw screen: 8 pools of 4 (48 round-robin matches), 2 per pool go on.
 * - Setup › Scoring names the five games and gives game 5 its own rule; Setup › Scorers gives each
 *   of 8 courts its own signed-in scorer.
 * - The knockout rules (Standings › Confirm knockout, step 1) are confirmed before play, then one
 *   team that never arrived forfeits through Standings › Exceptions.
 * - 8 scorer phones score AT THE SAME TIME through the real scorer screen (one browser context each),
 *   while 1 desk browser calls the next match from Courts (with a Standings tab open), 1 TV at
 *   1920×1080 and 3 phone boards at 390×844 poll the public board.
 * - Pools to the end (a 3-way tie split by game difference, a 3-way tie the director orders),
 *   Confirm knockout (Rules → Matchups → Review), then Round of 16, quarterfinals, semifinals, final.
 *
 * Timings come from the browsers' own network timing (request start → response end) for every
 * Supabase RPC and every /t/[code]/data poll. Failed checks are collected, not thrown at once,
 * so one cut TV row doesn't hide the rest of the run; the test fails at the end if any failed.
 *
 * Dummy data only: example.com accounts and demo team names. Local Supabase only (guard.mjs).
 * Screenshots and the JSON report go to test-results/scale-32/<run>/, never docs/qa/img/.
 */

// ─────────────────────────────────────────────────────────────────────────────────────────────
// PENDING Konsi: G5 points, R16 format, third place.
// Every event rule this rehearsal uses lives here. Change a value, run `npm run test:tournament:scale`.
// ─────────────────────────────────────────────────────────────────────────────────────────────
const CONFIG = {
  teams: 32,
  /** Players per team, by category ("Each team has…" rule). */
  players: { Intermediate: 3, Beginner: 3 },
  pools: 8,
  qualifiersPerPool: 2,
  courts: 8,
  restMinutes: 0,
  /** Best of 5 (games_to_win 3). Games 1–4 use the event rule; game 5 has its own. */
  scoring: {
    gamesToWin: 3,
    points: 11,
    margin: 2,
    format: 'side_out' as const,
    games: [
      { game: 1, name: 'Intermediate Doubles' },
      { game: 2, name: 'Beginner Doubles' },
      { game: 3, name: 'Mixed Doubles' },
      { game: 4, name: 'Mixed Doubles (best pair)' },
      // PENDING Konsi: G5 points (21 here).
      { game: 5, name: 'DreamBreaker (singles, all 6)', points: 21, margin: 2, format: 'rally' as const, confirm_end: true },
    ],
    /**
     * Line-ups (who plays each game), set in Setup › Scoring › each game: a pair with its category rule,
     * the DreamBreaker the whole team in order. `places` are roster positions (1–3 Intermediate, 4–6 Beginner).
     */
    lineups: {
      1: { kind: 'A pair', rule: ['Both from one category', 'Intermediate'], places: [1, 2] },
      2: { kind: 'A pair', rule: ['Both from one category', 'Beginner'], places: [4, 5] },
      3: { kind: 'A pair', rule: ['One from each of two categories', 'Intermediate', 'Beginner'], places: [1, 4] },
      4: { kind: 'A pair', rule: ['One from each of two categories', 'Intermediate', 'Beginner'], places: [3, 6] },
      5: { kind: 'Whole team in order', rule: null, places: [6, 1, 5, 2, 4, 3] },
    } as Record<number, { kind: string; rule: string[] | null; places: number[] }>,
  },
  /**
   * Knockout rounds with their own scoring. A round not listed plays like the pools.
   * PENDING Konsi: R16 format (same as the pools here, so it isn't listed).
   * Game 5 keeps its own rule (rally to 21) in every round: "Copy event scoring" copies it.
   */
  stageScoring: {
    quarterfinal: { format: 'rally' as const, points: 11, margin: 2 },
    semifinal: { format: 'rally' as const, points: 11, margin: 2 },
    final: { format: 'rally' as const, points: 11, margin: 2 },
  } as Record<string, { format: 'rally' | 'side_out'; points: number; margin: number }>,
  knockout: {
    pairing: 'cross_pool' as const,
    avoidSamePool: true,
    /** Pool winners play pool second places. */
    winnersVsSeconds: true,
    /** "Set from the start": the whole bracket is fixed once the knockout is confirmed. */
    laterRounds: 'fixed' as const,
    // PENDING Konsi: third place (none here).
    thirdPlace: false,
  },
  /** Check 1…3 in the Rules sheet (the T8 rehearsal set); the rest "Do not use". */
  tiebreakers: ['head_to_head_pair', 'game_difference', 'point_difference'] as const,
  /** A short pause after each tap: a quick scorer, still far faster than real rallies. */
  tapPauseMs: 80,
  /** Timings slower than this at p95 are flagged in the report. */
  slowP95Ms: 1000,
  /** Batch C: seconds of the idle traffic window after the final. */
  idleSeconds: 60,
};

const en = dictionaries.en;
const PHONE = { width: 390, height: 844 };
const TV = { width: 1920, height: 1080 };
const DESK = { width: 1440, height: 900 };
const RUN = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = `test-results/scale-32/${RUN}`;
const REASON = 'Scale rehearsal, dummy data only (Batch B)';

/** Demo barangay words (no real place lists): "Barangay Bituin A" … */
const WORDS = ['Bituin', 'Dagat', 'Bundok', 'Ilog', 'Araw', 'Buwan', 'Ulap', 'Hangin', 'Liwanag', 'Bulaklak', 'Sampaguita', 'Narra', 'Molave', 'Kawayan', 'Mangga', 'Saging',
  'Niyog', 'Pinya', 'Kalamansi', 'Ilang-Ilang', 'Gumamela', 'Anahaw', 'Banaba', 'Akasya', 'Talisay', 'Dalandan', 'Santol', 'Bayabas', 'Duhat', 'Kamagong', 'Lawin', 'Maya'];
const teamName = (n: number) => `Barangay ${WORDS[n - 1]} A`;
const NUMBER = new Map(WORDS.map((_, i) => [teamName(i + 1), i + 1]));
const num = (name: string) => NUMBER.get(name)!;

const EVENT_RULES: Rules = { points: CONFIG.scoring.points, margin: CONFIG.scoring.margin, games: CONFIG.scoring.gamesToWin, format: CONFIG.scoring.format, per_game: CONFIG.scoring.games };
const rulesFor = (stage: string): Rules => (CONFIG.stageScoring[stage] ? { ...EVENT_RULES, ...CONFIG.stageScoring[stage] } : EVENT_RULES);
const stageOf = (m: { stage?: string | null }) => m.stage ?? 'pool';

// ── Result plans ─────────────────────────────────────────────────────────────────────────────
type Side = 'a' | 'b';
type Kind = '3-0' | '3-1' | '3-2';
/** One game as [match winner's points, match loser's points]. */
type Game = [number, number];
type Plan = { winner: number; kind: Kind; games: Game[]; keepPlaying: boolean; undo: boolean; fix: boolean };
/** Games for a result shape under the match's rules (game 5 may have its own points). */
function shape(kind: Kind, rules: Rules, overtime: boolean): Game[] {
  const P = (g: number) => gameRules(rules, g).points;
  const win = (g: number, gap: number): Game => [P(g), P(g) - gap];
  const loss = (g: number, gap: number): Game => [P(g) - gap, P(g)];
  if (kind === '3-0') return [win(1, 6), win(2, 4), win(3, 7)];
  if (kind === '3-1') return [win(1, 5), loss(2, 3), win(3, 2), [P(4) + 1, P(4) - 1]];
  return [win(1, 7), loss(2, 2), win(3, 4), loss(4, 5), overtime ? [P(5) + 2, P(5)] : win(5, 6)];
}
/** Pool D's three 3–1 results must match exactly (same games and points), so the tie can't be split. */
const SWEEP = (r: Rules): Game[] => [1, 2, 3].map(g => [gameRules(r, g).points, gameRules(r, g).points - 6] as Game);
const THREE_ONE = (r: Rules): Game[] => [1, 2, 3, 4].map(g => { const p = gameRules(r, g).points; return (g === 2 ? [p - 6, p] : [p, p - 6]) as Game; });
const gamesKind = (games: Game[]): Kind => `3-${games.filter(([w, l]) => l > w).length}` as Kind;

/**
 * Pool plans by role: within each pool the teams are r1…r4 by their team number.
 * - Pool C (3): r1 > r2 3–0, r2 > r3 3–1, r3 > r1 3–1, all beat r4 3–0: two wins each, game
 *   difference +4 / +3 / +2, so the order is r1, r3, r2, r4 (the "needs tiebreakers" pool).
 * - Pool D (4): r1 > r2, r2 > r3, r3 > r1, all 3–1 with identical scores, all beat r4 3–0: tied on
 *   wins, games and points, so the director's order (r2, r3, r1, r4) decides.
 * - Pool H (8): r4 never arrives and forfeits (Exceptions); its 3 matches aren't played.
 * - The other pools: the lower role wins, shapes cycle 3–0 / 3–1 / 3–2 so games 4 and 5 get played.
 * A few matches have an Undo or a Fix score (−1) on the scorer's phone.
 */
function poolPlan(pool: number, ra: number, rb: number, a: number, b: number): Plan {
  const [lo, hi] = ra < rb ? [ra, rb] : [rb, ra];
  const team = (r: number) => (r === ra ? a : b);
  const pairs = ['1-2', '1-3', '1-4', '2-3', '2-4', '3-4'], k = pairs.indexOf(`${lo}-${hi}`);
  const flags = { undo: (pool * 6 + k) % 5 === 0, fix: (pool * 6 + k) % 7 === 3 };
  const R = EVENT_RULES;
  if (pool === 3) {
    const special: Record<string, [number, Game[]]> = { '1-2': [1, SWEEP(R)], '2-3': [2, THREE_ONE(R)], '1-3': [3, THREE_ONE(R)] };
    const [w, games] = special[`${lo}-${hi}`] ?? [lo, SWEEP(R)];
    return { winner: team(w), kind: gamesKind(games), games, keepPlaying: false, ...flags };
  }
  if (pool === 4) {
    const special: Record<string, [number, Game[]]> = { '1-2': [1, THREE_ONE(R)], '2-3': [2, THREE_ONE(R)], '1-3': [3, THREE_ONE(R)] };
    const [w, games] = special[`${lo}-${hi}`] ?? [lo, SWEEP(R)];
    return { winner: team(w), kind: gamesKind(games), games, keepPlaying: false, ...flags };
  }
  const kind = (['3-0', '3-1', '3-2'] as const)[(pool + k) % 3];
  const overtime = kind === '3-2' && (pool + k) % 2 === 0;
  return { winner: team(lo), kind, games: shape(kind, R, overtime), keepPlaying: overtime, ...flags };
}
/** Knockout: the lower team number wins; shapes per round, taken in call order. */
const KO_KINDS: Record<string, Kind[]> = {
  round_16: ['3-0', '3-1', '3-2', '3-0', '3-1', '3-2', '3-1', '3-2'],
  quarterfinal: ['3-2', '3-1', '3-0', '3-2'],
  semifinal: ['3-1', '3-2'],
  final: ['3-2'],
};

// ── Small helpers ────────────────────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');
/** The desk state without its audit list (a few thousand score actions by the end). */
const light = (email: string, id: string) => localAdminRpc<DeskState>(email,
  `select jsonb_build_object('revision',s->'revision','teams',s->'teams','assignments',s->'assignments','fixtures',s->'fixtures','court_count',s->'court_count','per_game',s->'per_game','points',s->'points','margin',s->'margin','needed',s->'needed','format',s->'format','confirmed',s->'confirmed','rest',s->'rest') from (select public.tournament_desk_state(${q(id)}) s) x`);
async function deskRpc(email: string, id: string, kind: string, args: unknown) {
  const s = await light(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
/** Taps for one game, W = the game's winner, L = its loser, ending exactly on [hi, lo]. */
function sequence(hi: number, lo: number, P: number, keep: boolean): ('W' | 'L')[] {
  const s: ('W' | 'L')[] = [];
  const interleave = (w: number, l: number) => { let x = 0, y = 0; while (x < w || y < l) { if (x < w) { s.push('W'); x++; } if (y < l) { s.push('L'); y++; } } };
  if (hi === P) { interleave(hi - 1, lo); s.push('W'); return s; }
  if (hi - lo !== 2) throw new Error(`overtime game must end 2 apart, got ${hi}-${lo}`);
  if (keep) { interleave(P - 1, P - 2); s.push('W', 'L', 'L'); } else interleave(P - 1, P - 1);
  for (let t = P - (keep ? 0 : 1); t < lo; t++) s.push('W', 'L');
  s.push('W', 'W');
  return s;
}

type Sample = { key: string; ms: number; who: string };
/** One response's size: `wire` as received (headers + body, compressed if the server compressed it), `decoded` its JSON length. */
type Bytes = { key: string; who: string; t: number; wire: number; decoded?: number; source?: string | null };
type Problem = { who: string; kind: string; text: string; at: string };
type Check = { name: string; ok: boolean; detail?: string; shot?: string };
type LedgerRow = { id: string; stage: string; court: number; a: string; b: string; winner: string; kind: Kind; games: { a: number; b: number }[]; ms: number; undo: number; fix: number; keep: number; gameOver: number };

test('Batch B: Kapatid Cup scale rehearsal, 32 teams, 8 parallel scorers, desk, TV and 3 phone boards', async ({ browser, baseURL }, info) => {
  assertLocal(baseURL);
  test.setTimeout(100 * 60_000);
  await mkdir(OUT, { recursive: true });
  const began = Date.now();
  const phases: Record<string, number> = {};
  const mark = (name: string) => { phases[name] = Math.round((Date.now() - began) / 1000); };
  const samples: Sample[] = [], problems: Problem[] = [], checks: Check[] = [], ledger: LedgerRow[] = [], bytes: Bytes[] = [];
  const uiCalls: number[] = [];
  const observations: string[] = [];

  /** Every Supabase RPC and public board poll, timed by the browser (request start → response end). */
  function instrument(p: Page, who: string) {
    p.on('requestfinished', req => {
      const url = req.url();
      let key: string | null = null;
      const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)/.exec(url);
      if (rpc) {
        let kind = '';
        try {
          const body = req.postDataJSON() as { p_kind?: string; p_args?: { delta?: number } } | null;
          kind = body?.p_kind ?? '';
          if (rpc[1] === 'tournament_score' && kind === 'point') kind = (body?.p_args?.delta ?? 1) < 0 ? 'point −1 (undo / fix)' : 'point +1';
        } catch { /* GET rpc */ }
        key = `${rpc[1]}${kind ? ` · ${kind}` : ''}`;
      } else if (/\/t\/[^/]+\/data/.test(url)) key = `GET /t/[code]/data (${who === 'tv' ? 'TV' : 'phone board'})`;
      else if (req.headers()['next-action']) key = `server action (${new URL(url).pathname.replace(/[0-9a-f-]{36}/g, '[id]')})`;
      if (!key) return;
      const ms = req.timing().responseEnd;
      if (ms > 0) samples.push({ key, ms, who });
      // Traffic (Batch C): what each browser downloads. The board data also records its JSON size and,
      // after Batch C, whether the server answered from its own copy (x-board-source: cache) or asked the database.
      const t = (Date.now() - began) / 1000, rpcName = rpc?.[1] ?? key;
      void req.sizes().then(async size => {
        const row: Bytes = { key: rpcName, who, t, wire: size.responseHeadersSize + size.responseBodySize };
        if (/\/t\/[^/]+\/data/.test(url)) {
          const res = await req.response();
          row.decoded = (await res?.body().catch(() => null))?.length;
          row.source = (await res?.headerValue('x-board-source').catch(() => null)) ?? null;
        }
        bytes.push(row);
      }).catch(() => undefined);
    });
    const at = () => `${Math.round((Date.now() - began) / 1000)}s`;
    p.on('console', m => { if (m.type() === 'error') problems.push({ who, kind: 'console error', text: m.text().slice(0, 300), at: at() }); });
    p.on('pageerror', e => problems.push({ who, kind: 'page error', text: e.message.slice(0, 300), at: at() }));
    p.on('requestfailed', r => problems.push({ who, kind: /ERR_ABORTED|aborted/i.test(r.failure()?.errorText ?? '') ? 'request aborted' : 'request failed', text: `${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 160)} ${r.failure()?.errorText ?? ''}`, at: at() }));
    p.on('response', r => { if (r.status() >= 400 && /\/rest\/v1\/|\/t\/|\/auth\/v1\//.test(r.url())) problems.push({ who, kind: `HTTP ${r.status()}`, text: `${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 160)}`, at: at() }); });
  }
  /** A soft check: failures are recorded with a screenshot and the run goes on. */
  async function check(name: string, p: Page | null, fn: () => Promise<unknown>) {
    try { await fn(); checks.push({ name, ok: true }); }
    catch (e) {
      const shot = p ? `${OUT}/fail-${checks.length}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.png` : undefined;
      if (p && shot) await p.screenshot({ path: shot, fullPage: true }).catch(() => undefined);
      checks.push({ name, ok: false, detail: String((e as Error).message ?? e).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 8).join(' | '), shot });
    }
  }

  // ── 1. The desk: a platform admin on a laptop browser (desktop, not the project's phone emulation) ──
  const deskContext = await browser.newContext({ viewport: DESK, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  const page = await deskContext.newPage();
  instrument(page, 'desk');
  const email = uniqueEmail('scale32-desk');
  makePlatformAdmin(email);
  await signInFrom(page, '/admin/tournaments', email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(`Kapatid Cup scale rehearsal ${RUN} (dummy)`)},null,${CONFIG.courts}))`);
  const base = `/admin/tournaments/${id}`;
  const m = en.tournamentTeams;

  // ── 2. Teams: categories and the 3 + 3 rule, then the real upload with a Category column ──
  await page.goto(`${base}/teams`);
  const categories = page.getByRole('form', { name: m.categoriesTitle });
  const labels = Object.keys(CONFIG.players);
  for (const [i, label] of labels.entries()) {
    await categories.getByRole('button', { name: m.addCategory }).click();
    await categories.getByRole('textbox', { name: m.categoryLabel(i + 1) }).fill(label);
  }
  await categories.getByRole('switch', { name: m.ruleLabel }).check();
  for (const label of labels) for (let i = 0; i < CONFIG.players[label as keyof typeof CONFIG.players]; i++) await categories.getByRole('button', { name: m.more(label) }).click();
  await categories.getByRole('button', { name: m.saveCategories }).click();
  await expect(page.getByText(m.categoriesSaved)).toBeVisible();
  await page.reload(); // the editor remounts on the new revision; load it before choosing the file (see the T8 rehearsal)
  await expect(categories.getByRole('textbox', { name: m.categoryLabel(1) })).toHaveValue(labels[0]);
  const perTeam = labels.flatMap(l => Array.from({ length: CONFIG.players[l as keyof typeof CONFIG.players] }, () => l));
  const csv = ['Team,Player,Category', ...Array.from({ length: CONFIG.teams }, (_, i) => i + 1).flatMap(n =>
    perTeam.map((cat, k) => `${teamName(n)},Demo Player ${String(n).padStart(2, '0')}-${k + 1},${cat}`))].join('\n');
  const uploadStart = Date.now();
  await page.getByLabel(en.rosterUpload.file, { exact: true }).setInputFiles({ name: 'kapatid-cup-demo.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const columns = page.getByRole('region', { name: m.columnsTitle });
  await expect(columns.getByRole('combobox', { name: m.categoryColumn })).toHaveValue('2');
  await columns.getByRole('button', { name: m.previewTeams }).click();
  const preview = page.getByRole('form', { name: m.previewTitle });
  await check('Teams preview: 32 of 32 look right (192 rows, 3 + 3 each)', page, () => expect(preview.getByRole('heading', { name: m.lookRight(CONFIG.teams, CONFIG.teams) })).toBeVisible());
  await page.screenshot({ path: `${OUT}/01-teams-preview.png`, fullPage: true });
  await preview.getByRole('button', { name: m.save(CONFIG.teams) }).click();
  await expect(page.getByText(m.savedTeams(CONFIG.teams))).toBeVisible();
  const uploadMs = Date.now() - uploadStart;
  const saved = await localAdminRpc<{ id: string; name: string; players: string[]; categories?: string[] }[]>(email, `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(saved).toHaveLength(CONFIG.teams);
  expect(saved.every(t => t.players.length === perTeam.length && JSON.stringify(t.categories) === JSON.stringify(perTeam))).toBe(true);
  const idOf = new Map(saved.map(t => [t.name, t.id]));
  const nameOf = new Map(saved.map(t => [t.id, t.name]));

  // ── 3. The draw screen: 8 pools, 2 go on ──
  await page.goto(`${base}/draw`);
  await page.getByRole('spinbutton', { name: 'Number of pools', exact: true }).fill(String(CONFIG.pools));
  await page.getByRole('spinbutton', { name: 'Teams advancing per pool', exact: true }).fill(String(CONFIG.qualifiersPerPool));
  await page.getByRole('button', { name: 'Enter the bowl draw', exact: true }).click();
  for (const team of saved) await page.getByRole('button', { name: `Place ${team.name}`, exact: true }).click();
  await page.getByRole('button', { name: 'Review the draw', exact: true }).click();
  await page.screenshot({ path: `${OUT}/02-draw-preview.png`, fullPage: true });
  await page.getByRole('button', { name: 'Lock the draw', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lock this draw?' }).getByRole('button', { name: 'Confirm and lock draw', exact: true }).click();
  await expect(page.getByRole('link', { name: /Confirm the knockout rules/ }).filter({ visible: true })).toBeVisible();
  await expect.poll(async () => (await light(email, id)).fixtures.length).toBe(48);
  const drawn = await advancement(email, id);
  expect(drawn.pools).toHaveLength(CONFIG.pools);
  /** Roles in each pool: r1…r4 by team number. */
  const roles = new Map<number, number[]>(drawn.pools.map(p => [p.number, p.rows.map(r => num(r.name)).sort((x, y) => x - y)]));
  const roleOf = (pool: number, n: number) => roles.get(pool)!.indexOf(n) + 1;
  const team = (pool: number, role: number) => roles.get(pool)![role - 1];
  const forfeiter = team(8, 4), forfeitOpponent = team(8, 1);

  // ── 4. Setup: courts and rest by RPC; Scoring through the screen (game names, game 5's own rule) ──
  await deskRpc(email, id, 'settings', { courts: CONFIG.courts, rest: CONFIG.restMinutes, points: CONFIG.scoring.points, margin: CONFIG.scoring.margin, needed: CONFIG.scoring.gamesToWin, format: CONFIG.scoring.format, confirmed: true });
  await page.goto(`${base}/setup/scoring`);
  const gamesList = page.getByRole('region', { name: 'Games', exact: true });
  await expect(gamesList.getByRole('button', { name: /^Game \d/ })).toHaveCount(5);
  for (const g of CONFIG.scoring.games) {
    await gamesList.getByRole('button', { name: new RegExp(`^Game ${g.game}`) }).click();
    const sheet = page.getByRole('dialog', { name: `Game ${g.game}` });
    await sheet.getByLabel('Name (optional)').fill(g.name);
    if ('points' in g) {
      await sheet.getByRole('switch', { name: /Use different scoring/ }).check();
      await sheet.getByLabel('Points to win a game').fill(String(g.points));
      await sheet.getByRole('radio', { name: g.format === 'rally' ? 'Rally' : 'Side-out' }).check();
      if (g.confirm_end) await sheet.getByRole('switch', { name: /confirm the end of this game/ }).check();
    }
    // Line-ups: who plays this game, and a pair's category rule (advisory).
    const lineup = CONFIG.scoring.lineups[g.game];
    await sheet.getByRole('radio', { name: lineup.kind, exact: true }).check();
    if (lineup.rule) {
      await sheet.getByRole('radio', { name: lineup.rule[0], exact: true }).check();
      await sheet.getByRole('group', { name: lineup.rule.length === 2 ? 'Category' : 'First player', exact: true }).getByRole('radio', { name: lineup.rule[1], exact: true }).check();
      if (lineup.rule.length === 3) await sheet.getByRole('group', { name: 'Second player', exact: true }).getByRole('radio', { name: lineup.rule[2], exact: true }).check();
    }
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.screenshot({ path: `${OUT}/03-setup-scoring.png`, fullPage: true });
  const settings = await light(email, id);
  expect([settings.court_count, settings.rest, settings.points, settings.margin, settings.needed, settings.format, settings.confirmed]).toEqual([CONFIG.courts, CONFIG.restMinutes, 11, 2, 3, 'side_out', true]);
  for (let g = 1; g <= 5; g++) expect(gameRules(settings as unknown as Rules & { games: number }, g)).toEqual(gameRules(EVENT_RULES, g));

  // ── 5. Arrivals: three short teams and one late team that never arrives in this scenario ──
  await page.goto(`${base}/desk/arrivals`);
  const partialTeams = new Set([8, 13, 21].filter(number => number !== forfeiter));
  if (partialTeams.size < 3) partialTeams.add(5);
  for (const entry of saved) {
    const number = num(entry.name);
    if (number === forfeiter) continue;
    const card = page.getByRole('listitem', { name: entry.name, exact: true });
    const partial = partialTeams.has(number);
    if (partial) await card.getByRole('button', { name: `Players: ${entry.name}` }).click();
    await card.getByRole('button', { name: `All here: ${entry.name}`, exact: true }).click();
    await expect(card).toHaveAttribute('data-attendance', 'complete');
    if (partial) {
      await card.getByRole('button', { name: entry.players[5], exact: true }).click();
      await expect(card).toHaveAttribute('data-attendance', 'partial');
    }
  }
  await expect(page.getByText('28/32 teams complete · 183/192 players')).toBeVisible();
  await expect.poll(async () => (await light(email, id)).teams.filter(t => t.arrived).length).toBe(CONFIG.teams - 1);

  // ── 5b. Line-ups: every team's line-ups pasted at once (Setup › Line-ups › Paste), then locked ──
  await page.goto(`${base}/setup/lineups/paste`);
  const pasted = ['Team\tGame\tPlayers', ...saved.flatMap(t => Object.entries(CONFIG.scoring.lineups).map(([game, l]) =>
    `${t.name}\tG${game}\t${l.places.map(p => t.players[p - 1]).join(' & ')}`))];
  const lineupStart = Date.now();
  await page.getByLabel('Line-ups', { exact: true }).fill(pasted.join('\n'));
  await page.getByRole('button', { name: 'Check rows', exact: true }).click();
  await check(`Line-ups paste: ${CONFIG.teams * 5} rows ready, no errors`, page, () => expect(page.getByText(`${CONFIG.teams * 5} rows ready to save.`)).toBeVisible());
  await page.getByRole('button', { name: `Save ${CONFIG.teams * 5} line-ups`, exact: true }).click();
  await expect(page.getByText(`${CONFIG.teams * 5} line-ups saved.`)).toBeVisible();
  await page.goto(`${base}/setup/lineups`);
  await check('Line-ups: every team has every game and every rule is met', page, () => expect(page.getByText('Every team has every game, and every rule is met.')).toBeVisible());
  await page.getByRole('button', { name: 'Lock line-ups', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lock line-ups?' }).getByRole('button', { name: 'Lock line-ups', exact: true }).click();
  await expect(page.locator('[data-lineups-status=locked]')).toBeVisible();
  const lineupMs = Date.now() - lineupStart;
  await page.screenshot({ path: `${OUT}/03b-lineups-locked.png`, fullPage: true });
  // `light` leaves the line-ups out, so read that block of the desk state on its own.
  const locked = await localAdminRpc<NonNullable<DeskState['lineups']>>(email, `select public.tournament_desk_state(${q(id)})->'lineups'`);
  await check('Line-ups saved for 32 teams × 5 games and locked by hand', null, async () => {
    expect(locked.locked_at).toBeTruthy();
    expect(locked.auto).toBe(false);
    expect(Object.values(locked.teams ?? {}).filter(t => Object.keys(t.games ?? {}).length === 5)).toHaveLength(CONFIG.teams);
  });

  // ── 6. Knockout rules before play (Standings › Confirm knockout, step 1) ──
  const d = en.advancement;
  await page.goto(`${base}/standings/knockout?step=1`);
  await page.getByRole('button', { name: 'Change rules' }).click();
  const rulesSheet = page.getByRole('dialog', { name: 'Rules', exact: true });
  const tieLabel: Record<string, string> = { head_to_head_pair: 'Winner between 2 tied teams', game_difference: 'Games won minus lost', point_difference: 'Point gap, all games' };
  for (const [i, tb] of CONFIG.tiebreakers.entries()) await rulesSheet.getByLabel(`Check ${i + 1}`, { exact: true }).selectOption({ label: tieLabel[tb] });
  for (let i = 0; i < 7; i++) {
    const slot = rulesSheet.getByLabel(`Check ${CONFIG.tiebreakers.length + 1}`, { exact: true });
    if (!(await slot.count()) || (await slot.inputValue()) === '') break;
    await slot.selectOption({ label: 'Do not use' });
  }
  await expect(rulesSheet.getByRole('switch', { name: /never two teams from the same pool/ })).toBeChecked({ checked: CONFIG.knockout.avoidSamePool });
  await rulesSheet.getByRole('switch', { name: /Pool winners play pool second places/ }).setChecked(CONFIG.knockout.winnersVsSeconds);
  await rulesSheet.getByRole('radio', { name: CONFIG.knockout.laterRounds === 'fixed' ? d.fixed : d.each_round }).check();
  await rulesSheet.getByLabel('Play a match for third place').setChecked(CONFIG.knockout.thirdPlace);
  await rulesSheet.locator('summary').filter({ hasText: d.stages }).click();
  await rulesSheet.getByRole('button', { name: d.copyEvent }).click();
  for (const [stage, s] of Object.entries(CONFIG.stageScoring)) {
    await rulesSheet.getByLabel(d.stage, { exact: true }).selectOption(stage);
    await rulesSheet.getByLabel(d.points, { exact: true }).fill(String(s.points));
    await rulesSheet.getByLabel(d.margin, { exact: true }).fill(String(s.margin));
    await rulesSheet.getByLabel(d.format, { exact: true }).selectOption(s.format);
    await rulesSheet.getByRole('button', { name: d.addStage }).click();
  }
  await page.screenshot({ path: `${OUT}/04-rules-sheet.png`, fullPage: true });
  await rulesSheet.getByRole('button', { name: 'Done', exact: true }).click();
  await review(page, REASON, 'Preview rules', 'Confirm rules');
  // T1 (TUX-01): confirmed before play, step 1 stays: outcomes can be recorded now; the matchups wait for the pools.
  await expect(visible(page.getByText(en.tournamentStandings.knockoutRules.duringPools, { exact: true }))).toBeVisible();
  await expect(page).toHaveURL(/knockout\?step=1$/);
  let model = await advancement(email, id);
  expect(model.rules.tiebreakers).toEqual([...CONFIG.tiebreakers]);
  expect([model.rules.pairing, model.rules.avoid_same_pool ?? model.rules.pairing === 'cross_pool', model.rules.different_positions ?? false, model.rules.knockout_draw ?? 'fixed', model.rules.third_place])
    .toEqual([CONFIG.knockout.pairing, CONFIG.knockout.avoidSamePool, CONFIG.knockout.winnersVsSeconds, CONFIG.knockout.laterRounds, CONFIG.knockout.thirdPlace]);
  expect(Object.keys(model.rules.stages).sort()).toEqual(Object.keys(CONFIG.stageScoring).sort());
  for (const [stage, s] of Object.entries(model.rules.stages)) for (let g = 1; g <= 5; g++) {
    expect(gameRules(s as Rules, g), `${stage} game ${g}`).toEqual(gameRules(rulesFor(stage), g));
  }

  // ── 7. The forfeit, through Standings › Exceptions › Record an outcome ──
  await page.goto(`${base}/standings/exceptions`);
  const outcome = visible(page.getByRole('region', { name: en.tournamentStandings.outcome, exact: true }));
  await outcome.getByLabel(d.team, { exact: true }).selectOption(idOf.get(teamName(forfeiter))!);
  await outcome.getByLabel(d.kind, { exact: true }).selectOption('forfeit');
  const forfeitMatch = settings.fixtures.find(f => [f.team_a, f.team_b].sort().join() === [idOf.get(teamName(forfeiter)), idOf.get(teamName(forfeitOpponent))].sort().join())!;
  await outcome.getByLabel(d.match, { exact: true }).selectOption(forfeitMatch.id);
  await review(outcome, `${REASON}: ${teamName(forfeiter)} did not arrive`, en.tournamentStandings.previewOutcome, en.tournamentStandings.confirmOutcome);
  await expect.poll(async () => (await advancement(email, id)).exceptions.length).toBe(1);
  await page.screenshot({ path: `${OUT}/05-exceptions-forfeit.png`, fullPage: true });
  const afterForfeit = await light(email, id);
  const adminFinished = afterForfeit.fixtures.filter(f => f.administrative_kind);
  await check('Forfeit (exclude_entry): every pool match of the team that forfeited is finished administratively', page, async () => {
    expect(adminFinished.map(f => [f.team_a, f.team_b].includes(idOf.get(teamName(forfeiter))!) && f.status === 'finished')).toEqual([true, true, true]);
  });
  mark('setup done');

  // ── 8. Scorers sign in on 8 phones; Setup › Scorers gives each a court ──
  const newCtx = (size: { width: number; height: number }, tv = false) => browser.newContext(tv ? { viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false } : { viewport: size });
  const contexts: BrowserContext[] = [];
  const open = async (size: { width: number; height: number }, who: string, tv = false) => {
    const c = await newCtx(size, tv); contexts.push(c); const p = await c.newPage(); instrument(p, who); return p;
  };
  const scorerEmails = Array.from({ length: CONFIG.courts }, (_, i) => uniqueEmail(`scale32-court${i + 1}`));
  const scorers = await Promise.all(scorerEmails.map((_, i) => open(PHONE, `scorer ${i + 1}`)));
  const tv = await open(TV, 'tv', true);
  const phones = await Promise.all([0, 1, 2].map(i => open(PHONE, `phone ${i + 1}`)));
  const standingsTab = await page.context().newPage();
  instrument(standingsTab, 'desk standings tab');
  await standingsTab.setViewportSize(DESK);
  try {
    await Promise.all(scorers.map((s, i) => signInFrom(s, '/tournaments', scorerEmails[i])));
    await page.goto(`${base}/setup/scorers`);
    for (let c = 1; c <= CONFIG.courts; c++) {
      const row = visible(page.getByRole('listitem', { name: `Court ${c}`, exact: true }));
      await row.getByRole('button', { name: 'Assign', exact: true }).click();
      await row.getByLabel('Scorer’s email').fill(scorerEmails[c - 1]);
      await row.getByRole('button', { name: 'Save scorer', exact: true }).click();
      await expect(row).toContainText(scorerEmails[c - 1]);
    }
    await expect.poll(async () => (await light(email, id)).assignments.length).toBe(CONFIG.courts);

    // ── 9. Publish; open the TV, the phone boards, the scorer screens and the Standings tab ──
    await page.goto(`${base}/board`);
    await page.getByRole('switch', { name: 'Published', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Board published.' })).toBeVisible();
    // Player names on (the players agreed, dummy data): the courts show each game's line-up once locked.
    await page.getByRole('switch', { name: 'Player names', exact: true }).click();
    await page.getByRole('checkbox', { name: /I confirm/ }).check();
    await page.getByRole('button', { name: 'Save player names', exact: true }).click();
    await expect.poll(async () => (await localAdminRpc<{ show_players: boolean }>(email, `select public.admin_get_tournament_publication(${q(id)})`)).show_players).toBe(true);
    const path = new URL((await page.getByRole('link', { name: 'Open TV view (opens in a new tab)', exact: true }).getAttribute('href'))!).pathname.replace(/\/tv$/, '');
    await Promise.all([
      tv.goto(`${path}/tv`),
      ...phones.map(p => p.goto(path)),
      ...scorers.map((s, i) => s.goto(`/tournaments/${id}?court=${i + 1}`)),
      standingsTab.goto(`${base}/standings`),
    ]);
    await Promise.all(scorers.map((s, i) => expect(s.getByRole('heading', { level: 1, name: `Court ${i + 1}` })).toBeVisible()));
    await phones[1].getByRole('tab', { name: 'Pools', exact: true }).click();
    await phones[2].getByRole('tab', { name: 'Bracket', exact: true }).click();

    // ── 10. The desk before the first call: 8 free courts, each with one clear "Coming up" ──
    await page.goto(`${base}/desk`);
    const cards = () => visible(page.locator('section[data-court]'));
    await expect(cards()).toHaveCount(CONFIG.courts);
    await expect(page.getByRole('button', { name: /^Call to Court \d+$/ }).filter({ visible: true })).toHaveCount(CONFIG.courts, { timeout: 15_000 }).catch(() => undefined);
    const upNext = await cards().evaluateAll(els => els.map(el => ({ court: el.getAttribute('data-court'), state: el.getAttribute('data-state'), names: [...el.querySelectorAll('ul li span:first-child')].map(s => s.textContent ?? ''), meta: el.querySelector('p.text-footnote')?.textContent ?? '', call: !!el.querySelector('button[aria-label^="Call to Court"]') })));
    await check('Desk: every free court shows its own "Coming up" match with a Call button, no team twice', page, async () => {
      expect(upNext.filter(c => c.call)).toHaveLength(CONFIG.courts);
      const names = upNext.flatMap(c => c.names);
      expect(new Set(names).size).toBe(names.length);
    });
    observations.push(`Desk before the first call: ${upNext.map(c => `Court ${c.court}: ${c.names.join(' vs ')} (${c.meta})`).join('; ')}`);
    await page.screenshot({ path: `${OUT}/06-desk-up-next-1440.png`, fullPage: true });
    await page.setViewportSize(PHONE);
    await page.screenshot({ path: `${OUT}/06-desk-up-next-390.png`, fullPage: true });
    await page.setViewportSize(DESK);

    // ── 11. The loops: 8 scorers, the desk, the controller ──
    const stop = { desk: false, scorers: false };
    const koIndex: Record<string, number> = {};
    const planned = new Map<string, Plan>();
    let stuck = 0, conflicts = 0, fatal: string | null = null;
    const tvPools: { page: string; pools: { label: string; rows: number; cut: number }[]; perPage: string | null }[] = [];
    const tvBracket: { page: string; nodes: number }[] = [];
    const running: Promise<unknown>[] = [];
    const bannerStale: { when: string; match: string; status: string; calledSecondsAgo: number | null }[] = [];

    /** What the TV's Now calling banner shows, and whether that match is already under way or over. */
    async function banner(when: string) {
      const b = tv.getByRole('region', { name: 'Now calling', exact: true });
      if (!(await b.count())) { observations.push(`TV Now calling at ${when}: no banner.`); return; }
      const text = ((await b.first().textContent()) ?? '').replace(/\s+/g, ' ').trim();
      const st = await light(email, id);
      const f = st.fixtures.find(x => text.includes(x.name_a) && text.includes(x.name_b));
      observations.push(`TV Now calling at ${when}: "${text.slice(0, 120)}" — that match is ${f ? f.status : 'unknown'}${f?.called_at ? `, called ${Math.round((Date.now() - Date.parse(f.called_at)) / 1000)} s ago` : ''}.`);
      if (f && f.status !== 'called') bannerStale.push({ when, match: `${f.name_a} vs ${f.name_b}`, status: f.status, calledSecondsAgo: f.called_at ? Math.round((Date.now() - Date.parse(f.called_at)) / 1000) : null });
    }

    async function deskLoop() {
      while (!stop.desk) {
        for (let c = 1; c <= CONFIG.courts && !stop.desk; c++) {
          const card = visible(page.locator(`section[data-court="${c}"]`));
          const call = card.getByRole('button', { name: `Call to Court ${c}`, exact: true });
          if (!(await call.isVisible().catch(() => false)) || !(await call.isEnabled().catch(() => false))) continue;
          const t0 = Date.now();
          await call.click().catch(() => undefined);
          await expect(card).not.toHaveAttribute('data-state', 'free', { timeout: 15_000 })
            .then(() => uiCalls.push(Date.now() - t0))
            .catch(() => problems.push({ who: 'desk', kind: 'call did not show', text: `Court ${c} still free 15 s after Call`, at: `${Math.round((Date.now() - began) / 1000)}s` }));
        }
        await sleep(400);
      }
    }

    function planFor(mt: DeskMatch): Plan {
      const stage = stageOf(mt);
      const [na, nb] = [num(mt.name_a), num(mt.name_b)];
      if (stage === 'pool') return poolPlan(mt.pool_number, roleOf(mt.pool_number, na), roleOf(mt.pool_number, nb), na, nb);
      const i = koIndex[stage] = (koIndex[stage] ?? -1) + 1;
      const kind = KO_KINDS[stage]?.[i % KO_KINDS[stage].length] ?? '3-0';
      const overtime = kind === '3-2' && (stage === 'final' || i % 2 === 1);
      return { winner: Math.min(na, nb), kind, games: shape(kind, rulesFor(stage), overtime), keepPlaying: overtime, undo: i === 1, fix: i === 2 };
    }

    async function playMatch(s: Page, court: number, mt: DeskMatch) {
      const t0 = Date.now();
      const plan = planFor(mt); planned.set(mt.id, plan);
      const rules = rulesFor(stageOf(mt));
      const winSide: Side = num(mt.name_a) === plan.winner ? 'a' : 'b';
      const name = (side: Side) => (side === 'a' ? mt.name_a : mt.name_b);
      const row: LedgerRow = { id: mt.id, stage: stageOf(mt), court, a: mt.team_a, b: mt.team_b, winner: winSide === 'a' ? mt.team_a : mt.team_b, kind: plan.kind, games: [], ms: 0, undo: 0, fix: 0, keep: 0, gameOver: 0 };
      await expect(s.getByText(`${mt.name_a} vs ${mt.name_b}`, { exact: true })).toBeVisible({ timeout: 20_000 });
      await s.getByRole('button', { name: 'Start match', exact: true }).click();
      const won = { a: 0, b: 0 };
      for (const [gi, [wp, lp]] of plan.games.entries()) {
        const gr = gameRules(rules, gi + 1);
        const gw: Side = wp > lp ? winSide : other(winSide);
        const [hi, lo] = [Math.max(wp, lp), Math.min(wp, lp)];
        const sc = { a: 0, b: 0 };
        const target = { [gw]: hi, [other(gw)]: lo } as Record<Side, number>;
        await expect(plus(s, mt.name_a, 0)).toBeVisible({ timeout: 20_000 });
        for (const [ti, who] of sequence(hi, lo, gr.points, plan.keepPlaying && gr.confirm_end).entries()) {
          // A wrong tap, then Undo (or Fix score −1), early in game 1.
          if (gi === 0 && ti === 3 && (plan.undo || plan.fix)) {
            const wrong = other(gw);
            await plus(s, name(wrong), sc[wrong]).click();
            await expect(plus(s, name(wrong), sc[wrong] + 1)).toBeVisible();
            if (plan.undo) { await s.getByRole('button', { name: 'Undo last point', exact: true }).click(); row.undo++; }
            else {
              await s.getByRole('button', { name: 'Fix score', exact: true }).click();
              await s.getByRole('button', { name: `Remove a point from ${name(wrong)}`, exact: true }).click();
              await expect(plus(s, name(wrong), sc[wrong])).toBeVisible();
              await s.getByRole('button', { name: 'Done fixing', exact: true }).click();
              row.fix++;
            }
            await expect(plus(s, name(wrong), sc[wrong])).toBeVisible();
          }
          const side = who === 'W' ? gw : other(gw);
          await plus(s, name(side), sc[side]).click();
          sc[side]++;
          const reached = Math.max(sc.a, sc.b) >= gr.points && Math.abs(sc.a - sc.b) >= gr.margin;
          if (reached && gr.confirm_end) {
            const ask = s.getByRole('dialog', { name: 'Game over?' });
            await expect(ask).toBeVisible();
            const done = sc.a === target.a && sc.b === target.b;
            await ask.getByRole('button', { name: done ? 'Game over' : 'Keep playing', exact: true }).click();
            await expect(ask).toHaveCount(0);
            if (done) row.gameOver++; else row.keep++;
          } else if (!reached) await expect(plus(s, name(side), sc[side])).toBeVisible();
          if (CONFIG.tapPauseMs) await sleep(CONFIG.tapPauseMs);
        }
        row.games.push({ ...sc });
        won[gw]++;
        if (won[gw] === CONFIG.scoring.gamesToWin) break;
        const next = `Start game ${gi + 2}`;
        await s.getByRole('button', { name: next, exact: true }).click();
        await s.getByRole('dialog', { name: next }).getByRole('button', { name: next, exact: true }).click();
      }
      await s.getByRole('button', { name: 'Send final result', exact: true }).click();
      await s.getByRole('dialog', { name: 'Send the final result?' }).getByRole('button', { name: 'Send final result', exact: true }).click();
      await expect(s.getByText(`Waiting for the desk to call the next match on Court ${court}.`, { exact: true }).or(s.getByRole('button', { name: 'Start match', exact: true }))).toBeVisible({ timeout: 30_000 });
      const unsent = s.getByText(/not sent yet|waiting to send/i);
      if (await unsent.count()) {
        await expect(unsent).toHaveCount(0, { timeout: 20_000 }).catch(async () => {
          stuck++; problems.push({ who: `scorer ${court}`, kind: 'outbox stuck', text: `${await unsent.first().textContent()} 20 s after the final result of ${mt.name_a} vs ${mt.name_b}`, at: `${Math.round((Date.now() - began) / 1000)}s` });
        });
      }
      if (await s.getByText(/wasn’t saved because the desk changed the score/).count()) { conflicts++; problems.push({ who: `scorer ${court}`, kind: 'score conflict', text: `${mt.name_a} vs ${mt.name_b}`, at: `${Math.round((Date.now() - began) / 1000)}s` }); }
      row.ms = Date.now() - t0;
      ledger.push(row);
    }

    async function scorerLoop(s: Page, court: number) {
      const start = s.getByRole('button', { name: 'Start match', exact: true });
      let calledSince = 0, lastLook = 0;
      while (!stop.scorers) {
        if (!(await start.isVisible().catch(() => false))) {
          // Every 5 s: a match the desk called that this screen still hasn't shown after 20 s is reported, then the page reloads.
          if (Date.now() - lastLook > 5000) {
            lastLook = Date.now();
            const st = await light(email, id).catch(() => null);
            const mine = st?.fixtures.find(f => f.court_number === court && f.status === 'called');
            if (!mine) calledSince = 0;
            else if (!calledSince) calledSince = Date.now();
            else if (Date.now() - calledSince > 20_000) {
              problems.push({ who: `scorer ${court}`, kind: 'scorer screen stale', text: `${mine.name_a} vs ${mine.name_b} called 20 s ago, screen still waiting; reloaded`, at: `${Math.round((Date.now() - began) / 1000)}s` });
              await s.reload(); calledSince = 0;
            }
          }
          await sleep(400);
          continue;
        }
        calledSince = 0;
        const st = await light(email, id);
        const mt = st.fixtures.find(f => f.court_number === court && f.status === 'called');
        if (!mt) { await sleep(300); continue; }
        await playMatch(s, court, mt);
      }
    }

    async function until(what: string, pred: (s: DeskState) => boolean, timeoutMs: number) {
      const t0 = Date.now();
      for (;;) {
        if (fatal) throw new Error(`stopped: ${fatal}`);
        const s = await light(email, id);
        if (pred(s)) return s;
        if (Date.now() - t0 > timeoutMs) throw new Error(`${what}: not reached in ${timeoutMs / 1000}s`);
        await sleep(3000);
      }
    }

    /**
     * Traffic per browser in two windows: busy (pool play, 8 courts scoring) and idle (after the final,
     * every page still open, nothing changing). KB per hour = bytes in the window ÷ its seconds × 3600:
     * the polls run in real time (every 2 s), so this is a real-time rate; only how often something
     * changes is faster than at a real event, so "busy" is the upper bound and "idle" the lower bound.
     * Database side of the board: what /t/[code]/data asked Supabase for (the whole answer when it went to
     * the database; about 150 bytes when it answered from its own copy).
     */
    function traffic() {
      const win = (from?: number, to?: number) => (from === undefined || to === undefined ? null : { from, to, seconds: to - from });
      const windows = { busy: win(phases['pools start'], phases['pools done']), idle: win(phases['idle start'], phases['idle end']) };
      const group = (who: string) => (/^scorer/.test(who) ? 'scorer phone (each)' : /^phone/.test(who) ? 'phone board (each)' : who);
      const members = (g: string) => new Set(bytes.filter(b => group(b.who) === g).map(b => b.who)).size;
      const out: Record<string, unknown> = {};
      for (const [name, w] of Object.entries(windows)) {
        if (!w || w.seconds <= 0) continue;
        const inWin = bytes.filter(b => b.t >= w.from && b.t < w.to);
        const rows: Record<string, unknown> = {};
        for (const g of [...new Set(inWin.map(b => group(b.who)))].sort()) {
          const mine = inWin.filter(b => group(b.who) === g), n = members(g) || 1;
          const sum = mine.reduce((x, b) => x + b.wire, 0) / n;
          const byKey = Object.fromEntries([...new Set(mine.map(b => b.key))].sort().map(k => {
            const ks = mine.filter(b => b.key === k);
            return [k, { requests: Math.round(ks.length / n), kbPerRequest: +(ks.reduce((x, b) => x + b.wire, 0) / ks.length / 1024).toFixed(1) }];
          }));
          const board = mine.filter(b => b.decoded !== undefined);
          rows[g] = {
            kbPerHour: Math.round(sum / 1024 / w.seconds * 3600), requests: Math.round(mine.length / n), byKey,
            ...(board.length ? {
              boardJsonKbPerHour: Math.round(board.reduce((x, b) => x + (b.decoded ?? 0), 0) / n / 1024 / w.seconds * 3600),
              boardDatabaseKbPerHour: Math.round(board.reduce((x, b) => x + (b.source === 'cache' ? 150 : (b.decoded ?? 0)), 0) / n / 1024 / w.seconds * 3600),
              boardAnsweredFromCopy: board.filter(b => b.source === 'cache').length,
            } : {}),
          };
        }
        out[name] = { ...w, perBrowser: rows };
      }
      return out;
    }

    /** The JSON report: written at the end, and also when the run stops early. */
    async function writeReport(aborted: string | null) {
      const final = await light(email, id);
      const poolLedger = ledger.filter(l => l.stage === 'pool');
      const keys = [...new Set(samples.map(s => s.key))].sort();
      const timings = keys.map(key => {
        const v = samples.filter(s => s.key === key).map(s => s.ms);
        const p95 = percentile(v, 0.95) as number;
        return { key, n: v.length, p50: percentile(v, 0.5), p95, max: Math.round(Math.max(...v)), slow: p95 > CONFIG.slowP95Ms };
      });
      timings.push({ key: 'desk UI: Call click → court card not free', n: uiCalls.length, p50: percentile(uiCalls, 0.5), p95: percentile(uiCalls, 0.95) as number, max: Math.max(0, ...uiCalls), slow: (percentile(uiCalls, 0.95) as number) > CONFIG.slowP95Ms });
      const byKind = (k: Kind, stage?: string) => ledger.filter(l => l.kind === k && (!stage || (stage === 'pool' ? l.stage === 'pool' : l.stage !== 'pool'))).length;
      const counts = {
        matchesScored: ledger.length, poolScored: poolLedger.length, knockoutScored: ledger.length - poolLedger.length,
        administrative: final.fixtures.filter(f => f.administrative_kind).length, fixtures: final.fixtures.length, finished: final.fixtures.filter(f => f.status === 'finished').length,
        games: ledger.reduce((n, l) => n + l.games.length, 0),
        points: ledger.reduce((n, l) => n + l.games.reduce((x, g) => x + g.a + g.b, 0), 0),
        results: { pool: { '3-0': byKind('3-0', 'pool'), '3-1': byKind('3-1', 'pool'), '3-2': byKind('3-2', 'pool') }, knockout: { '3-0': byKind('3-0', 'ko'), '3-1': byKind('3-1', 'ko'), '3-2': byKind('3-2', 'ko') } },
        game5Played: ledger.filter(l => l.games.length === 5).length,
        gameOverConfirms: ledger.reduce((n, l) => n + l.gameOver, 0), keepPlaying: ledger.reduce((n, l) => n + l.keep, 0),
        undos: ledger.reduce((n, l) => n + l.undo, 0), fixes: ledger.reduce((n, l) => n + l.fix, 0),
        deskCalls: uiCalls.length, outboxStuck: stuck, conflicts,
        matchSeconds: { p50: percentile(ledger.map(l => l.ms / 1000), 0.5), max: Math.round(Math.max(...ledger.map(l => l.ms)) / 1000) },
      };
      const grouped = Object.entries(problems.reduce<Record<string, { n: number; who: Set<string>; first: string; at: string }>>((acc, p) => {
        const k = `${p.kind}: ${p.text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '[id]').replace(/\?.*$/, '?…').slice(0, 140)}`;
        acc[k] ??= { n: 0, who: new Set(), first: p.text, at: p.at }; acc[k].n++; acc[k].who.add(p.who); return acc;
      }, {})).map(([k, v]) => ({ problem: k, count: v.n, who: [...v.who].sort(), firstAt: v.at }));
      const report = {
        run: RUN, event: id, aborted, wallClockSeconds: Math.round((Date.now() - began) / 1000), phases, config: CONFIG,
        environment: { node: process.version, platform: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memoryGb: Math.round(os.totalmem() / 2 ** 30), baseURL, browsers: { scorers: CONFIG.courts, desk: 1, deskTabs: 2, tv: 1, phones: 3 } },
        teamsUploadMs: uploadMs, lineupsPasteAndLockMs: lineupMs, counts, timings,
        requestsByBrowser: Object.fromEntries([...new Set(samples.map(x => x.who))].sort().map(w => [w, Object.fromEntries([...new Set(samples.filter(x => x.who === w).map(x => x.key))].sort().map(k => [k, samples.filter(x => x.who === w && x.key === k).length]))])),
        traffic: traffic(),
        bannerStale, checks, problems: grouped, observations, tvPools, tvBracket,
        ledger: ledger.map(l => ({ ...l, a: nameOf.get(l.a), b: nameOf.get(l.b), winner: nameOf.get(l.winner) })),
      };
      await writeFile(`${OUT}/scale.json`, JSON.stringify(report, null, 2));
      await writeFile(info.outputPath('scale.json'), JSON.stringify(report, null, 2));
      console.log('SCALE-32', JSON.stringify({ ...report, ledger: undefined, config: undefined }, null, 1));
    }

    let aborted: string | null = null;
    try {
      // ── 12. Pools: everyone at once ──
      mark('pools start');
      const scorerRuns = scorers.map((s, i) => scorerLoop(s, i + 1).catch(async e => {
        const text = String((e as Error).message).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 4).join(' | ');
        problems.push({ who: `scorer ${i + 1}`, kind: 'scorer loop stopped', text, at: `${Math.round((Date.now() - began) / 1000)}s` });
        fatal ??= `scorer ${i + 1}: ${text}`; stop.scorers = true; stop.desk = true;
        await s.screenshot({ path: `${OUT}/fail-scorer-${i + 1}.png`, fullPage: true }).catch(() => undefined);
      }));
      let deskRun = deskLoop();
      running.push(...scorerRuns, deskRun);
      // The TV and the boards while all 8 courts are busy.
      await until('8 courts busy', s => s.fixtures.filter(f => f.status === 'playing').length >= CONFIG.courts, 120_000).catch(e => observations.push(String(e.message)));
      await banner('8 courts busy');
    await check('TV Courts (1920×1080): 8 court cards, all fit', tv, async () => {
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'courts');
        for (let c = 1; c <= CONFIG.courts; c++) await expect(tv.getByRole('article', { name: `Court ${c}`, exact: true })).toBeVisible();
        await expectSlideFits(tv);
      });
      await tv.screenshot({ path: `${OUT}/10-tv-courts-8.png`, animations: 'disabled' });
      await check('Line-ups on the TV: each busy court shows its game’s players, whole names only, never attendance', tv, async () => {
        await expect.poll(() => tv.locator('[data-lineup-side]').count()).toBeGreaterThanOrEqual(2 * CONFIG.courts - 2);
        await expect(tv.locator('main')).not.toContainText(/checked in|Changed after lock|missing/i);
        expect(await tv.locator('[data-lineup-side]').evaluateAll(els => els.filter(e => e.scrollHeight > e.clientHeight + 1).length)).toBe(0);
      });
      await check('Line-ups on the scorer: court 1 shows the game being played', scorers[0], async () => {
        await expect(scorers[0].locator('[data-lineup-game][data-current]')).toContainText(/^Game \d/);
      });
      await scorers[0].screenshot({ path: `${OUT}/10b-scorer-lineup.png`, fullPage: true });
      await check('Phone board Courts (390): no sideways scroll, live courts listed', phones[0], async () => {
        await phones[0].getByRole('tab', { name: 'Courts', exact: true }).click();
        await expect.poll(() => phones[0].evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
      });
      await phones[0].screenshot({ path: `${OUT}/11-phone-courts.png`, fullPage: true });
      observations.push(`Phone board Courts tab: ${await phones[0].getByRole('article', { name: /^Court \d+$/ }).count()} court cards shown while ${CONFIG.courts} were busy.`);
      await page.screenshot({ path: `${OUT}/12-desk-courts-busy.png`, fullPage: true });

      await until('pool play finished', s => s.fixtures.filter(f => stageOf(f) === 'pool').every(f => f.status === 'finished'), 60 * 60_000);
      mark('pools done');
      stop.desk = true; await deskRun;

      // ── 13. After the pools: the tie cases, Pool D's order, the boards ──
      await banner('pools done');
      model = await advancement(email, id);
      const rows = (p: number) => model.pools.find(x => x.number === p)!.rows;
      const poolLedger = ledger.filter(l => l.stage === 'pool');
      await check('Every pool match played through the scorer screens except the 3 forfeited ones (45 + 3)', null, async () => {
        expect(poolLedger).toHaveLength(45);
      });
      await check('Standings: played, wins and losses match the scorers’ results, team by team', null, async () => {
        for (const p of model.pools) for (const r of p.rows) {
          if (num(r.name) === forfeiter) continue;
          const games = poolLedger.filter(g => [g.a, g.b].includes(r.team));
          const wins = games.filter(g => g.winner === r.team).length;
          expect({ team: r.name, played: r.played, wins: r.wins }).toEqual({ team: r.name, played: games.length, wins });
        }
      });
      await check('Pool C: 3-way tie on wins split by game difference (r1, r3, r2, r4)', null, async () => {
        expect(rows(3).map(r => [num(r.name), r.wins])).toEqual([[team(3, 1), 2], [team(3, 3), 2], [team(3, 2), 2], [team(3, 4), 0]]);
        expect(rows(3).slice(0, 3).map(r => r.game_difference)).toEqual([4, 3, 2]);
      });
      await check('Pool D: 3-way tie still unresolved after every tiebreaker (needs the director)', null, async () => {
        expect(rows(4).filter(r => r.unresolved).map(r => num(r.name)).sort((x, y) => x - y)).toEqual([team(4, 1), team(4, 2), team(4, 3)].sort((x, y) => x - y));
        expect(model.qualification_issue).not.toBeNull();
      });
      await check('Pool H: the team that forfeited is not eligible and its pool still has 3 ranked teams', null, async () => {
        const h = rows(8);
        expect(h.find(r => num(r.name) === forfeiter)?.eligible).toBe(false);
        expect(h.filter(r => r.eligible).map(r => num(r.name))).toEqual([team(8, 1), team(8, 2), team(8, 3)]);
      });
      // Standings screen, Pool C in words.
      await check('Standings screen: Pool C rows in tie-break order', standingsTab, async () => {
        await standingsTab.reload();
        await standingsTab.getByRole('combobox', { name: 'Choose a pool' }).selectOption('3');
        const table = standingsTab.getByRole('table', { name: 'Pool C', exact: true }).filter({ visible: true });
        const texts = await table.locator('tbody tr').evaluateAll(trs => trs.map(tr => tr.textContent ?? ''));
        const order = [1, 3, 2, 4].map(r => teamName(team(3, r)));
        // Team rows only (the table also has an "Advance line" divider row).
        expect(texts.map(t => order.findIndex(n => t.includes(n))).filter(i => i >= 0)).toEqual([0, 1, 2, 3]);
      });
      await standingsTab.screenshot({ path: `${OUT}/20-standings-pool-c.png`, fullPage: true });
      // Exceptions › Pool D · Tie order: r2, r3, r1, r4.
      await page.goto(`${base}/standings/exceptions`);
      const tie = visible(page.locator('details').filter({ hasText: 'Pool D · Tie order' }));
      await tie.locator('summary').click();
      for (const [i, r] of [2, 3, 1, 4].entries()) await tie.getByLabel(`Position ${i + 1}`, { exact: true }).selectOption(idOf.get(teamName(team(4, r)))!);
      await review(tie, REASON, 'Preview tie order', 'Confirm tie order');
      await expect.poll(async () => (await advancement(email, id)).qualification_issue).toBeNull();
      model = await advancement(email, id);
      const expectedQualifiers = (p: number) => (p === 3 ? [1, 3] : p === 4 ? [2, 3] : [1, 2]).map(r => team(p, r));
      await check('Qualifiers: 16, the right two per pool, in order', null, async () => {
        expect(model.qualifiers).toHaveLength(16);
        for (let p = 1; p <= CONFIG.pools; p++) expect(model.qualifiers.filter(x => x.pool === p).sort((a, b) => a.position - b.position).map(x => num(x.name))).toEqual(expectedQualifiers(p));
      });

      // TV Pools: every page, every pool, all 4 rows, nothing cut.
      const where = async () => `${await tv.locator('main').getAttribute('data-view')}|${(await tv.getByTestId('tv-page').count()) ? await tv.getByTestId('tv-page').textContent() : ''}`;
      await check('TV Pools (1920×1080): all 8 pools, every row shown and inside its card on every page', tv, async () => {
        await tv.getByRole('navigation', { name: 'TV controls' }).getByRole('button', { name: 'Pools', exact: true }).click();
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'pools');
        for (let step = 0; step < 10 && (await tv.locator('main').getAttribute('data-view')) === 'pools'; step++) {
          await expectSlideFits(tv);
          const pagePools = await tv.locator("section[aria-label^='Pool ']").evaluateAll(secs => secs.map(sec => {
            const box = sec.getBoundingClientRect();
            const rs = [...sec.querySelectorAll('[data-testid^="public-standing-"]')];
            const cut = rs.filter(r => { const b = r.getBoundingClientRect(); return b.bottom > box.bottom + 1 || b.top < box.top - 1 || b.bottom > window.innerHeight; }).length;
            return { label: sec.getAttribute('aria-label') ?? '', rows: rs.length, cut };
          }));
          tvPools.push({ page: (await where()).split('|')[1], pools: pagePools, perPage: await tv.locator('[data-pools-per-page]').getAttribute('data-pools-per-page') });
          await tv.screenshot({ path: `${OUT}/21-tv-pools-${step + 1}.png`, animations: 'disabled' });
          const before = await where();
          await tv.keyboard.press('ArrowRight');
          await expect.poll(where).not.toBe(before);
        }
        const seen = tvPools.flatMap(p => p.pools);
        expect(seen.map(p => p.label)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(l => `Pool ${l}`));
        expect(seen.map(p => p.rows)).toEqual(model.pools.map(p => p.rows.length));
        expect(seen.every(p => p.cut === 0)).toBe(true);
      });
      await check('Phone board Pools (390): 8 pool tables with every row, no sideways page scroll', phones[1], async () => {
        await phones[1].reload();
        await phones[1].getByRole('tab', { name: 'Pools', exact: true }).click();
        const counts = await phones[1].locator("section[aria-label^='Pool ']").evaluateAll(secs => secs.map(s => s.querySelectorAll('[data-testid^="public-standing-"]').length));
        expect(counts).toEqual(model.pools.map(p => p.rows.length));
        expect(await phones[1].evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
      });
      await phones[1].screenshot({ path: `${OUT}/22-phone-pools.png`, fullPage: true });

      // ── 14. Confirm knockout: Matchups (by pool finish) → Review ──
      mark('knockout confirm start');
      await page.goto(`${base}/standings/knockout?step=2`);
      await expect(page.getByText('Step 2 of 3')).toBeVisible();
      await page.screenshot({ path: `${OUT}/23-matchups.png`, fullPage: true });
      await page.getByRole('button', { name: 'Review the matchups' }).click();
      await expect(page.getByText('Step 3 of 3')).toBeVisible();
      await review(page, REASON, 'Preview the bracket', 'Confirm knockout');
      await expect(page).toHaveURL(new RegExp(`${base}/standings\\?done=knockout$`));
      model = await advancement(email, id);
      const r16 = model.nodes.filter(n => n.stage === 'round_16').sort((a, b) => a.position - b.position);
      const qual = new Map(model.qualifiers.map(x => [x.team, x]));
      await check('Round of 16: 8 matches, each a pool winner v a pool second from another pool, all 16 qualifiers once', null, async () => {
        expect(r16).toHaveLength(8);
        for (const n of r16) {
          const [a, b] = [qual.get(n.team_a!)!, qual.get(n.team_b!)!];
          expect([a.position, b.position].sort()).toEqual([1, 2]);
          expect(a.pool).not.toBe(b.pool);
        }
        expect(new Set(r16.flatMap(n => [n.team_a, n.team_b])).size).toBe(16);
      });
      observations.push(`Round of 16 pairs: ${r16.map(n => `${nameOf.get(n.team_a!)} (${'ABCDEFGH'[qual.get(n.team_a!)!.pool - 1]}${qual.get(n.team_a!)!.position}) v ${nameOf.get(n.team_b!)} (${'ABCDEFGH'[qual.get(n.team_b!)!.pool - 1]}${qual.get(n.team_b!)!.position})`).join('; ')}`);
      await check('Fixed bracket: 15 knockout matches, no third place', null, async () => {
        expect(model.nodes).toHaveLength(15);
        expect(model.nodes.some(n => n.stage === 'third_place')).toBe(false);
      });
      await check('TV Bracket (1920×1080): every bracket page fits, all 15 matches shown', tv, async () => {
        await tv.getByRole('navigation', { name: 'TV controls' }).getByRole('button', { name: 'Bracket', exact: true }).click();
        await expect(tv.locator('main')).toHaveAttribute('data-view', 'bracket');
        await expect(tv.locator('[data-bracket-node]').first()).toBeVisible({ timeout: 15_000 });
        const seen = new Set<string>();
        for (let step = 0; step < 6 && (await tv.locator('main').getAttribute('data-view')) === 'bracket'; step++) {
          await expectSlideFits(tv);
          const refs = await tv.locator('[data-bracket-node]').evaluateAll(els => els.map(e => e.getAttribute('data-bracket-node')!));
          refs.forEach(r => seen.add(r));
          tvBracket.push({ page: (await where()).split('|')[1], nodes: refs.length });
          await tv.screenshot({ path: `${OUT}/24-tv-bracket-${step + 1}.png`, animations: 'disabled' });
          const before = await where();
          await tv.keyboard.press('ArrowRight');
          await expect.poll(where).not.toBe(before);
        }
        expect(seen.size).toBe(15);
      });
      await tv.getByRole('navigation', { name: 'TV controls' }).getByRole('button', { name: 'Courts', exact: true }).click();
      await check('Phone board Bracket (390): the round of 16 is listed, no sideways page scroll', phones[2], async () => {
        await phones[2].reload();
        await phones[2].getByRole('tab', { name: 'Bracket', exact: true }).click();
        await expect(phones[2].locator('[data-bracket-node]').first()).toBeVisible();
        expect(await phones[2].locator('[data-bracket-node]').count()).toBeGreaterThanOrEqual(8);
        expect(await phones[2].evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
      });
      await phones[2].screenshot({ path: `${OUT}/25-phone-bracket-16.png`, fullPage: true });

      // ── 15. Knockout: R16 → final, the same scorers and desk ──
      mark('knockout start');
      await page.goto(`${base}/desk`);
      stop.desk = false; deskRun = deskLoop(); running.push(deskRun);
      await until('knockout finished', s => s.fixtures.filter(f => stageOf(f) !== 'pool').length === 15 && s.fixtures.every(f => f.status === 'finished'), 60 * 60_000);
      mark('knockout done');
      await banner('final finished');
      stop.desk = true; stop.scorers = true;
      await Promise.all([deskRun, ...scorerRuns]);

      // ── 16. Results: desk v scorers v the public board; champion everywhere ──
      const final = await light(email, id);
      model = await advancement(email, id);
      const finished = final.fixtures.filter(f => !f.administrative_kind);
      await check('No stale or conflicting score: every match on the desk has exactly the games the scorer entered', null, async () => {
        const wrong = finished.filter(f => {
          const l = ledger.find(x => x.id === f.id);
          return !l || JSON.stringify(f.games.map(g => ({ a: g.a, b: g.b }))) !== JSON.stringify(l.games) || f.winner !== l.winner;
        }).map(f => `${f.name_a} vs ${f.name_b}`);
        expect(wrong).toEqual([]);
      });
      await check('Each round played under its own scoring (pools and R16: event rules; QF, SF, final: rally 11, G5 21)', null, async () => {
        for (const f of finished) for (let g = 1; g <= 5; g++) expect(gameRules(f.scoring_rules!, g), `${stageOf(f)} game ${g}`).toEqual(gameRules(rulesFor(stageOf(f)), g));
      });
      const qualifiers16 = [...qual.values()].map(x => num(x.name));
      const champion = teamName(Math.min(...qualifiers16));
      await check(`Champion: ${champion} (lowest team number wins every knockout match in the plan)`, null, async () => {
        expect(nameOf.get(model.champion!)).toBe(champion);
      });
      await check('Champion shown on the TV and a phone board', tv, async () => {
        await expect(tv.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(phones[0].getByText(`Champion: ${champion}`, { exact: true })).toBeVisible({ timeout: 20_000 });
      });
      const board = (await (await phones[0].request.get(`${path}/data`)).json()).board as { matches: { ref: string; winner: string | null }[] };
      await check('Public board data: 63 matches, every winner matches the desk', null, async () => {
        expect(board.matches).toHaveLength(63);
        for (const f of final.fixtures) expect(board.matches.find(x => x.ref === ref(f.id))?.winner ?? null).toBe(f.winner ? ref(f.winner) : null);
      });
      await check('Scorer phones: nothing left waiting to send at the end', null, async () => {
        for (const s of scorers) expect(await s.getByText(/not sent yet/).count()).toBe(0);
      });
      await tv.screenshot({ path: `${OUT}/30-tv-champion.png`, animations: 'disabled' });
      await phones[2].reload(); await phones[2].getByRole('tab', { name: 'Bracket', exact: true }).click();
      await phones[2].screenshot({ path: `${OUT}/31-phone-bracket-final.png`, fullPage: true });
      await page.screenshot({ path: `${OUT}/32-desk-end.png`, fullPage: true });
      mark('end');

      // ── Idle traffic: every page open on its main view, nothing changing, for CONFIG.idleSeconds ──
      await page.goto(`${base}/desk`);
      await Promise.all([phones[0], phones[1], phones[2]].map(async p => { await p.getByRole('tab', { name: 'Courts', exact: true }).click(); }));
      await tv.getByRole('navigation', { name: 'TV controls' }).getByRole('button', { name: 'Courts', exact: true }).click();
      await sleep(5000);
      mark('idle start');
      await sleep(CONFIG.idleSeconds * 1000);
      mark('idle end');

    } catch (e) {
      aborted = String((e as Error).message ?? e).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 6).join(' | ');
      stop.desk = true; stop.scorers = true;
      await page.screenshot({ path: `${OUT}/aborted-desk.png`, fullPage: true }).catch(() => undefined);
      await Promise.allSettled(running);
    }
    await writeReport(aborted);
    expect(aborted, 'the run stopped early (see scale.json)').toBeNull();
    expect(checks.filter(c => !c.ok), 'failed checks (see scale.json)').toEqual([]);
  } finally {
    await Promise.all([...contexts, deskContext].map(c => c.close().catch(() => undefined)));
  }
});
