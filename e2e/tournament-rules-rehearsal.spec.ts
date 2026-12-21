import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { dictionaries as dictionary } from "../src/lib/i18n/dictionary";
import { PRESET } from "../src/lib/tournament/advancement/rules";
import type { AdvancementState } from "../src/lib/tournament/advancement/types";
import type { DeskMatch, DeskState } from "../src/lib/tournament/desk";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { expectSlideFits, tvControls } from "./support/tv";

/*
 * T8 batch 4: the full rules rehearsal (docs/design/t8-rules/PROPOSAL.md, "Full Kapatid-style
 * event"). One 32-team event, built like the T6 rehearsal: most matches through the RPC helpers,
 * the key steps through the real v22 screens.
 *
 * - Teams: 6 players each, uploaded from a file with a Category column; Intermediate / Beginner,
 *   rule 3 + 3. Team 07 breaks it: one advisory, Save still works.
 * - 8 pools of 4, top 2 go on. Best of 5: games 1–4 side-out to 11 win by 2, game 5 rally to 21
 *   with "Game over?"; game 1 named.
 * - One pool match on a scorer's phone: 2–2, game 5 to 21–19, Keep playing, 23–21, Game over;
 *   one point sent while offline, then synced.
 * - Tiebreakers: head-to-head (2 teams) → game difference → point difference → committee.
 *   Pool C ends on a 3-way tie split by game difference; Pool D stays tied and the director's
 *   order decides it.
 * - Round of 16 from a bowl ("Enter a draw", winners v runners-up): a same-pool pair is refused
 *   in words, corrected and confirmed. Quarterfinals drawn by hand, semifinals by the app; third
 *   place and final played; the champion on the phone board and the TV.
 * - The TV is manual the whole time: Courts by default, view buttons and arrow keys, Now calling
 *   on a desk call, game names, the "Drawn after…" placeholders, the shared "Dummy Barangay"
 *   prefix hidden on court cards. Every view fits at 1920×1080 and 1280×720.
 * - At the end the event is archived: the desk is read-only and the board still opens.
 *
 * Team names are "Dummy Barangay Team 01" … "Team 32": a court card keeps a word with a letter
 * (names.ts), so the hidden prefix is exactly "Dummy Barangay" and the card says "Team 05".
 * Dummy names and example.com only. Screenshots go to test-results/t8-b4/.
 */

const PHONE = { width: 390, height: 844 };
const TV_SIZES = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }] as const;
const OUT = "test-results/t8-b4";
const REASON = "Dummy Cup rehearsal (test data only)";
const READ_ONLY = "This tournament is archived. Move it back to Active to make changes.";
/** Long dummy names with no shared first word: nothing to hide, so the TV's pool fallback has to act. */
const LONG_WORDS = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima", "Mike", "November", "Oscar", "Papa",
  "Quebec", "Romeo", "Sierra", "Tango", "Uniform", "Victor", "Whiskey", "Xray", "Yankee", "Zulu", "Amber", "Birch", "Cedar", "Dune", "Ember", "Fern"];
const en = dictionary.en;

const ref = (s: string) => createHash("md5").update(s).digest("hex");
const team = (n: number) => `Dummy Barangay Team ${String(n).padStart(2, "0")}`;
const number = (name: string) => Number(name.slice(-2));
const visible = (l: Locator) => l.filter({ visible: true });
const plus = (page: Page, name: string, now: number) => page.getByRole("button", { name: `Add a point for ${name}, now ${now}`, exact: true });
const state = (e: string, id: string) => localAdminRpc<DeskState>(e, `select public.tournament_desk_state(${q(id)})`);
const model = (e: string, id: string) => localAdminRpc<AdvancementState>(e, `select public.admin_tournament_advancement(${q(id)})`);
async function desk(e: string, id: string, kind: string, args: unknown) {
  const s = await state(e, id);
  return localAdminRpc(e, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}

/** Pool p (1–8, A–H) holds teams 4p−3 … 4p. */
const POOLS = Array.from({ length: 8 }, (_, p) => [1, 2, 3, 4].map((k) => 4 * p + k));
type Games = [number, number][];
const SWEEP: Games = [[11, 5], [11, 5], [11, 5]];
const THREE_ONE: Games = [[11, 5], [5, 11], [11, 5], [11, 5]];
/**
 * Every pool result except the phone match (05 v 06), as [winner, games from the winner's side].
 * By default the lower number wins 3–0.
 * - Pool C: 09 > 10 3–0, 10 > 11 3–1, 11 > 09 3–1, all beat 12: 2 wins each, games +4 / +3 / +2,
 *   so game difference ranks 09, 11, 10 (head-to-head (2 teams) is skipped with three tied).
 * - Pool D: 13 > 14, 14 > 15, 15 > 13, all 3–1 with the same scores, all beat 16 3–0: identical
 *   wins, games and points, so the director's order decides (the committee).
 */
function plan(x: number, y: number): [number, Games] {
  const [lo, hi] = [Math.min(x, y), Math.max(x, y)];
  const special: Record<string, [number, Games]> = {
    "9-10": [9, SWEEP], "10-11": [10, THREE_ONE], "9-11": [11, THREE_ONE],
    "13-14": [13, THREE_ONE], "14-15": [14, THREE_ONE], "13-15": [15, THREE_ONE],
  };
  return special[`${lo}-${hi}`] ?? [lo, SWEEP];
}

/**
 * Call one match to a court, then start, play and finalize it in one local transaction: each
 * game's loser scores first, then the winner reaches 11 (games 1–4 end by themselves).
 */
async function result(e: string, id: string, m: DeskMatch, court: number, winner: "a" | "b", games: Games) {
  const actions: { kind: string; args?: unknown }[] = [{ kind: "start" }];
  games.forEach(([w, l], i) => {
    if (i) actions.push({ kind: "next" });
    const [loserSide, winnerSide] = w > l ? [winner === "a" ? "b" : "a", winner] : [winner, winner === "a" ? "b" : "a"];
    for (let n = 0; n < Math.min(w, l); n++) actions.push({ kind: "point", args: { side: loserSide, delta: 1 } });
    for (let n = 0; n < Math.max(w, l); n++) actions.push({ kind: "point", args: { side: winnerSide, delta: 1 } });
  });
  actions.push({ kind: "finalize" });
  await localAdminRpc(e, `do $m$ declare r int; s jsonb; x jsonb; begin
    perform public.admin_tournament_desk(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,'call',${q(JSON.stringify({ match: m.id, court }))}::jsonb);
    select (f->>'score_revision')::int into r from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f where f->>'id'=${q(m.id)};
    for x in select * from jsonb_array_elements(${q(JSON.stringify(actions))}::jsonb) loop
      s := public.tournament_score(${q(m.id)},r,gen_random_uuid(),x->>'kind',coalesce(x->'args','{}'::jsonb));
      r := (s->>'score_revision')::int;
    end loop;
  end $m$; select 'true'::jsonb`);
}
/** A pool match by plan(); a knockout match: the first team named wins 3–0. */
async function play(e: string, id: string, m: DeskMatch) {
  if (m.stage && m.stage !== "pool") return result(e, id, m, 2, "a", SWEEP);
  const [winner, games] = plan(number(m.name_a), number(m.name_b));
  return result(e, id, m, 2, number(m.name_a) === winner ? "a" : "b", games);
}
async function playAll(e: string, id: string, stage: string) {
  for (const m of (await state(e, id)).fixtures.filter((f) => (f.stage ?? "pool") === stage && f.status === "scheduled")) await play(e, id, m);
}

/** PD-11: Reason, Preview, What changes, the box, Confirm. */
async function review(scope: Page | Locator, reason: string, preview: string, confirm: string) {
  await visible(scope.getByLabel("Reason", { exact: true })).fill(reason);
  await visible(scope.getByRole("button", { name: preview, exact: true })).click();
  await expect(visible(scope.getByRole("region", { name: "What changes", exact: true }))).toBeVisible();
  await visible(scope.getByLabel("I checked what changes and confirm it")).check();
  await visible(scope.getByRole("button", { name: confirm, exact: true })).click();
}
/** Only the visible Standings stage card (cacheComponents keeps earlier pages in the DOM). */
const stage = (page: Page, name: string) => page.locator(`[data-stage="${name}"]`).filter({ visible: true });
const tvView = (tv: Page) => tv.locator("main");
const controls = (tv: Page) => tvControls(tv);
async function tvContext(browser: Browser, size: { width: number; height: number }) {
  return browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
}
/** The TV's view and page ("bracket|Bracket · 2 / 2"), to know when an arrow key has moved it. */
const where = async (tv: Page) => {
  const page = tv.getByTestId("tv-page");
  return `${await tvView(tv).getAttribute("data-view")}|${(await page.count()) ? await page.textContent() : ""}`;
};

test("T8 rehearsal: 32 squads with categories, best of 5 with Game over?, Kapatid-style tiebreakers, bowl draws, a manual TV and an archived event", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await page.setViewportSize(PHONE);
  const email = uniqueEmail("t8-rehearsal");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Dummy Cup rehearsal',null,4))`);
  const base = `/admin/tournaments/${id}`;
  const m = en.tournamentTeams;

  // ── 1. Teams: categories and the 3 + 3 rule, then a file with a Category column ──
  await page.goto(`${base}/teams`);
  const categories = page.getByRole("form", { name: m.categoriesTitle });
  await categories.getByRole("button", { name: m.addCategory }).click();
  await categories.getByRole("textbox", { name: m.categoryLabel(1) }).fill("Intermediate");
  await categories.getByRole("button", { name: m.addCategory }).click();
  await categories.getByRole("textbox", { name: m.categoryLabel(2) }).fill("Beginner");
  await categories.getByRole("switch", { name: m.ruleLabel }).check();
  for (let i = 0; i < 3; i++) {
    await categories.getByRole("button", { name: m.more("Intermediate") }).click();
    await categories.getByRole("button", { name: m.more("Beginner") }).click();
  }
  await categories.getByRole("button", { name: m.saveCategories }).click();
  await expect(page.getByText(m.categoriesSaved)).toBeVisible();
  // The toast comes before the refreshed props: the Teams editor is keyed by revision and remounts
  // when they land, which would drop a file chosen in between. Load the saved page before uploading.
  await page.reload();
  await expect(categories.getByRole("textbox", { name: m.categoryLabel(1) })).toHaveValue("Intermediate");
  await expect(categories.getByRole("textbox", { name: m.categoryLabel(2) })).toHaveValue("Beginner");
  await expect(categories.getByRole("switch", { name: m.ruleLabel })).toBeChecked();

  // One player per row. Team 07 has 2 Intermediate + 4 Beginner; one cell is lower case.
  const label = (n: number, k: number) => (n === 7 ? (k <= 2 ? "Intermediate" : "Beginner") : k <= 3 ? (n === 1 && k === 1 ? "intermediate" : "Intermediate") : "Beginner");
  const csv = ["Team,Player,Category", ...Array.from({ length: 32 }, (_, i) => i + 1).flatMap((n) =>
    [1, 2, 3, 4, 5, 6].map((k) => `${team(n)},Dummy Player ${String(n).padStart(2, "0")}-${k},${label(n, k)}`))].join("\n");
  await page.getByLabel(en.rosterUpload.file, { exact: true }).setInputFiles({ name: "dummy-cup-squads.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const columns = page.getByRole("region", { name: m.columnsTitle });
  await expect(columns.getByRole("combobox", { name: m.categoryColumn })).toHaveValue("2");
  await columns.getByRole("button", { name: m.previewTeams }).click();
  const preview = page.getByRole("form", { name: m.previewTitle });
  await expect(preview.getByRole("heading", { name: m.lookRight(31, 32) })).toBeVisible();
  const problems = preview.getByRole("region", { name: m.needsLook(1) });
  await expect(problems.getByRole("listitem")).toHaveCount(1);
  await expect(problems).toContainText(team(7));
  await expect(problems).toContainText("2 Intermediate, 4 Beginner — rule says 3 + 3");
  await page.screenshot({ path: `${OUT}/teams-preview-advisory.png`, fullPage: true });
  // Advisory only: Save stays open and saves every team as uploaded.
  await preview.getByRole("button", { name: m.save(32) }).click();
  await expect(page.getByText(m.savedTeams(32))).toBeVisible();
  const saved = await localAdminRpc<{ id: string; name: string; players: string[]; categories?: string[] }[]>(email, `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(saved).toHaveLength(32);
  expect(saved.every((t) => t.players.length === 6)).toBe(true);
  expect(saved.find((t) => t.name === team(1))!.categories).toEqual(["Intermediate", "Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner"]);
  expect(saved.find((t) => t.name === team(7))!.categories).toEqual(["Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner", "Beginner"]);

  // ── 2. Draw: 8 pools of 4 (A = 01–04 … H = 29–32), top 2 go on ──
  const ids = new Map(saved.map((t) => [t.name, t.id]));
  const pools = POOLS.map((p) => p.map((n) => ids.get(team(n))!));
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},(select revision from public.admin_get_tournament(${q(id)})),gen_random_uuid(),2,${q(JSON.stringify(pools))}::jsonb))`);
  expect((await state(email, id)).fixtures).toHaveLength(48);
  // After the draw the roster is locked, and the chip still says which team breaks the rule.
  await page.goto(`${base}/teams`);
  await expect(page.locator("[data-composition]").filter({ visible: true })).toHaveCount(1);

  // ── 3. Scoring: best of 5, side-out to 11; Setup › Scoring names game 1 and makes game 5 rally to 21 with Game over? ──
  await desk(email, id, "settings", { courts: 4, rest: 0, points: 11, margin: 2, needed: 3, format: "side_out", confirmed: true });
  await page.goto(`${base}/setup/scoring`);
  const gamesList = page.getByRole("region", { name: "Games", exact: true });
  await expect(page.getByRole("radio", { name: /Best of 5 to 11/ })).toBeChecked();
  await expect(gamesList.getByRole("button", { name: /^Game \d/ })).toHaveCount(5);
  await gamesList.getByRole("button", { name: /^Game 1/ }).click();
  let sheet = page.getByRole("dialog", { name: "Game 1" });
  await sheet.getByLabel("Name (optional)").fill("Intermediate Doubles");
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await gamesList.getByRole("button", { name: "Name game 5 “Deciding game”" }).click();
  await gamesList.getByRole("button", { name: /^Game 5 · Deciding game/ }).click();
  sheet = page.getByRole("dialog", { name: "Game 5" });
  await sheet.getByRole("switch", { name: /Use different scoring/ }).check();
  await sheet.getByLabel("Points to win a game").fill("21");
  await sheet.getByRole("radio", { name: "Rally" }).check();
  await sheet.getByRole("switch", { name: /confirm the end of this game/ }).check();
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  const settings = await state(email, id);
  expect([settings.points, settings.margin, settings.needed, settings.format, settings.confirmed]).toEqual([11, 2, 3, "side_out", true]);
  expect(settings.per_game).toEqual([{ game: 1, name: "Intermediate Doubles" }, { game: 5, name: "Deciding game", points: 21, margin: 2, format: "rally", confirm_end: true }]);
  await localAdminRpc(email, `do $a$ declare t jsonb; begin
    for t in select * from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'teams') loop
      perform public.admin_tournament_desk(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,'arrival',jsonb_build_object('team',t->>'id','arrived',true));
    end loop; end $a$; select 'true'::jsonb`);
  expect((await state(email, id)).teams.every((t) => t.arrived)).toBe(true);

  // ── 4. Board (screen 11), the TV (manual, 1920×1080) and a phone board ──
  await page.goto(`${base}/board`);
  await page.getByRole("switch", { name: "Published", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Board published." })).toBeVisible();
  const path = new URL((await page.getByRole("link", { name: "Open TV view (opens in a new tab)", exact: true }).getAttribute("href"))!).pathname.replace(/\/tv$/, "");
  const scorerEmail = uniqueEmail("t8-rehearsal-scorer");
  const contexts = await Promise.all([tvContext(browser, TV_SIZES[0]), browser.newContext({ viewport: PHONE }), browser.newContext({ viewport: PHONE })]);
  const [tvCtx, phoneCtx, scorerCtx] = contexts;
  const [tv, phone, scorer] = await Promise.all(contexts.map((c) => c.newPage()));
  try {
    await signInFrom(scorer, "/tournaments", scorerEmail);
    await desk(email, id, "assign", { court: 1, email: scorerEmail });
    await Promise.all([tv.goto(`${path}/tv`), phone.goto(path)]);
    // v22 §6: the TV opens on Courts and never moves by itself.
    await expect(tvView(tv)).toHaveAttribute("data-view", "courts");
    await expect((await controls(tv)).getByRole("button", { name: "Courts", exact: true })).toHaveAttribute("aria-pressed", "true");
    for (let n = 1; n <= 4; n++) await expect(tv.getByRole("article", { name: `Court ${n}`, exact: true })).toBeVisible();
    await expectSlideFits(tv);

    // ── 5. The desk calls 05 v 06 from Courts; the TV shows Now calling over Courts ──
    const [n05, n06] = [team(5), team(6)];
    const match = (await state(email, id)).fixtures.find((f) => [f.name_a, f.name_b].sort().join() === [n05, n06].join())!;
    const s05 = match.name_a === n05 ? "a" : "b";
    await page.goto(`${base}/desk`);
    const court1 = visible(page.getByRole("region", { name: "Court 1", exact: true }));
    await court1.getByRole("button", { name: "More for Court 1" }).click();
    const chooser = page.getByRole("dialog", { name: "Court 1" });
    await chooser.getByRole("button", { name: "Choose another match" }).click();
    await chooser.locator("li").filter({ hasText: n05 }).filter({ hasText: n06 }).getByRole("button", { name: "Call to Court 1" }).click();
    await expect(court1).toHaveAttribute("data-state", "called");
    const banner = tv.getByRole("region", { name: "Now calling", exact: true });
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await expect(banner).toContainText(n05);
    await expect(banner).toContainText(n06);
    await expect(banner).toContainText("Go to Court 1");
    await expect(tvView(tv)).toHaveAttribute("data-view", "courts");
    await expectSlideFits(tv);
    await tv.screenshot({ path: `${OUT}/tv-now-calling-1080.png`, animations: "disabled" });
    // The court card hides the shared "Dummy Barangay"; screen readers still hear the full name.
    const cardNames = tv.locator('[data-court="1"] [data-name-step]');
    await expect(cardNames).toHaveCount(2);
    const shown = await cardNames.locator(":scope > [aria-hidden]").allTextContents();
    const full = await cardNames.locator(":scope > .sr-only").allTextContents();
    // On screen the number stays with "Team" (a no-break space); screen readers hear the plain name.
    expect(shown.sort()).toEqual(["Team\u00a005", "Team\u00a006"]);
    expect(full.sort()).toEqual([n05, n06]);
    await expect(banner).toHaveCount(0, { timeout: 15_000 });

    // ── 6. The scorer's phone: 2–2, then game 5 to 23–21 with Game over?; one point sent offline ──
    await scorer.goto(`/tournaments/${id}?court=1`);
    await scorer.getByRole("button", { name: "Start match", exact: true }).click();
    await expect(scorer.getByText(/Game 1 of 5 · Intermediate Doubles · to 11 · Games 0–0/)).toBeVisible();
    await expect(tv.getByTestId(`public-score-${ref(match.id)}`)).toHaveText(/^Games 0–0 · Game 1 · Intermediate Doubles/, { timeout: 15_000 });
    const tap = async (name: string, from: number, to: number) => {
      for (let n = from; n < to; n++) { await plus(scorer, name, n).click(); await expect(plus(scorer, name, n + 1)).toBeVisible(); }
    };
    for (const [g, winner] of [[1, n05], [2, n06], [3, n05], [4, n06]] as const) {
      await tap(winner, 0, 11);
      await expect(scorer.getByText(new RegExp(`^Game ${g} to ${winner}`))).toBeVisible();
      const next = `Start game ${g + 1}`;
      await scorer.getByRole("button", { name: next, exact: true }).click();
      await scorer.getByRole("dialog", { name: next }).getByRole("button", { name: next, exact: true }).click();
      await expect(plus(scorer, winner, 0)).toBeVisible();
    }
    await expect(scorer.getByText(/Game 5 of 5 · Deciding game · to 21 · Games 2–2/)).toBeVisible();
    await expect(scorer.getByText("This game ends when you confirm it.")).toBeVisible();
    await expect(tv.getByTestId(`public-score-${ref(match.id)}`)).toHaveText("Games 2–2 · Game 5 · Deciding game · to 21", { timeout: 15_000 });
    const phoneCard = phone.getByTestId(`public-match-${ref(match.id)}`);
    await expect(phoneCard.getByTestId(`public-score-${ref(match.id)}`)).toHaveText("Games 2–2 · Game 5 · Deciding game", { timeout: 15_000 });
    await expect(phoneCard.locator("[data-score-tone]")).toHaveText(["0", "0"]);
    const game5 = async () => (await state(email, id)).fixtures.find((f) => f.id === match.id)!.games[4];
    const side = (x05: number, x06: number) => (s05 === "a" ? { a: x05, b: x06 } : { a: x06, b: x05 });
    await expect.poll(game5).toEqual(side(0, 0));
    // Offline: the point waits on the phone ("1 point not sent yet"), then goes once the phone is back.
    await scorerCtx.setOffline(true);
    await plus(scorer, n05, 0).click();
    await expect(scorer.getByText("1 point not sent yet", { exact: true })).toBeVisible();
    expect(await game5()).toEqual(side(0, 0));
    await scorer.screenshot({ path: `${OUT}/scorer-offline.png` });
    await scorerCtx.setOffline(false);
    await expect(scorer.getByText("1 point not sent yet", { exact: true })).toHaveCount(0);
    await expect.poll(game5).toEqual(side(1, 0));
    await tap(n05, 1, 20);
    await tap(n06, 0, 19);
    const sheetLine = (x05: number, x06: number) => `${s05 === "a" ? `${x05}–${x06}` : `${x06}–${x05}`} · ${n05} wins game 5?`;
    const ask = scorer.getByRole("dialog", { name: "Game over?" });
    await plus(scorer, n05, 20).click();
    await expect(ask).toContainText(sheetLine(21, 19));
    await scorer.screenshot({ path: `${OUT}/scorer-game-over.png` });
    await ask.getByRole("button", { name: "Keep playing", exact: true }).click();
    await expect(ask).toHaveCount(0);
    await tap(n06, 19, 20);
    await expect(ask).toHaveCount(0);
    await plus(scorer, n05, 21).click();
    await expect(ask).toContainText(sheetLine(22, 20));
    await ask.getByRole("button", { name: "Keep playing", exact: true }).click();
    await tap(n06, 20, 21);
    await plus(scorer, n05, 22).click();
    await expect(ask).toContainText(sheetLine(23, 21));
    await ask.getByRole("button", { name: "Game over", exact: true }).click();
    await expect(scorer.getByText(new RegExp(`^Match to ${n05}`))).toBeVisible();
    await expect.poll(game5).toEqual({ ...side(23, 21), end: true });
    await scorer.getByRole("button", { name: "Send final result", exact: true }).click();
    const final = scorer.getByRole("dialog", { name: "Send the final result?" });
    await expect(final).toContainText("Intermediate Doubles");
    await expect(final).toContainText("Deciding game");
    await final.getByRole("button", { name: "Send final result", exact: true }).click();
    await expect.poll(async () => (await state(email, id)).fixtures.find((f) => f.id === match.id)!.winner).toBe(ids.get(n05));

    // ── 7. The other 47 pool matches through the RPC helpers ──
    await playAll(email, id, "pool");
    expect((await state(email, id)).fixtures.filter((f) => f.status !== "finished")).toHaveLength(0);

    // ── 8. Standings › Confirm knockout: the rules (tiebreakers, same pool, winners v runners-up, draw each round, third place) ──
    await page.goto(`${base}/standings`);
    // T1 (TUX-05): Pool D is still tied under the standard rules, so Confirm knockout waits; "Needs a
    // decision" lists the knockout rules first (changing the tiebreakers there settles Pool C).
    await expect(stage(page, "confirm_knockout")).toContainText("Pool play is done. Decide these first.");
    await expect(stage(page, "confirm_knockout").getByRole("link", { name: "Confirm knockout" })).toHaveCount(0);
    const decide = visible(page.getByRole("region", { name: "Needs a decision", exact: true }));
    await expect(decide.getByRole("link").first()).toContainText("Knockout rules");
    await expect(decide).toContainText("Pool D · Tie to decide");
    await decide.getByRole("link").first().click();
    await expect(page).toHaveURL(new RegExp(`${base}/standings/knockout\\?step=1$`));
    await page.getByRole("button", { name: "Change rules" }).click();
    const slot = (n: number) => page.getByLabel(`Check ${n}`, { exact: true });
    await slot(1).selectOption({ label: "Winner between 2 tied teams" });
    await slot(2).selectOption({ label: "Games won minus lost" });
    await slot(3).selectOption({ label: "Point gap, all games" });
    await slot(4).selectOption({ label: "Do not use" });
    await slot(4).selectOption({ label: "Do not use" });
    await expect(page.getByRole("switch", { name: /never two teams from the same pool/ })).toBeChecked();
    await page.getByRole("switch", { name: /Pool winners play pool second places/ }).check();
    await page.getByRole("radio", { name: "Draw each round" }).check();
    await page.getByLabel("Play a match for third place").check();
    await page.screenshot({ path: `${OUT}/rules.png`, fullPage: true });
    await page.getByRole("dialog", { name: "Rules", exact: true }).getByRole("button", { name: "Done", exact: true }).click();
    await review(page, REASON, "Preview rules", "Confirm rules");
    await expect(page).toHaveURL(/knockout\?step=2$/);
    let s = await model(email, id);
    expect(s.rules.tiebreakers).toEqual(["head_to_head_pair", "game_difference", "point_difference"]);
    expect([s.rules.avoid_same_pool, s.rules.different_positions, s.rules.knockout_draw, s.rules.third_place]).toEqual([true, true, "each_round", true]);
    const rows = (p: number) => s.pools.find((x) => x.number === p)!.rows;
    // Pool C: a 3-way tie on wins, split by game difference (09 +4, 11 +3, 10 +2).
    expect(rows(3).map((r) => [r.name, r.wins, r.game_difference, r.rank])).toEqual([[team(9), 2, 4, 1], [team(11), 2, 3, 2], [team(10), 2, 2, 3], [team(12), 0, -9, 4]]);
    // Pool D: still tied after every tiebreaker: the committee decides.
    expect(rows(4).filter((r) => r.unresolved).map((r) => r.name).sort()).toEqual([team(13), team(14), team(15)]);
    expect(s.qualification_issue).not.toBeNull();

    // Standings › Pool C says what separated them, in words.
    await page.goto(`${base}/standings`);
    await page.getByRole("combobox", { name: "Choose a pool" }).selectOption("3");
    const poolC = page.getByRole("table", { name: "Pool C", exact: true }).filter({ visible: true });
    await expect(poolC.getByRole("columnheader", { name: "Game difference" })).toContainText("G±");
    await poolC.getByRole("button", { name: `Tiebreak detail for ${team(11)}` }).click();
    await expect(poolC.locator("dl")).toContainText("Games won minus lost");

    // ── 9. Standings › Exceptions › Pool D · Tie order: the director's order (14, 15, 13, 16) ──
    await page.goto(`${base}/standings/exceptions`);
    const tie = visible(page.locator("details").filter({ hasText: "Pool D · Tie order" }));
    await tie.locator("summary").click();
    for (const [i, n] of [14, 15, 13, 16].entries()) await tie.getByLabel(`Position ${i + 1}`, { exact: true }).selectOption(ids.get(team(n))!);
    await review(tie, REASON, "Preview tie order", "Confirm tie order");
    await expect.poll(async () => (await model(email, id)).qualification_issue).toBeNull();
    s = await model(email, id);
    const qualifiers = (p: number) => s.qualifiers.filter((x) => x.pool === p).sort((a, b) => a.position - b.position).map((x) => number(x.name));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(qualifiers)).toEqual([[1, 2], [5, 6], [9, 11], [14, 15], [17, 18], [21, 22], [25, 26], [29, 30]]);

    // ── 10. Round of 16 from a bowl: Enter a draw, winners v runners-up ──
    await page.goto(`${base}/standings/knockout?step=2`);
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await page.getByRole("tab", { name: "From a bowl draw" }).click();
    const pick = (k: number, sideName: "first" | "second", n: number) => page.getByLabel(`Match ${k}, ${sideName} team`, { exact: true }).selectOption(ids.get(team(n))!);
    const bowl: [number, number][] = [[1, 2], [5, 11], [9, 15], [14, 18], [17, 22], [21, 26], [25, 30], [29, 6]];
    for (const [k, [a, b]] of bowl.entries()) { await pick(k + 1, "first", a); await pick(k + 1, "second", b); }
    const drawMatch = (k: number) => page.locator(`[data-draw-match="${k}"]`);
    // 01 v 02 are both from Pool A: refused in words, and Review won't go on.
    await expect(drawMatch(1)).toContainText("Both from Pool A");
    await page.screenshot({ path: `${OUT}/r16-same-pool.png`, fullPage: true });
    await page.getByRole("button", { name: "Review the matchups" }).click();
    await expect(page.getByText("Fix the problems under the matches first.")).toBeVisible();
    // Corrected from the bowl: 01 v 06 and 29 v 02.
    await pick(1, "second", 6);
    await pick(8, "second", 2);
    await expect(page.getByText(/Both from Pool|Both won their pool|in two matches/)).toHaveCount(0);
    await page.getByRole("button", { name: "Review the matchups" }).click();
    await expect(page.getByText("Step 3 of 3")).toBeVisible();
    await review(page, REASON, "Preview the bracket", "Confirm knockout");
    await expect(page).toHaveURL(new RegExp(`${base}/standings\\?done=knockout$`));
    s = await model(email, id);
    const nodes = (stageName: string) => s.nodes.filter((n) => n.stage === stageName).sort((a, b) => a.position - b.position);
    const nameOf = (t: string | null) => saved.find((x) => x.id === t)!.name;
    expect(nodes("round_16").map((n) => [number(nameOf(n.team_a)), number(nameOf(n.team_b))])).toEqual([[1, 6], [5, 11], [9, 15], [14, 18], [17, 22], [21, 26], [25, 30], [29, 2]]);
    expect(nodes("quarterfinal").every((n) => n.source_a?.draw && n.source_b?.draw && !n.fixture_id)).toBe(true);
    expect(nodes("semifinal").every((n) => n.source_a?.draw && n.source_b?.draw)).toBe(true);

    // The TV: Bracket by its button, then → to the later rounds: "Drawn after…" where a draw is still to come.
    await (await controls(tv)).getByRole("button", { name: "Bracket", exact: true }).click();
    await expect(tvView(tv)).toHaveAttribute("data-view", "bracket");
    await expect(tv.locator("[data-bracket-node]")).toHaveCount(8, { timeout: 15_000 });
    await expectSlideFits(tv);
    let before = await where(tv);
    await tv.keyboard.press("ArrowRight");
    await expect.poll(() => where(tv)).not.toBe(before);
    await expect(tv.getByText("Drawn after the round of 16", { exact: true })).toHaveCount(8);
    await expect(tv.getByText("Drawn after the quarterfinals", { exact: true })).toHaveCount(4);
    await expectSlideFits(tv);
    await tv.screenshot({ path: `${OUT}/tv-bracket-drawn-after-1080.png`, animations: "disabled" });
    await phone.reload();
    await phone.getByRole("tab", { name: "Bracket", exact: true }).click();
    await expect(phone.getByText("Drawn after the round of 16", { exact: true })).toHaveCount(8);

    // ── 11. Round of 16 played; the quarterfinals drawn by hand (R16 match 1 v 8, 2 v 7, 3 v 6, 4 v 5) ──
    await playAll(email, id, "round_16");
    await page.goto(`${base}/standings`);
    const drawCard = stage(page, "draw_round");
    await expect(drawCard).toContainText("Round of 16 done. Draw the quarterfinals.");
    await drawCard.getByRole("link", { name: "Draw the quarterfinals" }).click();
    await expect(page.getByRole("heading", { name: "Draw the quarterfinals" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Winners of the round of 16" }).getByRole("listitem")).toHaveCount(8);
    s = await model(email, id);
    const r16 = nodes("round_16");
    for (const [k, [a, b]] of [[1, 8], [2, 7], [3, 6], [4, 5]].entries()) {
      await page.getByLabel(`Match ${k + 1}, first team`, { exact: true }).selectOption(r16[a - 1].id);
      await page.getByLabel(`Match ${k + 1}, second team`, { exact: true }).selectOption(r16[b - 1].id);
    }
    await review(page, REASON, "Preview the draw", "Confirm the draw");
    await expect(page).toHaveURL(new RegExp(`${base}/standings\\?done=draw$`));
    s = await model(email, id);
    const draws = () => s.audit.filter((a) => a.payload.kind === "round_draw").sort((a, b) => a.created_at.localeCompare(b.created_at)).map((a) => (a.payload.args as unknown as { method: string }).method);
    expect(draws()).toEqual(["physical"]);
    expect(nodes("quarterfinal").map((n) => [n.team_a, n.team_b])).toEqual([[1, 8], [2, 7], [3, 6], [4, 5]].map(([a, b]) => [r16[a - 1].winner, r16[b - 1].winner]));
    await expect(tv.getByText("Drawn after the round of 16", { exact: true })).toHaveCount(0, { timeout: 15_000 });
    await expect(tv.getByText("Drawn after the quarterfinals", { exact: true })).toHaveCount(4);

    // ── 12. Quarterfinals played; the semifinals drawn by the app ──
    await playAll(email, id, "quarterfinal");
    await page.goto(`${base}/standings`);
    await expect(stage(page, "draw_round")).toContainText("Quarterfinals done. Draw the semifinals.");
    await stage(page, "draw_round").getByRole("link", { name: "Draw the semifinals" }).click();
    await page.getByRole("button", { name: "Draw for me" }).click();
    await expect(page.getByText("The app made this draw on this device. Check it, then review.")).toBeVisible();
    await review(page, REASON, "Preview the draw", "Confirm the draw");
    await expect(page).toHaveURL(new RegExp(`${base}/standings\\?done=draw$`));
    s = await model(email, id);
    expect(draws()).toEqual(["physical", "app"]);
    expect(new Set(nodes("semifinal").flatMap((n) => [n.team_a, n.team_b]))).toEqual(new Set(nodes("quarterfinal").map((n) => n.winner)));
    await expect(tv.getByText("Drawn after the quarterfinals", { exact: true })).toHaveCount(0, { timeout: 15_000 });

    // ── 13. Semifinals, third place and final; the champion on the phone board and the TV ──
    await playAll(email, id, "semifinal");
    await playAll(email, id, "third_place");
    await playAll(email, id, "final");
    s = await model(email, id);
    expect(s.matches.every((x) => x.status === "finished")).toBe(true);
    expect(s.matches).toHaveLength(48 + 8 + 4 + 2 + 2);
    const champion = nameOf(s.champion);
    expect(champion).toBe(nameOf(nodes("final")[0].team_a));
    await expect(phone.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(tv.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible({ timeout: 15_000 });
    // Public: categories and player names never leave the desk (names aren't published).
    const board = await (await phone.request.get(`${path}/data`)).text();
    expect(board).not.toMatch(/Beginner|Dummy Player/);

    // ── 14. The TV's arrow keys through every view and page, at 1920×1080 and 1280×720 ──
    await (await controls(tv)).getByRole("button", { name: "Courts", exact: true }).click();
    for (const size of TV_SIZES) {
      const context = await tvContext(browser, size);
      try {
        const screen = await context.newPage();
        await screen.goto(`${path}/tv`);
        await expect(tvView(screen)).toHaveAttribute("data-view", "courts");
        const views: string[] = [];
        for (let step = 0; step < 12; step++) {
          const view = (await tvView(screen).getAttribute("data-view"))!;
          if (step && view === "courts") break;
          views.push(view);
          await expectSlideFits(screen);
          // Pools: 4 a page (A–D, E–H); the pool tables hide "Dummy Barangay" too, like the court cards.
          if (view === "pools") {
            await expect(screen.locator("[data-pools-per-page]")).toHaveAttribute("data-pools-per-page", "4");
            await expect(screen.getByTestId("tv-page")).toHaveText(/^Pools · [12] \/ 2$/);
            const first = screen.locator("section[aria-label^='Pool '] [data-pool-name]").first();
            await expect(first.locator(":scope > [aria-hidden]")).toHaveText(/^Team\u00a0\d\d$/);
            await expect(first.locator(":scope > .sr-only")).toHaveText(/^Dummy Barangay Team \d\d$/);
          }
          await screen.screenshot({ path: `${OUT}/tv-${size.width}-${step}-${view}.png`, animations: "disabled" });
          before = await where(screen);
          await screen.keyboard.press("ArrowRight");
          await expect.poll(() => where(screen)).not.toBe(before);
        }
        expect(views.filter((v, i) => v !== views[i - 1])).toEqual(["courts", "pools", "bracket"]);
        await (await controls(screen)).getByRole("button", { name: "Follow on your phone" }).click();
        const follow = screen.getByRole("dialog", { name: "Follow on your phone" });
        await expect(follow.getByRole("img")).toBeVisible();
        await expect(tvView(screen)).toHaveAttribute("data-view", "courts");
        await screen.keyboard.press("Escape");
        await expect(follow).toBeHidden();
        await expect(screen.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible();
      } finally {
        await context.close();
      }
    }

    // ── 15. Archive: the desk is read-only; the board still opens ──
    await page.goto(`${base}/setup`);
    await page.getByRole("button", { name: "Archive tournament", exact: true }).click();
    await page.getByRole("dialog", { name: "Archive tournament" }).getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
    await page.goto(`${base}/desk`);
    await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Call to Court/ })).toHaveCount(0);
    await phone.reload();
    await expect(phone.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible();
    await tv.reload();
    await expect(tvView(tv)).toHaveAttribute("data-view", "courts");
    await expect(tv.getByText(`Champion: ${champion}`, { exact: true })).toBeVisible();
  } finally {
    await Promise.all([tvCtx.close(), phoneCtx.close(), scorerCtx.close()]);
  }
});

test("T8 rehearsal TV: long team names with no shared prefix drop the Pools view to fewer pools a page, and every view fits at 1920×1080 and 1280×720", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const email = uniqueEmail("t8-rehearsal-long");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Dummy Cup long names',null,4))`);
  const names = LONG_WORDS.map((w) => `${w} Dummy Riverside Heights Volunteers`);
  const teams = names.map((name, i) => ({ name, players: [`Dummy Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  const saved = await localAdminRpc<{ id: string; name: string }[]>(email, `select teams from public.admin_get_tournament(${q(id)})`);
  const pools = Array.from({ length: 8 }, (_, p) => names.slice(4 * p, 4 * p + 4).map((n) => saved.find((t) => t.name === n)!.id));
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},(select revision from public.admin_get_tournament(${q(id)})),gen_random_uuid(),2,${q(JSON.stringify(pools))}::jsonb))`);
  await desk(email, id, "settings", { courts: 4, rest: 0, points: 11, margin: 2, needed: 3, format: "side_out", confirmed: true });
  await localAdminRpc(email, `do $a$ declare t jsonb; begin
    for t in select * from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'teams') loop
      perform public.admin_tournament_desk(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,'arrival',jsonb_build_object('team',t->>'id','arrived',true));
    end loop; end $a$; select 'true'::jsonb`);
  // Every pool match: the name that comes first in the alphabet wins 3–0 (no ties).
  for (const f of (await state(email, id)).fixtures) await result(email, id, f, 2, f.name_a.localeCompare(f.name_b) < 0 ? "a" : "b", SWEEP);
  // Rules with game difference, so the tables carry G± and two Qualifies chips each (the fullest a pool gets).
  const rules = { ...PRESET, tiebreakers: ["head_to_head_pair", "game_difference", "point_difference"] };
  const args = { rules, reason: REASON };
  const token = (await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},'rules',${q(JSON.stringify(args))}::jsonb)`)).token;
  await localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(token)},gen_random_uuid(),'rules',${q(JSON.stringify(args))}::jsonb,true)`);
  await localAdminRpc(email, `select to_jsonb(public.admin_set_tournament_publication(${q(id)},0,true,false))`);
  const code = (await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`)).code;

  for (const size of TV_SIZES) {
    const context = await tvContext(browser, size);
    try {
      const tv = await context.newPage();
      await tv.goto(`/t/${code}/tv`);
      await expect(tvView(tv)).toHaveAttribute("data-view", "courts");
      await (await controls(tv)).getByRole("button", { name: "Pools", exact: true }).click();
      await expect(tvView(tv)).toHaveAttribute("data-view", "pools");
      // Nothing shared to hide: the TV measures and shows fewer pools a page (Pools · 1 / 4, or 1 / 8).
      const perPage = tv.locator("[data-pools-per-page]");
      await expect(perPage).not.toHaveAttribute("data-pools-per-page", "4");
      const per = Number(await perPage.getAttribute("data-pools-per-page"));
      await expect(tv.getByTestId("tv-page")).toHaveText(`Pools · 1 / ${8 / per}`);
      await expect(tv.locator("section[aria-label^='Pool '] [data-pool-name]").first()).toHaveText(names[0]);
      const seen: string[] = [];
      for (let n = 0; n < 8 / per; n++) {
        if (n) {
          const before = await where(tv);
          await tv.keyboard.press("ArrowRight");
          await expect.poll(() => where(tv)).not.toBe(before);
        }
        await expect(tvView(tv)).toHaveAttribute("data-view", "pools");
        await expectSlideFits(tv);
        seen.push(...(await tv.locator("section[aria-label^='Pool ']").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!))));
        await tv.screenshot({ path: `${OUT}/tv-long-names-${size.width}-pools-${n + 1}.png`, animations: "disabled" });
      }
      // Every pool shown once, with all its rows.
      expect(seen).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"].map((l) => `Pool ${l}`));
      // The other views fit too.
      await (await controls(tv)).getByRole("button", { name: "Courts", exact: true }).click();
      await expectSlideFits(tv);
      await (await controls(tv)).getByRole("button", { name: "Follow on your phone", exact: true }).click();
      await expect(tv.getByRole("dialog", { name: "Follow on your phone" }).getByRole("img")).toBeVisible();
      await tv.keyboard.press("Escape");
      await expectSlideFits(tv);
    } finally {
      await context.close();
    }
  }
});
