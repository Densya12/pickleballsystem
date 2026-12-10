import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { addWalkIn, openShowQr, startSession } from "./support/live";
import { checkMatrix, overflowIssues, setDevice, settled } from "./support/layout";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

/*
 * v22-1 Foundations (D48, PROPOSAL §2.4): the new type scale (body 17, titles 34), capsule
 * buttons that may wrap, 52 px rows. Every main open-play and tournament screen is checked at
 * 360, 390 and 430 px, in English and Taglish, light and dark, at 100 % and 200 % text: nothing
 * scrolls sideways, every control is on screen, and no text is cut (except an ellipsis or a
 * line clamp on purpose). Screenshots: test-results/v22/v22-1/<screen>-<width>-<lang>-<theme>[-200].png.
 *
 * Long dummy names on purpose: Taglish labels and long names are what overflows first.
 */

const BATCH = process.env.V22_SCREENSHOT_BATCH ?? "v22-1";

async function matrix(page: Page, screens: [string, string][]) {
  const problems: string[] = [];
  for (const [screen, url] of screens) problems.push(...(await checkMatrix(page, BATCH, screen, url)));
  expect(problems, "every screen fits at every size, language, theme and text size").toEqual([]);
}

test.describe.configure({ timeout: 15 * 60_000 });

test("signed out: sign-in and the design system page", { tag: "@fit" }, async ({ page }) => {
  await matrix(page, [
    ["login", "/login"],
    ["design-system", "/design-system"],
  ]);
  // The design system shows the v22 roles: body 17, page title 34, footnote 13.
  await page.setViewportSize({ width: 390, height: 844 });
  await setDevice(page, "en", "light");
  await page.goto("/design-system");
  await settled(page);
  const px = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontSize);
  expect(await px("h1")).toBe("34px");
  expect(await px("main .text-body")).toBe("17px");
  expect(await px("main .text-footnote")).toBe("13px");
  expect(await page.locator("body").evaluate((el) => getComputedStyle(el).fontSize)).toBe("17px");
  // The wordmark keeps Space Grotesk; everything else is the system stack.
  expect(await page.locator("[data-wordmark]").first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Space Grotesk/i);
  expect(await page.locator("h1").evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^-apple-system/);
  // Capsules: the main button and a compact one; a long label wraps inside its grid cell instead of being cut.
  const main = page.locator("footer").getByRole("button", { name: "Main button" });
  expect(await main.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(100);
  const wrapping = page.getByTestId("wrapping-buttons").getByRole("button");
  for (const button of await wrapping.all()) expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // Rows are at least 52 px; the switch is 51×31; status has a word next to its dot.
  const rows = page.getByTestId("icon-list").getByRole("link");
  for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(52);
  const sw = (await page.getByRole("switch", { name: "Pay before queueing" }).boundingBox())!;
  expect([Math.round(sw.width), Math.round(sw.height)]).toEqual([51, 31]);
  await expect(page.getByTestId("status-dots")).toContainText("Ready");
  await expect(page.getByTestId("status-dots")).toContainText("Called");

  // Control: the checker does see a cut label, a control off screen and a page wider than the phone.
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.innerHTML = '<p style="width:80px;overflow:hidden;white-space:nowrap">A label far too long for its box</p><button style="margin-left:420px;white-space:nowrap">Off screen</button>';
    document.querySelector("main")!.append(box);
  });
  const issues = await overflowIssues(page);
  expect(issues.some((i) => i.startsWith("text cut by"))).toBe(true);
  expect(issues.some((i) => i.startsWith("control outside the screen"))).toBe(true);
  expect(issues.some((i) => i.startsWith("the page scrolls sideways"))).toBe(true);
});

test("open play, organizer: Home, Members, Settings, New session", { tag: "@fit" }, async ({ page }) => {
  await signInWithNewClub(page, "v22-club", "Barangay San Isidro Pickleball Club");
  await matrix(page, [
    ["home", "/"],
    ["members", "/members"],
    ["settings", "/settings"],
    ["new-session", "/sessions/new"],
  ]);
});

test("open play, live session: Courts, Queue, Payments", { tag: "@fit" }, async ({ page }) => {
  await signInWithNewClub(page, "v22-live", "Barangay San Isidro Pickleball Club");
  await startSession(page, "Biyernes Night Open Play sa Covered Court", { courts: 2 });
  for (const name of ["Maria Concepcion Dela Cruz", "Juan Miguel Santos Reyes", "Ana", "Ben", "Carlo Mendoza"]) await addWalkIn(page, name);
  const session = new URL(page.url()).pathname.replace(/\/queue$/, "");
  await matrix(page, [
    ["session-courts", session],
    ["session-queue", `${session}/queue`],
    ["session-payments", `${session}/payments`],
  ]);
});

async function playerPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

test("open play, player: check-in and My place", { tag: "@fit" }, async ({ page, browser }) => {
  await signInWithNewClub(page, "v22-player", "Barangay San Isidro Pickleball Club");
  await startSession(page, "Biyernes Night Open Play sa Covered Court", { courts: 1 });
  for (const name of ["Walk One", "Walk Two"]) await addWalkIn(page, name);
  await openShowQr(page);
  const path = new URL((await page.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;
  const player = await playerPhone(browser);
  await player.goto(path);
  await player.getByLabel("Name", { exact: true }).fill("Maria Concepcion");
  await player.getByRole("button", { name: "Join queue" }).click();
  await expect(player).toHaveURL(new RegExp(`${path}/me$`));
  await matrix(player, [["player-me", `${path}/me`]]);
  await player.context().close();
});

const desk = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
async function op(email: string, id: string, kind: string, args: unknown) {
  const state = await desk(email, id);
  return localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
}

test("tournaments: list, event, Courts, Arrivals, Standings, Setup, board settings", { tag: "@fit" }, async ({ page }) => {
  const email = uniqueEmail("v22-admin");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Kapatid Cup 2026 Intermediate Doubles Open','2026-12-12',2))`);
  const teams = ["Pitpitan Smashers ng Bulacan", "Malolos Dinkers", "Kapatid Paddle Club Team Uno", "Team Bayanihan"].map((name, i) => ({ name, players: [`Player ${i}A Dela Cruz`, `Player ${i}B Santos`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  await op(email, id, "settings", { courts: 2, rest: 0, points: 11, margin: 2, needed: 1, format: "rally", confirmed: true });
  // Three teams here, one not yet; a match of two that are here is called to Court 1.
  const state = await desk(email, id);
  const here = state.teams.slice(0, 3).map((t) => t.id);
  for (const team of here) await op(email, id, "arrival", { team, arrived: true });
  const match = state.fixtures.find((f) => here.includes(f.team_a) && here.includes(f.team_b))!;
  await op(email, id, "call", { match: match.id, court: 1 });
  const base = `/admin/tournaments/${id}`;
  await matrix(page, [
    ["tournaments", "/admin/tournaments"],
    ["event", base],
    ["desk-courts", `${base}/desk`],
    ["desk-arrivals", `${base}/desk/arrivals`],
    ["standings", `${base}/standings`],
    ["setup", `${base}/setup`],
    ["board", `${base}/board`],
  ]);
});
