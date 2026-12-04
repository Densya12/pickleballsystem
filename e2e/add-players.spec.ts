import { expect, test, type Page } from "@playwright/test";
import { addWalkIn, court, openAddPlayers, openTab, QUEUE_URL, queueRows, SESSION_URL, sessionTabs, startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";

// D36: the center "+" in the session tab bar opens "Add players" (Walk-in,
// Show QR). The header no longer has QR or Walk-in; Courts has "Games &
// standings ›". Screenshots (light and dark, 390x844 and 360x640) go to
// test-results/qa-img/d36-*.png.

const SIZES = [
  ["390", { width: 390, height: 844 }],
  ["360", { width: 360, height: 640 }],
] as const;

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((value) => {
    window.localStorage.setItem("pilaball-theme", value);
    window.dispatchEvent(new Event("pilaball:theme-change"));
  }, theme);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

/** Light and dark at both sizes (viewport shots: the bar is fixed at the bottom). Leaves light, 390x844. */
async function shots(page: Page, name: string) {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const [label, size] of SIZES) {
      await page.setViewportSize(size);
      await page.screenshot({ path: `test-results/qa-img/${name}-${theme}-${label}.png` });
    }
  }
  await setTheme(page, "light");
  await page.setViewportSize(SIZES[0][1]);
}

const plusButton = (page: Page) => sessionTabs(page).getByRole("button", { name: "Add players" });

/** At the bottom of the page, `el` ends above the raised + (and the bar). */
async function expectClearOfBar(page: Page, el: ReturnType<Page["locator"]>) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const [box, plus, bar] = await Promise.all([el.boundingBox(), plusButton(page).boundingBox(), sessionTabs(page).boundingBox()]);
  expect(box!.y + box!.height).toBeLessThanOrEqual(Math.min(plus!.y, bar!.y));
}

test("the + opens Add players: Walk-in adds to the queue, Show QR opens the QR; Escape returns focus to the +", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SIZES[0][1]);
  await signInWithNewClub(page, "d36-add", "Plus Club");
  await startSession(page, "Plus Night", { courts: 3 });

  // Courts · Queue · [+] · Payments · More; no QR or Walk-in in the header.
  const tabs = sessionTabs(page);
  const slots = tabs.locator(":scope > *");
  await expect(slots).toHaveCount(5);
  await expect(slots.nth(2)).toHaveAttribute("data-tab-center", "");
  const plus = plusButton(page);
  // Loaded (the + is disabled while the page streams in, like More).
  await expect(court(page, "Court 3")).toBeVisible();
  await expect(plus).toBeEnabled();
  await expect(plus).toHaveAttribute("aria-expanded", "false");
  const plusBox = await plus.boundingBox();
  expect(plusBox!.width).toBeGreaterThanOrEqual(56);
  expect(plusBox!.width).toBeLessThanOrEqual(58);
  // Raised: its top is above the bar's top.
  expect(plusBox!.y).toBeLessThan((await tabs.boundingBox())!.y);
  await expect(page.getByRole("link", { name: "Show QR" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Walk-in" })).toHaveCount(0);
  await shots(page, "d36-courts");

  // The bar fits a 360 px screen and the last court card stays clear of the +.
  await page.setViewportSize(SIZES[1][1]);
  const bar = (await tabs.boundingBox())!;
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(360);
  await expectClearOfBar(page, court(page, "Court 3"));
  await page.setViewportSize(SIZES[0][1]);

  // The open sheet (opened by a tap), light and dark.
  const sheet = page.getByRole("dialog", { name: "Add players" });
  await plus.click();
  await expect(sheet).toBeVisible();
  await shots(page, "d36-sheet");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(plus).toHaveAttribute("aria-expanded", "false");

  // Keyboard: Enter opens it, focus moves into the sheet, Escape closes and focus returns to the +.
  await plus.focus();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeVisible();
  await expect(plus).toHaveAttribute("aria-expanded", "true");
  expect(await sheet.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  await expect(sheet.getByRole("link", { name: /^Walk-in/ })).toContainText("Add someone by name. They join the end of the line.");
  await expect(sheet.getByRole("link", { name: /^Show QR/ })).toContainText("Players scan it to check in on their own phone.");
  for (const name of [/^Walk-in/, /^Show QR/]) {
    expect((await sheet.getByRole("link", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(72);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(plus).toHaveAttribute("aria-expanded", "false");
  await expect(plus).toBeFocused();

  // Cancel closes it too.
  await openAddPlayers(page);
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  await expect(plus).toBeFocused();

  // + › Walk-in: they join the end of the line.
  await (await openAddPlayers(page)).getByRole("link", { name: /^Walk-in/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add walk-in" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Plus Paolo");
  await page.getByRole("radio", { name: "Not sure", exact: true }).check();
  await page.getByRole("radio", { name: "Pay later", exact: true }).check();
  await page.getByRole("button", { name: "Add to queue" }).click();
  await expect(page).toHaveURL(QUEUE_URL);
  await expect(queueRows(page).filter({ hasText: "Plus Paolo" })).toBeVisible();
  // The Queue header has neither QR nor Walk-in either; the + is there.
  await expect(page.getByRole("link", { name: "Walk-in" })).toHaveCount(0);
  await expect(plusButton(page)).toBeVisible();

  // The last queue row stays clear of the + at 360x640.
  for (const name of ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7"]) await addWalkIn(page, name);
  await page.setViewportSize(SIZES[1][1]);
  await expectClearOfBar(page, queueRows(page).last());
  await page.setViewportSize(SIZES[0][1]);

  // + › Show QR.
  await (await openAddPlayers(page)).getByRole("link", { name: /^Show QR/ }).click();
  await expect(page).toHaveURL(/\/s\/[0-9a-f-]{36}\/qr$/);
  await expect(page.getByRole("heading", { level: 1, name: "Plus Night" })).toBeVisible();
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
});

test("Courts: Games & standings › at the top right (also still in More)", async ({ page }) => {
  await page.setViewportSize(SIZES[0][1]);
  await signInWithNewClub(page, "d36-games", "Games Link Club");
  await startSession(page, "Games Night", { courts: 1 });
  await expect(page).toHaveURL(SESSION_URL);
  const link = page.getByRole("link", { name: "Games & standings" });
  const box = (await link.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  // Top right, where the QR and Walk-in buttons were.
  expect(box.x + box.width).toBeGreaterThan(300);
  expect(box.y).toBeLessThan(80);
  await link.click();
  await expect(page).toHaveURL(/\/s\/[0-9a-f-]{36}\/games$/);
  await expect(page.getByRole("heading", { level: 1, name: "Games & standings" })).toBeVisible();

  // Queue has no header link; Payments keeps Download list.
  await page.goBack();
  await openTab(page, "Queue");
  await expect(page.getByRole("link", { name: "Games & standings" })).toHaveCount(0);
  await openTab(page, "Payments");
  await expect(page.getByRole("link", { name: "Download list" })).toBeVisible();
});

test("a free session: Courts · Queue · [+] · More", async ({ page }) => {
  await signInWithNewClub(page, "d36-free", "Free Plus Club");
  await page.getByRole("link", { name: "New session" }).click();
  await page.getByLabel("Session name").fill("Free Night");
  await page.getByLabel("Fee per player (₱)").fill("0");
  await page.getByRole("radio", { name: /^Call next automatically/ }).check();
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(SESSION_URL);
  const slots = sessionTabs(page).locator(":scope > *");
  await expect(slots).toHaveCount(4);
  await expect(slots.nth(2)).toHaveAttribute("data-tab-center", "");
  await expect(plusButton(page)).toBeEnabled();
});
