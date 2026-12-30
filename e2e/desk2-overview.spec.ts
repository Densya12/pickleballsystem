import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { expectNoOverflow, setDevice } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

async function overviewEvent(page: Page) {
  const admin = uniqueEmail("d2-overview");
  makePlatformAdmin(admin);
  await signInFrom(page, "/admin/tournaments", admin);
  const id = await localAdminRpc<string>(admin, "select to_jsonb(public.admin_create_tournament('Dummy Overview',null,2))");
  const roster = Array.from({ length: 8 }, (_, index) => ({
    name: `Dummy Barangay Team ${index + 1}`, players: ["Player A", "Player B"],
  }));
  const snapshot = `public.tournament_desk_state(${q(id)})`;
  await localAdminRpc(admin, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb);
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),4,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) team));
    select 'true'::jsonb`);
  const op = (kind: string, args: unknown) => localAdminRpc(admin,
    `select to_jsonb(public.admin_tournament_desk(${q(id)},(${snapshot}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  await op("settings", { courts: 2, rest: 0, points: 11, margin: 2, needed: 1, format: "rally", confirmed: true });
  const state = await localAdminRpc<DeskState>(admin, `select ${snapshot}`);
  const [playing, called] = state.fixtures.filter((match) => match.round_number === 1);
  for (const team of [playing.team_b, called.team_a, called.team_b]) await op("arrival", { team, arrived: true });
  await op("attendance", { team: playing.team_a, expected: [], present: [1] });
  await op("call", { match: playing.id, court: 1 });
  await op("call", { match: called.id, court: 2 });
  const revision = `(select (fixture->>'score_revision')::int from jsonb_array_elements(${snapshot}->'fixtures') fixture where fixture->>'id'=${q(playing.id)})`;
  await localAdminRpc(admin, `
    select public.tournament_score(${q(playing.id)},${revision},gen_random_uuid(),'start','{}');
    select public.tournament_score(${q(playing.id)},${revision},gen_random_uuid(),'point','{"side":"a","delta":1}');
    select 'true'::jsonb`);
  const { code } = await localAdminRpc<{ code: string }>(admin, `select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
  return { url: `/admin/tournaments/${id}`, playing, code, id };
}

test("D2-3 Overview shows laptop stages, actions, and compact live courts", async ({ page }) => {
  test.setTimeout(120_000);
  const { url, playing, code, id } = await overviewEvent(page);
  let leftCollapsed = false;
  for (const { width, height, theme, outline } of [
    { width: 1440, height: 900, theme: "light", outline: "rgb(135, 140, 136)" },
    { width: 1280, height: 800, theme: "dark", outline: "rgb(114, 122, 116)" },
  ] as const) {
    await page.setViewportSize({ width, height });
    await setDevice(page, "en", theme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const stages = page.getByRole("list", { name: "Stage", exact: true });
    await expect(stages.locator('[aria-current="step"]')).toHaveText("Pool playCurrent");
    await expect(stages.getByText("Finals", { exact: true })).toBeVisible();
    // After reload, wait for the persisted sidebar state to hydrate before expanding.
    if (leftCollapsed) await page.getByRole("button", { name: "Expand sidebar" }).click();
    for (const sidebar of ["open", "collapsed"]) {
      if (sidebar === "collapsed") await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect.poll(() => page.locator("[data-sidebar-content]").evaluate((node) => getComputedStyle(node).paddingLeft)).toBe(sidebar === "open" ? "256px" : "76px");
      const counts = page.locator("[data-overview-count]:visible");
      await expect(counts).toHaveText(["0/28", "1/2", "4/8", "7"]);
      expect(await counts.evaluateAll((nodes) => new Set(nodes.map((node) => node.getBoundingClientRect().top)).size)).toBe(1);
      const needs = page.getByRole("region", { name: "Needs you" });
      await expect(needs.getByRole("link", { name: `Open Arrivals · ${playing.name_a}` }))
        .toHaveAttribute("href", `${url}/desk/arrivals?team=${playing.team_a}`);
      await expect(needs.getByRole("link", { name: "Assign scorer · Court 1", exact: true })).toHaveAttribute("href", `${url}/setup/scorers`);
      for (const action of await needs.getByRole("link").all()) {
        await expect(action).toHaveCSS("border-top-color", outline);
      }
      if (sidebar === "open") {
        const contrast = await needs.getByRole("link").first().evaluate((button) => {
          const luminance = (rgb: string) => {
            const channels = rgb.match(/[\d.]+/g)!.slice(0, 3).map((value) => Number(value) / 255);
            const [r, g, b] = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const border = luminance(getComputedStyle(button).borderTopColor);
          const card = luminance(getComputedStyle(button.closest("section")!.parentElement!).backgroundColor);
          return (Math.max(border, card) + 0.05) / (Math.min(border, card) + 0.05);
        });
        expect(contrast, `${theme} Needs you action outline against the card`).toBeGreaterThanOrEqual(3);
        console.log(`Needs you outline contrast · ${theme} · ${contrast.toFixed(2)}:1`);
      }
      await expect(page.locator("#held-arrivals:visible")).toHaveCount(0);
      const courts = page.getByRole("region", { name: "On court now" });
      await expect(courts.getByText("1–0", { exact: true })).toBeVisible();
      await expect(courts.getByText(`${playing.name_a} vs ${playing.name_b} · Pool A · Game 1`, { exact: true })).toHaveClass("sr-only");
      await expect(courts.getByRole("link", { name: "All courts" })).toHaveAttribute("href", `${url}/desk`);
      await expect(page.locator("[data-next]").getByRole("link", { name: "Go to Courts" })).toHaveAttribute("href", `${url}/desk`);
      await expect(page.getByRole("link", { name: /Open TV view/ })).toHaveAttribute("href", `/t/${code}/tv?desk=${id}`);
      await expectNoOverflow(page, `Overview at ${width} px with sidebar ${sidebar}`);
    }
    leftCollapsed = true;
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.locator("#held-arrivals:visible")).toBeVisible();
  await expect(page.getByRole("region", { name: "Needs you" })).toHaveCount(0);
  await expect(page.locator("[data-overview-count]:visible")).toHaveText(["0/28", "4/8"]);
});

test("Overview shortens shared team names only on laptop for the remaining pool matches", async ({ page }) => {
  const admin = uniqueEmail("overview-names");
  makePlatformAdmin(admin);
  await signInFrom(page, "/admin/tournaments", admin);
  const id = await localAdminRpc<string>(admin, "select to_jsonb(public.admin_create_tournament('Dummy pool finish'))");
  const roster = ["North", "South", "East", "West"].map((name) => ({
    name: `Dummy Barangay ${name}`, players: [`Player ${name}`],
  }));
  const snapshot = `public.tournament_desk_state(${q(id)})`;
  const state = await localAdminRpc<DeskState>(admin, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb);
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id') filter (where n <= 2), jsonb_agg(team->'id') filter (where n > 2))
       from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) with ordinality t(team,n)));
    select public.admin_tournament_desk(${q(id)},2,'settings','{"courts":1,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
    select ${snapshot}`);
  const [first, last] = state.fixtures;
  const missing = state.teams.filter((team) => [last.team_a, last.team_b].includes(team.id));
  const full = missing.map((team) => team.name);
  const short = full.map((name) => name.replace("Dummy Barangay ", ""));
  const hero = page.getByRole("main").locator("[data-next]");
  const arrivals = hero.getByRole("link", { name: `Open Arrivals · ${full[0]}`, exact: true });
  const forfeit = hero.getByRole("link", { name: `Record a forfeit · ${full[1]}`, exact: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/admin/tournaments/${id}`);
  await expect(hero.getByText(`${short.join(" and ")} aren't here`, { exact: false }).filter({ visible: true })).toBeVisible();
  await expect(arrivals.locator("[aria-hidden=true]:visible")).toHaveText(`Open Arrivals · ${short[0]}`);
  await expect(forfeit.locator("[aria-hidden=true]:visible")).toHaveText(`Record a forfeit · ${short[1]}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(arrivals).toHaveText(`Open Arrivals · ${full[0]}`, { useInnerText: true });
  await expect(forfeit).toHaveText(`Record a forfeit · ${full[1]}`, { useInnerText: true });

  const desk = (kind: string, args: object) =>
    localAdminRpc(admin, `select to_jsonb(public.admin_tournament_desk(${q(id)},(${snapshot}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  for (const team of [first.team_a, first.team_b]) await desk("arrival", { team, arrived: true });
  await desk("call", { match: first.id, court: 1 });
  const revision = `(select (fixture->>'score_revision')::int from jsonb_array_elements(${snapshot}->'fixtures') fixture where fixture->>'id'=${q(first.id)})`;
  await localAdminRpc(admin, `
    select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'start','{}');
    select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'point','{"side":"a","delta":1}');
    select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'point','{"side":"a","delta":1}');
    select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'finalize','{}');
    select 'true'::jsonb`);
  await page.reload();
  const heading = hero.getByRole("heading", { level: 2 });
  const matchup = `${last.name_a} vs ${last.name_b}`;
  await expect(heading).toContainText(full.join(" and "), { useInnerText: true });
  await expect(hero).toContainText(matchup, { useInnerText: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(heading).toHaveAccessibleName(new RegExp(full.join(" and ")));
  await expect(heading).toContainText(short.join(" and "), { useInnerText: true });
  await expect(hero).toContainText(matchup.replaceAll("Dummy Barangay ", ""), { useInnerText: true });
});
