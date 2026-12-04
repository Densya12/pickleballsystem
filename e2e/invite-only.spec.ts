import { expect, test, type Page } from "@playwright/test";
import { allowlistOrganizer, removeFromAllowlist } from "./support/db";
import { signInNewOrganizer, signInWithEmail, signInWithNewClub, uniqueEmail } from "./support/organizer";

// D31: invite-only organizers during the pilot. Signing in stays open; creating a
// club needs the allowlist (added in the local database, as the owner of Pilaball
// does in the SQL editor); joining a club by invite link doesn't. Screenshots at
// 390x844 and 360x640 go to test-results/qa-img/d31-*.png.

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/qa-img/d31-${name}.png`, fullPage: true });

async function expectInviteOnly(page: Page) {
  await expect(page).toHaveURL(/\/club\/new$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pilaball is invite-only for now" })).toBeVisible();
  await expect(page.getByText("We're adding clubs one at a time during the pilot. Message us and we'll set up your club.")).toBeVisible();
  await expect(page.getByText("Got an invite link from a club? Open it from your messages.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  // No form.
  await expect(page.getByLabel("Club name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create club" })).toHaveCount(0);
}

async function signOut(page: Page) {
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

test("not on the list: the invite-only screen (no form); after being added, they create a club", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const email = uniqueEmail("d31-new");
  await signInNewOrganizer(page, email);
  await expectInviteOnly(page);
  await shot(page, "invite-only-390");
  // Home sends them back here (no dead end, no error page).
  await page.goto("/");
  await expectInviteOnly(page);

  // The owner of Pilaball adds them; now the form shows and they can create a club.
  allowlistOrganizer(email);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Create your club" })).toBeVisible();
  await page.getByLabel("Club name").fill("Invited Club");
  await page.getByRole("button", { name: "Create club" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Invited Club" })).toBeVisible();
});

test("360x640: the screen fits, and Sign out works", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signInNewOrganizer(page, uniqueEmail("d31-small"));
  await expectInviteOnly(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await shot(page, "invite-only-360");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("an existing organizer is unaffected, even after leaving the list (their club stays)", async ({ page }) => {
  const email = await signInWithNewClub(page, "d31-existing", "Existing Club");
  removeFromAllowlist(email);
  await signOut(page);
  await signInWithEmail(page, email);
  // Staff of a club go Home, not to the invite-only screen.
  await expect(page.getByRole("heading", { level: 1, name: "Existing Club" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/club\/new/);
  await expect(page.getByText("Pilaball is invite-only for now")).toHaveCount(0);
});

test("joining a club by invite link works without the allowlist", async ({ page, browser }) => {
  // The club's owner (allowlisted) creates an invite link.
  await signInWithNewClub(page, "d31-owner", "Owner Club");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("link", { name: /Co-organizers/ }).click();
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByText(/\/invite\/[^\s]+$/).first().textContent();
  const path = new URL(link!.trim()).pathname;

  // A new organizer who is not on the list: the invite-only screen, then the link.
  const joiner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signInNewOrganizer(joiner, uniqueEmail("d31-joiner"));
  await expectInviteOnly(joiner);
  await joiner.goto(path);
  await expect(joiner.getByRole("heading", { level: 1, name: "Join Owner Club as an organizer" })).toBeVisible();
  await joiner.getByRole("button", { name: "Join" }).click();
  await expect(joiner.getByRole("heading", { level: 1, name: "Owner Club" })).toBeVisible();
  await joiner.context().close();
});
