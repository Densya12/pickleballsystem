import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { tvControls } from "./support/tv";
import type { AdvancementState } from "../src/lib/tournament/advancement/types";
import type { DeskState } from "../src/lib/tournament/desk";

/*
 * T8 batch 3 (draft D47, RD-8 to RD-12): knockout draws. Four pools of 3, 2 go
 * on from each (8 qualifiers: quarterfinals, semifinals, final). Rules: the
 * same-pool rule (on for new rules), pool winners v runners-up, Draw each round.
 * Seeds: "Enter a draw" refuses a same-pool pair and two pool winners in words;
 * "Draw for me" gives a valid draw. After the quarterfinals: Standings says
 * "Draw the semifinals"; a physical draw, then a redraw by the app before any
 * semifinal is called; once one is called, no more redraws. The phone board
 * and the TV say "Drawn after the quarterfinals" until the draw (EN and TL).
 * Dummy names, example.com only; screenshots go to test-results/.
 */

const PHONE = { width: 390, height: 844 };
const state = (e: string, id: string) => localAdminRpc<DeskState>(e, `select public.tournament_desk_state(${q(id)})`);
const model = (e: string, id: string) => localAdminRpc<AdvancementState>(e, `select public.admin_tournament_advancement(${q(id)})`);
async function desk(e: string, id: string, kind: string, args: unknown) {
  const s = await state(e, id);
  return localAdminRpc(e, `select to_jsonb(public.admin_tournament_desk(${q(id)},${s.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
/** One match to 2 (rally, margin 1, 1 game): the team with the lower name wins, or `side` when given. */
async function play(e: string, id: string, fixture: string, side?: "a" | "b") {
  await desk(e, id, "call", { match: fixture, court: 1 });
  const m = (await state(e, id)).fixtures.find((f) => f.id === fixture)!;
  const winner = side ?? (m.name_a < m.name_b ? "a" : "b");
  const rev = `(select (f->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f where f->>'id'=${q(fixture)})`;
  const actions: [string, unknown][] = [["start", {}], ["point", { side: winner, delta: 1 }], ["point", { side: winner, delta: 1 }], ["finalize", {}]];
  await localAdminRpc(e, actions.map(([kind, args]) => `select public.tournament_score(${q(fixture)},${rev},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`).join(";\n"));
}
const team = (k: string) => `Dummy ${k}`;

/** Pools A–D of 3 (Dummy A1–A3 …), 2 go on from each; every pool match played (1 beats 2 beats 3). */
async function event(page: Page) {
  const email = uniqueEmail("t8-draw");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T8 dummy draw',null,2))`);
  const teams = [..."ABCD"].flatMap((p) => [1, 2, 3].map((n) => ({ name: team(`${p}${n}`), players: [`Player ${p}${n}`] })));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}))`);
  const pools = `(select jsonb_agg(ids order by bucket) from (select bucket,jsonb_agg(x->>'id' order by x->>'name') ids from (select x,ntile(4) over (order by x->>'name') bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)`;
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,${pools}))`);
  await desk(email, id, "settings", { courts: 2, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true });
  for (const t of (await state(email, id)).teams) await desk(email, id, "arrival", { team: t.id, arrived: true });
  for (const f of (await state(email, id)).fixtures) await play(email, id, f.id);
  return { email, id };
}
/** PD-11: Reason, Preview, What changes, the box, Confirm. */
async function review(page: Page, reason: string, preview: string, confirm: string) {
  await page.getByLabel("Reason", { exact: true }).fill(reason);
  await page.getByRole("button", { name: preview, exact: true }).click();
  await expect(page.getByRole("region", { name: "What changes", exact: true })).toBeVisible();
  await page.getByLabel("I checked what changes and confirm it").check();
  await page.getByRole("button", { name: confirm, exact: true }).click();
}
/** Only the visible Standings stage card (cacheComponents keeps earlier pages in the DOM). */
const stage = (page: Page, name: string) => page.locator(`[data-stage="${name}"]`).filter({ visible: true });
/** A phone in a given theme and language, signed in as `from`'s user (or signed out). */
async function themed(browser: Browser, from: Page, theme: "light" | "dark", locale: "en" | "fil", signedIn = true) {
  const context = await browser.newContext({ viewport: PHONE, storageState: signedIn ? await from.context().storageState() : undefined });
  await context.addCookies([{ name: "opq-lang", value: locale, url: new URL(from.url()).origin }]);
  await context.addInitScript((t) => { try { localStorage.setItem("pilaball-theme", t); } catch { /* none */ } }, theme);
  return context;
}

test("Knockout draw: same-pool and winner-v-winner pairs refused in words, Draw for me, then the semifinals drawn by hand, redrawn by the app, locked once called; public boards say Drawn after the quarterfinals", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await event(page);
  await page.goto(`/admin/tournaments/${id}/standings`);
  await expect(page.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();

  // Step 1, Change rules: the same-pool rule is on for new rules; winners v runners-up (2 per pool); Draw each round.
  await stage(page, "confirm_knockout").getByRole("link", { name: "Confirm knockout" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings/knockout\\?step=1$`));
  await page.getByRole("button", { name: "Change rules" }).click();
  await expect(page.getByRole("switch", { name: /never two teams from the same pool/ })).toBeChecked();
  await page.getByRole("switch", { name: /Pool winners play pool second places/ }).check();
  await page.getByRole("radio", { name: "Draw each round" }).check();
  await page.screenshot({ path: "test-results/t8-draw-rules-en-light.png", fullPage: true });
  await page.getByRole("dialog", { name: "Rules", exact: true }).getByRole("button", { name: "Done", exact: true }).click();
  await review(page, "Dummy draw rules", "Preview rules", "Confirm rules");
  await expect(page).toHaveURL(/knockout\?step=2$/);
  const rules = (await model(email, id)).rules;
  expect([rules.avoid_same_pool, rules.different_positions, rules.knockout_draw]).toEqual([true, true, "each_round"]);

  // Step 2, Enter a draw: a same-pool pair and two pool winners are refused in words.
  const ids = new Map((await state(email, id)).teams.map((t) => [t.name, t.id]));
  await page.getByRole("tab", { name: "From a bowl draw" }).click();
  const pick = (label: string, k: string) => page.getByLabel(label, { exact: true }).selectOption(ids.get(team(k))!);
  await pick("Match 1, first team", "A1");
  await pick("Match 1, second team", "A2");
  await pick("Match 2, first team", "B1");
  await pick("Match 2, second team", "C1");
  const match = (n: number) => page.locator(`[data-draw-match="${n}"]`);
  await expect(match(1)).toContainText("Both from Pool A");
  await expect(match(2)).toContainText("Both won their pool");
  await page.screenshot({ path: "test-results/t8-draw-enter-conflicts-en-light.png", fullPage: true });
  await page.getByRole("button", { name: "Review the matchups" }).click();
  await expect(page.getByText("Choose a team or Free pass for every place.")).toBeVisible();

  // Draw for me: a valid random draw, shown before Review.
  await page.getByRole("button", { name: "Draw for me" }).click();
  await expect(page.getByText("The app made this draw on this device. Check it, then review.")).toBeVisible();
  await expect(page.getByText(/Both from Pool|Both won their pool|in two matches/)).toHaveCount(0);
  await page.screenshot({ path: "test-results/t8-draw-for-me-en-light.png", fullPage: true });
  await page.getByRole("button", { name: "Review the matchups" }).click();
  await expect(page.getByText("Step 3 of 3")).toBeVisible();
  await review(page, "Dummy app draw", "Preview the bracket", "Confirm knockout");
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings\\?done=knockout$`));
  let m = await model(email, id);
  const name = (t: string | null) => m.qualifiers.find((x) => x.team === t)!.name;
  const byTeam = new Map(m.qualifiers.map((x) => [x.team, x]));
  const qfs = m.nodes.filter((n) => n.stage === "quarterfinal").sort((a, b) => a.position - b.position);
  expect(qfs).toHaveLength(4);
  for (const n of qfs) {
    const [a, b] = [byTeam.get(n.team_a!)!, byTeam.get(n.team_b!)!];
    expect(a.pool).not.toBe(b.pool);
    expect(a.position).not.toBe(b.position);
  }
  // The semifinals wait for the draw; the final stays fixed.
  expect(m.nodes.filter((n) => n.stage === "semifinal").every((n) => n.source_a?.draw && n.source_b?.draw && !n.fixture_id)).toBe(true);
  expect(m.nodes.find((n) => n.stage === "final")!.source_a).toMatchObject({ node: m.nodes.find((n) => n.stage === "semifinal" && n.position === 1)!.id });

  // Public, before the quarterfinals end: "Drawn after the quarterfinals" on the phone (EN, TL) and the TV.
  await localAdminRpc(email, `select to_jsonb(public.admin_set_tournament_publication(${q(id)},0,true,false))`);
  const code = (await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`)).code;
  for (const [locale, line, theme] of [["en", "Drawn after the quarterfinals", "light"], ["fil", "Bubunutin pagkatapos ng quarterfinals", "dark"]] as const) {
    const context = await themed(browser, page, theme, locale, false);
    try {
      const phone = await context.newPage();
      await phone.goto(`/t/${code}`);
      await phone.getByRole("tab", { name: "Bracket", exact: true }).click();
      await expect(phone.getByText(line, { exact: true })).toHaveCount(4);
      await phone.screenshot({ path: `test-results/t8-draw-phone-board-${locale}-${theme}.png`, fullPage: true });
    } finally {
      await context.close();
    }
  }
  const tvContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  try {
    const tv = await tvContext.newPage();
    await tv.goto(`/t/${code}/tv`);
    // v22 §6: no auto-slide. The TV opens on Courts; the Bracket button shows the bracket.
    await expect(tv.locator("main")).toHaveAttribute("data-view", "courts");
    await (await tvControls(tv)).getByRole("button", { name: "Bracket", exact: true }).click();
    await expect(tv.locator("main")).toHaveAttribute("data-view", "bracket");
    await expect(tv.getByText("Drawn after the quarterfinals", { exact: true })).toHaveCount(4);
    await tv.screenshot({ path: "test-results/t8-draw-tv-bracket-1080.png", animations: "disabled" });
  } finally {
    await tvContext.close();
  }

  // The quarterfinals: the first team named wins each. Standings: "Quarterfinals done. Draw the semifinals."
  for (const n of qfs) await play(email, id, n.fixture_id!, "a");
  await page.goto(`/admin/tournaments/${id}/standings`);
  const card = stage(page, "draw_round");
  await expect(card).toContainText("Quarterfinals done. Draw the semifinals.");
  await page.screenshot({ path: "test-results/t8-draw-standings-prompt-en-light.png", fullPage: true });
  await card.getByRole("link", { name: "Draw the semifinals" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings/draw$`));
  await expect(page.getByRole("heading", { name: "Draw the semifinals" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Winners of the quarterfinals" }).getByRole("listitem")).toHaveCount(4);

  // Physical draw (from the bowl): QF1 v QF4, QF2 v QF3. A team picked twice is refused in words first.
  const node = (k: number) => qfs[k - 1].id;
  const choose = (label: string, k: number) => page.getByLabel(label, { exact: true }).selectOption(node(k));
  await choose("Match 1, first team", 1);
  await choose("Match 1, second team", 1);
  await expect(match(1)).toContainText(`${name(qfs[0].team_a)} is in two matches`);
  await choose("Match 1, second team", 4);
  await choose("Match 2, first team", 2);
  await choose("Match 2, second team", 3);
  await page.screenshot({ path: "test-results/t8-draw-round-physical-en-light.png", fullPage: true });
  await review(page, "Dummy bowl draw", "Preview the draw", "Confirm the draw");
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings\\?done=draw$`));
  await expect(page.getByText("Draw confirmed.")).toBeVisible();
  m = await model(email, id);
  const sf = (p: number) => m.nodes.find((n) => n.stage === "semifinal" && n.position === p)!;
  expect([[sf(1).source_a, sf(1).source_b], [sf(2).source_a, sf(2).source_b]]).toMatchObject([[{ node: node(1) }, { node: node(4) }], [{ node: node(2) }, { node: node(3) }]]);
  expect([sf(1).team_a, sf(1).team_b]).toEqual([qfs[0].team_a, qfs[3].team_a]);
  /** The newest round_draw in the audit (as the Exceptions page lists it). */
  const lastDraw = () => m.audit.filter((a) => a.payload.kind === "round_draw").sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1)!.payload;
  expect(lastDraw()).toMatchObject({ args: { method: "physical", round: 2 } });

  // Redraw by the app, before any semifinal is called: same matches, no second review needed.
  const semis = () => state(email, id).then((s) => s.fixtures.filter((f) => f.stage === "semifinal"));
  const before = (await semis()).map((f) => f.id).sort();
  await stage(page, "knockout").getByRole("link", { name: "Redraw the semifinals" }).click();
  await expect(page.getByRole("heading", { name: "Redraw the semifinals" })).toBeVisible();
  await expect(page.getByLabel("Match 1, second team", { exact: true })).toHaveValue(node(4));
  await page.getByRole("button", { name: "Draw for me" }).click();
  await expect(page.getByText("The app made this draw on this device. Check it, then review.")).toBeVisible();
  await review(page, "Dummy app redraw", "Preview the draw", "Confirm the draw");
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings\\?done=draw$`));
  m = await model(email, id);
  expect(lastDraw()).toMatchObject({ args: { method: "app", round: 2 } });
  expect(m.audit.filter((a) => a.payload.kind === "round_draw")).toHaveLength(2);
  const after = await semis();
  expect(after.map((f) => f.id).sort()).toEqual(before);
  expect(after.every((f) => !f.needs_review && f.status === "scheduled")).toBe(true);
  expect(new Set([sf(1).team_a, sf(1).team_b, sf(2).team_a, sf(2).team_b])).toEqual(new Set(qfs.map((n) => n.team_a)));

  // Taglish, dark: the redraw screen.
  const tl = await themed(browser, page, "dark", "fil");
  try {
    const p = await tl.newPage();
    await p.goto(`/admin/tournaments/${id}/standings/draw`);
    await expect(p.getByRole("heading", { name: "Bunutin ulit ang semifinals" })).toBeVisible();
    await expect(p.getByRole("button", { name: "Ang app ang bubunot" })).toBeVisible();
    await p.screenshot({ path: "test-results/t8-draw-round-tl-dark.png", fullPage: true });
  } finally {
    await tl.close();
  }

  // Once a semifinal is called, the draw is locked: no Redraw on Standings, nothing to draw on the draw page.
  await desk(email, id, "call", { match: after[0].id, court: 1 });
  await page.goto(`/admin/tournaments/${id}/standings`);
  await expect(stage(page, "knockout")).toBeVisible();
  await expect(page.getByRole("link", { name: "Redraw the semifinals" })).toHaveCount(0);
  await page.goto(`/admin/tournaments/${id}/standings/draw`);
  await expect(page.getByText("There’s no round to draw now.")).toBeVisible();

  // Public: the drawn semifinals show their teams on the phone board.
  const phoneContext = await browser.newContext({ viewport: PHONE });
  try {
    const phone = await phoneContext.newPage();
    await phone.goto(`/t/${code}`);
    await phone.getByRole("tab", { name: "Bracket", exact: true }).click();
    await expect(phone.getByText("Drawn after the quarterfinals", { exact: true })).toHaveCount(0);
    await expect(phone.locator(`[data-bracket-node]`).filter({ hasText: "Semifinal · 1" })).toContainText(name(sf(1).team_a));
    await phone.screenshot({ path: "test-results/t8-draw-phone-board-drawn.png", fullPage: true });
  } finally {
    await phoneContext.close();
  }
});
