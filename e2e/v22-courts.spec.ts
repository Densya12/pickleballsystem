import { expect, test, type Page } from "@playwright/test";
import type { DeskState } from "../src/lib/tournament/desk";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, expectNoOverflow, PHONE_WIDTHS, shotPath } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

const SIZES = [...PHONE_WIDTHS, { width: 1440, height: 900 }];
const BATCH = "v22-6";
const LONG_TEAM = "Dummy Peña " + "MahabangPangalan".repeat(5);
const LONG_WAITING = ["Dummy East ", "Dummy West "].map((prefix) => prefix + "MahabangPangalan".repeat(5));

async function event(page: Page, courts: number) {
  const email = uniqueEmail("v22-courts");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Dummy v22 Courts'))`);
  const teams = [LONG_TEAM, ...LONG_WAITING, ...Array.from({ length: 5 }, (_, i) => `Dummy team ${i + 4}`)]
    .map((name, i) => ({ name, players: [`Dummy player ${i + 1}`] }));
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))});
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) team));
    select 'true'::jsonb`);
  const stateSql = `public.tournament_desk_state(${q(id)})`;
  const state = () => localAdminRpc<DeskState>(email, `select ${stateSql}`);
  const op = (kind: string, args: unknown) => localAdminRpc(email,
    `select to_jsonb(public.admin_tournament_desk(${q(id)},(${stateSql}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  await op("settings", { courts, rest: 0, points: 11, margin: 2, needed: 3, format: "side_out", confirmed: true, per_game: [{ game: 1, name: "Open Doubles" }] });
  const opening = (await state()).fixtures.filter((fixture) => fixture.round_number === 1);
  const first = opening.find((match) => [match.name_a, match.name_b].includes(LONG_TEAM))!;
  const waiting = opening.find((match) => match.id !== first.id
    && [match.name_a, match.name_b].some((name) => LONG_WAITING.includes(name)))!;
  const others = opening.filter((match) => match.id !== first.id && match.id !== waiting.id);
  // Leave one fixture waiting for arrivals. The six-court layout shows Playing, Called and Free together.
  for (const match of courts === 1 ? [first] : [first, ...others.slice(0, 2)]) {
    for (const team of [match.team_a, match.team_b]) await op("arrival", { team, arrived: true });
  }
  if (courts > 1) {
    await op("call", { match: first.id, court: 1 });
    await op("call", { match: others[0].id, court: 2 });
    const revision = `(select (f->>'score_revision')::int from jsonb_array_elements(${stateSql}->'fixtures') f where f->>'id'=${q(first.id)})`;
    await localAdminRpc(email, `
      select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'start','{}');
      select public.tournament_score(${q(first.id)},${revision},gen_random_uuid(),'point','{"side":"a","delta":1}')`);
  }
  return `/admin/tournaments/${id}/desk`;
}

for (const courts of [1, 6]) {
  test(`v22-6 Courts, Choose match and Arrivals fit with ${courts} court(s)`, { tag: "@fit" }, async ({ page }) => {
    test.setTimeout(240_000);
    const url = await event(page, courts);
    const cards = page.locator("[data-court]:visible");
    const grid = page.locator("[data-court-grid]:visible");
    const suffix = `${courts}-court`;
    const problems = await checkMatrix(page, BATCH, `courts-${suffix}`, url, async (locale, text) => {
      const fil = locale === "fil";
      const width = page.viewportSize()!.width;
      const theme = await page.locator("html").getAttribute("data-theme");
      const filters = page.getByRole("tablist", { name: fil ? "Salain ang mga court" : "Filter courts" });
      await expect(filters.getByRole("tab")).toHaveCount(4);
      await expect(cards).toHaveCount(courts);
      for (const card of await cards.all()) {
        const status = card.locator("[data-status]:visible");
        await expect(status).toHaveCount(1);
        await expect(status).toHaveAttribute("data-status", (await card.getAttribute("data-state"))!);
      }
      await expect(page.locator("[data-sync=saved]:visible")).toHaveText(fil ? "Na-save lahat" : "All saved");
      if (width < 1024) await expect(cards.first().getByText(LONG_TEAM, { exact: true })).toBeVisible();
      else await expect(cards.first().locator(`[title*="${LONG_TEAM}"]`).filter({ visible: true })).toBeVisible();
      if (courts === 1) {
        expect((await cards.first().locator("..").boundingBox())!.width).toBe((await grid.boundingBox())!.width);
      } else {
        if (width < 1024) await expect(cards.first()).toContainText("Game 1 · Open Doubles", { useInnerText: true });
        else await expect(cards.first().getByText("Pool A · R1 · G1", { exact: true })).toBeVisible();
        if (width === 1440 && text === 100) {
          expect(await grid.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length)).toBe(4);
        }
      }

      await expectNoOverflow(page, `Courts before opening the picker (${suffix}, ${width}, ${locale}, ${theme}, ${text}%)`);
      const court = courts === 1 ? 1 : 4;
      const freeCard = cards.and(page.locator(`[data-court="${court}"]`));
      const choose = courts === 1
        ? freeCard.getByRole("button", { name: fil ? "Iba pa para sa Court 1" : "More for Court 1" })
        : freeCard.getByRole("button", { name: fil ? "Pumili ng match" : "Choose match" });
      await expect(choose).toHaveClass(/\bbg-chip\b/);
      await expect(choose).not.toHaveClass(/\bglass\b/);
      expect(await choose.evaluate((button) => getComputedStyle(button).boxShadow)).toBe("none");
      await choose.evaluate((button) => button.scrollIntoView({ block: "center" }));
      await choose.tap();
      const sheet = page.getByRole("dialog", { name: `Court ${court}` });
      if (courts === 1) {
        await sheet.getByRole("button", { name: fil ? "Pumili ng ibang match" : "Choose another match" }).tap();
      }
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute("data-sheet", "medium");
      await expect(sheet.getByText(fil ? "Makikita rin sa public board ang mga tinawag na team." : "Called teams also appear on the public board.")).toBeInViewport();
      await expect(sheet.locator('li[data-callable="true"]').first()).toBeInViewport();
      await expect(sheet.locator('li[data-callable="false"]').first()).toContainText(fil ? "Hintay" : "Wait");
      await expectNoOverflow(page, `Choose match (${suffix}, ${width}, ${locale}, ${theme}, ${text}%)`);
      await page.screenshot({ path: shotPath(BATCH, `choose-${suffix}-${width}-${locale}-${theme}-${text}`) });
      await page.keyboard.press("Escape");
      await expect(sheet).not.toBeVisible();
      await expect(choose).toBeFocused();
      const free = filters.getByRole("tab", { name: fil ? "Bakante" : "Free", exact: true });
      await free.evaluate((tab) => tab.scrollIntoView({ block: "center" }));
      await free.tap();
      await expect(cards).toHaveCount(courts === 1 ? 1 : 4);
      const all = filters.getByRole("tab", { name: fil ? "Lahat" : "All", exact: true });
      await all.evaluate((tab) => tab.scrollIntoView({ block: "center" }));
      await all.tap();
    }, SIZES);

    problems.push(...await checkMatrix(page, BATCH, `arrivals-${suffix}`, `${url}/arrivals`, async (locale) => {
      const arrived = courts === 1 ? 2 : 6;
      const desktop = page.viewportSize()!.width >= 1024;
      if (desktop) {
        await expect(page.getByRole("tablist", { name: locale === "fil" ? "Ipakita" : "Show" })
          .getByRole("tab", { name: locale === "fil" ? "Lahat" : "All", exact: true })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("combobox")).toHaveCount(0);
      } else {
        await expect(page.getByRole("combobox")).toHaveValue("incomplete");
        const completed = page.getByRole("button", { name: new RegExp(`^${arrived} (complete|kumpleto)$`) });
        await expect(completed).toHaveAttribute("aria-expanded", "false");
        await expect(page.locator("[data-attendance=complete]")).toHaveCount(0);
        await completed.click();
      }
      await expect(page.locator("[data-attendance=absent]")).toHaveCount(8 - arrived);
      await expect(page.locator("[data-attendance=complete]")).toHaveCount(arrived);
      const card = page.getByRole("listitem", { name: LONG_TEAM, exact: true });
      await card.getByRole("button", { name: `Players: ${LONG_TEAM}` }).click();
      const player = card.getByRole("button", { name: "Dummy player 1", exact: true });
      await expect(player).toHaveAttribute("aria-pressed", "true");
      if (courts > 1) {
        await expect(player).toBeDisabled();
        if (desktop) {
          const reminder = card.getByText(locale === "fil"
            ? "Mag-iwan ng isang naka-check in habang nasa court ang team."
            : "Keep at least one player checked in while the team is on court.", { exact: true });
          await expect(reminder).toHaveCount(0);
          await player.press("Enter");
          await expect(reminder).toBeVisible();
          await expect(player).toHaveAttribute("aria-pressed", "true");
        }
      }
      expect((await player.boundingBox())!.height).toBeGreaterThanOrEqual(desktop ? 44 : 36);
    }, SIZES));
    expect(problems).toEqual([]);
  });
}
