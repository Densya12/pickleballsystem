import { expect, test } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";

test("D44: clubless admin saves a private draft, previews and corrects an atomic roster import", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const email = uniqueEmail("t1-admin");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin", email);
  await page.getByRole("link", { name: "Tournaments", exact: true }).click();
  const name = `Dummy Cup ${Date.now()}`;
  await page.getByLabel("Tournament name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Event date Optional", { exact: true }).filter({ visible: true })).toHaveValue("");
  await expect(page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("");
  await expect(page.getByText("No entries yet. You can save a draft without a complete roster.")).toBeVisible();

  const paste = page.getByLabel("Roster text", { exact: true });
  await paste.fill("Dummy North | Ana | Bea | Cai\nDummy South | Dan");
  await page.getByRole("button", { name: "Preview roster", exact: true }).click();
  await page.getByRole("group", { name: "Row 2", exact: true }).getByLabel("Team or barangay name", { exact: true }).fill("Dummy East");
  await page.getByRole("button", { name: "Save import", exact: true }).click();
  const roster = page.getByRole("region", { name: "Confirmed roster · 2 entries", exact: true });
  await expect(roster).toBeVisible();
  await page.reload();
  await expect(roster.getByRole("listitem", { name: "Dummy North", exact: true })).toContainText("Ana · Bea · Cai");
  await expect(roster.getByRole("listitem", { name: "Dummy East", exact: true })).toContainText("Dan");

  await roster.getByRole("listitem", { name: "Dummy North", exact: true }).getByRole("button", { name: "Edit", exact: true }).click();
  await roster.getByLabel("Team or barangay name", { exact: true }).fill("Dummy West");
  await roster.getByLabel("Player names", { exact: true }).fill("Ana\nBea\nCai\nEli");
  await roster.getByRole("button", { name: "Save entry", exact: true }).click();
  await expect(roster.getByRole("listitem", { name: "Dummy West", exact: true })).toContainText("Eli");

  await paste.fill("Would be valid | Faye\nBroken |");
  await page.getByRole("button", { name: "Preview roster", exact: true }).click();
  await expect(page.getByRole("group", { name: "Row 2", exact: true }).getByText("Enter 1–64 player names, each 1–100 characters. No empty names.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save import", exact: true })).toBeDisabled();
  await page.reload();
  await expect(roster.getByRole("listitem")).toHaveCount(2);
  await expect(roster.getByRole("listitem", { name: "Dummy West", exact: true })).toContainText("Eli");
  await expect(roster.getByText("Would be valid", { exact: true })).toHaveCount(0);

  await paste.fill("dummy west | New Player");
  await page.getByRole("button", { name: "Preview roster", exact: true }).click();
  await expect(page.getByText("Possible duplicate team or player name. Check this entry.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save import", exact: true })).toBeDisabled();
  await page.getByRole("group", { name: "Row 1", exact: true }).getByLabel("Team or barangay name", { exact: true }).fill("Dummy Extra");
  await page.getByRole("button", { name: "Save import", exact: true }).click();
  const expanded = page.getByRole("region", { name: "Confirmed roster · 3 entries", exact: true });
  await expect(expanded).toBeVisible();
  await expanded.getByRole("listitem", { name: "Dummy Extra", exact: true }).getByRole("button", { name: "Remove", exact: true }).click();
  await expanded.getByRole("button", { name: "Yes, remove", exact: true }).click();
  await expect(roster).toBeVisible();

  await page.getByLabel("Event date Optional", { exact: true }).filter({ visible: true }).fill("2027-01-15");
  await page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("4");
  await page.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save details", exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("4");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(roster).toBeVisible();
  await page.screenshot({ path: "test-results/t1-draft-phone.png", fullPage: true, animations: "disabled" });
  await page.getByRole("link", { name: "Tournaments", exact: true }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/admin\/tournaments$/);
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/admin/tournaments");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("D44: regular organizer cannot open tournament list or guessed draft", async ({ page }) => {
  await signInWithNewClub(page, "t1-organizer", "Dummy Club");
  await page.goto("/admin/tournaments");
  await expect(page.getByRole("heading", { name: "This page can't be found" })).toBeVisible();
  await page.goto("/admin/tournaments/00000000-0000-0000-0000-000000000001");
  await expect(page.getByRole("heading", { name: "This page can't be found" })).toBeVisible();
});

test("D44: stale desk edits require a reload and cannot overwrite a newer draft", async ({ page }) => {
  test.setTimeout(90_000);
  const email = uniqueEmail("t1-stale");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  await page.getByLabel("Tournament name", { exact: true }).fill(`Dummy Stale ${Date.now()}`);
  await page.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Draft details", exact: true })).toBeVisible();
  const second = await page.context().newPage();
  await second.goto(page.url());
  await expect(second.getByRole("heading", { name: "Draft details", exact: true })).toBeVisible();
  await page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("3");
  await page.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save details", exact: true })).toBeEnabled();
  await second.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("5");
  await second.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(second.getByRole("region", { name: "Draft details", exact: true }).getByRole("alert")).toHaveText("This draft changed on another screen. Reload before editing again.");
  await second.getByRole("button", { name: "Reload draft", exact: true }).click();
  await expect(second.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("3");
  await second.close();
});
