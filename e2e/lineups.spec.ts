import { expect, test, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, expectNoOverflow, PHONE_WIDTHS } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { expectSlideFits } from "./support/tv";
import type { DeskState } from "../src/lib/tournament/desk";
import { shortNames } from "../src/lib/tournament/lineups";

/*
 * Line-ups: who plays each game of a team match (the Kapatid Cup pattern). G1 an Intermediate pair,
 * G2 a Beginner pair, G3 and G4 mixed pairs, G5 the DreamBreaker: the whole team in a fixed order.
 * The desk pastes all 32 teams' line-ups (errors listed first), fixes one team, locks them; the scorer
 * shows each game's players; a change after the lock needs a reason; the public board and TV show the
 * game on court after the lock (names only); the referee's A4 sheet prints. Dummy data, example.com only.
 * Screenshots go to test-results/lineups/, never docs/qa/img/.
 */

const FIRST = ["Juan", "Pedro", "Rico", "Ana", "Bea", "Cora", "Dario", "Elmer", "Fely", "Gina", "Hugo", "Ida", "Jojo", "Karla", "Leo", "Mila", "Nonoy", "Olga"];
const LAST = ["Abad", "Bautista", "Castro", "Dizon", "Estrada", "Flores", "Garcia", "Hernandez", "Ilagan", "Jimenez", "Katigbak", "Lim", "Mendoza", "Navarro", "Ocampo", "Pascual"];
const CATEGORIES = ["Intermediate", "Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner"];
const nn = (i: number) => String(i + 1).padStart(2, "0");
const teamName = (i: number) => `Kapatid ${nn(i)}`;
/** Six players: three Intermediate (1–3), three Beginner (4–6). */
const players = (i: number) => CATEGORIES.map((_, k) => `${FIRST[(i * 5 + k) % FIRST.length]} ${LAST[i % LAST.length]}${i >= LAST.length ? " Jr." : ""}`);
const PER_GAME = [
  { game: 1, name: "Intermediate Doubles", lineup: "pair", rule: { kind: "both", category: "Intermediate" } },
  { game: 2, name: "Beginner Doubles", lineup: "pair", rule: { kind: "both", category: "Beginner" } },
  { game: 3, name: "Mixed Doubles", lineup: "pair", rule: { kind: "mixed", categories: ["Intermediate", "Beginner"] } },
  { game: 4, name: "Mixed Doubles 2", lineup: "pair", rule: { kind: "mixed", categories: ["Intermediate", "Beginner"] } },
  { game: 5, name: "DreamBreaker", lineup: "team", points: 21, margin: 2, format: "rally", confirm_end: true },
];
/** Each game's places by roster position: G1 1+2, G2 4+5, G3 1+4, G4 3+6, G5 everyone in a fixed order. */
const PLACES: Record<number, number[]> = { 1: [1, 2], 2: [4, 5], 3: [1, 4], 4: [3, 6], 5: [6, 1, 5, 2, 4, 3] };
const SHOTS = join("test-results", "lineups");
const shot = (name: string) => { mkdirSync(SHOTS, { recursive: true }); return join(SHOTS, `${name}.png`); };

/** A drawn event: 32 teams of 6 with categories, 8 pools, best of 5, line-ups set up in Setup › Scoring, everyone here. */
async function lineupEvent(page: Page, label: string, courts = 2) {
  const email = uniqueEmail(label);
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Dummy Line-up Cup',null,${courts}))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_update_tournament(${q(id)},0,'Dummy Line-up Cup',null,${courts},'["Intermediate","Beginner"]'::jsonb))`);
  const rev = async () => (await localAdminRpc<{ revision: number }>(email, `select to_jsonb(x) from public.admin_get_tournament(${q(id)}) x`)).revision;
  const teams = Array.from({ length: 32 }, (_, i) => ({ name: teamName(i), players: players(i), categories: CATEGORIES }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},${await rev()},${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},${await rev()},gen_random_uuid(),2,(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id' order by x->>'name')ids from(select x,ntile(8) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await op(email, id, "settings", { courts, rest: 0, points: 2, margin: 1, needed: 3, format: "rally", confirmed: true, per_game: PER_GAME });
  await localAdminRpc(email, `do $x$ declare t text; begin
    for t in select x->>'id' from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'teams') x loop
      perform public.admin_tournament_desk(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,'arrival',jsonb_build_object('team',t,'arrived',true));
    end loop; end $x$; select to_jsonb(1)`);
  return { email, id };
}
const state = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
async function op(email: string, id: string, kind: string, args: unknown) {
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
async function score(email: string, id: string, match: string, kind: string, args: unknown = {}) {
  return localAdminRpc(email, `select to_jsonb(public.tournament_score(${q(match)}::uuid,(select (y->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') y where y->>'id'=${q(match)}),gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
/** Plays a game 2–0 for `side`. */
async function winGame(email: string, id: string, match: string, side: "a" | "b") {
  for (let i = 0; i < 2; i++) await score(email, id, match, "point", { side, delta: 1 });
}
/** Every team's line-ups as a spreadsheet paste (tab separated, with a header row). */
function pasteText() {
  const rows = ["Team\tGame\tPlayers"];
  for (let i = 0; i < 32; i++) {
    const roster = players(i);
    for (let g = 1; g <= 5; g++) rows.push(`${teamName(i)}\tG${g}\t${PLACES[g].map((p) => roster[p - 1]).join(" & ")}`);
  }
  return rows;
}
/** The board's short names for one game: both teams together (the distinctive part first). */
function boardSides(a: string[], b: string[], team: boolean) {
  const short = shortNames([...a, ...b]);
  const side = (names: string[]) => (team ? names.map((n, i) => `${i + 1} ${n}`).join(" · ") : names.join(" & "));
  return [side(short.slice(0, a.length)), side(short.slice(a.length))];
}
/** The public board's reference for a row id (md5, as private.t5_ref). */
const ref = (id: string) => createHash("md5").update(id).digest("hex");
const rosterOf = (name: string) => players(Number(name.slice(-2)) - 1);

async function lineupsSaved(email: string, id: string) {
  await localAdminRpc(email, `select public.admin_tournament_lineups(${q(id)},(public.tournament_desk_state(${q(id)})->>'revision')::int,'save',${q(JSON.stringify({
    rows: (await state(email, id)).teams.flatMap((t) => [1, 2, 3, 4, 5].map((game) => ({ team: t.id, game, players: PLACES[game] }))),
  }))}::jsonb)`);
}

test("Line-ups: paste 32 teams (errors first), fix one, lock, scorer per game, a change after the lock, board, TV and print", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { email, id } = await lineupEvent(page, "lineups");
  const base = `/admin/tournaments/${id}`;
  const desk = await state(email, id);
  const team = (name: string) => desk.teams.find((t) => t.name === name)!;

  // Setup shows the Line-ups row (the event set them up in Setup › Scoring).
  await page.goto(`${base}/setup`);
  await expect(page.getByRole("link", { name: /^Line-ups Not locked · 0 of 32 teams complete/ })).toBeVisible();

  // 1. Paste all 32 teams with a few mistakes: every wrong row is listed, and nothing is saved.
  const rows = pasteText();
  const wrong = [...rows];
  wrong[1] = wrong[1].replace("Kapatid 01", "Kapatid 99");
  wrong[7] = wrong[7].replace(/\t[^\t]+$/, `\t${players(1)[0]} & Nobody Here`);
  wrong[13] = wrong[13].replace(/ & .*$/, "");
  // A rule not met is only a warning: Kapatid 04's G1 pairs an Intermediate with a Beginner.
  wrong[16] = `${teamName(3)}\tG1\t${players(3)[0]} & ${players(3)[3]}`;
  await page.goto(`${base}/setup/lineups/paste`);
  await page.getByLabel("Line-ups", { exact: true }).fill(wrong.join("\n"));
  await page.getByRole("button", { name: "Check rows" }).click();
  await expect(page.getByText("3 rows need fixing.", { exact: false })).toBeVisible();
  const errors = page.locator("[data-paste-error]");
  await expect(errors).toHaveCount(3);
  await expect(errors.nth(0)).toContainText("Row 2 · No team called “Kapatid 99”.");
  await expect(errors.nth(1)).toContainText("Row 8 · “Nobody Here” isn’t on this team’s roster.");
  await expect(errors.nth(2)).toContainText("Row 14 · Needs 2 players.");
  await expect(page.getByRole("button", { name: /^Save \d+ line-ups$/ })).toHaveCount(0);
  await page.screenshot({ path: shot("paste-errors-390"), fullPage: true });
  expect((await state(email, id)).lineups?.teams[team("Kapatid 01").id]?.games).toBeUndefined();

  const fixed = [...rows];
  fixed[16] = wrong[16];
  await page.getByLabel("Line-ups", { exact: true }).fill(fixed.join("\n"));
  await page.getByRole("button", { name: "Check rows" }).click();
  await expect(page.getByText("160 rows ready to save.")).toBeVisible();
  await expect(page.locator("[data-warning=rule]")).toHaveText("1 line-up doesn’t follow its category rule");
  await page.screenshot({ path: shot("paste-ready-390"), fullPage: true });
  await page.getByRole("button", { name: "Save 160 line-ups" }).click();
  await expect(page.getByText("160 line-ups saved.")).toBeVisible();

  // 2. The overview: one warning, on Kapatid 04. Fix it in the team editor (tap players into places).
  await page.goto(`${base}/setup/lineups`);
  await expect(page.locator("[data-warning=rule]")).toHaveText("1 line-up doesn’t follow its category rule");
  const k04 = page.locator("[data-lineup-team='Kapatid 04']");
  await expect(k04).toContainText("5 of 5 games · 1 warning");
  await k04.getByRole("link").click();
  const g1 = page.locator("[data-editor-game='1']");
  await expect(g1.locator("[data-game-warning]")).toHaveText("Category rule not met");
  await g1.getByRole("button", { name: `2 ${players(3)[3]}` }).click();
  await g1.getByRole("button", { name: new RegExp(`^${players(3)[1]} · Intermediate$`) }).click();
  await expect(g1.locator("[data-game-warning]")).toHaveCount(0);
  await expect(page.locator("[data-several-games]")).toContainText(players(3)[0]);
  await page.screenshot({ path: shot("team-editor-390"), fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Line-ups saved.")).toBeVisible();
  await page.goto(`${base}/setup/lineups`);
  await expect(page.getByText("Every team has every game, and every rule is met.")).toBeVisible();

  // The public board is on with player names, a match is called: no line-ups before the lock.
  const { code } = await localAdminRpc<{ code: string }>(email, `select public.admin_set_tournament_publication(${q(id)},0,true,true,true)`);
  const fixtures = (await state(email, id)).fixtures;
  const first = fixtures[0];
  const second = fixtures.find((f) => ![first.team_a, first.team_b].some((t) => [f.team_a, f.team_b].includes(t)))!;
  await op(email, id, "call", { match: first.id, court: 1 });
  await op(email, id, "call", { match: second.id, court: 2 });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto(`/t/${code}`);
  await expect(phone.getByTestId(`public-match-${ref(first.id)}`)).toBeVisible();
  await expect(phone.locator("[data-lineup-side]")).toHaveCount(0);

  // 3. Lock line-ups: the sheet says what is missing (nothing) and asks first.
  await page.getByRole("button", { name: "Lock line-ups" }).click();
  const sheet = page.getByRole("dialog", { name: "Lock line-ups?" });
  await expect(sheet.getByText("Nothing is missing.")).toBeVisible();
  await page.screenshot({ path: shot("lock-sheet-390") });
  await sheet.getByRole("button", { name: "Lock line-ups" }).click();
  await expect(page.locator("[data-lineups-status=locked]")).toContainText("Locked");
  await expect(page.getByRole("button", { name: "Lock line-ups" })).toHaveCount(0);

  // 4. The scorer: Game 1's pairs (one player not checked in is marked), then game 2, then the DreamBreaker order.
  const a = rosterOf(first.name_a), b = rosterOf(first.name_b);
  await op(email, id, "attendance", { team: first.team_a, present: [1, 3, 4, 5, 6], expected: [1, 2, 3, 4, 5, 6] });
  await page.goto(`/tournaments/${id}?court=1`);
  const current = page.locator("[data-lineup-game][data-current]");
  await expect(current).toContainText("Game 1 · Intermediate Doubles");
  await expect(current).toContainText(`${a[0]} & ${a[1]} (not checked in) vs ${b[0]} & ${b[1]}`);
  await page.screenshot({ path: shot("scorer-called-g1-390"), fullPage: true });
  await score(email, id, first.id, "start");
  await expect(current).toContainText(`${a[0]} & ${a[1]}`);
  await page.screenshot({ path: shot("scorer-g1-390"), fullPage: true });
  await winGame(email, id, first.id, "a");
  await score(email, id, first.id, "next");
  await expect(current).toContainText("Game 2 · Beginner Doubles");
  await expect(current).toContainText(`${a[3]} & ${a[4]} vs ${b[3]} & ${b[4]}`);
  await page.screenshot({ path: shot("scorer-g2-390"), fullPage: true });
  // Games 2–4 (2–2 in games), then the DreamBreaker.
  for (const side of ["b", "a", "b"] as const) { await winGame(email, id, first.id, side); await score(email, id, first.id, "next"); }
  await expect(current).toContainText("Game 5 · DreamBreaker");
  const order = current.locator("ol").first().locator("li");
  await expect(order).toHaveText(PLACES[5].map((p, i) => `${i + 1}${a[p - 1]}${p === 2 ? "not checked in" : ""}`));
  await page.screenshot({ path: shot("scorer-g5-390"), fullPage: true });

  // 5. A change after the lock needs a reason; it is logged and marked on the desk and the scorer.
  await page.goto(`${base}/setup/lineups/${first.team_b}`);
  const g4 = page.locator("[data-editor-game='4']");
  await g4.getByRole("button", { name: `2 ${b[5]}` }).click();
  await g4.getByRole("button", { name: new RegExp(`^${b[4]} · Beginner$`) }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter a reason for the change.")).toBeVisible();
  await page.getByLabel("Reason for the change").fill("Player injured (dummy)");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Line-ups saved.")).toBeVisible();
  await page.goto(`${base}/setup/log`);
  const log = page.locator("[data-log=lineup]");
  await expect(log.first()).toContainText(`Line-up changed · ${first.name_b} · Game 4`);
  await expect(log.first()).toContainText("Reason: Player injured (dummy)");
  await expect(log.first()).toContainText(`Before: ${b[2]} & ${b[5]} → After: ${b[2]} & ${b[4]}`);
  await expect(log.last()).toContainText("Line-ups locked");
  await page.goto(`${base}/matches/${first.id}`);
  const lineups = page.locator("#match-lineups");
  await expect(lineups.locator("[data-lineup-game='4'] [data-changed-after-lock]")).toHaveText("Changed after lock");
  await expect(lineups.locator("[data-not-here]").first()).toBeVisible();
  await page.screenshot({ path: shot("desk-match-390"), fullPage: true });

  // 6. The referee's A4 sheet: both teams, every game, names only.
  await page.getByRole("link", { name: "Print line-ups" }).click();
  const sheetPrint = page.locator("[data-print-sheet]");
  await expect(sheetPrint.locator("[data-print-game]")).toHaveCount(5);
  await expect(sheetPrint.locator("[data-print-game='5'] tbody tr")).toHaveCount(6);
  await expect(sheetPrint).not.toContainText("not checked in");
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.screenshot({ path: shot("print-sheet-a4"), fullPage: true });
  await page.emulateMedia({ media: "screen" });

  // 7. Public board and TV after the lock: the game on court now, short names, never attendance.
  const card = (p: Page, m: { id: string }) => p.getByTestId(`public-match-${ref(m.id)}`);
  const five = (roster: string[]) => PLACES[5].map((p) => roster[p - 1]);
  await expect(card(phone, first).locator("[data-lineup-side]")).toHaveText(boardSides(five(a), five(b), true), { timeout: 15_000 });
  const sa = rosterOf(second.name_a), sb = rosterOf(second.name_b);
  const pairs = boardSides([sa[0], sa[1]], [sb[0], sb[1]], false);
  await expect(card(phone, second).locator("[data-lineup-side]")).toHaveText(pairs);
  await expect(card(phone, second)).not.toContainText("G1 · Players");
  await expect(phone.locator("main")).not.toContainText(/checked in|Changed after lock/);
  await expectNoOverflow(phone, "phone board with line-ups");
  await phone.screenshot({ path: shot("board-phone-390"), fullPage: true });
  await phone.close();

  for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    const tv = await tvPage(browser, size);
    await tv.goto(`/t/${code}/tv`);
    await expect(card(tv, second).locator("[data-lineup-side]")).toHaveText(pairs, { timeout: 15_000 });
    await expect(card(tv, first).locator("[data-lineup-side]")).toHaveText(boardSides(five(a), five(b), true));
    await expect(tv.locator("main")).not.toContainText(/checked in|Changed after lock/);
    await expectSlideFits(tv);
    await tv.screenshot({ path: shot(`tv-${size.width}x${size.height}`) });
    await tv.context().close();
  }
});

async function tvPage(browser: Browser, size: { width: number; height: number }) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  return context.newPage();
}

/** An event for the fit matrix: line-ups saved, one match called on court 1 with a player not here. */
async function fitEvent(page: Page, label: string) {
  const { email, id } = await lineupEvent(page, label, 8);
  await lineupsSaved(email, id);
  const m = (await state(email, id)).fixtures[0];
  await op(email, id, "call", { match: m.id, court: 1 });
  await op(email, id, "attendance", { team: m.team_a, present: [1, 3, 4, 5, 6], expected: [1, 2, 3, 4, 5, 6] });
  return { email, id, m, base: `/admin/tournaments/${id}` };
}

test("Line-ups fit: Setup › Line-ups, a team, and the paste with an error", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(600_000);
  const { base, m } = await fitEvent(page, "lineups-fit-setup");
  const problems = [
    ...await checkMatrix(page, "lineups", "lineups-panel", `${base}/setup/lineups`),
    ...await checkMatrix(page, "lineups", "lineups-team", `${base}/setup/lineups/${m.team_a}`),
    ...await checkMatrix(page, "lineups", "lineups-paste", `${base}/setup/lineups/paste`, async () => {
      await page.getByLabel(/^(Line-ups|Mga line-up)$/).fill(`${pasteText().slice(0, 4).join("\n")}\nKapatid 99\tG1\tSomeone & Else`);
      await page.getByRole("button", { name: /^(Check rows|I-check ang rows)$/ }).click();
      await expect(page.locator("[data-paste-error]")).toHaveCount(1);
    }),
  ];
  expect(problems).toEqual([]);
});

test("Line-ups fit: the desk's match, the print sheet and the scorer (game 1 and the DreamBreaker)", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(600_000);
  const { email, id, base, m } = await fitEvent(page, "lineups-fit-match");
  const problems = [
    ...await checkMatrix(page, "lineups", "lineups-match", `${base}/matches/${m.id}`),
    ...await checkMatrix(page, "lineups", "lineups-print", `${base}/matches/${m.id}/print`),
  ];
  await score(email, id, m.id, "start");
  problems.push(...await checkMatrix(page, "lineups", "lineups-scorer-g1", `/tournaments/${id}?court=1`));
  for (const side of ["a", "b", "a", "b"] as const) { await winGame(email, id, m.id, side); await score(email, id, m.id, "next"); }
  problems.push(...await checkMatrix(page, "lineups", "lineups-scorer-g5", `/tournaments/${id}?court=1`));
  expect(problems).toEqual([]);
});

test("Line-ups fit: the phone board and the TV with 8 courts of line-ups (the DreamBreaker on court 1)", { tag: "@fit" }, async ({ page, browser }) => {
  test.setTimeout(600_000);
  const { email, id, m } = await fitEvent(page, "lineups-fit-board");
  await score(email, id, m.id, "start");
  for (const side of ["a", "b", "a", "b"] as const) { await winGame(email, id, m.id, side); await score(email, id, m.id, "next"); }
  const busy = new Set([m.team_a, m.team_b]);
  let court = 2;
  for (const f of (await state(email, id)).fixtures) {
    if (court > 7) break;
    if (busy.has(f.team_a) || busy.has(f.team_b) || f.status !== "scheduled") continue;
    busy.add(f.team_a); busy.add(f.team_b);
    await op(email, id, "call", { match: f.id, court: court++ });
  }
  // The first match start locked the line-ups by itself.
  expect((await state(email, id)).lineups).toMatchObject({ auto: true, locked_at: expect.any(String) });
  const { code } = await localAdminRpc<{ code: string }>(email, `select public.admin_set_tournament_publication(${q(id)},0,true,true,true)`);
  // Never a cut word: a side that doesn't fit in 2 lines shows whole places and "+N", never "…".
  const clipped = (p: Page) => p.locator("[data-lineup-side]").evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent));
  const display = async (locale: string, theme: string) => {
    const p = await localAdminRpc<{ revision: number }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
    await localAdminRpc(email, `select public.admin_set_tournament_board_display(${q(id)},${p.revision},${q(locale)},${q(theme)})`);
  };
  const problems = await checkMatrix(page, "lineups", "lineups-board", `/t/${code}`, async (lang, text) => {
    const sides = page.locator('[data-court="1"] [data-lineup-side]');
    await expect(sides).toHaveCount(2, { timeout: 15_000 });
    await expect(sides.first()).toBeVisible();
    await expect(sides.last()).toBeVisible();
    await expect.poll(() => clipped(page), { message: `phone board ${lang} ${text}%: line-ups end without a cut` }).toEqual([]);
  }, PHONE_WIDTHS, display);
  for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    for (const [locale, theme] of [["en", "light"], ["fil", "dark"]] as const) {
      await display(locale, theme);
      const tv = await tvPage(browser, size);
      await tv.goto(`/t/${code}/tv`);
      await expect(tv.locator("html")).toHaveAttribute("lang", locale);
      await expect(tv.locator("[data-lineup-side]").first()).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => clipped(tv)).toEqual([]);
      await expectSlideFits(tv);
      await tv.screenshot({ path: shot(`tv-8-courts-${size.width}x${size.height}-${locale}-${theme}`) });
      await tv.context().close();
    }
  }
  expect(problems).toEqual([]);
});
