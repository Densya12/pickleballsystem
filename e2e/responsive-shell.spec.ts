import { expect, test, type Page } from "@playwright/test";
import { addWalkIn, openShowQr, SESSION_URL, startSession } from "./support/live";
import { expectHomeClub, signInNewOrganizer, signInWithNewClub, uniqueEmail } from "./support/organizer";

// W1 / D39: the responsive shell. Phones (< 640 px) as before; tablets a wider
// column with the same bottom tab bar; desktop (>= 1024 px) a left sidebar.
// Screenshots (light and dark, 390x844, 768x1024, 1440x900) go to test-results/qa-img/d38-*.png.

const VIEWPORTS = {
  phone360: { width: 360, height: 640 },
  phone390: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  laptop: { width: 1280, height: 800 },
  desktop: { width: 1440, height: 900 },
} as const;
type ViewportName = keyof typeof VIEWPORTS;
const isDesktop = (name: ViewportName) => VIEWPORTS[name].width >= 1024;

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((value) => {
    window.localStorage.setItem("pilaball-theme", value);
    window.dispatchEvent(new Event("pilaball:theme-change"));
  }, theme);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const sidebar = (page: Page) => page.locator("[data-desktop-sidebar]");

/** A club with a live session (₱150, two walk-ins, a player on their phone). Returns the session URL and the player's My place path. */
async function seed(page: Page, prefix: string) {
  await page.setViewportSize(VIEWPORTS.phone390);
  await signInWithNewClub(page, prefix, "Shell Club");
  await startSession(page, "Shell Night", { courts: 2 });
  const sessionUrl = page.url();
  await openShowQr(page);
  const joinPath = new URL((await page.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;
  await page.goto(sessionUrl);
  for (const name of ["Ana", "Ben"]) await addWalkIn(page, name);
  await page.goto(sessionUrl);
  return { sessionUrl, joinPath };
}

test("no horizontal scroll at 360–1440 px; the tab bar on phones and tablets, the sidebar on desktop; player pages stay a centered column", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const { sessionUrl, joinPath } = await seed(page, "d38-widths");
  const player = await (await browser.newContext({ viewport: VIEWPORTS.phone390 })).newPage();
  await player.goto(joinPath);
  await player.getByLabel("Name", { exact: true }).fill("Pia");
  await player.getByRole("button", { name: "Join queue" }).click();
  await expect(player.getByTestId("position")).toBeVisible();
  const myPlace = new URL(player.url()).pathname;

  const pages = [
    ["Home", "/", null],
    ["Members", "/members", null],
    ["Settings", "/settings", null],
    ["Courts", sessionUrl, "Session"],
    ["Queue", `${sessionUrl}/queue`, "Session"],
    ["Payments", `${sessionUrl}/payments`, "Session"],
    ["Games", `${sessionUrl}/games`, null],
  ] as const;

  for (const name of Object.keys(VIEWPORTS) as ViewportName[]) {
    await page.setViewportSize(VIEWPORTS[name]);
    for (const [label, path, bar] of pages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await horizontalOverflow(page), `${label} at ${name}: horizontal scroll`).toBeLessThanOrEqual(0);
      if (isDesktop(name)) {
        await expect(sidebar(page).filter({ visible: true }), `${label} at ${name}: one visible sidebar`).toHaveCount(1);
        if (bar) await expect(page.locator("nav.fixed").filter({ visible: true })).toHaveCount(0);
      } else {
        if (!bar) await expect(page.locator("nav.fixed").filter({ visible: true })).toHaveCount(0);
        // Cache Components may retain hidden copies of the sidebar during navigation.
        // Assert that none of them is visible on a phone/tablet.
        await expect(sidebar(page).filter({ visible: true }), `${label} at ${name}: no sidebar`).toHaveCount(0);
        if (bar) await expect(page.getByRole("navigation", { name: bar }), `${label} at ${name}: tab bar`).toBeVisible();
      }
    }

    // The player's My place: no horizontal scroll, a centered column of at most 480 px (430 on phones).
    await player.setViewportSize(VIEWPORTS[name]);
    await player.goto(myPlace);
    await expect(player.getByTestId("position")).toBeVisible();
    expect(await horizontalOverflow(player), `My place at ${name}: horizontal scroll`).toBeLessThanOrEqual(0);
    const main = (await player.locator("main").boundingBox())!;
    expect(main.width, `My place at ${name}: column width`).toBeLessThanOrEqual(name.startsWith("phone") ? 430 : 480);
    expect(Math.abs(main.x - (VIEWPORTS[name].width - main.width) / 2), `My place at ${name}: centered`).toBeLessThanOrEqual(1);
    await expect(sidebar(player)).toHaveCount(0);
  }
  await player.context().close();
});

test("desktop sidebar: club items, the live session block, + Add players and N, Session settings; dialogs close with Escape and return focus", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { sessionUrl } = await seed(page, "d38-sidebar");
  await page.setViewportSize(VIEWPORTS.desktop);

  // Home: Home is the active club item; no session block.
  await page.goto("/");
  await expectHomeClub(page, "Shell Club");
  const side = sidebar(page);
  // Once loaded, one sidebar (its loading state is gone).
  await expect(side).toHaveCount(1);
  await expect(side).toBeVisible();
  await expect(side.locator("[data-sidebar-club]")).toHaveText("Shell Club");
  const club = side.getByRole("navigation", { name: "Main menu" });
  await expect(club.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(side.locator("[data-sidebar-session]")).toHaveCount(0);
  await expect(side.locator("[data-sidebar-user]")).toContainText("Owner");
  await club.getByRole("link", { name: "Members" }).click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(club.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
  await expect(club.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");

  // A live session: LIVE, its name, + Add players, Courts (current), Queue · 2, Payments with its badge, Games, Session settings.
  await page.goto(sessionUrl);
  const block = side.getByRole("navigation", { name: "Session" });
  await expect(block).toHaveAttribute("data-sidebar-session", "live");
  await expect(block).toContainText("LIVE");
  await expect(block).toContainText("Shell Night");
  await expect(block.getByRole("link", { name: "Courts" })).toHaveAttribute("aria-current", "page");
  await expect(block.getByRole("link", { name: "Queue · 2" })).toBeVisible();
  await expect(block.getByRole("link", { name: "Payments, 2 to act on" })).toBeVisible();
  await expect(block.getByRole("link", { name: "Games & standings" })).toBeVisible();

  // + Add players: a centered dialog with the N tip; Escape closes it and focus returns.
  const add = block.getByRole("button", { name: "Add players" });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add players" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("add-shortcut")).toHaveText("Shortcut: press N to open Add players.");
  const box = (await dialog.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThanOrEqual(2);
  expect(box.width).toBeLessThanOrEqual(560);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await expect(add).toHaveAttribute("aria-expanded", "false");

  // N opens it too (not while typing in a field).
  // Focus is on the + Add players button (not a field): N works.
  await page.keyboard.press("n");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: /^Walk-in/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add walk-in" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).click();
  await page.keyboard.type("Nina");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Nina");
  await expect(dialog).toBeHidden();

  // Session settings from a page without the More contents goes to Courts and opens them.
  await block.getByRole("link", { name: "Session settings" }).click();
  await expect(page).toHaveURL(SESSION_URL);
  const more = page.getByRole("dialog", { name: "More" });
  await expect(more).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeHidden();
  // On Courts it opens in place, and Escape returns focus to it.
  const settings = block.getByRole("button", { name: "Session settings" });
  await settings.click();
  await expect(more).toBeVisible();
  await expect(more.getByRole("button", { name: "End session" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeHidden();
  await expect(settings).toBeFocused();

  // Queue from the sidebar; the bottom tab bar is hidden on desktop.
  await block.getByRole("link", { name: "Queue · 2" }).click();
  await expect(page).toHaveURL(/\/queue$/);
  await expect(block.getByRole("link", { name: "Queue · 2" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("nav.fixed").filter({ visible: true })).toHaveCount(0);
});

test("tablet: the + sheet floats 8 px above the bottom, at most 560 px wide and centered", async ({ page }) => {
  test.setTimeout(90_000);
  const { sessionUrl } = await seed(page, "d38-tablet");
  await page.setViewportSize(VIEWPORTS.tablet);
  await page.goto(sessionUrl);
  await page.getByRole("navigation", { name: "Session" }).getByRole("button", { name: "Add players" }).click();
  const dialog = page.getByRole("dialog", { name: "Add players" });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(560);
  expect(Math.abs(box.x + box.width / 2 - 384)).toBeLessThanOrEqual(2);
  expect(Math.round(box.y + box.height)).toBe(1016);
  await expect(dialog.locator("[data-sheet-handle]").getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  await expect(dialog.getByTestId("add-shortcut")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Session" }).getByRole("button", { name: "Add players" })).toBeFocused();
});

test("signed in, no club, desktop: the sidebar shows the account and Sign out, not a loading skeleton", async ({ page }) => {
  test.setTimeout(90_000);
  // A scorer before the draw: signed in, no club, no admin role, no event yet.
  const email = uniqueEmail("d39-noclub");
  await page.setViewportSize(VIEWPORTS.desktop);
  await signInNewOrganizer(page, email);
  await page.goto("/tournaments");
  await expect(page.getByRole("heading", { level: 1, name: "My tournaments" })).toBeVisible();

  const shell = sidebar(page).filter({ visible: true });
  const user = shell.locator("[data-sidebar-user]");
  await expect(user.getByText(email, { exact: true })).toBeVisible();
  await expect(shell.locator(".skeleton")).toHaveCount(0);
  const menu = shell.getByRole("navigation", { name: "Main menu" });
  await expect(menu.getByRole("link", { name: "Tournaments" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link").first()).toHaveAccessibleName("Tournaments");
  await expect(menu.locator(".section-label")).toHaveText("Tournaments");
  await expect(menu.getByRole("link", { name: "Home" })).toHaveCount(0);
  await expect(menu.getByRole("link", { name: "Settings" })).toHaveCount(0);

  await user.getByRole("button", { name: "Sign out" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
});

test("screenshots: Home, Courts and Settings, light and dark, at 390x844, 768x1024 and 1440x900", async ({ page }) => {
  test.setTimeout(150_000);
  const { sessionUrl } = await seed(page, "d38-shots");
  for (const [name, path, ready] of [
    ["home", "/", "Shell Club"],
    ["courts", sessionUrl, "Court 2"],
    ["settings", "/settings", "Appearance"],
  ] as const) {
    for (const size of ["phone390", "tablet", "desktop"] as const) {
      await page.setViewportSize(VIEWPORTS[size]);
      await page.goto(path);
      await expect(page.getByText(ready, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      for (const theme of ["light", "dark"] as const) {
        await setTheme(page, theme);
        await page.screenshot({ path: `test-results/qa-img/d38-${name}-${theme}-${VIEWPORTS[size].width}.png` });
      }
      await setTheme(page, "light");
    }
  }
});
