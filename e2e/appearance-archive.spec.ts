import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addWalkIn, banner, court, endSession, finishGame, onCourt, openTab, SESSION_URL, startSession, openShowQr } from "./support/live";
import { expectHomeClub, signInWithNewClub } from "./support/organizer";

// Phase 13. D34: dark theme (System / Light / Dark per device, no light flash
// on load, a players' switch). D35: archive ended sessions from Home and the
// summary, Undo, Settings › Archived sessions with Restore.
// Screenshots (light and dark, 390x844 and 360x640) go to test-results/qa-img/d34-*.png
// and test-results/qa-img/d35-*.png.

const SIZES = [
  ["390", { width: 390, height: 844 }],
  ["360", { width: 360, height: 640 }],
] as const;
const THEME_KEY = "pilaball-theme";

type Theme = "light" | "dark";

/** Sets the stored choice the way the app does (ThemeSync listens for this event). */
async function setTheme(page: Page, theme: Theme) {
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
      window.dispatchEvent(new Event("pilaball:theme-change"));
    },
    [THEME_KEY, theme] as const,
  );
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

/** Light and dark, at 390x844 and 360x640. Leaves the page dark and at 390x844. */
async function shots(page: Page, name: string) {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const [label, size] of SIZES) {
      await page.setViewportSize(size);
      await page.screenshot({ path: `test-results/qa-img/${name}-${theme}-${label}.png`, fullPage: true });
    }
  }
  await page.setViewportSize(SIZES[0][1]);
}

/** axe color-contrast (WCAG AA text 4.5:1, large text 3:1) on what the page shows now. */
async function expectGoodContrast(page: Page, label: string) {
  // Skeleton blocks and fades are done once the content is there.
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const problems = results.violations.flatMap((v) =>
    v.nodes.map((n) => `${label}: ${n.target.join(" ")} ${n.any.map((c) => c.message).join("; ")}`),
  );
  expect(problems, `${label}: color contrast`).toEqual([]);
}

/** Records <html data-theme> when <body> starts, before any content or React can paint. */
async function recordThemeAtFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __themeAtBody?: string | null };
    const record = () => {
      if (w.__themeAtBody === undefined && document.body) w.__themeAtBody = document.documentElement.getAttribute("data-theme");
      return w.__themeAtBody !== undefined;
    };
    if (!record()) {
      const observer = new MutationObserver(() => {
        if (record()) observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    }
  });
}

const themeAtBody = (page: Page) => page.evaluate(() => (window as unknown as { __themeAtBody?: string | null }).__themeAtBody);
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeColors = (page: Page) =>
  page.locator('meta[name="theme-color"]').evaluateAll((metas) => metas.map((m) => (m as HTMLMetaElement).content));

test("Settings › Appearance: Dark survives a reload with no light flash; System follows the device", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(SIZES[0][1]);
  await recordThemeAtFirstPaint(page);
  await signInWithNewClub(page, "d34-theme", "Dark Club");

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const appearance = page.getByRole("radiogroup", { name: "Appearance" });
  await expect(appearance).toHaveAttribute("data-hydrated", "true");
  await expect(appearance.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await pageBackground(page)).toBe("rgb(244, 244, 241)");

  await appearance.getByRole("radio", { name: "Dark" }).click();
  await expect(appearance.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate((key) => localStorage.getItem(key), THEME_KEY)).toBe("dark");
  await expect.poll(() => pageBackground(page)).toBe("rgb(15, 17, 16)");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  // An explicit Dark colors the browser bar dark whatever the system says.
  await expect.poll(() => themeColors(page)).toEqual(["#0f1110", "#0f1110"]);

  // Reload: dark before the first paint (set by the inline script, before hydration).
  await page.reload();
  expect(await themeAtBody(page)).toBe("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radiogroup", { name: "Appearance" }).getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  // Home too (a new document, straight to dark).
  await page.goto("/");
  expect(await themeAtBody(page)).toBe("dark");
  await expectHomeClub(page, "Dark Club");
  await expectGoodContrast(page, "Home (dark, empty)");

  // Light: stays light on a dark device.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/settings");
  await expect(appearance.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  await appearance.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  expect(await themeAtBody(page)).toBe("light");
  await expect.poll(() => themeColors(page)).toEqual(["#f4f4f1", "#f4f4f1"]);
  // Hydrated: the switch shows the stored choice (the server can only render System).
  await expect(page.getByRole("radiogroup", { name: "Appearance" }).getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");

  // System: follows the device, also while the page is open.
  await page.getByRole("radiogroup", { name: "Appearance" }).getByRole("radio", { name: "System" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => themeColors(page)).toEqual(["#f4f4f1", "#0f1110"]);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  expect(await themeAtBody(page)).toBe("dark");
  await page.emulateMedia({ colorScheme: null });

  await page.getByRole("heading", { level: 1, name: "Settings" }).scrollIntoViewIfNeeded();
  await shots(page, "d34-settings");
  await expectGoodContrast(page, "Settings (dark)");
});

test("dark theme: players' switch persists; hero surfaces stay dark; contrast on Home, Courts, Queue, My place, Standings", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize(SIZES[0][1]);
  await signInWithNewClub(page, "d34-dark", "Night Club");
  await startSession(page, "Night Open Play", { courts: 1 });

  await openShowQr(page);
  const path = new URL((await page.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;
  // The QR always sits on a white tile.
  const tile = page.getByRole("img", { name: /QR code/ });
  await shots(page, "d34-qr");
  expect(await tile.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
  await page.goBack();
  await expect(page).toHaveURL(SESSION_URL);

  // Pia checks in; her phone starts in light (System on a light device).
  const piaContext = await browser.newContext({ viewport: SIZES[0][1] });
  const pia = await piaContext.newPage();
  await recordThemeAtFirstPaint(pia);
  await pia.goto(path);
  await pia.getByLabel("Name", { exact: true }).fill("Pia");
  await pia.getByRole("button", { name: "Join queue" }).click();
  await expect(pia.getByTestId("position")).toBeVisible();

  // D48: the switch next to EN | TL is a 44px chrome circle.
  const toDark = pia.getByRole("button", { name: "Switch to dark theme" });
  await expect(toDark).toBeVisible();
  const box = await toDark.boundingBox();
  expect(box?.width).toBe(44);
  expect(await toDark.evaluate((el) => getComputedStyle(el, "::after").width)).toBe("44px");
  await toDark.click();
  await expect(pia.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await pia.evaluate((key) => localStorage.getItem(key), THEME_KEY)).toBe("dark");
  await pia.reload();
  expect(await themeAtBody(pia)).toBe("dark");
  await expect(pia.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
  await pia.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(pia.locator("html")).toHaveAttribute("data-theme", "light");
  await pia.reload();
  expect(await themeAtBody(pia)).toBe("light");
  expect(await pia.evaluate((key) => localStorage.getItem(key), THEME_KEY)).toBe("light");

  // Game 1 with Pia, then game 2 starts by itself with the same four: Pia is up again.
  for (const name of ["Ana", "Ben", "Cy"]) await addWalkIn(page, name);
  await openTab(page, "Courts");
  await court(page, "Court 1").getByRole("button", { name: "Call next 4" }).click();
  await expect(onCourt(page, "Court 1")).toHaveText(["Pia", "Ana", "Ben", "Cy"]);
  await finishGame(page, "Court 1", ["Pia", "Ana"]);
  // Wait until the finish has reached the server: adding Dee first makes it stale ("Not sent").
  await expect(banner(page)).toContainText("Nobody else is waiting, so Pia, Ana, Ben, and Cy play again on Court 1.");
  await expect(onCourt(page, "Court 1")).toHaveCount(4);
  await addWalkIn(page, "Dee");

  // You're up: dark on purpose in both themes (hero).
  const playing = pia.locator('[data-state="playing"]');
  await expect(pia.getByRole("alert").filter({ hasText: "You're up" })).toBeVisible({ timeout: 10_000 });
  await shots(pia, "d34-youre-up");
  expect(await playing.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(32, 36, 33)");
  await setTheme(pia, "light");
  expect(await playing.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(17, 20, 18)");
  await expect(pia.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();

  // My place and Standings, in dark.
  await pia.getByRole("button", { name: "On my way" }).click();
  await expect(pia.getByRole("link", { name: "Standings" })).toBeVisible();
  await shots(pia, "d34-my-place");
  await expectGoodContrast(pia, "My place (dark)");
  await pia.getByRole("link", { name: "Standings" }).click();
  await expect(pia.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();
  await expect(pia.getByTestId("standings").locator("tbody tr")).toHaveCount(4);
  await shots(pia, "d34-standings");
  await expectGoodContrast(pia, "Standings (dark)");

  // The organizer: Courts, Queue and Home in dark.
  await openTab(page, "Courts");
  // Wait for the streamed content: the check and the shots must not see the skeleton.
  await expect(onCourt(page, "Court 1")).toHaveCount(4);
  await expect(page.getByText("Up next:").locator("..")).toContainText("Dee");
  await shots(page, "d34-courts");
  await expectGoodContrast(page, "Courts (dark)");
  await openTab(page, "Queue");
  await expect(page.locator("[data-queue-details]").filter({ hasText: /Dee/ })).toBeVisible();
  await shots(page, "d34-queue");
  await expectGoodContrast(page, "Queue (dark)");
  await page.goto("/");
  const liveCard = page.getByRole("link", { name: "Open Night Open Play" });
  await expect(liveCard).toBeVisible();
  await shots(page, "d34-home");
  await expectGoodContrast(page, "Home (dark)");
  // The Live card stays dark (hero), with a hairline edge in dark.
  expect(await liveCard.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).borderTopColor])).toEqual([
    "rgb(32, 36, 33)",
    "rgb(38, 42, 39)",
  ]);

  // D35: an archived session's players' links still work.
  await page.getByRole("link", { name: "Open Night Open Play" }).click();
  await endSession(page);
  await page.getByRole("button", { name: "Archive session" }).click();
  await expect(page.locator('[data-archive-control="archived"]')).toBeVisible();
  await pia.reload();
  await expect(pia.getByRole("heading", { level: 1, name: "Standings" })).toBeVisible();
  await expect(pia.getByTestId("standings").locator("tbody tr")).not.toHaveCount(0);
  await piaContext.close();
});

test("archive from Home with Undo; restore from Settings › Archived sessions; the summary's Archive and Restore", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize(SIZES[0][1]);
  await signInWithNewClub(page, "d35-archive", "Archive Club");
  for (const name of ["Monday Smash", "Tuesday Rally"]) {
    await startSession(page, name, { courts: 1 });
    await endSession(page);
    await page.goto("/");
  }
  const FIND_LATER = "Find it later in Settings › Archived sessions.";
  const past = page.getByRole("region", { name: "Recent sessions" });
  const rows = past.locator("[data-past-row]");
  const settingsRow = page.locator('[data-settings-row="archived"]');
  const archivedRows = page.locator("[data-archived-row]");
  await expect(rows).toHaveCount(2);
  // Home has no Archived section any more.
  await expect(page.getByText(/^Archived \(/)).toHaveCount(0);
  await expect(page.locator("details")).toHaveCount(0);

  // Settings › Archived sessions: the row is there with no number at 0.
  await page.goto("/settings");
  await expect(page.getByRole("region", { name: "Club" }).locator('[data-settings-row="archived"]')).toHaveText("Archived sessions");
  await page.goto("/");

  // Archive Monday from Home: the row collapses and fades in about 200 ms.
  const monday = rows.filter({ hasText: "Monday Smash" });
  expect(await monday.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain("0.2s");
  const more = page.getByRole("button", { name: "Options for Monday Smash" });
  const moreBox = await more.boundingBox();
  expect([moreBox?.width, moreBox?.height]).toEqual([44, 44]);
  await more.click();
  const sheet = page.getByRole("dialog", { name: "Monday Smash" });
  await expect(sheet.getByTestId("archive-note")).toContainText(FIND_LATER);
  await sheet.getByRole("button", { name: "Archive", exact: true }).click();
  const toast = page.locator('[data-toast="archived"]');
  await expect(toast).toContainText("Archived Monday Smash");
  await expect(toast).toContainText(FIND_LATER);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Tuesday Rally");
  await shots(page, "d35-home-toast");

  // Undo (for about 6 seconds) puts it back.
  await toast.getByRole("button", { name: /^Undo \(\d+s\)$/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.locator("[data-busy]")).toHaveCount(0);
  await page.reload();
  await expect(rows).toHaveCount(2);

  // Archive again: Settings shows the number, and the page lists it.
  await page.getByRole("button", { name: "Options for Monday Smash" }).click();
  await sheet.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(toast).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(page.locator("[data-busy]")).toHaveCount(0);
  await page.goto("/settings");
  await expect(settingsRow).toHaveText(/^Archived sessions\s*1$/);
  await page.getByRole("heading", { level: 1, name: "Settings" }).scrollIntoViewIfNeeded();
  await shots(page, "d35-settings");
  await settingsRow.getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/archived$/);
  await expect(page.getByRole("heading", { level: 1, name: "Archived sessions" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(archivedRows).toHaveCount(1);
  await expect(archivedRows).toContainText("Monday Smash");
  await expect(archivedRows).toContainText(/\w{3} \d{1,2} · \d+ players? · (₱[\d,]+|Free)/);
  const restore = page.getByRole("button", { name: "Restore Monday Smash" });
  expect((await restore.boundingBox())?.height).toBe(44);
  await shots(page, "d35-archived-page");

  // Taglish.
  await page.context().addCookies([{ name: "opq-lang", value: "fil", domain: "localhost", path: "/" }]);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Mga naka-archive na session" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ibalik ang Monday Smash" })).toBeVisible();
  await shots(page, "d35-archived-page-tl");
  await page.goto("/settings");
  await expect(settingsRow).toHaveText(/^Mga naka-archive na session\s*1$/);
  await page.context().addCookies([{ name: "opq-lang", value: "en", domain: "localhost", path: "/" }]);
  await setTheme(page, "light");

  // It opens its summary normally.
  await page.goto("/settings/archived");
  await archivedRows.getByRole("link", { name: /Monday Smash/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Summary" })).toBeVisible();
  await expect(page.getByText("This session is archived, so it's not in Recent sessions on Home. Nothing else changed.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Download (Excel)" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Archived sessions" })).toBeVisible();

  // Restore: the row collapses, "Restored Monday Smash", and the list is empty.
  expect(await archivedRows.first().evaluate((el) => getComputedStyle(el).transitionDuration)).toContain("0.2s");
  await page.getByRole("button", { name: "Restore Monday Smash" }).click();
  await expect(page.locator('[data-toast="restored"]')).toContainText("Restored Monday Smash");
  await expect(archivedRows).toHaveCount(0);
  await expect(page.getByText("No archived sessions.")).toBeVisible();
  await expect(page.locator("[data-busy]")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No archived sessions.")).toBeVisible();
  await page.goto("/settings");
  await expect(settingsRow).toHaveText("Archived sessions");
  await page.goto("/");
  await expect(rows).toHaveCount(2);

  // From the summary: Archive session (it shows up in Settings), then Restore on the summary.
  await rows.filter({ hasText: "Tuesday Rally" }).getByRole("link", { name: /^Tuesday Rally/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Summary" })).toBeVisible();
  await page.getByRole("button", { name: "Archive session" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Archived Tuesday Rally" })).toBeVisible();
  await expect(page.locator('[data-archive-control="archived"]')).toBeVisible();
  await shots(page, "d35-summary-archived");
  await page.goto("/settings/archived");
  await expect(archivedRows).toHaveCount(1);
  await archivedRows.getByRole("link", { name: /Tuesday Rally/ }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.locator('[data-archive-control="active"]')).toBeVisible();
  await page.goto("/");
  await expect(rows).toHaveCount(2);

  // Reduced motion: no collapse animation.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  expect(parseFloat(await rows.first().evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThan(0.001);
  await page.getByRole("button", { name: "Options for Tuesday Rally" }).click();
  await page.getByRole("dialog", { name: "Tuesday Rally" }).getByRole("button", { name: "Archive", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.locator("[data-busy]")).toHaveCount(0);
  await page.goto("/settings");
  await expect(settingsRow).toHaveText(/^Archived sessions\s*1$/);

  // An archived-only history has no Repeat shortcut on Home.
  await page.goto("/");
  await expect(past.getByRole("link", { name: "Repeat: Monday Smash" })).toBeVisible();
  await page.getByRole("button", { name: "Options for Monday Smash" }).click();
  await page.getByRole("dialog", { name: "Monday Smash" }).getByRole("button", { name: "Archive", exact: true }).click();
  await expect(past.getByText("No finished sessions yet.")).toBeVisible();
  // The empty list removes data-busy before the archive RPC can finish.
  await expect(toast.getByRole("button", { name: /^Undo \(\d+s\)$/ })).toBeEnabled();
  await page.reload();
  await expect(past.getByText("No finished sessions yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Repeat:/ })).toHaveCount(0);
});
