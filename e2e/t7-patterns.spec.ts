import { expect, test, type Locator, type Page } from "@playwright/test";
import { signInWithNewClub } from "./support/organizer";

/*
 * T7 shared patterns (D46): B the sticky top bar, C save feedback, D Philippine
 * mobile numbers. Pattern A (skeletons) is in skeleton.spec.ts.
 */

const PHONE = { width: 390, height: 844 };

async function openClubDetails(page: Page) {
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("link", { name: /Club details/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Club details" })).toBeVisible();
}

/*
 * Next keeps pages you came from in the DOM, hidden (cacheComponents), so the
 * bars are looked up among visible elements only.
 */
const topBar = (page: Page) => page.locator("[data-top-bar]").filter({ visible: true });
const formFooter = (page: Page) => page.locator("[data-form-footer]").filter({ visible: true });

/** The element is on screen and not under the sticky top bar or the sticky Save footer (after the smooth scroll). */
async function expectClearOfBars(page: Page, target: Locator) {
  await expect
    .poll(async () => {
      const box = (await target.boundingBox())!;
      const bar = (await topBar(page).boundingBox())!;
      const footer = (await formFooter(page).boundingBox())!;
      return box.y >= bar.y + bar.height - 1 && box.y + box.height <= footer.y + 1;
    }, { message: "clear of the top bar and the Save footer" })
    .toBe(true);
}

const save = (page: Page) => page.getByRole("button", { name: /^Save/ });

test("B: the top bar stays with Back; a small title and a hairline after scrolling; Save stays at the bottom", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signInWithNewClub(page, "t7-bar", "Sticky Club");
  await openClubDetails(page);

  const bar = topBar(page);
  const back = bar.getByRole("link", { name: "Settings" });
  await expect(bar).not.toHaveAttribute("data-scrolled");
  await expect(bar).not.toHaveAttribute("data-titled");
  // The small title is drawn by CSS only once the title has scrolled away, and is aria-hidden.
  const smallTitle = bar.locator("[data-small-title]");
  await expect(smallTitle).toHaveAttribute("aria-hidden", "true");
  expect(await smallTitle.evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
  await expect(save(page)).toBeInViewport();

  await page.mouse.wheel(0, 4000);
  await expect(bar).toHaveAttribute("data-scrolled", "true");
  await expect(bar).toHaveAttribute("data-titled", "true");
  await expect(back).toBeInViewport();
  expect((await back.boundingBox())!.y).toBeLessThan(80);
  expect(await bar.evaluate((el) => getComputedStyle(el).borderBottomColor)).not.toBe("rgba(0, 0, 0, 0)");
  expect(await smallTitle.evaluate((el) => getComputedStyle(el, "::before").content)).toBe('"Club details"');
  await expect(save(page)).toBeInViewport();

  // Back works from the bottom of the page.
  await back.click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();

  // Desktop: the same bar next to the sidebar.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings/club");
  await expect(page.getByRole("heading", { level: 1, name: "Club details" })).toBeVisible();
  await expect(save(page)).toBeVisible();
  await page.mouse.wheel(0, 4000);
  await expect(topBar(page)).toHaveAttribute("data-titled", "true");
  await expect(topBar(page).getByRole("link", { name: "Settings" })).toBeInViewport();
});

test("C + D: Club details takes +63 numbers, says Saved by the button, and takes you to errors", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  await signInWithNewClub(page, "t7-save", "Save Club");
  await openClubDetails(page);

  // D: the phone keypad, spaces as you type, +63 accepted and stored as 09XXXXXXXXX.
  const number = page.getByLabel("Account number");
  await expect(number).toHaveAttribute("inputmode", "tel");
  await expect(number).toHaveAttribute("type", "tel");
  await number.pressSequentially("+639171234567");
  await expect(number).toHaveValue("+63 917 123 4567");
  await save(page).click();

  // C: "Saved ✓" on the button, a toast, no message at the top.
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Club details saved." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText("Club details saved.")).toHaveCount(0, { timeout: 5_000 });
  await page.reload();
  await expect(number).toHaveValue("0917 123 4567");

  // 10 digits without the 0, and 63 without the +.
  for (const [typed, shown] of [
    ["9171234568", "0917 123 4568"],
    ["639171234569", "0917 123 4569"],
  ]) {
    await number.fill(typed);
    await save(page).click();
    await expect(page.getByRole("status").filter({ hasText: "Club details saved." })).toBeVisible();
    await page.reload();
    await expect(number).toHaveValue(shown);
  }

  // A landline: its own message by the field; focus goes there, clear of both bars.
  await number.fill("02 8123 4567");
  await save(page).click();
  await expect(page.getByText("That looks like a landline. Use a mobile number that starts with 09.")).toBeVisible();
  await expect(number).toBeFocused();
  await expect(number).toHaveAttribute("aria-invalid", "true");
  await expectClearOfBars(page, number);
  await expect(formFooter(page).getByRole("alert")).toHaveText("Some fields need fixing. Check the ones marked in red.");
  await number.fill("0917 123 456");
  await save(page).click();
  await expect(page.getByText("Enter 11 digits, like 0917 123 4567. +63 works too.")).toBeVisible();

  // An error far above Save: the page goes up to it and focuses it.
  await number.fill("0917 123 4567");
  await page.getByLabel("Club name").fill("S");
  await save(page).click();
  await expect(page.getByText("Too short. At least 2 characters.")).toBeVisible();
  await expect(page.getByLabel("Club name")).toBeFocused();
  await expectClearOfBars(page, page.getByLabel("Club name"));

  // No signal: the message is above Save and what was typed stays.
  await page.getByLabel("Club name").fill("Save Club Two");
  await context.setOffline(true);
  await save(page).click();
  const footerAlert = formFooter(page).getByRole("alert");
  await expect(footerAlert).toHaveText("Couldn't save. Check your connection and try again. Your changes are still here.");
  await expect(footerAlert).toBeInViewport();
  await expect(page.getByLabel("Club name")).toHaveValue("Save Club Two");
  await expect(save(page)).toBeEnabled();
  await context.setOffline(false);
  await save(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Club details saved." })).toBeVisible();
  await expect(footerAlert).toHaveCount(0);
});

test("C: New member keeps Save at the bottom, focuses a missing name, and Members says it's saved", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signInWithNewClub(page, "t7-member", "Member Save Club");
  await page.goto("/members/new");
  await expect(page.getByRole("heading", { level: 1, name: "New member" })).toBeVisible();
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(formFooter(page).getByRole("alert")).toHaveText("Some fields need fixing. Check the ones marked in red.");

  await page.getByLabel("Name", { exact: true }).fill("Ana Reyes");
  await save(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Ana Reyes is saved." })).toBeVisible();
  // The toast sits above the floating tab bar.
  const toast = (await page.getByRole("status").filter({ hasText: "Ana Reyes is saved." }).boundingBox())!;
  const tabBar = (await page.getByRole("navigation", { name: "Main menu" }).boundingBox())!;
  expect(toast.y + toast.height).toBeLessThanOrEqual(tabBar.y);
});
