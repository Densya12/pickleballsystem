import { performance } from "node:perf_hooks";
import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { checkMatrix, expectNoOverflow, PHONE_WIDTHS } from "./support/layout";
import { localAdminRpc, sqlLiteral } from "./support/tournament";
import { roundRobin, type SavedDraw } from "../src/lib/tournament/draw";

type State = { id: string; revision: number; status: string; teams: { id: string; name: string }[]; draw: SavedDraw | null };
const rosterText = (count: number) => Array.from({ length: count }, (_, i) => `Dummy ${String(i+1).padStart(2,"0")} | Player ${i+1}`).join("\n");
const state = (email: string, id: string) => localAdminRpc<State>(email, `select row_to_json(s) from public.admin_get_tournament_state(${sqlLiteral(id)}) s`);

async function setup(page: Page, count: number) {
  const email = uniqueEmail("t2-admin");
  makePlatformAdmin(email);
  await signInFrom(page,"/admin/tournaments",email);
  const name = `Dummy draw ${Date.now()}`;
  await page.getByRole("button",{name:"New tournament",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"New tournament draft"});
  await sheet.getByRole("textbox",{name:"Tournament name",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Create draft",exact:true}).click();
  await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
  // T7: the home's Next card leads to Teams, then back to the home for the draw.
  await page.getByRole("link",{name:"Add teams",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Teams",exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Paste",exact:true}).click();
  await page.getByRole("textbox",{name:"Roster text",exact:true}).fill(rosterText(count));
  await page.getByRole("button",{name:"Preview roster",exact:true}).click();
  await page.getByRole("button",{name:`Save ${count} teams`,exact:true}).click();
  await expect(page.getByRole("region",{name:`Teams · ${count} teams`,exact:true})).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-2)!;
  await page.locator("[data-top-bar]").getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByText(`${count} teams ready.`,{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Preview the draw",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Pool draw",exact:true})).toBeVisible();
  return { email,id };
}

const evidence = "test-results/t4b-draw";
const teamName = (number: number) => `Dummy ${String(number).padStart(2, "0")}`;
const chip = (page: Page, number: number) => page.getByRole("button", { name: `Place ${teamName(number)}`, exact: true });
const slot = (page: Page, code: string) => page.locator(`[data-draw-slot="${code}"]`);
const lockButton = (page: Page) => page.getByRole("button", { name: "Lock the draw", exact: true });

async function randomDraw(page: Page, pools: number, qualifiers: number, summary?: string) {
  await page.getByRole("spinbutton", { name: "Number of pools", exact: true }).fill(String(pools));
  await page.getByRole("spinbutton", { name: "Teams advancing per pool", exact: true }).fill(String(qualifiers));
  if (summary) await expect(page.getByRole("status").filter({ hasText: "→" })).toHaveText(summary);
  await page.getByRole("button", { name: "Let the app draw", exact: true }).click();
}

async function confirm(page: Page) {
  await lockButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Lock this draw?", exact: true });
  await expect(dialog).toContainText("The teams, pool assignments and draw settings will lock.");
  await dialog.getByRole("button", { name: "Confirm and lock draw", exact: true }).click();
}

async function confirmed(page: Page, id: string) {
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/draw$`));
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Confirm the knockout rules/ }).filter({ visible: true })).toBeVisible();
}

const signature = (f: SavedDraw["fixtures"][number]) => `${f.pool_number}/${f.round_number}/${[f.team_a, f.team_b].sort().join("/")}`;
function checkFixtures(draw: SavedDraw, count: number) {
  expect(draw.fixtures).toHaveLength(count);
  expect(draw.fixtures.map(signature).sort()).toEqual(draw.pools.flatMap((p) => roundRobin(p.team_ids, p.number)).map(signature).sort());
}

for (const order of ["Pool by pool", "One per pool"] as const) {
  test(`T4b: encode all 32 teams (${order}), resume, review, and lock`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const laptop = order === "Pool by pool";
    await page.setViewportSize(laptop ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    const { email, id } = await setup(page, 32);
    const initial = await state(email, id);
    await expect(page.getByRole("status").filter({ hasText: "→" })).toHaveText("32 teams → 8 pools of 4 · 48 matches · 16 go through");
    await page.getByRole("button", { name: "Increase Teams advancing per pool", exact: true }).click();
    await page.getByRole("button", { name: "Increase Teams advancing per pool", exact: true }).click();
    await expect(page.getByText("Every team in at least one pool goes through.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Increase Teams advancing per pool", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Decrease Teams advancing per pool", exact: true }).click();
    await page.getByRole("button", { name: "Decrease Teams advancing per pool", exact: true }).click();
    await page.getByRole("button", { name: "Enter the bowl draw", exact: true }).click();
    await page.getByRole("radio", { name: order, exact: true }).check();

    // Choose a different place, filter by name, return the chip, and undo both changes.
    await slot(page, "H4").getByRole("button").click();
    await expect(slot(page, "H4").getByRole("button")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("searchbox", { name: "Search teams" }).fill("32");
    await expect(page.getByRole("button", { name: /^Place Dummy/ })).toHaveCount(1);
    await chip(page, 32).click();
    await slot(page, "H4").getByRole("button").click();
    await expect(chip(page, 32)).toBeVisible();
    const undo = page.getByRole("button", { name: "Undo last", exact: true });
    await undo.click();
    await expect(slot(page, "H4")).toContainText(teamName(32));
    await undo.click();
    await slot(page, "A1").getByRole("button").click();

    const presentation = laptop ? await Promise.all([
      page.waitForEvent("popup"), page.getByRole("link", { name: "Open presentation view" }).click(),
    ]).then(([popup]) => popup) : null;
    if (presentation) {
      await presentation.setViewportSize({ width: 1920, height: 1080 });
      await expect(presentation.getByRole("dialog")).toBeVisible();
      await expect(presentation.getByRole("status")).toHaveText("0/32 placed");
      const announcement = presentation.locator("[data-draw-announcement]");
      await presentation.emulateMedia({ reducedMotion: "reduce" });
      await slot(page, "C1").getByRole("button").click();
      await chip(page, 1).click();
      await expect(announcement).toHaveText("Dummy 01 → Pool C");
      await expect(slot(presentation, "C1")).toHaveAttribute("data-highlighted", "true");
      await expect(announcement).toHaveCSS("animation-name", "none");
      await undo.click();
      await expect(announcement).toHaveCount(0);
      await expect(slot(presentation, "C1")).not.toHaveAttribute("data-highlighted");
      await chip(page, 1).click();
      await expect(announcement).toHaveText("Dummy 01 → Pool C");
      await expect(announcement).toHaveCount(0, { timeout: 7_000 });
      await expect(slot(presentation, "C1")).not.toHaveAttribute("data-highlighted");
      await undo.click();
      await slot(page, "A1").getByRole("button").click();
    } else {
      const button = page.getByRole("link", { name: "Open presentation view" });
      await expect(button.getByText("Presentation", { exact: true })).toBeVisible();
      await slot(page, "C4").getByRole("button").click();
      const legend = page.getByText("Placement order", { exact: true });
      await expect(legend).toBeInViewport();
      expect((await legend.boundingBox())!.y).toBeGreaterThanOrEqual(53);
      await slot(page, "A1").getByRole("button").click();
    }

    let encodingMs = 0;
    for (let number = 1; number <= 32; number++) {
      const start = performance.now();
      await chip(page, number).click();
      encodingMs += performance.now() - start;
      if (number !== 16) continue;
      await expect(page.getByRole("status")).toContainText("16/32 placed");
      await page.screenshot({ path: `${evidence}/entry-${laptop ? "laptop" : "phone"}.png`, animations: "disabled", scale: "css" });
      if (presentation) await expect(presentation.getByRole("status")).toHaveText("16/32 placed");
      await page.reload();
      const resume = page.getByRole("dialog", { name: "Resume the draw you started?" });
      await expect(resume).toContainText("16/32 placed");
      await resume.getByRole("button", { name: "Resume draw", exact: true }).click();
      await expect(page.getByRole("radio", { name: order, exact: true })).toBeChecked();
    }
    const metrics = { order, viewport: laptop ? "laptop" : "phone", taps: 32, browserSeconds: +(encodingMs / 1000).toFixed(2) };
    await info.attach("encoding-metrics", { body: JSON.stringify(metrics), contentType: "application/json" });
    console.log("T4b encoding", JSON.stringify(metrics));
    await expect(page.getByRole("status")).toHaveText("32/32 placed");
    const b1 = laptop ? 5 : 2;
    await expect(slot(page, "A2")).toContainText(teamName(laptop ? 2 : 9));
    await expect(slot(page, "B1")).toContainText(teamName(b1));
    if (presentation) {
      await expect(presentation.getByRole("status")).toHaveText("32/32 placed");
      for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        await presentation.setViewportSize(size);
        const lastPlace = slot(presentation, "H4");
        await expect(lastPlace).toBeInViewport({ ratio: 1 });
        const teamLabel = lastPlace.getByText(teamName(32), { exact: true });
        await expect(teamLabel).toBeVisible();
        // The popup can briefly report inherited type while Chromium applies the resized viewport.
        await expect.poll(() => teamLabel.evaluate((name) => parseFloat(getComputedStyle(name).fontSize)))
          .toBeGreaterThanOrEqual(size.width === 1920 ? 55 : 41);
        await expectNoOverflow(presentation, `draw presentation at ${size.width}`);
        await presentation.screenshot({ path: `${evidence}/presentation-${size.width}x${size.height}.png`, animations: "disabled", scale: "css" });
      }
    }
    expect(await state(email, id)).toEqual(initial);
    await page.getByRole("button", { name: "Review the draw", exact: true }).click();
    const previewPool = page.getByRole("region", { name: "Pool A", exact: true });
    await previewPool.getByText("Round-robin matches", { exact: true }).click();
    await expect(previewPool.getByText(/ vs /)).toHaveCount(6);
    await previewPool.getByText("Round-robin matches", { exact: true }).click();
    await slot(page, "A1").getByRole("button").click();
    await expect(slot(page, "A1").getByRole("button")).toHaveAttribute("aria-pressed", "true");
    await slot(page, "B1").getByRole("button").click();
    await expect(slot(page, "A1")).toContainText(teamName(b1));
    if (presentation) await expect(slot(presentation, "A1")).toContainText(teamName(b1));
    await lockButton(page).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
    expect(await state(email, id)).toEqual(initial);
    await confirm(page);
    await confirmed(page, id);
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), `pilaball:bowl-draw:${id}`)).toBeNull();
    if (presentation) {
      await expect(presentation.getByRole("status")).toHaveText("Draw confirmed");
      await presentation.close();
    }
    await page.reload();
    const saved = await state(email, id);
    expect(saved.teams).toEqual(initial.teams);
    expect(saved.draw?.pools).toHaveLength(8);
    checkFixtures(saved.draw!, 48);
    const idFor = (number: number) => saved.teams.find((team) => team.name === teamName(number))!.id;
    expect(saved.draw?.pools[0].team_ids[0]).toBe(idFor(b1));
    expect(saved.draw?.pools[1].team_ids[0]).toBe(idFor(1));
    const poolA = page.getByRole("region", { name: "Pool A", exact: true });
    await poolA.getByText("Round-robin matches", { exact: true }).click();
    await expect(poolA.getByText(/ vs /)).toHaveCount(6);
    await page.goto(`/admin/tournaments/${id}`);
    await expect(page.getByText("Set the scoring rules before the first match.", { exact: true })).toBeVisible();
    await page.goto(`/admin/tournaments/${id}/teams`);
    await expect(page.getByRole("button", { name: "Add team", exact: true })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Pool A", exact: true }).getByRole("listitem")).toHaveCount(4);
    await page.goto(`/admin/tournaments/${id}/details`);
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  });
}

test("T4b: 30 teams in the app draw keep uneven sizes and generate idle rounds", async ({ page }) => {
  const { email, id } = await setup(page, 30);
  await expect(page.getByText("Pools are uneven (4, 4, 4, 4, 4, 4, 3, 3).")).toBeVisible();
  await randomDraw(page, 8, 2, "30 teams → 8 pools · 42 matches · 16 go through");
  const before = await slot(page, "A1").getByRole("button").getAttribute("aria-label");
  await page.getByRole("button", { name: "Draw again", exact: true }).click();
  await page.getByRole("dialog", { name: "Replace this draw?" }).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(slot(page, "A1").getByRole("button")).toHaveAttribute("aria-label", before!);
  await page.getByRole("button", { name: "Draw again", exact: true }).click();
  await page.getByRole("dialog", { name: "Replace this draw?" }).getByRole("button", { name: "Replace draw", exact: true }).click();
  await expect(page.getByRole("region", { name: "Review the draw" })).toBeVisible();
  await confirm(page);
  await confirmed(page, id);
  const saved = await state(email, id);
  expect(saved.draw?.pools.map((p) => p.team_ids.length)).toEqual([4, 4, 4, 4, 4, 4, 3, 3]);
  checkFixtures(saved.draw!, 42);
  const odd = page.getByRole("region", { name: "Pool H", exact: true });
  await odd.getByText("Round-robin matches", { exact: true }).click();
  await expect(odd.getByText(/idle this round/)).toHaveCount(3);
  await expect(odd.getByText(/ vs /)).toHaveCount(3);
});

test("T2: stale preview refuses confirmation and preserves the roster", async ({ page }) => {
  const { email, id } = await setup(page, 4);
  await randomDraw(page, 1, 2, "4 teams → 1 pool of 4 · 6 matches · 2 go through");
  const second = await page.context().newPage();
  await second.goto(`/admin/tournaments/${id}/details`);
  await second.getByRole("spinbutton", { name: "Court count Optional", exact: true }).fill("3");
  await second.getByRole("button", { name: "Save", exact: true }).click();
  await expect(second.getByRole("status").filter({ hasText: "Event details saved." })).toBeVisible();
  await confirm(page);
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.", { exact: true })).toBeVisible();
  const unchanged = await state(email, id);
  expect(unchanged.status).toBe("draft");
  expect(unchanged.draw).toBeNull();
  expect(unchanged.teams).toHaveLength(4);
  await page.getByRole("button", { name: "Reload draft", exact: true }).click();
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Resume the draw you started?" })).toHaveCount(0);
  await randomDraw(page, 1, 2);
  await confirm(page);
  await confirmed(page, id);
  await second.close();
});

test("T2: concurrent exact confirmations and retries produce one six-fixture schedule",async ({page}) => {
  const {email,id} = await setup(page,4);
  const before = await state(email,id);
  const requestId = crypto.randomUUID();
  const pools = JSON.stringify([before.teams.map((t) => t.id)]);
  const statement = `select public.admin_confirm_tournament_draw(${sqlLiteral(id)},${before.revision},${sqlLiteral(requestId)},2,${sqlLiteral(pools)}::jsonb)`;
  const results = await Promise.all([localAdminRpc<number>(email,statement),localAdminRpc<number>(email,statement)]);
  expect(results).toEqual([6,6]);
  expect(await localAdminRpc<number>(email,statement)).toBe(6);
  const after = await state(email,id);
  expect(after.revision).toBe(before.revision+1);
  expect(after.draw?.pools).toHaveLength(1);
  expect(after.draw?.fixtures).toHaveLength(6);
  // Competing admins can submit distinct request IDs; only one draw may win.
  const competingId = await localAdminRpc<string>(email,"select to_json(public.admin_create_tournament('Dummy competing draw'))");
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(competingId)},0,'[{"name":"A","players":["A1"]},{"name":"B","players":["B1"]},{"name":"C","players":["C1"]},{"name":"D","players":["D1"]}]')`);
  const competing = await state(email,competingId);
  const payload = sqlLiteral(JSON.stringify([competing.teams.map((t) => t.id)]));
  const attempts = await Promise.allSettled([crypto.randomUUID(),crypto.randomUUID()].map((key) =>
    localAdminRpc(email,`select public.admin_confirm_tournament_draw(${sqlLiteral(competingId)},1,${sqlLiteral(key)},2,${payload}::jsonb)`)));
  expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(attempts.filter((r) => r.status === "rejected")).toHaveLength(1);
  const rejection = attempts.find((r) => r.status === "rejected");
  expect(String(rejection?.status === "rejected" ? rejection.reason : "")).toContain("tournament_not_draft");
  expect((await state(email,competingId)).draw?.fixtures).toHaveLength(6);
  await page.reload();
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.",{exact:true})).toBeVisible();
});

test("T2: regular organizer cannot open a draw page",async ({page}) => {
  await signInWithNewClub(page,"t2-denied","Dummy organizer club");
  for (const suffix of ["", "?present=1"]) {
    await page.goto(`/admin/tournaments/00000000-0000-0000-0000-000000000001/draw${suffix}`);
    await expect(page.getByRole("heading", { name: "This page can't be found", exact: true })).toBeVisible();
  }
});


test("T4b: draw format, bowl entry and review fit at phone and laptop widths", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(200_000);
  const { id } = await setup(page, 32);
  const url = `/admin/tournaments/${id}/draw`;
  const problems = await checkMatrix(page, "t4b-draw", "format", url, async (locale) => {
    const fil = locale === "fil";
    await expect(page.getByRole("status").filter({ hasText: "→" })).toContainText(fil ? "8 pool na tig-4" : "8 pools of 4");
    await page.getByRole("button", { name: fil ? "I-encode ang bunutan" : "Enter the bowl draw", exact: true }).click();
    const entry = page.getByRole("region", { name: fil ? "I-encode ang bunutan" : "Enter the bowl draw", exact: true });
    await expect(entry.getByRole("searchbox")).toBeVisible();
    await expect(entry.getByRole("radio")).toHaveCount(2);
    await expectNoOverflow(page, "bowl entry");
    await page.getByRole("button", { name: fil ? "Bumalik sa format" : "Back to format", exact: true }).click();
    await page.getByRole("button", { name: fil ? "App ang magbunot" : "Let the app draw", exact: true }).click();
    await expect(page.getByRole("region", { name: fil ? "Suriin ang draw" : "Review the draw", exact: true })).toBeVisible();
    await expectNoOverflow(page, "draw review");
    await page.evaluate((key) => localStorage.removeItem(key), `pilaball:bowl-draw:${id}`);
  }, [...PHONE_WIDTHS, { width: 1440, height: 900 }]);
  expect(problems).toEqual([]);
});
