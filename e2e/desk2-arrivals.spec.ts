import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

async function seedArrivals(page: Page) {
  const email = uniqueEmail("d2-arrivals");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, "select to_jsonb(public.admin_create_tournament('Dummy laptop arrivals'))");
  const roster = ["San Nicolas", "Dagat", "Ulap", "Bituin"].map((name) => ({
    name: `Barangay ${name}`, players: [`${name} Ana`, `${name} Bea`],
  }));
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb);
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,
      (select jsonb_agg(teams order by pool) from (
        select (position - 1) / 2 as pool, jsonb_agg(team->'id' order by position) as teams from (
          select team, row_number() over (order by team->>'name') as position
          from public.admin_get_tournament_state(${q(id)}) s, jsonb_array_elements(s.teams) team
        ) rostered group by pool
      ) pools));
    select 'true'::jsonb`);

  return `/admin/tournaments/${id}/desk/arrivals`;
}

test("D2-2 Arrivals uses a stable laptop list and one floating Undo bar", async ({ page }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const url = await seedArrivals(page);
  await page.goto(url);
  const rows = page.locator("[data-attendance]:visible");
  await expect(rows).toHaveCount(4);
  const status = page.getByRole("tablist", { name: "Show" });
  const pools = page.getByRole("tablist", { name: "Filter by pool" });
  for (const [width, height] of [[1440, 900], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await expect(rows).toHaveCount(4);
    const expand = page.getByRole("button", { name: "Expand sidebar" });
    if (await expand.isVisible()) await expand.click();
    for (const sidebar of ["open", "collapsed"]) {
      if (sidebar === "collapsed") await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(page.getByRole("button", { name: sidebar === "open" ? "Collapse sidebar" : "Expand sidebar" })).toBeVisible();
      const positions = await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
      expect(new Set(positions).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
  await expect(status.getByRole("tab", { name: "All", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(pools.getByRole("tab", { name: "A", exact: true })).toBeVisible();
  const san = page.getByRole("listitem", { name: "Barangay San Nicolas", exact: true });
  await expect(san.getByRole("button", { name: "Players: Barangay San Nicolas" })).toHaveText("San Nicolas");
  await page.evaluate(() => document.fonts.ready);

  const bounds = () => rows.evaluateAll((nodes) => nodes.map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { name: node.getAttribute("aria-label"), x, y, width, height };
  }));
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect.poll(() => page.locator("[data-sidebar-content]").evaluate((node) => getComputedStyle(node).paddingLeft)).toBe("256px");
  const before = await bounds();
  await san.getByRole("button", { name: "All here: Barangay San Nicolas" }).click();
  const toast = page.locator('[data-toast="arrivals-undo"]:visible');
  await expect(toast).toHaveCount(1);
  await expect(toast.getByText("Saved: San Nicolas, 2 of 2 here")).toBeVisible();
  await expect(toast).toHaveCSS("position", "fixed");
  await expect(toast.getByRole("button", { name: /^Undo/ })).toHaveAccessibleName(/^Undo \((?:2[7-9]|30)s\)$/);
  await expect(san).toHaveAttribute("data-attendance", "complete");
  expect(await bounds()).toEqual(before);
  await expect(san.getByText("All 2 here")).toBeVisible();
  await expect(toast).toHaveCSS("left", "256px");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(toast).toHaveCSS("left", "76px");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(toast).toHaveCSS("left", "256px");

  await toast.getByRole("button", { name: /^Undo/ }).click();
  await expect(toast).toHaveCount(0);
  await expect(san).toHaveAttribute("data-attendance", "absent");
  expect(await bounds()).toEqual(before);
  const search = page.getByRole("searchbox", { name: "Search team or player" });
  await search.fill("San Nicolas Ana");
  await search.press("Enter");
  await expect(san).toBeFocused();
  await expect(rows).toHaveCount(1);
  await san.getByRole("button", { name: /^Players:/ }).click();
  await expect(san.getByText("Tap a name to mark them here or not here.")).toBeVisible();
  await san.getByRole("button", { name: "San Nicolas Ana" }).click();
  await expect(san.getByRole("button", { name: "San Nicolas Ana" })).toHaveAttribute("aria-pressed", "true");
  await expect(san).toContainText("1/2 · missing San Nicolas Bea");
  await search.fill("");
  await status.getByRole("tab", { name: /^Missing/ }).click();
  await expect(rows).toHaveCount(4);
  await status.getByRole("tab", { name: /^Complete/ }).click();
  await expect(rows).toHaveCount(0);
});
