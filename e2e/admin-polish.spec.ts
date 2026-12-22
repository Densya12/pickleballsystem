import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { expectNoOverflow } from "./support/layout";
import { startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

// Admin polish (design section G, Kenji Dec 21): the collapsible laptop sidebar, the Home
// Tournaments tile and the Tournaments page. UI only: no new data, no change to who may do what.

const LAPTOPS = [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] as const;
const PHONE = { width: 390, height: 844 };
const LIST = "/admin/tournaments";
const roster = JSON.stringify(Array.from({ length: 4 }, (_, i) => ({ name: `Team ${i + 1}`, players: [`Player ${i + 1}`] })));

const sidebar = (page: Page) => page.locator("[data-desktop-sidebar]").filter({ visible: true });
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const width = async (page: Page) => Math.round((await sidebar(page).boundingBox())!.width);

/** A laptop with a mouse and keyboard: no touch, so the pointer is fine. */
async function laptop(browser: Browser) {
  const context = await browser.newContext({ viewport: LAPTOPS[0], isMobile: false, hasTouch: false });
  return context.newPage();
}

/** A drawn event (4 teams, 2 courts, rules confirmed), so the desk, Arrivals and the scorer all open. */
async function drawnEvent(email: string, name: string, date: string | null = "2027-01-24") {
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(name)},${date ? q(date) : "null"},2))`);
  await localAdminRpc(email, `select public.admin_import_tournament_teams(${q(id)},0,${q(roster)}); select 'true'::jsonb`);
  await localAdminRpc(email, `
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s, jsonb_array_elements(s.teams) team));
    select public.admin_tournament_desk(${q(id)},2,'settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":1,"format":"rally","confirmed":true}');
    select 'true'::jsonb`);
  return id;
}

/** An admin with a club and a live open-play session; returns the session URL. */
async function adminWithSession(page: Page, prefix: string) {
  const email = await signInWithNewClub(page, prefix, "Polish Club");
  makePlatformAdmin(email);
  await startSession(page, "Polish Night", { courts: 2 });
  return { email, sessionUrl: page.url() };
}

/** The page's content never sits under the sidebar and nothing scrolls sideways. */
async function expectClear(page: Page, where: string) {
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first(), where).toBeVisible();
  expect(await horizontalOverflow(page), `${where}: horizontal scroll`).toBeLessThanOrEqual(0);
  const side = (await sidebar(page).boundingBox())!;
  const main = (await page.locator("main").filter({ visible: true }).first().boundingBox())!;
  expect(main.x, `${where}: content clear of the sidebar`).toBeGreaterThanOrEqual(side.x + side.width - 1);
  const content = await page.locator("[data-sidebar-content]").evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(Math.round(content), `${where}: content padding follows the sidebar`).toBe(Math.round(side.width));
}

test("section G: the laptop sidebar collapses to a rail, is remembered, and the event pages fit both ways", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await laptop(browser);
  const { email, sessionUrl } = await adminWithSession(page, "g-rail");
  const id = await drawnEvent(email, `Rail dummy ${Date.now()}`);
  const pages = [
    ["Home", "/"],
    ["Tournaments", LIST],
    ["Desk", `${LIST}/${id}/desk`],
    ["Arrivals", `${LIST}/${id}/desk/arrivals`],
    ["Scorer", `/tournaments/${id}`],
    ["Open-play Courts", sessionUrl],
  ] as const;

  for (const viewport of LAPTOPS) {
    const at = `${viewport.width}×${viewport.height}`;
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveAttribute("data-sidebar");
    expect(await width(page)).toBe(256);
    for (const [label, path] of pages) {
      await page.goto(path);
      await expectClear(page, `${label}, expanded, ${at}`);
    }

    // Collapse with the toggle (44 px, named, aria-expanded).
    const toggle = sidebar(page).getByRole("button", { name: "Collapse sidebar" });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const box = (await toggle.boundingBox())!;
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect.poll(() => width(page)).toBe(76);
    await expect(sidebar(page).getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");

    // Reload: still collapsed, already at first paint (the pre-paint script set the attribute).
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
    expect(await width(page)).toBe(76);
    for (const [label, path] of pages) {
      await page.goto(path);
      await expectClear(page, `${label}, collapsed, ${at}`);
    }

    // On the rail: the active item stays marked, names are the full labels, and keyboard focus shows the tooltip.
    await page.goto(`${LIST}/${id}/desk`);
    const event = sidebar(page).getByRole("navigation", { name: "Desk" });
    await expect(event.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
    await page.goto(sessionUrl);
    const session = sidebar(page).getByRole("navigation", { name: "Session" });
    // Every rail control is a 44 px circle in the middle of the 76 px rail.
    for (const control of [
      session.getByRole("button", { name: "Add players" }),
      session.getByRole("link", { name: "Courts" }),
      sidebar(page).getByRole("button", { name: "Expand sidebar" }),
    ]) {
      const round = (await control.boundingBox())!;
      expect(Math.round(round.width)).toBe(44);
      expect(Math.abs(round.x + round.width / 2 - 38), "centred on the rail").toBeLessThanOrEqual(1.5);
    }
    await page.goto("/");
    const menu = sidebar(page).getByRole("navigation", { name: "Main menu" });
    await expect(menu.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await sidebar(page).getByRole("button", { name: "Expand sidebar" }).focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name: "Members" })).toBeFocused();
    const tip = page.locator("[data-sidebar-tip]");
    await expect(tip).toHaveText("Members");
    expect((await tip.boundingBox())!.x).toBeGreaterThanOrEqual(76);
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await menu.getByRole("link", { name: "Tournaments" }).hover();
    await expect(tip).toHaveText("Tournaments · Beta");

    // The shortcut is ignored while typing, then expands.
    await page.goto(LIST);
    await page.getByRole("searchbox", { name: "Search tournaments" }).focus();
    await page.keyboard.press("ControlOrMeta+Backslash");
    expect(await width(page)).toBe(76);
    await page.locator("h1").click();
    await page.keyboard.press("ControlOrMeta+Backslash");
    await expect.poll(() => width(page)).toBe(256);
    await page.reload();
    expect(await width(page)).toBe(256);
  }
  await page.context().close();
});

test("section G: Tournaments on a laptop: title with Beta, + New tournament, no ‹ Home, the menu hint", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await laptop(browser);
  const { email } = await adminWithSession(page, "g-list");
  const name = `Laptop dummy ${Date.now()}`;
  const id = await drawnEvent(email, name);
  await page.goto(LIST);
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText("Tournaments");
  await expect(title).toContainText("Beta");
  // No ‹ Home on a laptop (the sidebar goes back); the bar itself is only there, see-through, for the small title.
  await expect(page.locator("[data-top-bar]").getByRole("link", { name: "Home" })).toBeHidden();
  const create = page.getByRole("button", { name: "New tournament", exact: true });
  // Only the visible label counts (innerText): the phone's short "New" is display:none here.
  await expect.poll(() => create.innerText()).toBe("New tournament");
  await page.getByRole("searchbox", { name: "Search tournaments" }).fill(name);
  const row = page.locator(`[data-tournament-row="${id}"]`);
  await expect(row).toContainText("Starts Jan 24");
  await expect(row.getByRole("link", { name: `Open desk for ${name}` })).toHaveAttribute("href", `${LIST}/${id}/desk`);
  await expect(page.locator("[data-hint=menu]")).toHaveText("Archive or delete from the ••• menu.");
  await expect(page.locator("[data-hint=swipe]")).toBeHidden();
  await page.context().close();
});

test("section G: an organizer who isn't a platform admin sees no Tournaments tile or sidebar item", async ({ browser, page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  await signInWithNewClub(page, "g-organizer", "Plain Club");
  await expect(page.getByRole("link", { name: "Tournaments" })).toHaveCount(0);
  const desk = await laptop(browser);
  await desk.context().addCookies(await page.context().cookies());
  await desk.goto("/");
  await expect(sidebar(desk).getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Members" })).toBeVisible();
  await expect(desk.getByRole("link", { name: "Tournaments" })).toHaveCount(0);
  await expect(sidebar(desk).getByText("Platform admin")).toHaveCount(0);
  await desk.context().close();
});

test("section G: phone (390 px): Home is unchanged but for the tile's chips; Tournaments keeps ‹ Home, the swipe hint and swipe-to-archive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  const { email } = await adminWithSession(page, "g-phone");
  await page.goto("/");
  await expect(page.locator("[data-desktop-sidebar]").filter({ visible: true })).toHaveCount(0);
  const tile = page.getByRole("link", { name: "Tournaments", exact: true });
  await expect(tile).toHaveAttribute("href", LIST);
  await expect(tile.locator("[data-home-tile-tags]")).toHaveText(/Beta\s*Admins only/);
  await expect(tile).toHaveAccessibleDescription(/^Beta Admins only/);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  const name = `Phone dummy ${Date.now()}`;
  const id = await drawnEvent(email, name, null);
  await page.goto(LIST);
  await expect(page.getByRole("link", { name: "Home", exact: true })).toBeVisible();
  // Phones show "+ New"; the name is the full label.
  const create = page.getByRole("button", { name: "New tournament", exact: true });
  await expect.poll(() => create.innerText()).toBe("New");
  await page.getByRole("searchbox", { name: "Search tournaments" }).fill(name);
  const row = page.locator(`[data-tournament-row="${id}"]`);
  await expect(row.locator("[data-date-missing]")).toHaveText("Date not set · Set date");
  await expect(page.locator("[data-hint=swipe]")).toBeVisible();
  await expect(page.locator("[data-hint=menu]")).toBeHidden();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoOverflow(page, "Tournaments at 390 px");

  // Swipe left on the row: the same Archive confirmation as the ••• menu.
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const x = Math.round(box.x + box.width * 0.65);
  const y = Math.round(box.y + 22);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 85, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  await page.getByRole("tabpanel").getByRole("button", { name: "Archive", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Archive tournament", exact: true });
  await confirm.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(row).toHaveCount(0);
  await page.getByRole("tab", { name: /^Archived \d+$/ }).click();
  await expect(page.locator(`[data-tournament-row="${id}"]`)).toBeVisible();
});
