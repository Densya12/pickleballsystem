import { expect, test, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { tvControls } from "./support/tv";
import type { DeskState } from "../src/lib/tournament/desk";

/*
 * T8 batch 2 (draft D47, RD-5, RD-7): game difference and head-to-head (2 teams).
 * Pool A (5 teams) ends with a 3-way tie on wins that head-to-head (2 teams)
 * skips and game difference settles; Pool B (4 teams) has a 2-team tie that
 * head-to-head settles. The rules go through Standings › Confirm knockout ›
 * Change rules; Standings and the phone board show G± only once the event
 * ranks by games; the TV Pools footer is unchanged. Dummy names, example.com
 * only; screenshots go to test-results/.
 */

const PHONE = { width: 390, height: 844 };
const ref = (s: string) => createHash("md5").update(s).digest("hex");
const state = (e: string, id: string) => localAdminRpc<DeskState>(e, `select public.tournament_desk_state(${q(id)})`);
async function desk(e: string, id: string, kind: string, args: unknown) {
  const s = await state(e, id);
  return localAdminRpc(e, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}

// Pool A: D 3 wins; A, B, C 2 wins (A beat B and C, B beat C); E 1. Games: A 4–6, B 6–4, C 5–4.
const POOL_A = ["A>B:2-1", "A>C:2-1", "B>C:2-0", "D>A:2-0", "E>A:2-0", "B>E:2-0", "D>B:2-1", "C>D:2-0", "C>E:2-0", "D>E:2-1"];
// Pool B: W and X on 2 wins, X beat W; W has the better game difference (+3 against +1).
const POOL_B = ["X>W:2-1", "W>Y:2-0", "W>Z:2-0", "X>Y:2-1", "Z>X:2-1", "Y>Z:2-1"];
const name = (k: string) => `Dummy ${k}`;

/** Two pools (5 + 4), best of 3 to 11 rally, 2 go on from each; every pool match played through the scoring RPCs. */
async function event(page: Page) {
  const email = uniqueEmail("t8-ties");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T8 dummy ties',null,2))`);
  const teams = [..."ABCDEWXYZ"].map((k) => ({ name: name(k), players: [`Player ${k}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}))`);
  const pools = `(select jsonb_build_array(jsonb_agg(x->>'id' order by x->>'name') filter (where right(x->>'name',1) in ('A','B','C','D','E')),jsonb_agg(x->>'id' order by x->>'name') filter (where right(x->>'name',1) in ('W','X','Y','Z'))) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)`;
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,${pools}))`);
  await desk(email, id, "settings", { courts: 2, rest: 0, points: 11, margin: 2, needed: 2, format: "rally", confirmed: true });
  for (const team of (await state(email, id)).teams) await desk(email, id, "arrival", { team: team.id, arrived: true });
  for (const result of [...POOL_A, ...POOL_B]) await play(email, id, result);
  return { email, id };
}
/** One result, e.g. "A>B:2-1": the loser's games first (5–11), then the winner's (11–5), as the scorer would send them. */
async function play(email: string, id: string, result: string) {
  const [, w, l, gw, gl] = /^(\w)>(\w):(\d)-(\d)$/.exec(result)!;
  const s = await state(email, id);
  const team = (k: string) => s.teams.find((t) => t.name === name(k))!.id;
  const m = s.fixtures.find((f) => [f.team_a, f.team_b].sort().join() === [team(w), team(l)].sort().join())!;
  await desk(email, id, "call", { match: m.id, court: 1 });
  const winner = m.team_a === team(w) ? "a" : "b", loser = winner === "a" ? "b" : "a";
  const game = (first: string, second: string) => [...Array(5).fill(first), ...Array(11).fill(second)].map((side) => ["point", { side, delta: 1 }]);
  const games = [...Array(Number(gl)).fill(0).map(() => game(winner, loser)), ...Array(Number(gw)).fill(0).map(() => game(loser, winner))];
  const actions: [string, unknown][] = [["start", {}], ...games.flatMap((g, i) => (i ? [["next", {}] as [string, unknown], ...g] : g)) as [string, unknown][], ["finalize", {}]];
  const rev = `(select (f->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f where f->>'id'=${q(m.id)})`;
  await localAdminRpc(email, actions.map(([kind, args]) => `select public.tournament_score(${q(m.id)},${rev},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`).join(";\n"));
}
const pool = (page: Page, letter: string) => page.getByRole("table", { name: `Pool ${letter}`, exact: true }).filter({ visible: true });
/** Team names in table order (the detail row, when open, has no button). */
const names = (scope: ReturnType<Page["locator"]>) => scope.locator("[data-team-name]").allTextContents();
/** The detail list under a tapped team, as "term: value" lines. */
const detail = (scope: ReturnType<Page["locator"]>) => scope.locator("dl").evaluate((dl) => [...dl.querySelectorAll("dt")].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`));
/** A phone in a given theme and language, signed in as `from`'s user. */
async function themed(browser: Browser, from: Page, theme: "light" | "dark", locale: "en" | "fil") {
  const context = await browser.newContext({ viewport: PHONE, storageState: await from.context().storageState() });
  await context.addCookies([{ name: "opq-lang", value: locale, url: new URL(from.url()).origin }]);
  await context.addInitScript((t) => { try { localStorage.setItem("pilaball-theme", t); } catch { /* none */ } }, theme);
  return context;
}

test("Tiebreakers: the preset has no G±; pair → games → points ranks the 3-way tie B, C, A by game difference; Standings, phone board and TV show G±", async ({ page, browser }) => {
  // 66 s alone, but over 150 s next to the other worker in a full run (final check, Dec 18): the same
  // budget as the other long tournament flows. No assertion changed.
  test.setTimeout(240_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await event(page);
  await page.goto(`/admin/tournaments/${id}/standings`);
  await expect(page.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();

  // T4 preset (head-to-head in the original group): A, B, C; no G± column.
  await expect(pool(page, "A")).toBeVisible();
  expect(await names(pool(page, "A"))).toEqual(["Dummy D", "Dummy A", "Dummy B", "Dummy C", "Dummy E"]);
  await expect(page.getByRole("columnheader", { name: "Game difference" })).toHaveCount(0);

  // Confirm knockout › Change rules: 9 slots; Head-to-head (2 teams) → Game difference → Point difference, then the director.
  await page.locator('[data-stage="confirm_knockout"]').filter({ visible: true }).getByRole("link", { name: "Confirm knockout" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings/knockout\\?step=1$`));
  await page.getByRole("button", { name: "Change rules" }).click();
  const slot = (n: number) => page.getByLabel(`Check ${n}`, { exact: true });
  await expect(slot(9)).toBeVisible();
  await expect(page.getByLabel("Check 10", { exact: true })).toHaveCount(0);
  // Each tiebreaker once: slot 6 offers only the four that aren't used yet.
  await expect(slot(6).getByRole("option")).toHaveText(["Do not use", "Games won minus lost", "Winner between 2 tied teams", "Point quotient, all games", "Game quotient, all games"]);
  await slot(1).selectOption({ label: "Winner between 2 tied teams" });
  await slot(2).selectOption({ label: "Games won minus lost" });
  await slot(3).selectOption({ label: "Point gap, all games" });
  await slot(4).selectOption({ label: "Do not use" });
  await slot(4).selectOption({ label: "Do not use" });
  await expect(slot(4)).toHaveValue("");
  // Slot 1 keeps its own choice and offers only what the others don't use.
  await expect(slot(1).getByRole("option")).toHaveText(["Do not use", "Wins vs the tied teams", "Point gap vs the tied teams", "Point gap vs the group above", "Total points scored", "Winner between 2 tied teams", "Point quotient, all games", "Game quotient, all games"]);
  await page.screenshot({ path: "test-results/t8-tiebreakers-rules-en-light.png", fullPage: true });
  await page.getByRole("dialog", { name: "Rules", exact: true }).getByRole("button", { name: "Done", exact: true }).click();
  await page.getByLabel("Reason", { exact: true }).fill("Dummy Kapatid tiebreakers");
  await page.getByRole("button", { name: "Preview rules", exact: true }).click();
  await expect(page.getByRole("region", { name: "What changes", exact: true })).toBeVisible();
  await page.getByLabel("I checked what changes and confirm it").check();
  await page.getByRole("button", { name: "Confirm rules", exact: true }).click();
  await expect(page).toHaveURL(/knockout\?step=2$/);
  const saved = await localAdminRpc<{ rules: { tiebreakers: string[] } }>(email, `select public.admin_tournament_advancement(${q(id)})`);
  expect(saved.rules.tiebreakers).toEqual(["head_to_head_pair", "game_difference", "point_difference"]);

  // Standings: B, C, A by game difference, with G± and "Games 6–4"; Pool B: X before W by head-to-head (2 teams).
  await page.goto(`/admin/tournaments/${id}/standings`);
  const a = pool(page, "A");
  await expect(a.getByRole("columnheader", { name: "Game difference" })).toContainText("G±");
  expect(await names(a)).toEqual(["Dummy D", "Dummy B", "Dummy C", "Dummy A", "Dummy E"]);
  const gd = (scope: ReturnType<Page["locator"]>) => scope.locator("tbody > tr[data-testid]").evaluateAll((rows) => rows.map((r) => r.querySelector("td:last-child")!.textContent));
  expect(await gd(a)).toEqual(["+2", "+2", "+1", "-2", "-3"]);
  await a.getByRole("button", { name: "Tiebreak detail for Dummy B" }).click();
  expect(await detail(a)).toEqual(expect.arrayContaining(["Games: 6–4", "Separated by: Games won minus lost", "Winner between 2 tied teams: 0", "Games won minus lost: 2"]));
  await page.screenshot({ path: "test-results/t8-tiebreakers-standings-en-light.png", fullPage: true });
  await page.getByRole("combobox", { name: "Choose a pool" }).selectOption("2");
  const b = pool(page, "B");
  expect(await names(b)).toEqual(["Dummy X", "Dummy W", "Dummy Y", "Dummy Z"]);
  await b.getByRole("button", { name: "Tiebreak detail for Dummy X" }).click();
  expect(await detail(b)).toEqual(expect.arrayContaining(["Games: 5–4", "Separated by: Winner between 2 tied teams"]));

  // Taglish, dark: the same table and labels.
  const tl = await themed(browser, page, "dark", "fil");
  try {
    const p = await tl.newPage();
    await p.goto(`/admin/tournaments/${id}/standings`);
    const ta = pool(p, "A");
    await expect(ta.getByRole("columnheader", { name: "Game difference" })).toContainText("G±");
    await ta.getByRole("button", { name: "Detalye ng tiebreak ng Dummy C" }).click();
    expect(await detail(ta)).toEqual(expect.arrayContaining(["Games: 5–4", "Pinaghiwalay gamit ang: Games: panalo bawas talo", "Nanalo sa 2 tablang team: 0"]));
    await p.screenshot({ path: "test-results/t8-tiebreakers-standings-tl-dark.png", fullPage: true });
  } finally {
    await tl.close();
  }

  // Public: the phone board's Pools show G±; the TV Pools page too, with the footer unchanged.
  await localAdminRpc(email, `select to_jsonb(public.admin_set_tournament_publication(${q(id)},0,true,false))`);
  const code = (await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`)).code;
  const teamRef = async (k: string) => ref((await state(email, id)).teams.find((t) => t.name === name(k))!.id);
  const phoneContext = await browser.newContext({ viewport: PHONE });
  const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  try {
    const phone = await phoneContext.newPage();
    await phone.goto(`/t/${code}`);
    await phone.getByRole("tab", { name: "Pools", exact: true }).click();
    const pa = phone.getByRole("region", { name: "Pool A", exact: true });
    await expect(pa.getByRole("columnheader", { name: "Game difference" })).toContainText("G±");
    await expect(pa.getByRole("columnheader").last()).toHaveText("Status");
    await expect(pa.getByTestId(`public-standing-${await teamRef("B")}`).getByRole("cell").nth(-2)).toHaveText("+2");
    await expect(pa.getByTestId(`public-standing-${await teamRef("A")}`).getByRole("cell").nth(-2)).toHaveText("-2");
    await expect(pa.getByRole("row").nth(2)).toContainText("Dummy B");
    await phone.screenshot({ path: "test-results/t8-tiebreakers-phone-board.png", fullPage: true });

    const tv = await tvContext.newPage();
    await tv.goto(`/t/${code}/tv`);
    // v22 §6: no auto-slide. The TV opens on Courts; the Pools button shows the pools.
    await expect(tv.locator("main")).toHaveAttribute("data-view", "courts");
    await (await tvControls(tv)).getByRole("button", { name: "Pools", exact: true }).click();
    await expect(tv.locator("main")).toHaveAttribute("data-view", "pools");
    const tvA = tv.getByRole("region", { name: "Pool A", exact: true });
    await expect(tvA.getByRole("columnheader", { name: "Game difference" })).toContainText("G±");
    await expect(tv.locator("main > footer")).toContainText(": top 2 of each pool");
    // The extra column still fits: every pool table shows all its rows, nothing cut off.
    for (const letter of ["A", "B"]) {
      const section = tv.getByRole("region", { name: `Pool ${letter}`, exact: true });
      expect(await section.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await tv.screenshot({ path: "test-results/t8-tiebreakers-tv-pools-1080.png", animations: "disabled" });
  } finally {
    await Promise.all([phoneContext.close(), tvContext.close()]);
  }
  // Quotients are selectable in any position and retain decimals in the standings detail.
  await page.goto(`/admin/tournaments/${id}/standings/knockout?step=1`);
  await page.getByRole("button", { name: "Change rules" }).click();
  const rules = page.getByRole("dialog", { name: "Rules", exact: true });
  await rules.getByLabel("Check 1", { exact: true }).selectOption("point_quotient");
  await rules.getByLabel("Check 2", { exact: true }).selectOption("game_quotient");
  for (const n of [1, 2]) {
    expect(await rules.getByLabel(`Check ${n}`, { exact: true }).evaluate((select: HTMLSelectElement) => {
      const style = getComputedStyle(select);
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20;
      return ctx.measureText(select.selectedOptions[0].text).width <= available;
    })).toBe(true);
  }
  await rules.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByLabel("Reason", { exact: true }).fill("Dummy quotient check");
  await page.getByRole("button", { name: "Preview rules", exact: true }).click();
  await page.getByLabel("I checked what changes and confirm it").check();
  await page.getByRole("button", { name: "Confirm rules", exact: true }).click();
  await expect(page).toHaveURL(/knockout\?step=2$/);
  await page.goto(`/admin/tournaments/${id}/standings`);
  const quotients = pool(page, "A");
  await quotients.getByRole("button", { name: "Tiebreak detail for Dummy B" }).click();
  expect(await detail(quotients)).toEqual(expect.arrayContaining([
    "Separated by: Point quotient, all games", "Point quotient, all games: 1.162", "Game quotient, all games: 1.500",
  ]));

});
