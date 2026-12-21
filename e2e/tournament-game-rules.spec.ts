import { expect, test, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { makePlatformAdmin, setTestAccountName } from "./support/db";
import { signInFrom, signInWithEmail, uniqueEmail } from "./support/organizer";
import { checkMatrix, expectNoOverflow } from "./support/layout";
import { dictionaries } from "../src/lib/i18n/dictionary";
import { DREAMBREAKER_LINEUP, DREAMBREAKER_RULE } from "../src/lib/tournament/settings";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState, GameRule } from "../src/lib/tournament/desk";

/*
 * T8 batch 1 (draft D47): per-game rules, game names and "Game over?".
 * Setup › Scoring's Games list, the scorer's Game over? sheet (also offline),
 * the desk's correction past the target, and the names on the phone board and
 * TV. Dummy names, example.com only; screenshots go to test-results/.
 */

const PHONE = { width: 390, height: 844 };
const ref = (s: string) => createHash("md5").update(s).digest("hex");
const plus = (page: Page, name: string, now: number) => page.getByRole("button", { name: `Add a point for ${name}, now ${now}`, exact: true });
const state = (e: string, id: string) => localAdminRpc<DeskState>(e, `select public.tournament_desk_state(${q(id)})`);
async function desk(e: string, id: string, kind: string, args: unknown) {
  const s = await state(e, id);
  return localAdminRpc(e, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
/** Many score actions in one local transaction (fast setup): each reads the match's latest revision. */
async function scoreMany(e: string, id: string, mid: string, actions: [string, unknown?][]) {
  const rev = `(select (f->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f where f->>'id'=${q(mid)})`;
  await localAdminRpc(e, actions.map(([kind, args = {}]) => `select public.tournament_score(${q(mid)},${rev},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`).join(";\n"));
}
const points = (side: "a" | "b", n: number): [string, unknown][] => Array.from({ length: n }, () => ["point", { side, delta: 1 }]);
/** Games 1–4 of a best of 5 to 11, 2–2 (a, b, a, b). */
const twoAll: [string, unknown?][] = [...points("a", 11), ["next"], ...points("b", 11), ["next"], ...points("a", 11), ["next"], ...points("b", 11), ["next"]];
const match = async (e: string, id: string, mid: string) => (await state(e, id)).fixtures.find((m) => m.id === mid)!;

const T8_RULES: GameRule[] = [{ game: 1, name: "Open Doubles" }, { game: 5, name: "Deciding game", points: 21, margin: 2, format: "rally", confirm_end: true }];

async function event(page: Page, perGame?: GameRule[]) {
  const email = uniqueEmail("t8-admin");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T8 dummy cup'))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"Dummy North","players":["Ana"]},{"name":"Dummy South","players":["Ben"]},{"name":"Dummy East","players":["Carlo"]},{"name":"Dummy West","players":["Dina"]}]'))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  await desk(email, id, "settings", { courts: 2, rest: 0, points: 11, margin: 2, needed: perGame ? 3 : 2, format: "side_out", confirmed: true, ...(perGame && { per_game: perGame }) });
  for (const team of (await state(email, id)).teams) await desk(email, id, "arrival", { team: team.id, arrived: true });
  return { email, id };
}
/** A phone in a given theme and language, signed in as `from`'s user (the login page would be in that language too). */
async function themed(browser: Browser, from: Page, theme: "light" | "dark", locale: "en" | "fil", viewport = PHONE) {
  const origin = new URL(from.url()).origin;
  const context = await browser.newContext({ viewport, storageState: await from.context().storageState() });
  await context.addCookies([{ name: "opq-lang", value: locale, url: origin }]);
  await context.addInitScript((t) => { try { localStorage.setItem("pilaball-theme", t); } catch { /* none */ } }, theme);
  return context;
}

test("Setup › Scoring: best of 5, named games, game 5 rally to 21 with Game over?, and the validation messages", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await event(page);
  await page.goto(`/admin/tournaments/${id}/setup/scoring`);
  await expect(page.getByRole("heading", { level: 1, name: "Scoring rules" })).toBeVisible();
  const games = page.getByRole("region", { name: "Games", exact: true });
  await expect(games.getByRole("button", { name: /^Game \d/ })).toHaveCount(3);

  // Best of 5: five rows; game 1 gets a name; the shortcut names game 5.
  await page.getByRole("radio", { name: /Best of 5 to 11/ }).check();
  await expect(games.getByRole("button", { name: /^Game \d/ })).toHaveCount(5);
  await games.getByRole("button", { name: /^Game 1/ }).click();
  let sheet = page.getByRole("dialog", { name: "Game 1" });
  await sheet.getByLabel("Name (optional)").fill("Open Doubles");
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await expect(games.getByRole("button", { name: /^Game 1 · Open Doubles/ })).toContainText("Same as the others");
  await games.getByRole("button", { name: "Name game 5 “Deciding game”" }).click();

  // Game 5: its own scoring (rally to 21) and Game over?; first the messages for wrong values.
  await games.getByRole("button", { name: /^Game 5 · Deciding game/ }).click();
  sheet = page.getByRole("dialog", { name: "Game 5" });
  await sheet.getByRole("switch", { name: /Use different scoring/ }).check();
  await sheet.getByLabel("Points to win a game").fill("0");
  await sheet.getByLabel("Name (optional)").fill("x".repeat(41));
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await expect(sheet.getByText("Use up to 40 characters.")).toBeVisible();
  await expect(sheet.getByText("Enter a whole number from 1 to 99.")).toBeVisible();
  await sheet.getByLabel("Name (optional)").fill("Deciding game");
  await sheet.getByLabel("Points to win a game").fill("21");
  await sheet.getByRole("radio", { name: "Rally" }).check();
  await sheet.getByRole("switch", { name: /confirm the end of this game/ }).check();
  await page.screenshot({ path: "test-results/t8-setup-game-sheet-en-light.png" });
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await expect(games.getByRole("button", { name: /^Game 5 · Deciding game/ })).toContainText("to 21 · win by 2 · Rally · Game over? asked");

  // A shorter match can't keep game 5's rules: Save says so in words; back to best of 5 saves.
  await page.getByRole("radio", { name: /Best of 3 to 11/ }).check();
  await expect(games.getByText("Not in this match")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Some games have their own rules, but the match is now shorter." })).toBeVisible();
  expect((await state(email, id)).per_game).toEqual([]);
  await page.getByRole("radio", { name: /Best of 5 to 11/ }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  const saved = await state(email, id);
  expect([saved.points, saved.needed, saved.confirm_end]).toEqual([11, 3, false]);
  expect(saved.per_game).toEqual([{ game: 1, name: "Open Doubles" }, { game: 5, name: "Deciding game", points: 21, margin: 2, format: "rally", confirm_end: true }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  await page.screenshot({ path: "test-results/t8-setup-scoring-en-light.png", fullPage: true });

  // Taglish, dark: the same list in the second language.
  await page.context().addCookies([{ name: "opq-lang", value: "fil", url: new URL(page.url()).origin }]);
  await page.evaluate(() => localStorage.setItem("pilaball-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "Mga game" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Game 5 · Deciding game/ })).toContainText("hanggang 21 · lamang na 2 · Rally · Itatanong: Tapos na ang game?");
  await page.getByText("Iba pang options", { exact: true }).click();
  await expect(page.getByRole("switch", { name: "Itanong sa scorer ang “Tapos na ang game?” sa bawat game" })).not.toBeChecked();
  await page.screenshot({ path: "test-results/t8-setup-scoring-tl-dark.png", fullPage: true });
});

test("Scorer phone: games 1–4 end by themselves; game 5 asks Game over?, Keep playing, Reopen, offline; desk fix to 24–21; names on the phone board and TV", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await event(page, T8_RULES);
  const [m, other] = (await state(email, id)).fixtures;
  await desk(email, id, "call", { match: m.id, court: 1 });
  await desk(email, id, "call", { match: other.id, court: 2 });
  await localAdminRpc(email, `select to_jsonb(public.admin_set_tournament_publication(${q(id)},0,true,false))`);
  const code = (await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`)).code;

  // Game 1 on the phone: it ends by itself at 11 (no question).
  await page.goto(`/tournaments/${id}?court=1`);
  await page.getByRole("button", { name: "Start match", exact: true }).click();
  await expect(page.getByText(/Game 1 of 5 · Open Doubles · to 11 · Games 0–0/)).toBeVisible();
  for (let n = 0; n < 11; n++) { await plus(page, m.name_a, n).click(); await expect(plus(page, m.name_a, n + 1)).toBeVisible(); }
  await expect(page.getByText(`Game 1 to ${m.name_a}, 11–0`)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Game over?" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start game 2", exact: true }).click();
  await page.getByRole("dialog", { name: "Start game 2" }).getByRole("button", { name: "Start game 2", exact: true }).click();
  await expect(plus(page, m.name_a, 0)).toBeVisible();

  // The phone can show game 2 optimistically. Wait for its write before a second client scores.
  await expect.poll(async () => (await match(email, id, m.id)).games).toMatchObject([{ a: 11, b: 0 }, { a: 0, b: 0 }]);

  // Games 2–4 and game 5 up to 20–19 through the RPC (fast), then the phone again.
  await scoreMany(email, id, m.id, [...points("b", 11), ["next"], ...points("a", 11), ["next"], ...points("b", 11), ["next"], ...points("a", 20), ...points("b", 19)]);
  await page.reload();
  await expect(page.getByText(/Game 5 of 5 · Deciding game · to 21 · Games 2–2/)).toBeVisible();
  await expect(page.getByText("This game ends when you confirm it.")).toBeVisible();

  // 21–19: the sheet asks; Keep playing; 21–20 doesn't ask; 22–20 asks again.
  await plus(page, m.name_a, 20).click();
  let ask = page.getByRole("dialog", { name: "Game over?" });
  await expect(ask).toContainText(`21–19 · ${m.name_a} wins game 5?`);
  await page.screenshot({ path: "test-results/t8-scorer-game-over-en-light.png" });
  await ask.getByRole("button", { name: "Keep playing", exact: true }).click();
  await expect(ask).toHaveCount(0);
  await plus(page, m.name_b, 19).click();
  await expect(plus(page, m.name_b, 20)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Game over?" })).toHaveCount(0);
  await plus(page, m.name_a, 21).click();
  await expect(page.getByRole("dialog", { name: "Game over?" })).toContainText(`22–20 · ${m.name_a} wins game 5?`);
  await page.getByRole("dialog", { name: "Game over?" }).getByRole("button", { name: "Keep playing", exact: true }).click();
  await plus(page, m.name_b, 20).click();
  await expect(plus(page, m.name_b, 21)).toBeVisible();
  await plus(page, m.name_a, 22).click();

  // Both boards show the game name and points. The TV also shows the target.
  const phoneContext = await browser.newContext({ viewport: PHONE });
  const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  try {
    const [phone, tv] = await Promise.all([phoneContext.newPage(), tvContext.newPage()]);
    await Promise.all([phone.goto(`/t/${code}`), tv.goto(`/t/${code}/tv`)]);
    const card = phone.getByTestId(`public-match-${ref(m.id)}`);
    await expect(card.locator("[data-score-tone]")).toHaveText(["23", "21"]);
    await expect(card.getByTestId(`public-score-${ref(m.id)}`)).toHaveText("Games 2–2 · Game 5 · Deciding game");
    await expect(tv.getByTestId(`public-score-${ref(m.id)}`)).toHaveText("Games 2–2 · Game 5 · Deciding game · to 21");
    await phone.screenshot({ path: "test-results/t8-phone-board-game-name.png" });
    await tv.screenshot({ path: "test-results/t8-tv-game-name-1080.png", animations: "disabled" });

    // Game over → the match is won; Reopen brings the game back without asking at once; Game over again, offline.
    ask = page.getByRole("dialog", { name: "Game over?" });
    await expect(ask).toContainText(`23–21 · ${m.name_a} wins game 5?`);
    await ask.getByRole("button", { name: "Game over", exact: true }).click();
    await expect(page.getByText(`Match to ${m.name_a}, games 3–2`)).toBeVisible();
    await expect(plus(page, m.name_a, 23)).toBeDisabled();
    await expect.poll(async () => (await match(email, id, m.id)).games[4]).toEqual({ a: 23, b: 21, end: true });
    await page.getByRole("button", { name: "Not over? Reopen game", exact: true }).click();
    await expect(plus(page, m.name_a, 23)).toBeEnabled();
    await expect(page.getByRole("dialog", { name: "Game over?" })).toHaveCount(0);
    await expect.poll(async () => (await match(email, id, m.id)).games[4]).toEqual({ a: 23, b: 21 });
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "Game over?", exact: true }).click();
    await page.getByRole("dialog", { name: "Game over?" }).getByRole("button", { name: "Game over", exact: true }).click();
    await expect(page.getByText("1 change not sent yet")).toBeVisible();
    await expect(page.getByText(`Match to ${m.name_a}, games 3–2`)).toBeVisible();
    expect((await match(email, id, m.id)).games[4]).toEqual({ a: 23, b: 21 });
    await page.screenshot({ path: "test-results/t8-scorer-offline-queued.png" });
    await page.context().setOffline(false);
    await expect(page.getByText("1 change not sent yet")).toHaveCount(0);
    await expect.poll(async () => (await match(email, id, m.id)).games[4]).toEqual({ a: 23, b: 21, end: true });

    // Send final result: the summary names the games.
    await page.getByRole("button", { name: "Send final result", exact: true }).click();
    const final = page.getByRole("dialog", { name: "Send the final result?" });
    await expect(final).toContainText("Game 1: 11 – 0 · Open Doubles");
    await expect(final).toContainText("Game 5: 23 – 21 · Deciding game");
    await final.getByRole("button", { name: "Send final result", exact: true }).click();
    await expect.poll(async () => (await match(email, id, m.id)).status).toBe("finished");

    // The desk's correction: each game shows its own target; 24–21 in the Game over? game is accepted.
    await page.goto(`/admin/tournaments/${id}/matches/${m.id}`);
    const fix = page.getByRole("region", { name: "Fix result", exact: true });
    await expect(fix.getByRole("group", { name: "Game 5 · Deciding game" })).toBeVisible();
    await expect(fix.getByText("to 21 · can end past the target")).toBeVisible();
    await fix.getByRole("button", { name: `More points for ${m.name_a}, game 5` }).click();
    await page.getByLabel("Reason", { exact: true }).fill("Dummy referee note");
    await page.getByRole("button", { name: "Save fixed result", exact: true }).click();
    await expect.poll(async () => (await match(email, id, m.id)).games[4]).toEqual({ a: 24, b: 21, end: true });
    await expect(page.getByText(/Game over · /).first()).toBeVisible();
    await page.screenshot({ path: "test-results/t8-desk-correction.png", fullPage: true });

    // The phone board's result names the games in the played scores.
    await phone.reload();
    const result = phone.getByRole("region", { name: "Latest results", exact: true }).getByTestId(`public-match-${ref(m.id)}`);
    await expect(result).toContainText("Game 1 (Open Doubles): 11–0");
    await expect(result).toContainText("Game 5 (Deciding game): 24–21");
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  } finally {
    await Promise.all([phoneContext.close(), tvContext.close()]);
  }

  // Taglish, dark: the other court's scorer sees the sheet in Taglish (court 2 at 21–19 in game 5).
  await scoreMany(email, id, other.id, [["start"], ...twoAll, ...points("a", 21), ...points("b", 19)]);
  const tl = await themed(browser, page, "dark", "fil");
  try {
    const scorer = await tl.newPage();
    await scorer.goto(`/tournaments/${id}?court=2`);
    await expect(scorer.locator("html")).toHaveAttribute("data-theme", "dark");
    const tlAsk = scorer.getByRole("dialog", { name: "Tapos na ang game?" });
    await expect(tlAsk).toContainText(`21–19 · Panalo ba ang ${other.name_a} sa game 5?`);
    await scorer.screenshot({ path: "test-results/t8-scorer-game-over-tl-dark.png" });
    await tlAsk.getByRole("button", { name: "Tuloy ang laro", exact: true }).click();
    await expect(scorer.getByRole("button", { name: "Tapos na ang game?", exact: true })).toBeVisible();
    await expect(scorer.getByText(/Game 5 ng 5 · Deciding game · hanggang 21/)).toBeVisible();
  } finally {
    await tl.close();
  }
});

test("T4: named recent account can be picked and assigned, with email still editable", async ({ page, browser }) => {
  const { email, id } = await event(page);
  const scorerEmail = uniqueEmail("t4-picker");
  const signedIn = await browser.newContext();
  try {
    await signInWithEmail(await signedIn.newPage(), scorerEmail);
    const dummyName = "Dummy Picker Peña";
    setTestAccountName(scorerEmail, dummyName);
    await page.goto(`/admin/tournaments/${id}/setup/scorers`);
    await expect(page.getByText(/must sign in once/).filter({ visible: true })).toBeVisible();
    const court = page.getByRole("listitem", { name: "Court 1", exact: true });
    await court.getByRole("button", { name: "Assign", exact: true }).click();
    await court.getByRole("button", { name: "Recently signed in" }).click();
    const picker = page.getByRole("dialog", { name: "Recently signed in" });
    await picker.getByRole("searchbox").fill(scorerEmail);
    const account = picker.getByRole("button", { name: `${dummyName} ${scorerEmail}`, exact: true });
    await expect(account).toBeVisible();
    await account.click();
    await expect(court.getByRole("textbox", { name: "Scorer’s email" })).toHaveValue(scorerEmail);
    await court.getByRole("button", { name: "Save scorer" }).click();
    await expect(court).toContainText(scorerEmail);
    expect((await state(email, id)).assignments[0]).toMatchObject({ court: 1, email: scorerEmail });
  } finally {
    await signedIn.close();
  }
});

test("T4: Play through best-of-five decisions on a phone and queue game end offline", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await event(page, []);
  await page.goto(`/admin/tournaments/${id}/setup/scoring`);
  await page.getByRole("button", { name: /^Game 5/, exact: false }).click();
  const game = page.getByRole("dialog", { name: "Game 5", exact: true });
  await game.getByRole("button", { name: "Use DreamBreaker preset" }).click();
  await expect(game.getByLabel("Points to win a game")).toHaveValue("21");
  await expect(game.getByLabel("Win by")).toHaveValue("2");
  await expect(game.getByRole("radio", { name: "Rally" })).toBeChecked();
  await expect(game.getByRole("switch", { name: /confirm the end/ })).toBeChecked();
  await game.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // Line-ups: the preset also makes game 5 the whole team in a fixed order.
  await expect.poll(async () => (await state(email, id)).per_game).toEqual([{ ...DREAMBREAKER_RULE, lineup: DREAMBREAKER_LINEUP }]);

  const fixture = (await state(email, id)).fixtures.find((f) => !f.ineligible)!;
  await desk(email, id, "call", { match: fixture.id, court: 1 });
  await scoreMany(email, id, fixture.id, [["start"], ...points("a", 10)]);
  const url = `/tournaments/${id}?court=1`;
  await page.goto(url);
  await expect(plus(page, fixture.name_a, 10)).toBeEnabled();
  await page.context().setOffline(true);
  await plus(page, fixture.name_a, 10).click();
  for (let index = 2; index <= 5; index++) {
    const label = `Start game ${index}`;
    const advance = page.locator("[data-scorer-actions]").getByRole("button", { name: label, exact: true });
    await expect(advance).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Fix score" })).toBeInViewport({ ratio: 1 });
    if (index === 2) await page.screenshot({ path: "test-results/t4-scorer-setup/after-between-games-390.png" });
    await advance.click();
    const confirm = page.getByRole("dialog", { name: label }).getByRole("button", { name: label, exact: true });
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await confirm.click();
    if (index === 2) {
      await expect(page.getByText(/change not sent yet|changes not sent yet/)).toBeVisible();
      expect((await match(email, id, fixture.id)).games).toEqual([{ a: 10, b: 0 }]);
      await page.context().setOffline(false);
    }
    await expect.poll(async () => (await match(email, id, fixture.id)).games.length).toBe(index);
    if (index < 5) {
      await scoreMany(email, id, fixture.id, points(index % 2 === 0 ? "b" : "a", 11));
      await page.reload();
    }
  }
  await scoreMany(email, id, fixture.id, [...points("a", 20), ...points("b", 19)]);
  await page.reload();
  await expect(page.getByText(/DreamBreaker · to 21/)).toBeVisible();
  await page.context().setOffline(true);
  await plus(page, fixture.name_a, 20).click();
  const end = page.getByRole("dialog", { name: "Game over?" }).getByRole("button", { name: "Game over", exact: true });
  await expect(end).toBeInViewport({ ratio: 1 });
  await end.click();
  const send = page.locator("[data-scorer-actions]").getByRole("button", { name: "Send final result" });
  await expect(send).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/t4-scorer-setup/after-match-won-390.png" });
  await send.click();
  const final = page.getByRole("dialog", { name: "Send the final result?" }).getByRole("button", { name: "Send final result" });
  await expect(final).toBeInViewport({ ratio: 1 });
  await final.click();
  await expect(send).toHaveCount(0);
  expect((await match(email, id, fixture.id)).status).toBe("playing");
  await page.context().setOffline(false);
  await expect.poll(async () => (await match(email, id, fixture.id)).status).toBe("finished");
});

test("T4: game-end controls stay reachable at 360, 390 and 430 px at 100% and 200%", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(180_000);
  const { email, id } = await event(page, [DREAMBREAKER_RULE]);
  const [first, deciding] = (await state(email, id)).fixtures.filter((f) => !f.ineligible).slice(0, 2);
  await desk(email, id, "call", { match: first.id, court: 1 });
  // Choose the only disjoint fixture to occupy court 2 while court 1 is active.
  const other = (await state(email, id)).fixtures.find((f) => f.id !== first.id && !f.ineligible) ?? deciding;
  await desk(email, id, "call", { match: other.id, court: 2 });
  await scoreMany(email, id, first.id, [["start"], ...points("a", 11)]);
  await scoreMany(email, id, other.id, [["start"], ...twoAll, ...points("a", 21), ...points("b", 19)]);
  const actions = page.locator("[data-scorer-actions]");
  const check = async (court: number) => checkMatrix(page, "t4-scorer-setup", court === 1 ? "next" : "game-over", `/tournaments/${id}?court=${court}`, async (locale) => {
    const c = dictionaries[locale].tournamentCourts;
    if (court === 1) {
      await expect(actions.getByRole("button", { name: c.startGame(2), exact: true })).toBeInViewport({ ratio: 1 });
      await expect(actions.getByRole("button", { name: c.undo, exact: true })).toBeInViewport({ ratio: 1 });
      await expect(actions.getByRole("button", { name: c.fixScore, exact: true })).toBeInViewport({ ratio: 1 });
      await actions.getByRole("button", { name: c.startGame(2), exact: true }).click();
      const next = page.getByRole("dialog", { name: c.startGame(2), exact: true });
      await expect(next.getByRole("button", { name: c.startGame(2), exact: true })).toBeInViewport({ ratio: 1 });
    } else {
      const end = page.getByRole("dialog", { name: c.gameOverTitle, exact: true });
      await expect(end.getByRole("button", { name: c.gameOver, exact: true })).toBeInViewport({ ratio: 1 });
      await expect(end.getByRole("button", { name: c.keepPlaying, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await expectNoOverflow(page, "scorer confirmation controls");
  });
  expect(await check(1)).toEqual([]);
  expect(await check(2)).toEqual([]);
  await scoreMany(email, id, other.id, [["end_game"]]);
  expect(await checkMatrix(page, "t4-scorer-setup", "final", `/tournaments/${id}?court=2`, async (locale) => {
    const c = dictionaries[locale].tournamentCourts;
    const launch = actions.getByRole("button", { name: c.sendFinal, exact: true });
    await expect(launch).toBeInViewport({ ratio: 1 });
    await launch.click();
    const final = page.getByRole("dialog", { name: c.finalTitle, exact: true });
    await expect(final.getByRole("button", { name: c.sendFinal, exact: true })).toBeInViewport({ ratio: 1 });
    await expectNoOverflow(page, "final result confirmation");
  })).toEqual([]);
});
