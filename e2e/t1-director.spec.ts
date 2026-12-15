import { expect, test, type Locator, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { PRESET } from "../src/lib/tournament/advancement/rules";
import type { AdvancementState } from "../src/lib/tournament/advancement/types";
import type { DeskMatch, DeskState } from "../src/lib/tournament/desk";

/*
 * Batch T1 "Director unblock" (docs/qa/2026-12-tournament-ux-audit.md):
 * - TUX-01 / PD-A: the knockout rules are a Setup row, confirmable during pool play, so a forfeit can be
 *   recorded before the pools finish. Exceptions and the draw say "Not confirmed yet" with a direct link.
 * - TUX-06: "Affected match" defaults to the team's unplayed match.
 * - TUX-05: "Needs a decision" across pools; Confirm knockout only when nothing needs a decision; step 2
 *   names the pools.
 * The data is set up by RPC (dummy teams, results the scorers would enter). Everything the director does
 * is clicks, from the Tournaments list: no typed URLs.
 */

const PHONE = { width: 390, height: 844 };
const model = (email: string, id: string) => localAdminRpc<AdvancementState>(email, `select public.admin_tournament_advancement(${q(id)})`);
const deskState = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
async function desk(email: string, id: string, kind: string, args: unknown) {
  const state = await deskState(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
const score = (email: string, m: DeskMatch, kind: string, args: unknown = {}) =>
  localAdminRpc<DeskMatch>(email, `select public.tournament_score(${q(m.id)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);

/** Plays one match to 2–0 for `winner`, as a scorer would (call, start, two points, finalize). */
async function play(email: string, id: string, match: DeskMatch, winner: string) {
  await desk(email, id, "call", { match: match.id, court: 1 });
  let m = (await deskState(email, id)).fixtures.find((f) => f.id === match.id)!;
  const side = m.team_a === winner ? "a" : "b";
  m = await score(email, m, "start");
  m = await score(email, m, "point", { side, delta: 1 });
  m = await score(email, m, "point", { side, delta: 1 });
  await score(email, m, "finalize");
}

/**
 * Two pools of three dummy teams (Pool A: A1–A3, Pool B: B1–B3), scoring confirmed, everyone here.
 * `winners` says who wins each match ("A1>A2"); a match not listed stays unplayed.
 */
async function event(page: Page, name: string, winners: string[]) {
  const email = uniqueEmail("t1-director");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(name)},null,2))`);
  const roster = ["A1", "A2", "A3", "B1", "B2", "B3"].map((t) => ({ name: `T1 ${t}`, players: [`Player ${t}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb))`);
  const teams = await localAdminRpc<{ id: string; name: string }[]>(email, `select (select teams from public.admin_get_tournament(${q(id)}))`);
  const team = (short: string) => teams.find((t) => t.name === `T1 ${short}`)!.id;
  const pools = [["A1", "A2", "A3"].map(team), ["B1", "B2", "B3"].map(team)];
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,${q(JSON.stringify(pools))}::jsonb))`);
  await desk(email, id, "settings", { courts: 2, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true });
  for (const t of (await deskState(email, id)).teams) await desk(email, id, "arrival", { team: t.id, arrived: true });
  const fixture = async (x: string, y: string) => (await deskState(email, id)).fixtures.find((f) => [f.team_a, f.team_b].sort().join() === [team(x), team(y)].sort().join())!;
  for (const w of winners) {
    const [x, y] = w.split(">");
    await play(email, id, await fixture(x, y), team(x));
  }
  return { email, id, team, fixture };
}

/** From the Tournaments list into the event, then a desk tab, by clicks. */
async function openEvent(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(page.getByRole("navigation", { name: "Desk" })).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Desk" }).getByRole("link", { name, exact: true }).click();
/** Next keeps earlier pages in the DOM, hidden (cacheComponents): only the visible copy. */
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true }).filter({ visible: true });
/** PD-11: Reason, Preview, what changes, the box, Confirm. */
async function review(scope: Page | Locator, reason: string, preview: string, confirm: string) {
  const visible = (l: Locator) => l.filter({ visible: true });
  await visible(scope.getByLabel("Reason", { exact: true })).fill(reason);
  await visible(scope.getByRole("button", { name: preview, exact: true })).click();
  await expect(visible(scope.getByRole("region", { name: "What changes", exact: true }))).toBeVisible();
  await visible(scope.getByLabel("I checked what changes and confirm it")).check();
  await visible(scope.getByRole("button", { name: confirm, exact: true })).click();
}

test("T1 (TUX-01, TUX-06): a forfeit during pool play, by clicks only: Exceptions asks for the knockout rules, Setup confirms them, the unplayed match is the default", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize(PHONE);
  const name = `T1 forfeit ${Date.now()}`;
  // Pool A is done; in Pool B, B3 has played B1, and B2 vs B3 is still open (B3 didn't show).
  const { email, id, team, fixture } = await event(page, name, ["A1>A2", "A1>A3", "A2>A3", "B1>B2", "B1>B3"]);
  const open = await fixture("B2", "B3");
  expect((await model(email, id)).rules_confirmed).toBe(false);

  await page.reload();
  await openEvent(page, name);

  // Standings › Withdrawal, retirement or forfeit: the rules come first, with a direct link.
  await tab(page, "Standings");
  await expect(page.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();
  await expect(page.locator('[data-stage="confirm_knockout"]').filter({ visible: true })).toHaveCount(0);
  await page.getByRole("link", { name: /Withdrawal, retirement or forfeit/ }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exceptions" })).toBeVisible();
  const outcome = region(page, "Record an outcome");
  await expect(outcome.getByText("Confirm the knockout rules first. Then you can record a withdrawal, retirement or forfeit.")).toBeVisible();
  const rulesLink = outcome.getByRole("link", { name: /Knockout rules\s*Not confirmed yet/ });
  await expect(rulesLink).toHaveAttribute("href", `/admin/tournaments/${id}/standings/knockout?step=1&from=exceptions`);
  await expect(outcome.getByLabel("Affected team", { exact: true })).toHaveCount(0);

  // Setup › Knockout rules (PD-A): "Standard · Not confirmed yet", opens step 1; Back says Setup.
  await page.getByRole("link", { name: "Standings", exact: true }).filter({ visible: true }).first().click();
  await tab(page, "Setup");
  const setupRow = page.locator('[data-knockout-rules]').filter({ visible: true });
  await expect(setupRow).toHaveAttribute("data-knockout-rules", "pending");
  await expect(setupRow).toContainText("Standard · Not confirmed yet");
  await setupRow.getByRole("link").click();
  await expect(page.getByText("Step 1 of 3").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Setup", exact: true }).filter({ visible: true }).first()).toBeVisible();
  await review(page, "Dummy standard rules before the event", "Preview rules", "Confirm rules");
  // Pool play isn't done: it stays here, says what's possible now, and goes back to Setup.
  await expect(page.getByText("Knockout rules confirmed.")).toBeVisible();
  await expect(page.getByText("You can now record a withdrawal, retirement or forfeit. The matchups open when pool play is done.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next: matchups" })).toHaveCount(0);
  expect((await model(email, id)).rules_confirmed).toBe(true);
  await page.getByRole("link", { name: "Back to Setup", exact: true }).click();
  await expect(page.locator('[data-knockout-rules]').filter({ visible: true })).toContainText("Standard · Confirmed");

  // Standings › Exceptions › Record an outcome: B3, Forfeit; the open match is chosen, not a played one.
  await tab(page, "Standings");
  await page.getByRole("link", { name: /Withdrawal, retirement or forfeit/ }).filter({ visible: true }).click();
  const form = region(page, "Record an outcome");
  await form.getByLabel("Affected team", { exact: true }).selectOption(team("B3"));
  await form.getByLabel("Outcome type", { exact: true }).selectOption("forfeit");
  const match = form.getByLabel("Affected match", { exact: true });
  await expect(match).toHaveValue(open.id);
  await expect(match.locator("option").first()).toContainText("not played yet");
  await expect(match.locator("option").nth(1)).toContainText("played 2–0");
  await review(form, "Dummy no-show at 2:40 PM", "Preview the outcome", "Confirm outcome");
  await expect(region(page, "Recorded outcomes")).toContainText("Forfeit");

  const after = await model(email, id);
  const forfeited = after.matches.find((m) => m.id === open.id)!;
  expect(forfeited.administrative_kind).toBe("forfeit");
  expect(forfeited.status).toBe("finished");
  expect(after.matches.filter((m) => m.id !== open.id).every((m) => !m.administrative_kind)).toBe(true);

  // Pool play is done and nothing needs a decision: Confirm knockout is offered.
  await page.getByRole("link", { name: "Standings", exact: true }).filter({ visible: true }).first().click();
  const stage = page.locator('[data-stage="confirm_knockout"]').filter({ visible: true });
  await expect(stage).toContainText("Pool play is done.");
  await expect(stage.getByRole("link", { name: "Confirm knockout" })).toBeVisible();
  await expect(region(page, "Needs a decision")).toHaveCount(0);
});

test("T1 (TUX-05): Needs a decision names the pools; Confirm knockout waits for the tie; the draw links the knockout rules; step 2 names the pool", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize(PHONE);
  const name = `T1 decisions ${Date.now()}`;
  // Pool A: a three-way cycle with equal scores, which only the director can order. Pool B: one match left.
  const { email, id, team, fixture } = await event(page, name, ["A1>A2", "A2>A3", "A3>A1", "B1>B2", "B1>B3"]);
  const before = await model(email, id);
  expect(before.pools.find((p) => p.number === 1)!.rows.filter((r) => r.unresolved)).toHaveLength(3);

  await page.reload();
  await openEvent(page, name);
  await tab(page, "Standings");
  // The knockout rules first (event-wide), then by pool: Pool A's tie, Pool B's last match (on Courts).
  const list = region(page, "Needs a decision");
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(list.getByRole("link").nth(0)).toContainText("Knockout rules");
  await expect(list.getByRole("link").nth(0)).toContainText("Not confirmed yet");
  await expect(list.getByRole("link").nth(1)).toContainText("Pool A · Tie to decide");
  // The tied teams in table order.
  await expect(list.getByRole("link").nth(1)).toContainText(/T1 A\d, T1 A\d, T1 A\d/);
  await expect(list.getByRole("link").nth(2)).toContainText("Pool B · 1 match left");
  await expect(list.getByRole("link").nth(2)).toContainText(/T1 B\d vs T1 B\d/);
  await expect(list.getByRole("link").nth(2)).toHaveAttribute("href", `/admin/tournaments/${id}/desk`);

  // The scorers finish Pool B: pool play is done, but Pool A's tie still needs the director.
  const last = await fixture("B2", "B3");
  await play(email, id, last, team("B2"));
  const stage = page.locator('[data-stage="confirm_knockout"]').filter({ visible: true });
  await expect(stage).toContainText("Pool play is done. Decide these first.", { timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Confirm knockout" }).filter({ visible: true })).toHaveCount(0);
  await expect(list.getByRole("link")).toHaveCount(2);
  await expect(list).not.toContainText("match left");

  // Setup › Draw › Knockout rules: "Not confirmed yet", straight to step 1; Back says the draw.
  await tab(page, "Setup");
  await page.getByRole("link", { name: /^Draw/ }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pool draw" })).toBeVisible();
  const drawRow = page.locator('[data-knockout-rules]').filter({ visible: true });
  await expect(drawRow).toHaveAttribute("data-knockout-rules", "pending");
  await expect(drawRow).toContainText("Not confirmed yet");
  await drawRow.getByRole("link").click();
  await expect(page.getByText("Step 1 of 3").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pool draw", exact: true }).filter({ visible: true }).first()).toBeVisible();
  await review(page, "Dummy standard rules", "Preview rules", "Confirm rules");

  // Pools done: on to step 2, which says why it isn't ready and names Pool A.
  await expect(page).toHaveURL(/knockout\?step=2&from=draw$/);
  await expect(page.getByText(/Not ready for the knockout yet\./)).toBeVisible();
  const step2 = region(page, "Needs a decision");
  await expect(step2.getByRole("link")).toHaveCount(1);
  await expect(step2.getByRole("link")).toContainText("Pool A · Tie to decide");
  await step2.getByRole("link").click();

  // Exceptions opens Pool A's tie order; the director orders A2, A1, A3.
  await expect(page.getByRole("heading", { level: 1, name: "Exceptions" })).toBeVisible();
  const tie = page.locator("#tie-order-1").filter({ visible: true });
  await expect(tie).toHaveAttribute("open", "");
  await tie.getByLabel("Position 1", { exact: true }).selectOption(team("A2"));
  await tie.getByLabel("Position 2", { exact: true }).selectOption(team("A1"));
  await review(tie, "Dummy coin toss for Pool A", "Preview tie order", "Confirm tie order");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  // Nothing left to decide: Standings offers Confirm knockout.
  await page.getByRole("link", { name: "Standings", exact: true }).filter({ visible: true }).first().click();
  await expect(page.locator('[data-stage="confirm_knockout"]').filter({ visible: true })).toContainText("Pool play is done.");
  await expect(page.getByRole("link", { name: "Confirm knockout" }).filter({ visible: true })).toBeVisible();
  await expect(region(page, "Needs a decision")).toHaveCount(0);
  expect((await model(email, id)).qualification_issue).toBeNull();
});

test("T1 fit: Needs a decision, the Exceptions gate and form, Setup and Draw rows, step 1 in pool play and step 2", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(600_000);
  const { email, id, team, fixture } = await event(page, `T1 fit ${Date.now()}`, ["A1>A2", "A2>A3", "A3>A1", "B1>B2", "B1>B3"]);
  const base = `/admin/tournaments/${id}`;
  const problems: string[] = [];
  problems.push(...await checkMatrix(page, "t1", "standings-decisions", `${base}/standings`, async (locale) => {
    const list = region(page, locale === "fil" ? "Kailangan ng desisyon" : "Needs a decision");
    await expect(list.getByRole("link")).toHaveCount(3);
  }));
  problems.push(...await checkMatrix(page, "t1", "exceptions-gate", `${base}/standings/exceptions`, async () => {
    await expect(page.locator('[data-knockout-rules="pending"]').filter({ visible: true })).toBeVisible();
  }));
  problems.push(...await checkMatrix(page, "t1", "setup-knockout-row", `${base}/setup`, async () => {
    await expect(page.locator('[data-knockout-rules="pending"]').filter({ visible: true })).toBeVisible();
  }));
  problems.push(...await checkMatrix(page, "t1", "draw-knockout-row", `${base}/draw`, async () => {
    await expect(page.locator('[data-knockout-rules="pending"]').filter({ visible: true })).toBeVisible();
  }));

  // The rules confirmed (as Setup would), Pool B still open: step 1 says what's possible now; the form opens.
  const payload = q(JSON.stringify({ rules: PRESET, reason: "Dummy layout verification" }));
  const preview = await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},'rules',${payload}::jsonb)`);
  await localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},gen_random_uuid(),'rules',${payload}::jsonb,true)`);
  problems.push(...await checkMatrix(page, "t1", "knockout-rules-pool-play", `${base}/standings/knockout?step=1&from=setup`, async (locale) => {
    await expect(page.getByRole("link", { name: locale === "fil" ? "Bumalik sa Setup" : "Back to Setup", exact: true })).toBeVisible();
  }));
  problems.push(...await checkMatrix(page, "t1", "exceptions-outcome", `${base}/standings/exceptions`, async (locale) => {
    const fil = locale === "fil";
    const form = region(page, fil ? "Magtala ng outcome" : "Record an outcome");
    // Team, outcome type, affected match (by position: the labels change with the language).
    await form.locator("select").nth(0).selectOption(team("B3"));
    await form.locator("select").nth(1).selectOption("forfeit");
    await expect(form.locator("select").nth(2)).toHaveValue((await fixture("B2", "B3")).id);
  }));

  // Pool B done; Pool A's tie is what step 2 names.
  await play(email, id, await fixture("B2", "B3"), team("B2"));
  problems.push(...await checkMatrix(page, "t1", "knockout-step2-decisions", `${base}/standings/knockout?step=2`, async (locale) => {
    const list = region(page, locale === "fil" ? "Kailangan ng desisyon" : "Needs a decision");
    await expect(list.getByRole("link")).toHaveCount(1);
  }));
  expect(problems).toEqual([]);
});
