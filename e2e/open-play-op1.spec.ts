import { expect, test, type Page } from "@playwright/test";
import { addWalkIn, court, onCourt, openShowQr, openTab, startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";
import { checkMatrix, expectNoOverflow } from "./support/layout";
import { dictionaries } from "../src/lib/i18n/dictionary";

const call = (page: Page) => court(page, "Court 1").getByRole("button", { name: "Call next 4", exact: true });
const row = (page: Page, name: string) => page.locator("[data-queue-player]").filter({ has: page.getByText(name, { exact: true }) });

async function start(page: Page) {
  await signInWithNewClub(page, "op1-test", "Dummy OP1 Club");
  await startSession(page, "Dummy OP1 Night", { courts: 1, callMode: "Wait for me" });
  const courts = page.url();
  await openShowQr(page);
  const joinPath = new URL((await page.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;
  await page.goto(courts);
  return { courts, joinPath };
}

async function checkIn(page: Page, joinPath: string, name: string) {
  await page.goto(joinPath);
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Join queue" }).click();
  await expect(page.getByTestId("position")).toBeVisible();
}

test("OP1 swaps places on a no-show in Wait mode, stops the old alert, and protects the reason", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { joinPath } = await start(page);
  const absentDevice = await browser.newContext();
  const nextDevice = await browser.newContext();
  try {
    const absent = await absentDevice.newPage();
    const next = await nextDevice.newPage();
    await checkIn(absent, joinPath, "Dummy Absent");
    for (const name of ["Dummy Two", "Dummy Three", "Dummy Four"]) await addWalkIn(page, name);
    // A paused player stays just ahead of the next eligible player, so the keeper
    // of the replacement's old position has place #2, not the front.
    await addWalkIn(page, "Dummy Break");
    await row(page, "Dummy Break").getByRole("button", { name: "Pause Dummy Break" }).click();
    await checkIn(next, joinPath, "Dummy Next");
    await addWalkIn(page, "Dummy Later");
    await openTab(page, "Courts");
    await call(page).click();
    await expect(onCourt(page, "Court 1")).toHaveText(["Dummy Absent", "Dummy Two", "Dummy Three", "Dummy Four"]);
    await expect(absent.getByRole("alert").filter({ hasText: "You're up" })).toBeVisible();

    const manage = court(page, "Court 1").getByRole("button", { name: "Manage players", exact: true });
    const notHere = page.getByRole("dialog", { name: "Manage players" }).getByRole("button", { name: "Not here: Dummy Absent", exact: true });
    await manage.click();
    await page.context().setOffline(true);
    await notHere.click();
    await expect(page.getByText("This change needs signal. Try again when you’re online.", { exact: true })).toBeVisible();
    await page.context().setOffline(false);
    await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy Absent");

    await manage.click();
    await notHere.click();
    await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy Next");
    await expect(absent.getByRole("alert").filter({ hasText: "You're up" })).toHaveCount(0);
    await expect(absent.getByText(/You missed your call/)).toBeVisible();
    await expect(absent.getByText(/Your spot is saved \(#2\)/)).toBeVisible();
    await expect(next.getByRole("alert").filter({ hasText: "You're up" })).toBeVisible();
    await expect(next.getByText(/You missed your call/)).toHaveCount(0);
    await absent.getByRole("button", { name: "I'm back", exact: true }).click();
    await expect(absent.getByTestId("position")).toHaveText("2");
    await expect(absent.getByText(/You missed your call/)).toHaveCount(0);
  } finally {
    await Promise.all([absentDevice.close(), nextDevice.close()]);
  }
});

test("OP1 confirms an eligible replacement, restores the prior lineup, and removes a queue row with Undo", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);
  for (const name of ["Dummy One", "Dummy Two", "Dummy Three", "Dummy Four", "Dummy Five", "Dummy Six"]) await addWalkIn(page, name);
  await openTab(page, "Courts");
  await call(page).click();
  await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy One");
  await court(page, "Court 1").getByRole("button", { name: "Manage players", exact: true }).click();
  await page.getByRole("dialog", { name: "Manage players" }).getByRole("button", { name: "Replace Dummy One", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Replace player" });
  await expect(picker.getByText("The players on court when you finish get credit for this game.")).toBeVisible();
  await expect(picker.getByRole("button", { name: /Dummy Five Suggested/ })).toBeVisible();
  await picker.getByRole("searchbox").fill("Six");
  await picker.getByRole("button", { name: "Dummy Six", exact: true }).click();
  await picker.getByRole("button", { name: "Confirm Dummy Six as replacement" }).click();
  await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy Six");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy One");

  await openTab(page, "Queue");
  const waiting = row(page, "Dummy Five");
  await waiting.getByRole("button", { name: "Pause Dummy Five" }).click();
  await expect(waiting.getByRole("button", { name: "Resume Dummy Five" })).toBeVisible();
  await waiting.getByRole("button", { name: "Remove Dummy Five from queue" }).click();
  await expect(waiting).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(waiting.getByRole("button", { name: "Resume Dummy Five" })).toBeVisible();
  await waiting.getByRole("button", { name: "Resume Dummy Five" }).click();
  await expect(waiting.getByRole("button", { name: "Pause Dummy Five" })).toBeVisible();
});

test("OP1 court, replacement and queue actions fit at phone sizes", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(240_000);
  const { courts } = await start(page);
  for (const name of ["Dummy One Long Name", "Dummy Two", "Dummy Three", "Dummy Four", "Dummy Five"]) await addWalkIn(page, name);
  await page.goto(courts);
  await call(page).click();
  await expect(onCourt(page, "Court 1").first()).toHaveText("Dummy One Long Name");
  const fit = await checkMatrix(page, "op1", "courts", courts, async (lang) => {
    const t = dictionaries[lang];
    await page.getByRole("button", { name: t.live.op1Manage, exact: true }).click();
    const here = page.getByRole("button", { name: t.live.op1AbsentName("Dummy One Long Name"), exact: true });
    await expect(here).toBeVisible();
    expect((await here.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expectNoOverflow(page, "OP1 court actions");
    await page.getByRole("button", { name: t.live.op1ReplaceName("Dummy One Long Name"), exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoOverflow(page, "OP1 replacement picker");
  });
  expect(fit).toEqual([]);
  const queue = new URL(courts);
  queue.pathname = queue.pathname + "/queue";
  expect(await checkMatrix(page, "op1", "queue", queue.toString(), async (lang) => {
    const t = dictionaries[lang];
    const remove = page.getByRole("button", { name: t.live.op1RemoveName("Dummy Five"), exact: true });
    await expect(remove).toBeVisible();
    expect((await remove.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  })).toEqual([]);
});
