import { expect, test, type Page } from "@playwright/test";
import { PRESET, suggestSlots } from "../src/lib/tournament/advancement/rules";
import type { AdvancementState } from "../src/lib/tournament/advancement/types";
import type { DeskState } from "../src/lib/tournament/desk";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, expectNoOverflow, PHONE_WIDTHS, shotPath } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

const SIZES = [...PHONE_WIDTHS, { width: 1440, height: 900 }];
const BATCH = "v22-7";
test.use({ deviceScaleFactor: 1 });
// Running several viewport matrices together can exhaust the local database's statement timeout.
test.describe.configure({ mode: "default" });

async function event(page: Page, byGames: boolean) {
  const email = uniqueEmail("v22-standings");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, "select to_jsonb(public.admin_create_tournament('Dummy v22 Standings','2026-12-12',2))");
  const teams = [..."ABCD"].flatMap((letter, i) => Array.from({ length: i === 0 ? 5 : 4 }, (_, n) => ({
    name: `Dummy ${letter}${n + 1}${n === 0 ? " Peña " + "MahabangPangalan".repeat(4) : ""}`,
    players: [`Dummy player ${letter}${n + 1}`],
  })));
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))});
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_agg(ids order by bucket) from (
        select bucket,jsonb_agg(team->'id' order by team->>'name') ids from (
          select team,ntile(4) over(order by team->>'name') bucket
          from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) team
        ) team_buckets group by bucket
      ) pools));
    select 'true'::jsonb`);
  const deskSql = `public.tournament_desk_state(${q(id)})`;
  const desk = () => localAdminRpc<DeskState>(email, `select ${deskSql}`);
  const edit = (kind: string, args: unknown) =>
    `select to_jsonb(public.admin_tournament_desk(${q(id)},(${deskSql}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`;
  async function play(match: string, winner: "a" | "b") {
    const revision = `(select (f->>'score_revision')::int from jsonb_array_elements(${deskSql}->'fixtures') f where f->>'id'=${q(match)})`;
    const score = (action: string, args: unknown = {}) =>
      `select public.tournament_score(${q(match)},${revision},gen_random_uuid(),${q(action)},${q(JSON.stringify(args))}::jsonb)`;
    await localAdminRpc(email, [
      edit("call", { match, court: 1 }), score("start"),
      score("point", { side: winner, delta: 1 }), score("point", { side: winner, delta: 1 }), score("finalize"),
    ].join(";"));
  }
  await localAdminRpc(email, [
    edit("settings", { courts: 2, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true, per_game: [{ game: 1, name: "Open Doubles" }] }),
    ...(await desk()).teams.map((team) => edit("arrival", { team: team.id, arrived: true })),
  ].join(";"));
  for (const match of (await desk()).fixtures) await play(match.id, match.name_a < match.name_b ? "a" : "b");

  async function confirm(kind: "rules" | "bracket", args: object) {
    const payload = q(JSON.stringify({ ...args, reason: "Dummy layout verification" }));
    const preview = await localAdminRpc<{ token: string }>(email,
      `select public.admin_preview_tournament_advancement(${q(id)},${q(kind)},${payload}::jsonb)`);
    await localAdminRpc(email,
      `select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},gen_random_uuid(),${q(kind)},${payload}::jsonb,true)`);
  }
  const advancement = () => localAdminRpc<AdvancementState>(email, `select public.admin_tournament_advancement(${q(id)})`);
  await confirm("rules", { rules: {
    ...PRESET, knockout_draw: "each_round",
    ...(byGames && { tiebreakers: ["game_difference", ...PRESET.tiebreakers] }),
  } });
  return { base: `/admin/tournaments/${id}`, advancement, confirm, play };
}

for (const byGames of [false, true]) {
  test(`v22-7 Standings fits pools of four and five (G± ${byGames ? "on" : "off"})`, { tag: "@fit" }, async ({ page }) => {
    test.setTimeout(240_000);
    const { base } = await event(page, byGames);
    const name = byGames ? "by-games" : "by-points";
    expect(await checkMatrix(page, BATCH, `standings-pool-b-${name}`, `${base}/standings`, async (locale, text) => {
      const fil = locale === "fil";
      const pools = page.getByRole("region", { name: fil ? "Mga pool" : "Pools", exact: true }).filter({ visible: true });
      const pool = pools.getByRole("combobox", { name: fil ? "Pumili ng pool" : "Choose a pool" });
      const theme = await page.locator("html").getAttribute("data-theme");
      const width = page.viewportSize()!.width;
      for (const [letter, number, teams, games] of [["A", "1", 5, 10], ["B", "2", 4, 6]] as const) {
        await pool.selectOption(number);
        const table = pools.getByRole("table", { name: `Pool ${letter}`, exact: true });
        await expect(table.locator("[data-team-name]")).toHaveCount(teams);
        await expect(table.getByRole("columnheader", { name: "Game difference" })).toHaveCount(byGames ? 1 : 0);
        await expect(table.getByRole("row", { name: fil ? "Linya ng aabante" : "Advance line" })).toBeVisible();
        await expect(pools.getByText(fil ? `${games} sa ${games} ang nalaro` : `${games} of ${games} played`, { exact: true })).toBeVisible();
        await expect(pools.getByText(fil ? /Aabante ang top 2 team sa bawat pool/ : /Top 2 teams in each pool advance/)).toBeVisible();
        await expectNoOverflow(page, `Pool ${letter}, ${name}, ${width}, ${locale}, ${theme}, ${text}%`);
        if (letter === "A") await page.screenshot({ path: shotPath(BATCH, `standings-pool-a-${name}-${width}-${locale}-${theme}-${text}`), fullPage: true });
      }
      await page.getByRole("tab", { name: "Knockout", exact: true }).click();
      await expect(page.getByRole("region", { name: "Bracket", exact: true })).toBeVisible();
      await page.getByRole("tab", { name: fil ? "Mga pool" : "Pools", exact: true }).click();
    }, SIZES)).toEqual([]);
  });
}

test("v22-7 Setup and the knockout Rules, Seeds, Review, and round draw fit", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(480_000);
  const { base, advancement, confirm, play } = await event(page, true);
  const problems = await checkMatrix(page, BATCH, "setup", `${base}/setup`, async (locale) => {
    const fil = locale === "fil";
    for (const name of ["Event", fil ? "Mga team" : "Teams", fil ? "Mga tao" : "People", "Records"]) {
      await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("main").getByRole("link", { name: /^Public board/ })).toHaveCount(0);
  }, SIZES);
  problems.push(...await checkMatrix(page, BATCH, "knockout-rules", `${base}/standings/knockout?step=1`, async (locale, text) => {
    const fil = locale === "fil";
    const change = page.getByRole("button", { name: fil ? "Baguhin ang rules" : "Change rules", exact: true });
    await change.click();
    const sheet = page.getByRole("dialog", { name: "Rules", exact: true });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("combobox")).toHaveCount(12);
    const width = page.viewportSize()!.width;
    for (const [index, key] of ["point_quotient", "game_quotient"].entries()) {
      const n = index + 1;
      const slot = sheet.getByLabel(fil ? `Ika-${n} na titingnan` : `Check ${n}`, { exact: true });
      await slot.selectOption(key);
      if (width === 390 && text === 100) {
        expect(await slot.evaluate((select: HTMLSelectElement) => {
          const style = getComputedStyle(select);
          const canvas = document.createElement("canvas").getContext("2d")!;
          canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20;
          return canvas.measureText(select.selectedOptions[0].text).width <= available;
        })).toBe(true);
      }
    }
    const theme = await page.locator("html").getAttribute("data-theme");
    await expectNoOverflow(page, `Knockout rules sheet, ${width}, ${locale}, ${theme}, ${text}%`);
    await page.screenshot({ path: shotPath(BATCH, `rules-sheet-${width}-${locale}-${theme}-${text}`) });
    await page.keyboard.press("Escape");
    await expect(sheet).not.toBeVisible();
    await expect(change).toBeFocused();
  }, SIZES));
  problems.push(...await checkMatrix(page, BATCH, "knockout-seeds", `${base}/standings/knockout?step=2`, async (locale) => {
    const fil = locale === "fil";
    const enter = page.getByRole("tab", { name: fil ? "Mula sa bunutan" : "From a bowl draw" });
    await enter.click();
    await expect(page.locator("[data-draw-match]")).toHaveCount(4);
    await expectNoOverflow(page, "Manual first-round pair pickers");
    await page.getByRole("tab", { name: fil ? "Ayon sa puwesto sa pool" : "By pool finish" }).click();
  }, SIZES));
  problems.push(...await checkMatrix(page, BATCH, "knockout-review", `${base}/standings/knockout?step=3`, async (locale) => {
    const fil = locale === "fil";
    await page.getByRole("textbox", { name: fil ? "Dahilan" : "Reason", exact: true }).filter({ visible: true }).fill("Dummy bracket review");
    await page.getByRole("button", { name: fil ? "I-preview ang bracket" : "Preview the bracket" }).click();
    await expect(page.getByRole("region", { name: fil ? "Ang magbabago" : "What changes", exact: true })).toBeVisible();
  }, SIZES));
  await confirm("bracket", { slots: suggestSlots((await advancement()).qualifiers) });
  for (const node of (await advancement()).nodes.filter((entry) => entry.stage === "quarterfinal")) await play(node.fixture_id!, "a");
  problems.push(...await checkMatrix(page, BATCH, "knockout-bracket", `${base}/standings?done=knockout`, async () => {
    await expect(page.locator("[data-node]")).toHaveCount(7);
  }, SIZES));
  problems.push(...await checkMatrix(page, BATCH, "round-draw", `${base}/standings/draw`, async (locale) => {
    const fil = locale === "fil";
    await expect(page.locator("[data-draw-match]")).toHaveCount(2);
    await page.getByRole("button", { name: fil ? "Ang app ang bubunot" : "Draw for me" }).click();
    await page.getByRole("textbox", { name: fil ? "Dahilan" : "Reason", exact: true }).filter({ visible: true }).fill("Dummy round draw review");
    await page.getByRole("button", { name: fil ? "I-preview ang bunutan" : "Preview the draw" }).click();
    await expect(page.getByRole("region", { name: fil ? "Ang magbabago" : "What changes", exact: true })).toBeVisible();
  }, SIZES));
  expect(problems).toEqual([]);
});
