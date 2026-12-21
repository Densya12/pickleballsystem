import { expect, test } from "@playwright/test";
import { addMember, addMemberWalkIn, addWalkIn, openPlayer, queueRows, startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";

// Phase 7: Members, "From members" on walk-ins, and "Save as member".

test("members: add, search, edit; a walk-in from members; save a player as a member (or link)", async ({ page }) => {
  test.setTimeout(90_000);
  await signInWithNewClub(page, "members", "Member Club");

  await page.getByRole("link", { name: "Members", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
  await expect(page.getByText("No members yet.", { exact: false })).toBeVisible();

  await addMember(page, "Ana Reyes", { level: "Level 4", dues: "Dues paid", notes: "Fridays" });
  await addMember(page, "Niño Santos", { level: "Level 2" });
  await addMember(page, "Ben Cruz");
  const list = page.getByRole("list", { name: "Members" }).getByRole("listitem");
  // D25: a level badge (ball + number, read as "Level N") or "Not set".
  await expect(list).toHaveText([/^Ana Reyes\s*Level 4.*Dues paid$/, /^Ben Cruz\s*Not set.*No dues$/, /^Niño Santos\s*Level 2.*No dues$/]);

  // Search ignores accents; tap to edit.
  await page.getByLabel("Search").fill("nino");
  await expect(list).toHaveText([/^Niño Santos\s*Level 2.*No dues$/]);
  await page.getByLabel("Search").fill("zzz");
  await expect(page.getByText('No member named "zzz".', { exact: false })).toBeVisible();
  await page.getByLabel("Search").fill("");
  await page.getByRole("link", { name: /Ben Cruz/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Edit member" })).toBeVisible();
  await page.getByRole("radio", { name: "Dues unpaid", exact: true }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(list.filter({ hasText: "Ben Cruz" })).toHaveText(/^Ben Cruz\s*Not set.*Dues unpaid$/);

  // A session: Niño from members (one tap + payment), and two plain walk-ins.
  await page.goto("/");
  await startSession(page, "Member Night", { courts: 1 });
  await addMemberWalkIn(page, "Niño Santos");
  await expect(queueRows(page).locator("[data-queue-details]").filter({ hasText: /Niño Santos/ })).toContainText("Level 2");
  await addWalkIn(page, "Ana Reyes", "Level 3");
  await addWalkIn(page, "Carlo Diaz", "Level 4");

  // Niño is already a member.
  let sheet = await openPlayer(page, "Niño Santos");
  await expect(sheet.getByText("Member", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).last().click();

  // Ana Reyes: same name as a member, so linking is offered instead of a duplicate.
  sheet = await openPlayer(page, "Ana Reyes");
  await sheet.getByRole("button", { name: "Save as member" }).click();
  await expect(sheet.getByText("Ana Reyes is already a member. Link Ana Reyes to them?")).toBeVisible();
  await sheet.getByRole("button", { name: "Link to them" }).click();
  await expect(sheet.getByText("Member", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).last().click();

  // Carlo: a new member.
  sheet = await openPlayer(page, "Carlo Diaz");
  await sheet.getByRole("button", { name: "Save as member" }).click();
  await expect(sheet.getByText("Member", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).last().click();

  await page.goto("/members");
  await expect(list).toHaveText([
    /^Ana Reyes\s*Level 4.*Dues paid$/,
    /^Ben Cruz\s*Not set.*Dues unpaid$/,
    /^Carlo Diaz\s*Level 4.*No dues$/,
    /^Niño Santos\s*Level 2.*No dues$/,
  ]);
});
