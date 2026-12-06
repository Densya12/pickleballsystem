import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { capturePage, shotPath } from "./support/layout";

// D32: organizer invite links and /admin. The admin makes a link, sends it; whoever
// opens it and signs in can create a club. Screenshots at 390x844 and 360x640 go to
// test-results/qa-img/d32-*.png.

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

// Invite links are shared by every admin: give each run's links their own notes.
const RUN = Date.now().toString(36).slice(-5);

const shot = (page: Page, name: string) => capturePage(page, shotPath(process.env.V22_SCREENSHOT_BATCH ?? "v22-2", `d32-${name}`));

async function newPhone(browser: Browser, size = { width: 390, height: 844 }) {
  return (await browser.newContext({ viewport: size })).newPage();
}

/** An organizer with a club, made a platform admin, on /admin. */
async function openAdmin(page: Page) {
  const email = await signInWithNewClub(page, "d32-admin", "Admin Club");
  makePlatformAdmin(email);
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { level: 1, name: "Admin" })).toBeVisible();
}

async function createLink(page: Page, note: string): Promise<string> {
  await page.getByRole("region", { name: "New invite link" }).getByLabel(/^Note/).fill(note);
  await page.getByRole("button", { name: "Create link" }).click();
  const box = page.getByTestId("new-link");
  await expect(box).toContainText("/start/");
  await expect(box).toContainText(/Expires \w{3} \d{1,2}, \d{4}/);
  const url = (await box.locator("p.break-all").textContent())!.trim();
  return new URL(url).pathname;
}

function linkRow(page: Page, note: string) {
  return page.getByRole("region", { name: "Invite links" }).getByRole("listitem", { name: note });
}

test("admin makes a link; a new organizer opens it signed out, continues and creates a club; the link is then used", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await openAdmin(page);

  const note = `Makati Picklers ${RUN}`;
  const path = await createLink(page, note);
  expect(path).toMatch(/^\/start\/[A-Za-z0-9_-]{43}$/);
  await page.getByTestId("new-link").getByRole("button", { name: "Copy" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL(path, page.url()).toString().replace(/\/$/, ""));
  await expect(linkRow(page, note)).toContainText("Unused");
  await shot(page, "admin-390");

  // A new organizer (not on the list) opens it signed out, signs in, and continues.
  const newcomer = await newPhone(browser);
  const email = uniqueEmail("d32-new");
  await signInFrom(newcomer, path, email);
  await expect(newcomer.getByRole("heading", { level: 1, name: "You're invited to run a club on Pilaball" })).toBeVisible();
  await shot(newcomer, "start-390");
  await newcomer.getByRole("button", { name: "Continue" }).click();
  await expect(newcomer).toHaveURL(/\/club\/new$/);
  await expect(newcomer.getByRole("heading", { level: 1, name: "Create your club" })).toBeVisible();
  await newcomer.getByLabel("Club name").fill("Makati Picklers");
  await newcomer.getByRole("button", { name: "Create club" }).click();
  await expect(newcomer.getByRole("heading", { level: 1, name: "Makati Picklers" })).toBeVisible();

  // The same link now says it was used (never by whom) to someone else.
  const other = await newPhone(browser);
  await signInFrom(other, path, uniqueEmail("d32-other"));
  await expect(other.getByRole("heading", { level: 1, name: "This link was already used" })).toBeVisible();
  await expect(other.getByText("Ask for a new link from the person who sent it.")).toBeVisible();
  await expect(other.getByRole("link", { name: "Back to Home" })).toBeVisible();
  await expect(other.getByText(email)).toHaveCount(0);

  // The admin sees who used it; the newcomer is on the organizer list with the note.
  await page.reload();
  await expect(linkRow(page, note)).toContainText(`Used by ${email}`);
  await expect(page.getByRole("region", { name: "Organizers" }).getByRole("listitem", { name: email })).toContainText(note);
  await newcomer.context().close();
  await other.context().close();
});

test("revoke, add and remove on /admin; a revoked link is turned off (360x640)", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await openAdmin(page);
  const note = `Pasig Club ${RUN}`;
  const path = await createLink(page, note);
  await linkRow(page, note).getByRole("button", { name: `Revoke the link for ${note}` }).click();
  await expect(page.getByText("Link revoked. It no longer works.")).toBeVisible();
  await expect(linkRow(page, note)).toContainText("Revoked");
  await expect(linkRow(page, note).getByRole("button")).toHaveCount(0);

  const visitor = await newPhone(browser, { width: 360, height: 640 });
  await signInFrom(visitor, path, uniqueEmail("d32-late"));
  await expect(visitor.getByRole("heading", { level: 1, name: "This link was turned off" })).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await shot(visitor, "start-revoked-360");
  await visitor.context().close();

  // Add an email by hand, then remove it (with the confirm that clubs stay).
  const organizers = page.getByRole("region", { name: "Organizers" });
  await organizers.getByLabel("Email").fill("not-an-email");
  await organizers.getByRole("button", { name: "Add email" }).click();
  await expect(page.getByText("Enter an email like name@example.com.")).toBeVisible();
  const added = uniqueEmail("d32-added");
  await organizers.getByLabel("Email").fill(added.toUpperCase());
  await organizers.getByLabel(/^Note/).fill("Hand-added");
  await organizers.getByRole("button", { name: "Add email" }).click();
  await expect(page.getByText(`${added} can now create a club.`)).toBeVisible();
  const row = organizers.getByRole("listitem", { name: added });
  await row.getByRole("button", { name: `Remove ${added}` }).click();
  await expect(row.getByText("They won't be able to create new clubs. Clubs they already have stay as they are.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await shot(page, "admin-remove-360");
  await row.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByText(`${added} was removed. Their clubs stay.`)).toBeVisible();
  await expect(organizers.getByRole("listitem", { name: added })).toHaveCount(0);
});

test("a non-admin gets the normal not-found page on /admin, and no Admin row", async ({ page }) => {
  await signInWithNewClub(page, "d32-plain", "Plain Club");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "This page can't be found" })).toBeVisible();
  await expect(page.getByText("Invite links")).toHaveCount(0);
});
