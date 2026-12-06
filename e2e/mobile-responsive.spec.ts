import { expect, test, type Page } from "@playwright/test";
import { addWalkIn, openShowQr, SESSION_URL, startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";

// Phase R: phones from 320 px, portrait and landscape, English and Taglish.
// Key screens: no sideways scroll, the last item scrolls above the tab bar,
// a sheet's last button can be reached. (Full audit: scripts/ui-audit/mobile-audit.spec.ts.)

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 430, height: 932 },
  { width: 844, height: 390 },
] as const;

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Scrolled to the bottom, the last thing in <main> ends above the tab bar (and its raised +). */
const lastItemGap = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const bar = [...document.querySelectorAll("nav")].find((n) => getComputedStyle(n).position === "fixed" && n.getBoundingClientRect().height > 0);
    let limit = window.innerHeight;
    if (bar) for (const el of [bar, ...bar.querySelectorAll("a, button")]) limit = Math.min(limit, el.getBoundingClientRect().top);
    let bottom = 0;
    for (const el of document.querySelectorAll("main *")) {
      const r = el.getBoundingClientRect();
      if (r.height === 0 || getComputedStyle(el).visibility === "hidden" || el.closest("details:not([open])")) continue;
      const leaf = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== "") || el.matches("button, a, input");
      if (leaf) bottom = Math.max(bottom, r.bottom);
    }
    window.scrollTo(0, 0);
    return limit - bottom;
  });

async function setLang(page: Page, lang: "en" | "fil") {
  await page.context().addCookies([{ name: "opq-lang", value: lang, domain: "localhost", path: "/" }]);
}

async function expectLayout(page: Page, where: string, opts: { tabBar?: boolean } = {}) {
  expect(await sideways(page), `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  if (opts.tabBar) expect(await lastItemGap(page), `${where}: last item under the tab bar`).toBeGreaterThanOrEqual(0);
}

test("phones 320–844 px, English and Taglish: no sideways scroll, last items above the tab bar, sheets' last buttons reachable", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signInWithNewClub(page, "phase-r", "Samahan ng mga Manlalaro ng Pickleball sa Pasig");
  // A draft on Home, then a live session with players waiting (Call next on Courts).
  await page.getByRole("link", { name: "New session" }).click();
  await page.getByLabel("Session name").fill("Sabado Smash Draft Session");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("region", { name: "Upcoming" }).getByRole("link", { name: /^Sabado Smash Draft Session/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Repeat:/ })).toHaveCount(0);
  await startSession(page, "Biyernes ng Gabi Open Play sa Covered Court", { courts: 2, callMode: "Wait for me" });
  const courtsUrl = page.url();
  for (const name of ["Maria Fernanda Dela Cruz-Santiago", "Juan Miguel Ramos-Villanueva III", "Ben", "Cy"]) await addWalkIn(page, name);
  await openShowQr(page);
  const joinPath = new URL((await page.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;
  await page.goto(courtsUrl);
  await expect(page).toHaveURL(SESSION_URL);

  const player = await (await browser.newContext()).newPage();
  await player.goto(joinPath);
  await player.getByLabel("Name", { exact: true }).fill("Francisco Emmanuel Delos Reyes");
  await player.getByRole("button", { name: "Join queue" }).click();
  await expect(player.getByTestId("position")).toBeVisible();

  for (const lang of ["en", "fil"] as const) {
    await setLang(page, lang);
    await setLang(player, lang);
    for (const viewport of VIEWPORTS) {
      const at = `${viewport.width}x${viewport.height} ${lang}`;
      await page.setViewportSize(viewport);
      await player.setViewportSize(viewport);

      for (const [name, path] of [
        ["Home", "/"],
        ["Courts", courtsUrl],
        ["Queue", `${courtsUrl}/queue`],
        ["Payments", `${courtsUrl}/payments`],
      ] as const) {
        await page.goto(path);
        await expect(page.locator("h1").filter({ visible: true })).toBeVisible();
        if (name === "Courts") await expect(page.locator("[data-tab-center] button").filter({ visible: true })).toBeEnabled();
        await expectLayout(page, `${name} ${at}`, { tabBar: true });
        // After-screenshots of the worst findings (docs/qa/2026-11-mobile-responsive.md): Taglish at 320 px.
        if (lang === "fil" && viewport.width === 320 && (name === "Home" || name === "Courts")) {
          await page.screenshot({ path: `test-results/qa-img/r-after-${name.toLowerCase()}-320x568-tl.png` });
        }
      }

      // Sheets (language-neutral selectors): open, the last button can be reached, Escape.
      await page.goto(courtsUrl);
      for (const [name, button] of [
        ["Add players sheet", page.locator("[data-tab-center] button").filter({ visible: true })],
        ["More sheet", page.locator("nav.fixed button", { hasText: /^(More|Iba pa)$/ }).filter({ visible: true })],
      ] as const) {
        await expect(button).toBeEnabled();
        await button.click();
        const sheet = page.locator("dialog[open]");
        await expect(sheet).toBeVisible();
        const last = sheet.locator("button").last();
        await last.scrollIntoViewIfNeeded();
        await expect(last, `${name} ${at}: last button`).toBeInViewport();
        if (lang === "fil" && viewport.width === 320 && name === "Add players sheet") {
          await page.screenshot({ path: "test-results/qa-img/r-after-add-players-sheet-320x568-tl.png" });
        }
        expect(await sideways(page), `${name} ${at}: sideways scroll`).toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
      }

      await player.goto(joinPath);
      await expect(player.locator("h1").filter({ visible: true })).toBeVisible();
      await expectLayout(player, `Check-in ${at}`);
      await player.goto(`${joinPath}/me`);
      await expect(player.getByTestId("position")).toBeVisible();
      await expectLayout(player, `My place ${at}`);
    }
  }
  await player.context().close();
});
