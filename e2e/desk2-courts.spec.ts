import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { expectNoOverflow, setDevice } from "./support/layout";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

async function courtsEvent(page: Page) {
  const admin = uniqueEmail("d2-admin");
  const scorer = uniqueEmail("yc-scorer");
  const account = await page.context().browser()!.newContext();
  try {
    await signInFrom(await account.newPage(), "/tournaments", scorer);
  } finally {
    await account.close();
  }
  makePlatformAdmin(admin);
  await signInFrom(page, "/admin/tournaments", admin);
  const id = await localAdminRpc<string>(admin, "select to_jsonb(public.admin_create_tournament('Dummy Courts 2.0'))");
  const teams = Array.from({ length: 12 }, (_, i) => ({
    name: `Dummy Barangay Team ${i + 1}`, players: [`Dummy Player ${i + 1}`],
  }));
  const stateSql = `public.tournament_desk_state(${q(id)})`;
  await localAdminRpc(admin, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))});
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) team));
    select 'true'::jsonb`);
  const state = () => localAdminRpc<DeskState>(admin, `select ${stateSql}`);
  const op = (kind: string, args: unknown) => localAdminRpc(admin,
    `select to_jsonb(public.admin_tournament_desk(${q(id)},(${stateSql}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  await op("settings", { courts: 8, rest: 0, points: 3, margin: 1, needed: 2, format: "rally", confirmed: true });
  const opening = (await state()).fixtures.filter((match) => match.round_number === 1);
  for (const match of opening.slice(0, 4)) {
    for (const team of [match.team_a, match.team_b]) await op("arrival", { team, arrived: true });
  }
  async function scoreMatch(matchId: string, actions: string[]) {
    const revision = `(select (f->>'score_revision')::int from jsonb_array_elements(${stateSql}->'fixtures') f where f->>'id'=${q(matchId)})`;
    await localAdminRpc(admin, actions.map((action) => {
      const args = action === "point" ? { side: "a", delta: 1 } : {};
      return `select public.tournament_score(${q(matchId)},${revision},gen_random_uuid(),${q(action)},${q(JSON.stringify(args))}::jsonb)`;
    }).join(";\n"));
  }
  const [finished, called, playing] = opening;
  await op("call", { match: finished.id, court: 1 });
  await scoreMatch(finished.id, ["start", "point", "point", "point", "next", "point", "point", "point", "finalize"]);
  await op("assign", { court: 1, email: scorer });
  await op("call", { match: playing.id, court: 1 });
  await op("call", { match: called.id, court: 2 });
  await scoreMatch(playing.id, ["start", "point"]);
  return { url: `/admin/tournaments/${id}/desk`, scorer, playing, finished };
}

test("D2-1 Courts at 1440, 1280 and the 1024 desktop breakpoint", async ({ page }) => {
  test.setTimeout(120_000);
  const { url, scorer, playing, finished } = await courtsEvent(page);
  const capture = "work/desk-2/courts/latest-results";
  const matchup = `${finished.name_a} vs ${finished.name_b}`;
  const result = `3–0 · 3–0 · Won: ${finished.name_a}`;
  const latest = page.locator("#latest-results:visible").getByRole("link", { name: `${matchup} ${result}`, exact: true });
  const choose = page.getByRole("button", { name: "Choose match", exact: true }).first();
  const card = (n: number) => page.getByRole("region", { name: `Court ${n}`, exact: true }).filter({ visible: true });
  const chip = card(1).locator("[data-court-scorer]");
  const columns = () => page.locator("[data-court-grid]:visible").evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
  const noEmail = async () => {
    for (const selector of ["[data-court-grid]", "#waiting-to-play", "#held-arrivals"]) {
      const section = page.locator(selector).filter({ visible: true });
      await expect(section).toBeVisible();
      expect(await section.innerText()).not.toMatch(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    }
  };
  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    await page.goto(url);
    await expect(page.locator("[data-court]:visible")).toHaveCount(8);
    const expand = page.getByRole("button", { name: "Expand sidebar" });
    if (await expand.isVisible()) await expand.click();
    for (const sidebar of ["open", "collapsed"] as const) {
      if (sidebar === "collapsed") await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(page.getByRole("button", { name: sidebar === "open" ? "Collapse sidebar" : "Expand sidebar" })).toBeVisible();
      await expect.poll(columns).toBe(width >= 1280 ? 4 : 3);
      await noEmail();
      const header = (n: number) => card(n).getByRole("heading").locator("..").boundingBox();
      await expect(card(8).getByRole("button", { name: "More for Court 8" })).toHaveCount(0);
      expect((await header(8))!.height).toBe((await header(1))!.height);
      const held = page.locator("#held-arrivals:visible").getByRole("link", { name: /Dummy Barangay Team/ });
      await expect(held.first().getByText(/^Team \d+$/)).toBeVisible();
      for (const court of await page.locator("[data-court]:visible").all()) {
        await expect(court.locator("[data-status]:visible")).toHaveCount(1);
      }
      for (const action of [/^Score Court/, /^Start match$/, /^Call to Court/, /^Choose match$/]) {
        const control = page.getByRole("button", { name: action }).or(page.getByRole("link", { name: action })).first();
        await expect(control).toBeVisible();
        const widths = await control.evaluate((element) => ({
          action: element.getBoundingClientRect().width,
          row: element.closest("[data-court-actions]")?.getBoundingClientRect().width,
        }));
        expect(widths.action).toBe(widths.row);
        if (action.source.includes("Choose")) await expect(control).toHaveCSS("border-top-style", "solid");
      }
      await expect(chip).toHaveText(/^YC$/u, { useInnerText: true });
      await expect(card(1).getByTestId(`court-score-${playing.id}`).locator("[data-current-points]")).toHaveText(["1", "0"]);
      await expect(card(1).locator("[data-games-won]")).toHaveText(["0", "0"]);
      await expect(page.getByText(/^1 of 8 playing · \d+ matches waiting$/).filter({ visible: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "Waiting for a court" }).getByRole("note", { name: /Held: Waiting for Dummy Barangay Team/ }).first()).toBeVisible();
      await expectNoOverflow(page, `Courts at ${width}px, sidebar ${sidebar}`);
      if (width >= 1280) await page.screenshot({ path: `${capture}/after-${width}-${sidebar}.png`, fullPage: true, animations: "disabled" });
    }
  }
  const tip = card(1).getByRole("tooltip");
  await chip.hover();
  await expect(tip).toContainText(scorer);
  await page.getByRole("heading", { name: "Courts", exact: true }).first().hover();
  await expect(tip).toBeHidden();
  await card(1).getByRole("button", { name: "More for Court 1" }).focus();
  await page.keyboard.press("Tab");
  await expect(chip).toBeFocused();
  await expect(tip).toBeVisible();
  await card(1).getByRole("button", { name: "More for Court 1" }).click();
  const menu = page.getByRole("dialog", { name: "Court 1" });
  await expect(menu.getByText(`Scorer: ${scorer}`)).toBeVisible();
  await expect(menu.getByRole("link", { name: "Match details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(2).getByRole("link", { name: "Assign a scorer to Court 2" })).toHaveText("+ Scorer");
  const call = card(3).getByRole("button", { name: "Call to Court 3" });
  await expect(call).toBeEnabled();
  await call.click();
  await expect(card(3)).toHaveAttribute("data-state", "called");
  await expect(card(3).getByRole("button", { name: "Start match" })).toBeVisible();
  await card(3).getByRole("button", { name: "More for Court 3" }).click();
  await page.getByRole("dialog", { name: "Court 3" }).getByRole("button", { name: "Cancel call" }).click();
  await expect(card(3)).toHaveAttribute("data-state", "free");

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ["light", "dark"] as const) {
    await setDevice(page, "en", theme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(latest.getByText(matchup.replaceAll("Dummy Barangay ", ""), { exact: true })).toBeVisible();
    await expect(latest.getByText(result.replace("Dummy Barangay ", ""), { exact: true })).toBeVisible();
    await expect(choose).toHaveCSS("border-top-color", theme === "light" ? "rgb(135, 140, 136)" : "rgb(114, 122, 116)");
    await expectNoOverflow(page, `Courts at 1440px, ${theme} theme`);
    await page.screenshot({ path: `${capture}/after-1440-${theme}.png`, fullPage: true, animations: "disabled" });
  }

  await setDevice(page, "en", "light");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(card(1).getByText(`Scorer: ${scorer}`, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(card(1).getByText(playing.name_a, { exact: true })).toBeVisible();
  await expect(chip).toBeHidden();
  await expect(latest.getByText(matchup, { exact: true })).toBeVisible();
  await expect(latest.getByText(result, { exact: true })).toBeVisible();
  await expect(choose).toHaveCSS("border-top-width", "0px");
  await page.screenshot({ path: `${capture}/after-390.png`, fullPage: true, animations: "disabled" });
});
