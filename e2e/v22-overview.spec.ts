import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, PHONE_WIDTHS, shotPath, setDevice, THEMES } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

test("v22-5 Overview fits with a long name, and the five tabs meet contrast over the hero", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(180_000);
  const email = uniqueEmail("overview");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const name = "Dummy tournament " + "VeryLongEventName".repeat(5);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(name)},'2026-12-12',2))`);
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,'[{"name":"A","players":["a"]},{"name":"B","players":["b"]},{"name":"C","players":["c"]},{"name":"D","players":["d"]}]');
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) team));
    select 'true'::jsonb`);
  const url = `/admin/tournaments/${id}`;
  const nav = page.getByRole("navigation", { name: "Desk", exact: true });
  expect(await checkMatrix(page, "v22-5", "overview", url, async (locale) => {
    const desktop = page.viewportSize()!.width >= 1024;
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    await expect(nav).toHaveCount(1);
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute("href", url);
    const lineCount = (node: Element) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    };
    const counts = page.locator("[data-overview-count]:visible");
    await expect(counts).toHaveCount(desktop ? 4 : 2);
    for (const count of await counts.all()) expect(await count.evaluate(lineCount)).toBe(1);
    const captions = ["Pool play", locale === "fil" ? "4 wala pa" : "4 not here yet"];
    if (desktop) {
      captions.splice(1, 0, locale === "fil" ? "naglalaro ngayon" : "playing now");
      captions.push(locale === "fil" ? "kailangang i-check" : "items to check");
    }
    await expect(page.locator("[data-overview-count]:visible + p")).toHaveText(captions);
    if (desktop) {
      await expect(page.locator("[data-overview-stepper]:visible").locator('[aria-current="step"]')).toContainText("Pool play");
      await expect(page.getByRole("region", { name: locale === "fil" ? "Kailangan ka" : "Needs you" })).toBeVisible();
      await expect(nav).toHaveAttribute("data-sidebar-event", "");
      await expect(page.getByRole("navigation", { name: "Main menu" })).toHaveCount(0);
    } else {
      await expect(nav.getByRole("link")).toHaveCount(5);
      for (const tab of await nav.getByRole("link").all()) {
        expect(await tab.locator("span").last().evaluate(lineCount)).toBe(1);
      }
      const box = (await nav.boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 32);
    }
  }, [...PHONE_WIDTHS, { width: 1024, height: 768 }, { width: 1440, height: 900 }])).toEqual([]);

  const iconShapes = (scope: ReturnType<typeof page.locator>) => scope.locator("a").evaluateAll((links) =>
    Object.fromEntries(links.flatMap((link) => {
      const icon = link.querySelector("svg");
      const href = link.getAttribute("href");
      return icon && href ? [[href, icon.innerHTML]] : [];
    })));
  const sidebarIcons = await iconShapes(nav);
  const destinations = ["", "/desk", "/desk/arrivals", "/standings", "/setup", "/teams", "/draw", "/board", "/details"];
  const shapes = destinations.map((destination) => sidebarIcons[url + destination]);
  expect(shapes.every(Boolean)).toBe(true);
  expect(new Set(shapes).size).toBe(9);

  for (const route of ["teams", "draw", "board"]) {
    await page.goto(`${url}/${route}`);
    await expect(nav).toHaveAttribute("data-sidebar-event", "");
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute("href", `${url}/${route}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const measurements = [];
  for (const theme of THEMES) {
    await setDevice(page, "en", theme);
    await page.goto(url);
    await expect(nav).toBeVisible();
    const mobileIcons = { ...await iconShapes(nav), ...await iconShapes(page.getByRole("main").getByRole("list").filter({ visible: true })) };
    for (const destination of destinations) expect(mobileIcons[url + destination]).toBe(sidebarIcons[url + destination]);
    const result = await nav.evaluate((bar) => {
      const hero = document.querySelector("[data-next]")!;
      const rgb = (s: string) => s.match(/[\d.]+/g)!.map(Number);
      const over = (f: number[], b: number[]) => b.slice(0, 3).map((channel, i) => f[i] * (f[3] ?? 1) + channel * (1 - (f[3] ?? 1)));
      const luma = (c: number[]) => c.slice(0, 3).map((n) => n / 255).reduce((v, n, i) =>
        v + [0.2126, 0.7152, 0.0722][i] * (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4), 0);
      const glass = getComputedStyle(bar);
      const backing = rgb(getComputedStyle(hero).backgroundColor);
      const base = over(rgb(glass.backgroundColor), backing);
      return [...bar.querySelectorAll("a")].map((a) => {
        const style = getComputedStyle(a);
        const fg = luma(rgb(style.color));
        const bg = luma(over(rgb(style.backgroundColor), base));
        return { label: a.textContent, ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
      });
    });
    for (const tab of result) expect(tab.ratio, `${theme} ${tab.label}`).toBeGreaterThanOrEqual(4.5);
    measurements.push({ theme, tabs: result });
  }
  writeFileSync(shotPath("v22-5", "hero-contrast").replace(/\.png$/, ".json"), JSON.stringify(measurements, null, 2));
});
