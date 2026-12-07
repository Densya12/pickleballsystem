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
  // T7: "+ New" in the list's top bar opens a short sheet.
  await page.getByRole("button", { name: "New tournament", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New tournament draft" });
  await sheet.getByLabel("Tournament name", { exact: true }).fill(name);
  await sheet.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  const home = page.url();
  // T7: the home shows the stage and one Next step; details and teams have their own screens.
  await expect(page.locator("[data-next]")).toContainText("Step 1 of 5 · Teams");
  await expect(page.getByText("Add at least 4 teams to draw pools.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^Event details/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Event details" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Event date Optional", { exact: true }).filter({ visible: true })).toHaveValue("");
  await expect(page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("");
  await page.goto(home);
  await page.getByRole("link", { name: "Add teams", exact: true }).click();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(page.getByText("No teams yet. You can save a draft before the list is complete.")).toBeVisible();

  // T7 step 13: Upload a list is the default way; Paste and Add one team are one tap away.
  const ways = page.getByRole("tablist", { name: "Add teams", exact: true });
  await expect(ways.getByRole("tab", { name: "Upload a list", exact: true })).toHaveAttribute("aria-selected", "true");
  const paste = page.getByLabel("Roster text", { exact: true });
  const preview = page.getByRole("form", { name: "Check the teams", exact: true });
  const pasteList = async (text: string) => {
    await ways.getByRole("tab", { name: "Paste a list", exact: true }).click();
    await paste.fill(text);
    await page.getByRole("button", { name: "Preview roster", exact: true }).click();
    await expect(preview).toBeVisible();
  };
  await pasteList("Dummy North | Ana | Bea | Cai\nDummy South | Dan");
  await expect(preview.getByRole("status").first()).toHaveText("2 teams · 4 players · 0 problems");
  // Rows without a problem stay one line; Edit opens one.
  await expect(preview.getByLabel("Team or barangay name", { exact: true })).toHaveCount(0);
  await preview.getByRole("button", { name: "Edit Dummy South", exact: true }).click();
  await preview.getByLabel("Team or barangay name", { exact: true }).fill("Dummy East");
  await preview.getByRole("button", { name: "Save 2 teams", exact: true }).click();
  const roster = page.getByRole("region", { name: "Teams · 2 teams", exact: true });
  await expect(roster).toBeVisible();
  // The saved toast stays clear of the next preview's sticky Save footer (QA report, item 4).
  const toast = page.getByRole("status").filter({ hasText: "2 teams saved." });
  await pasteList("Dummy Toast | Gia");
  await expect(toast).toBeVisible();
  const [toastBox, saveBox] = [await toast.boundingBox(), await preview.getByRole("button", { name: "Save 1 team", exact: true }).boundingBox()];
  expect(toastBox!.y + toastBox!.height <= saveBox!.y || toastBox!.y >= saveBox!.y + saveBox!.height).toBe(true);
  await page.reload();
  await expect(roster.getByRole("listitem", { name: "Dummy North", exact: true })).toContainText("Ana · Bea · Cai");
  await expect(roster.getByRole("listitem", { name: "Dummy East", exact: true })).toContainText("Dan");

  await roster.getByRole("button", { name: "Edit Dummy North", exact: true }).click();
  const edit = roster.getByRole("form", { name: "Edit Dummy North", exact: true });
  await edit.getByLabel("Team or barangay name", { exact: true }).fill("");
  // Pattern C (PD-15): no field error while typing; Save stays enabled and says what is wrong.
  await expect(edit.getByText("Enter a name of 1–120 characters.")).toHaveCount(0);
  await expect(edit.getByRole("button", { name: "Save team", exact: true })).toBeEnabled();
  await edit.getByRole("button", { name: "Save team", exact: true }).click();
  await expect(edit.getByText("Enter a name of 1–120 characters.")).toBeVisible();
  await edit.getByLabel("Team or barangay name", { exact: true }).fill("Dummy West");
  await edit.getByLabel("Player names", { exact: true }).fill("Ana\nBea\nCai\nEli");
  await edit.getByRole("button", { name: "Save team", exact: true }).click();
  await expect(roster.getByRole("listitem", { name: "Dummy West", exact: true })).toContainText("Eli");

  await pasteList("Would be valid | Faye\nBroken |");
  await expect(preview.getByRole("status").first()).toHaveText("2 teams · 1 player · 1 problem");
  const broken = preview.getByRole("listitem", { name: "Broken", exact: true });
  await expect(broken.getByLabel("Player names", { exact: true })).toBeVisible();
  // A problem found in the list is shown on its open row; Save stays enabled (PD-15) and says what to fix.
  await expect(broken.getByText("Enter 1–64 player names, each 1–100 characters. No empty names.")).toBeVisible();
  await expect(preview.getByRole("button", { name: "Save 2 teams", exact: true })).toBeEnabled();
  await preview.getByRole("button", { name: "Save 2 teams", exact: true }).click();
  await expect(preview.getByText("Fix the open rows before saving. Nothing has been saved yet.")).toBeVisible();
  await page.reload();
  await expect(roster.getByRole("listitem")).toHaveCount(2);
  await expect(roster.getByRole("listitem", { name: "Dummy West", exact: true })).toContainText("Eli");
  await expect(roster.getByText("Would be valid", { exact: true })).toHaveCount(0);

  await pasteList("dummy west | New Player");
  await expect(preview.getByText("Possible duplicate team or player name. Check this team.")).toBeVisible();
  await preview.getByRole("button", { name: "Save 1 team", exact: true }).click();
  await expect(preview.getByText("Review the possible duplicates before saving.")).toBeVisible();
  await preview.getByLabel("Team or barangay name", { exact: true }).fill("Dummy Extra");
  await preview.getByRole("button", { name: "Save 1 team", exact: true }).click();
  const expanded = page.getByRole("region", { name: "Teams · 3 teams", exact: true });
  await expect(expanded).toBeVisible();
  await expanded.getByRole("listitem", { name: "Dummy Extra", exact: true }).getByRole("button", { name: "Remove", exact: true }).click();
  await expanded.getByRole("button", { name: "Yes, remove", exact: true }).click();
  await expect(roster).toBeVisible();

  // Add one team (pattern C): nothing is said before Save.
  await ways.getByRole("tab", { name: "Add one team", exact: true }).click();
  const one = page.getByRole("form", { name: "Add one team", exact: true });
  await expect(one.getByText("Enter a name of 1–120 characters.")).toHaveCount(0);
  await one.getByRole("button", { name: "Save team", exact: true }).click();
  await expect(one.getByText("Enter a name of 1–120 characters.")).toBeVisible();
  await expect(roster.getByRole("listitem")).toHaveCount(2);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/t1-draft-phone.png", fullPage: true, animations: "disabled" });
  await page.goto(`${home}/details`);
  await page.getByLabel("Event date Optional", { exact: true }).filter({ visible: true }).fill("2027-01-15");
  await page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("4");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // Pattern C: "Saved ✓" on the button and a toast.
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Event details saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("4");
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.locator("header").filter({ visible: true }).getByText(/· 4 courts$/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Teams 2 teams", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Tournaments", exact: true }).click();
  await page.getByRole("tab", { name: "Drafts", exact: true }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Tournaments", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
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
  await page.getByRole("button", { name: "New tournament", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New tournament draft" });
  await sheet.getByLabel("Tournament name", { exact: true }).fill(`Dummy Stale ${Date.now()}`);
  await sheet.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByText("Add at least 4 teams to draw pools.", { exact: true })).toBeVisible();
  await page.goto(`${page.url()}/details`);
  await expect(page.getByRole("heading", { name: "Event details", exact: true })).toBeVisible();
  const second = await page.context().newPage();
  await second.goto(page.url());
  await expect(second.getByRole("heading", { name: "Event details", exact: true })).toBeVisible();
  await page.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Event details saved." })).toBeVisible();
  await second.getByLabel("Court count Optional", { exact: true }).filter({ visible: true }).fill("5");
  await second.getByRole("button", { name: "Save", exact: true }).click();
  // Pattern C: the conflict is said right above Save, with Reload there.
  await expect(second.locator("[data-form-footer]").filter({ visible: true }).getByRole("alert")).toHaveText("This draft changed on another screen. Reload before editing again.");
  await second.getByRole("button", { name: "Reload draft", exact: true }).click();
  await expect(second.getByLabel("Court count Optional", { exact: true }).filter({ visible: true })).toHaveValue("3");
  await second.close();
});
