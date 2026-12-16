import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

/*
 * T7 Batch C (D46): Arrivals (step 10: search, filter, Undo), Courts (step 9:
 * Choose another match, reasons by team name, Cancel call), the scorer
 * screen in landscape (step 11) and the "+ New" sheet on the list.
 */

const PHONE = { width: 390, height: 844 };
const desk = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
async function op(email: string, id: string, kind: string, args: unknown) {
  const state = await desk(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Desk" }).filter({ visible: true }).getByRole("link", { name, exact: true });
const court = (page: Page, n: number) => page.getByRole("region", { name: `Court ${n}`, exact: true }).filter({ visible: true });
const arrived = async (email: string, id: string) => (await desk(email, id)).teams.filter((t) => t.arrived).map((t) => t.name).sort();

async function drawnEvent(page: Page) {
  const email = uniqueEmail("t7c-admin");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('T7 dummy courts'))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"North","players":["Ana"]},{"name":"South","players":["Ben"]},{"name":"East","players":["Carlo"]},{"name":"West","players":["Dina"]}]'))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  await op(email, id, "settings", { courts: 2, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true });
  return { email, id };
}

test("Arrivals search, check-in groups and Undo; Courts says why by name, chooses another match and cancels a call", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  const { email, id } = await drawnEvent(page);
  await page.goto(`/admin/tournaments/${id}/desk/arrivals`);
  await expect(page.getByRole("heading", { level: 1, name: "Arrivals" })).toBeVisible();
  const list = page.locator("main").filter({ visible: true });

  // Search matches player names too; groups show who is here and who is still expected.
  await page.getByLabel("Search team or player").fill("carlo");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByLabel("Search team or player").press("Enter");
  await expect(list.getByRole("listitem", { name: "East" })).toBeFocused();
  await page.getByLabel("Search team or player").fill("");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(list.locator("[data-attendance=absent]")).toHaveCount(4);

  // Mark North here, then Undo it from the toast (D18: Undo for 30 seconds).
  await page.getByRole("button", { name: "All here: North" }).click();
  await expect(page.getByText("Attendance saved for North")).toBeVisible();
  await expect(page.getByText("1/4 teams complete · 1/4 players")).toBeVisible();
  expect(await arrived(email, id)).toEqual(["North"]);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.getByText("0/4 teams complete · 0/4 players")).toBeVisible();
  await expect(page.getByRole("button", { name: "All here: North" })).toBeEnabled();
  await expect.poll(() => arrived(email, id)).toEqual([]);
  await expect(list.locator("[data-attendance=complete]")).toHaveCount(0);
  await expect(list.locator("[data-attendance=absent]")).toHaveCount(4);

  // Only North and South are here: Court 1 suggests their match; Court 2 says who it waits for.
  await page.getByRole("button", { name: "All here: North" }).click();
  await expect.poll(() => arrived(email, id)).toEqual(["North"]);
  await page.getByRole("button", { name: "All here: South" }).click();
  await expect.poll(() => arrived(email, id)).toEqual(["North", "South"]);
  await tab(page, "Courts").click();
  await expect(court(page, 1)).toContainText("Coming up");
  await expect(court(page, 1).getByText("North", { exact: true })).toBeVisible();
  await expect(court(page, 1).getByText("South", { exact: true })).toBeVisible();
  await expect(court(page, 2)).toHaveAttribute("data-state", "free");
  await expect(court(page, 2)).toContainText(/Waiting for (East|West)( and (East|West))? to arrive/);
  await expect(page.getByRole("region", { name: "Waiting to play" }).filter({ visible: true })).toContainText(/to arrive/);

  // Court 1 keeps Call and offers the picker in ⋯. Court 2 offers the picker directly.
  await expect(court(page, 1).getByRole("button", { name: "Call to Court 1" })).toBeVisible();
  await court(page, 1).getByRole("button", { name: "More for Court 1" }).click();
  await page.getByRole("dialog", { name: "Court 1" }).getByRole("button", { name: "Choose another match" }).click();
  await expect(page.getByRole("dialog", { name: "Court 1" })).toContainText("Choose who plays next");
  await page.keyboard.press("Escape");
  await expect(court(page, 1).getByRole("button", { name: "More for Court 1" })).toBeFocused();

  await court(page, 2).getByRole("button", { name: "Choose match" }).click();
  const sheet = page.getByRole("dialog", { name: "Court 2" });
  await expect(sheet.locator('li[data-callable="true"]')).toHaveCount(1);
  await expect(sheet.locator('li[data-callable="false"]').first()).toContainText(/to arrive/);
  await sheet.getByRole("button", { name: "Call to Court 2" }).click();
  await expect(court(page, 2)).toHaveAttribute("data-state", "called");
  await expect(court(page, 2)).toContainText("Called just now");
  // The same teams can't be suggested on Court 1 now: it says where they are, by name.
  await expect(court(page, 1)).toContainText(/(North|South)( and (North|South))? (is|are) on Court 2|to arrive/);

  // ⋯ › Cancel call frees the court again.
  await court(page, 2).getByRole("button", { name: "More for Court 2" }).click();
  await page.getByRole("dialog", { name: "Court 2" }).getByRole("button", { name: "Cancel call" }).click();
  await expect(court(page, 2)).toHaveAttribute("data-state", "free");
  expect((await desk(email, id)).fixtures.filter((f) => f.status === "called")).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
});

test("scorer screen in landscape: the two big buttons sit side by side and nothing scrolls sideways", async ({ page }) => {
  test.setTimeout(60_000);
  const { email, id } = await drawnEvent(page);
  for (const team of (await desk(email, id)).teams) await op(email, id, "arrival", { team: team.id, arrived: true });
  const m = (await desk(email, id)).fixtures[0];
  await op(email, id, "call", { match: m.id, court: 1 });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(`/tournaments/${id}?court=1`);
  await expect(page.getByRole("heading", { level: 1, name: "Court 1" })).toBeVisible();
  // A platform admin scoring here goes back to the desk's Courts.
  await expect(page.locator("[data-top-bar]").filter({ visible: true }).getByRole("link", { name: "Courts" })).toHaveAttribute("href", `/admin/tournaments/${id}/desk`);
  await page.getByRole("button", { name: "Start match", exact: true }).click();
  const a = page.getByRole("button", { name: `Add a point for ${m.name_a}, now 0`, exact: true });
  const b = page.getByRole("button", { name: `Add a point for ${m.name_b}, now 0`, exact: true });
  await expect(a).toBeVisible();
  const [boxA, boxB] = [(await a.boundingBox())!, (await b.boundingBox())!];
  expect(Math.abs(boxA.y - boxB.y)).toBeLessThan(2);
  expect(boxB.x).toBeGreaterThan(boxA.x + boxA.width - 1);
  expect(Math.min(boxA.height, boxB.height)).toBeGreaterThanOrEqual(120);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(844);
  await page.screenshot({ path: "test-results/t7-scorer-landscape.png" });
  await a.click();
  await expect(page.getByRole("button", { name: `Add a point for ${m.name_a}, now 1`, exact: true })).toBeVisible();
});

test('"+ New" on the tournaments list opens a short sheet; its error appears by the field after Create', async ({ page }) => {
  await page.setViewportSize(PHONE);
  const email = uniqueEmail("t7c-new");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  await expect(page.getByRole("heading", { level: 1, name: "Tournaments" })).toBeVisible();
  await expect(page.getByLabel("Tournament name")).toHaveCount(0);
  await page.getByRole("button", { name: "New tournament", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New tournament draft" });
  await expect(sheet.getByText("Enter a name of 1–120 characters.")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Create draft" }).click();
  await expect(sheet.getByText("Enter a name of 1–120 characters.")).toBeVisible();
  await expect(sheet.getByLabel("Tournament name")).toBeFocused();
  await sheet.getByLabel("Tournament name").fill("T7 dummy new cup");
  await sheet.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "T7 dummy new cup" })).toBeVisible();
  await expect(page.getByText("Add at least 4 teams to draw pools.")).toBeVisible();
});
