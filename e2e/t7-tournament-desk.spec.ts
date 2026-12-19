import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

/*
 * T7 Batch B (D46): the tournament home and its stage, the desk as four tab
 * routes, Setup's forms (pattern C), scorer emails (PD-9), pool letters
 * (PD-10), Back labels (T7-06) and working jump links (T7-03).
 */

const PHONE = { width: 390, height: 844 };
const NAME = "T7 dummy cup";
const desk = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
async function op(email: string, id: string, kind: string, args: unknown) {
  const state = await desk(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
/** Visible elements only: Next keeps earlier pages in the DOM, hidden (cacheComponents). */
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Desk" }).filter({ visible: true }).getByRole("link", { name, exact: true });
const topBar = (page: Page) => page.locator("[data-top-bar]").filter({ visible: true });
const nextCard = (page: Page) => page.locator("[data-next]").filter({ visible: true });

async function drawnEvent(page: Page, prefix: string) {
  const email = uniqueEmail(prefix);
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(NAME)}))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"North","players":["Ana"]},{"name":"South","players":["Ben"]},{"name":"East","players":["Carlo"]},{"name":"West","players":["Dina"]}]'))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  return { email, id };
}

test("home: the stage and Next card follow the saved data; tabs, Back labels and Setup's forms", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await drawnEvent(page, "t7b-home");
  const home = `/admin/tournaments/${id}`;

  // Drawn, rules not set: Pool play is now, Teams and Draw are done.
  await page.goto(home);
  await expect(topBar(page).getByRole("link", { name: "Tournaments" })).toBeVisible();
  await expect(nextCard(page)).toContainText("Step 3 of 5 · Pool play");
  await expect(tab(page, "Overview")).toHaveAttribute("aria-current", "page");
  await expect(nextCard(page)).toContainText("Set the scoring rules before the first match.");
  await expect(page.getByRole("link", { name: /^Teams 4 teams · Locked/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Public board Not published/ })).toBeVisible();

  // The Next button opens Setup › Scoring rules: a preset, confirmed, Saved ✓ by the button.
  await nextCard(page).getByRole("link", { name: "Set scoring rules" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Scoring rules" })).toBeVisible();
  await expect(topBar(page).getByRole("link", { name: "Setup" })).toBeVisible();
  await page.getByRole("radio", { name: /1 game to 11/ }).check();
  await page.getByLabel("Organizers confirmed these rules").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  let saved = await desk(email, id);
  expect([saved.points, saved.margin, saved.needed, saved.confirmed]).toEqual([11, 2, 1, true]);

  // Rest in minutes (PD-3): a wrong "Other" value is flagged by the field; 20 min is saved as 1200 s.
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Setup" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Rules still to decide" })).toContainText("No automatic penalty is applied.");
  await page.getByRole("link", { name: /^Rest between matches/ }).click();
  await page.getByRole("radio", { name: "Other" }).check();
  await page.getByLabel("Minutes").fill("1.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter whole minutes from 0 to 1440.")).toBeVisible();
  await expect(page.getByLabel("Minutes")).toBeFocused();
  await page.getByLabel("Minutes").fill("20");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Rest time saved." })).toBeVisible();
  expect((await desk(email, id)).rest).toBe(1200);

  // Courts, then scorers by email on their own rows (PD-9, T7-04).
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Rest between matches 20 min/ })).toBeVisible();
  await page.getByRole("link", { name: /^Number of courts (Not set yet|\d)/ }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "More courts" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Court settings saved." })).toBeVisible();
  const scorer = uniqueEmail("t7b-scorer");
  const scorerPage = await page.context().browser()!.newContext().then((c) => c.newPage());
  await signInFrom(scorerPage, "/tournaments", scorer);
  await scorerPage.context().close();
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await page.getByRole("link", { name: /^Scorers 0 of 2 courts/ }).click();
  const court2 = page.getByRole("listitem", { name: "Court 2" });
  await court2.getByRole("button", { name: "Assign" }).click();
  await court2.getByLabel("Scorer’s email").fill("not-an-email");
  await court2.getByRole("button", { name: "Save scorer" }).click();
  await expect(court2.getByText("Enter an email like ana@example.com.")).toBeVisible();
  await court2.getByLabel("Scorer’s email").fill(scorer);
  await court2.getByRole("button", { name: "Save scorer" }).click();
  await expect(court2).toContainText(scorer);
  await expect(page.getByRole("listitem", { name: "Court 1" })).toContainText("No scorer");
  saved = await desk(email, id);
  expect(saved.assignments).toEqual([expect.objectContaining({ court: 2, email: scorer })]);
  await expect(page.locator("main").filter({ visible: true })).not.toContainText(saved.assignments[0].user);

  // Event tabs and the sync chip stay available between Courts and Arrivals.
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await tab(page, "Courts").click();
  await expect(page).toHaveURL(new RegExp(`${home}/desk$`));
  await expect(tab(page, "Overview")).toHaveAttribute("href", home);
  await expect(topBar(page).getByRole("status")).toHaveText("All saved");
  await expect(page.getByText("Pool A · Round 1").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Court 2", exact: true }).filter({ visible: true })).toContainText(`Scorer: ${scorer}`);
  await expect(page.getByRole("region", { name: "Court 1", exact: true }).filter({ visible: true })).toContainText("Scorer: none · Assign");
  await tab(page, "Arrivals").click();
  await expect(page.getByRole("heading", { level: 1, name: "Arrivals" })).toBeVisible();
  await expect(page.getByText("Registration and payment are handled outside the app.", { exact: false })).toBeVisible();
  await expect(page.getByText(/₱300/)).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(topBar(page).getByRole("status")).toHaveText("Offline");
  await page.context().setOffline(false);
  await expect(topBar(page).getByRole("status")).toHaveText("Saved");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);

  // Home reads pool play progress. Teams goes to Setup, Draw and Board go to Overview (v22-9 screen 11: Public board, "‹ Overview").
  for (const team of (await desk(email, id)).teams) await op(email, id, "arrival", { team: team.id, arrived: true });
  await page.goto(home);
  await expect(nextCard(page)).toContainText("Pool play · 0 of 6 done · 0 on court");
  await expect(page.getByText("Everyone is here", { exact: true })).toBeVisible();
  await expect(nextCard(page).getByRole("link", { name: "Go to Courts" })).toHaveAttribute("href", `${home}/desk`);
  for (const [row, title, back, href] of [
    [/^Teams/, "Teams", "Setup", `${home}/setup`],
    [/^Draw/, "Pool draw", NAME, home],
    [/^Public board/, "Public board", "Overview", home],
  ] as const) {
    await page.goto(home);
    await page.getByRole("link", { name: row }).filter({ visible: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(topBar(page).getByRole("link", { name: back })).toHaveAttribute("href", href);
  }
  await page.goto(`${home}/teams`);
  await expect(page.getByRole("region", { name: "Pool A" }).getByRole("listitem")).toHaveCount(4);
});

test("Standings: /advancement?match= opens that match; #bracket lands clear of the top bar; the sidebar shows the event on desktop", async ({ page }) => {
  test.setTimeout(90_000);
  const { email, id } = await drawnEvent(page, "t7b-standings");
  await op(email, id, "settings", { courts: 1, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true });
  for (const team of (await desk(email, id)).teams) await op(email, id, "arrival", { team: team.id, arrived: true });
  const first = (await desk(email, id)).fixtures[0];
  await op(email, id, "call", { match: first.id, court: 1 });

  // An old link to a match (T6 board, bookmarks) opens its Match screen (T7 step 9), with Back to Courts.
  await page.setViewportSize(PHONE);
  await page.goto(`/admin/tournaments/${id}/advancement?match=${first.id}`);
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/matches/${first.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: `${first.name_a} vs ${first.name_b}` })).toBeVisible();
  await expect(topBar(page).getByRole("link", { name: "Courts" })).toHaveAttribute("href", `/admin/tournaments/${id}/desk`);

  // The Match screen is a sub-page (no tab bar); its Back goes to Courts, whose tab bar has Standings.
  await expect(page.getByRole("navigation", { name: "Desk" }).filter({ visible: true })).toHaveCount(0);
  await topBar(page).getByRole("link", { name: "Courts" }).click();
  await tab(page, "Standings").click();
  await expect(page.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();
  await expect(tab(page, "Standings")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("table", { name: "Pool A" }).filter({ visible: true })).toBeVisible();

  // T7-03: a #bracket link lands on its section, clear of the sticky top bar.
  await page.goto(`/admin/tournaments/${id}/standings#bracket`);
  const section = page.getByRole("region", { name: "Bracket", exact: true }).filter({ visible: true });
  await expect(section).toBeInViewport();
  await expect(section).toContainText("The bracket appears once the knockout is confirmed.");
  await expect.poll(async () => (await section.boundingBox())!.y >= (await topBar(page).boundingBox())!.height - 1).toBe(true);

  // Desktop: the sidebar's event block replaces the tab bar.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/tournaments/${id}/desk`);
  const block = page.locator("[data-sidebar-event]");
  await expect(block.getByRole("link", { name: NAME })).toHaveAttribute("href", `/admin/tournaments/${id}`);
  await expect(block).toContainText("Pool play");
  await expect(block.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
  await block.getByRole("link", { name: "Setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Setup" })).toBeVisible();
  await expect(block.getByRole("link", { name: "Setup" })).toHaveAttribute("aria-current", "page");
  // The floating tab bar is hidden: the only Desk navigation on screen is the sidebar's.
  await expect(page.getByRole("navigation", { name: "Desk" }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Desk" }).filter({ visible: true })).toHaveAttribute("data-sidebar-event", "");
});

test("a draft's home asks for teams, then for the draw; the desk tabs don't exist before the draw", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const email = uniqueEmail("t7b-draft");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(NAME)}))`);
  await page.goto(`/admin/tournaments/${id}`);
  await expect(nextCard(page)).toContainText("Add at least 4 teams to draw pools.");
  await expect(page.getByRole("link", { name: /^Event details/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Desk/ })).toHaveCount(0);
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"A","players":["a"]},{"name":"B","players":["b"]},{"name":"C","players":["c"]},{"name":"D","players":["d"]}]'))`);
  await page.reload();
  await expect(nextCard(page)).toContainText("4 teams ready.");
  await expect(nextCard(page)).toContainText("Step 2 of 5 · Draw");
  await nextCard(page).getByRole("link", { name: "Preview the draw" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pool draw" })).toBeVisible();
  // A drawn event's desk tabs don't exist for a draft.
  await page.goto(`/admin/tournaments/${id}/setup`);
  await expect(page.getByRole("heading", { name: "This page can't be found" })).toBeVisible();
});
