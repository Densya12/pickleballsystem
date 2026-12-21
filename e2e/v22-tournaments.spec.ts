import { expect, test, type Locator, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { capturePage, checkMatrix, expectNoOverflow, shotPath } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

const LIST = "/admin/tournaments";
const PHONE = { width: 390, height: 844 };
const READ_ONLY = "This tournament is archived. Move it back to Active to make changes.";
const roster = JSON.stringify(Array.from({ length: 4 }, (_, i) => ({ name: `Team ${i + 1}`, players: [`Player ${i + 1}`] })));
const search = (page: Page) => page.getByRole("searchbox", { name: "Search tournaments" });
// Section G: each row is a block (name link, pill, meta line, actions); its name links to the overview.
const rowLink = (page: Page, id: string) => page.getByRole("tabpanel").locator(`a[data-tournament-name][href="${LIST}/${id}"]`);
const row = (page: Page, id: string) => page.getByRole("tabpanel").locator(`[data-tournament-row="${id}"]`);
// The tabs carry counts ("Drafts 2"), which change as other workers add events.
const tab = (page: Page, label: string) => page.getByRole("tab", { name: new RegExp(`^${label} \\d+$`) });
const menuButton = (page: Page, name: string) => page.getByRole("button", { name: `Actions for ${name}`, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });

async function admin(page: Page) {
  const email = uniqueEmail("v22-tournaments");
  makePlatformAdmin(email);
  await page.setViewportSize(PHONE);
  await signInFrom(page, LIST, email);
  await expect(page.getByRole("heading", { level: 1, name: "Tournaments" })).toBeVisible();
  return email;
}

async function seed(email: string, name: string, drawn: boolean) {
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(name)},'2026-12-12',2))`);
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(roster)}); select 'true'::jsonb`);
  if (drawn) await localAdminRpc(email, `
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s, jsonb_array_elements(s.teams) team));
    select 'true'::jsonb`);
  return id;
}

async function pressMenu(page: Page, name: string, action: string) {
  await menuButton(page, name).click();
  await dialog(page, name).getByRole("button", { name: action, exact: true }).click();
}

async function swipeLeft(page: Page, row: Locator) {
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const x = Math.round(box.x + box.width * 0.65);
  // The name line: clear of the action buttons, which ignore swipes.
  const y = Math.round(box.y + 22);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - 85, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

test("v22-4 Delete a draft by menu; swipe reveals the same confirmation", async ({ page }) => {
  const email = await admin(page);
  const name = `Delete dummy Peña ${Date.now()}`;
  const id = await seed(email, name, false);
  await page.reload();
  await expect(page.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await tab(page, "Drafts").click();
  await search(page).fill(name.replace("Peña", "pena"));
  const link = rowLink(page, id);
  await expect(row(page, id)).toContainText("Setup · 4 teams · 2 courts");
  await expect(row(page, id)).toContainText("Draft");

  await swipeLeft(page, row(page, id));
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  await page.getByRole("tabpanel").getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = dialog(page, "Delete draft?");
  await expect(confirm).toContainText(`${name} and its roster (4 teams) will be permanently deleted. This can't be undone.`);
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(link).toBeVisible();

  await pressMenu(page, name, "Delete");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(link).toHaveCount(0);
  expect(await localAdminRpc(email, `select to_jsonb(count(*)) from public.admin_tournament_list() where id=${q(id)}`)).toBe(0);
});

test("v22-4 Archive, read the desk, restore, and archive again from Setup", async ({ page }) => {
  test.setTimeout(90_000);
  const email = await admin(page);
  const name = `Archive dummy ${Date.now()}`;
  const id = await seed(email, name, true);
  const base = `${LIST}/${id}`;
  await page.reload();
  await search(page).fill(name);
  const link = rowLink(page, id);
  await expect(row(page, id)).toContainText("Ready");
  await pressMenu(page, name, "Archive");
  const confirm = dialog(page, "Archive tournament");
  await expect(confirm).toContainText(`${name} isn't finished. Archive anyway?`);
  await confirm.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(link).toHaveCount(0);

  await tab(page, "Archived").click();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
  await expect(page.locator("[data-next]")).toHaveCount(0);
  await page.goto(`${base}/standings`);
  await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pools", exact: true }).getByRole("table", { name: "Pool A" })).toBeVisible();
  await expect(page.getByText(READ_ONLY, { exact: true })).toHaveCount(1);
  await expect(page.locator("[data-stage]")).toHaveCount(0);
  await page.getByRole("tab", { name: "Knockout", exact: true }).click();
  await expect(page.getByRole("region", { name: "Bracket", exact: true })).toBeVisible();
  await expect(page.locator("[data-stage]")).toHaveCount(0);
  await page.goto(`${base}/desk/arrivals`);
  await expect(page.getByRole("button", { name: /^All here:/ }).first()).toBeDisabled();

  await page.goto(LIST);
  await tab(page, "Archived").click();
  await search(page).fill(name);
  await pressMenu(page, name, "Move back to Active");
  await dialog(page, "Move back to Active").getByRole("button", { name: "Move back to Active", exact: true }).click();
  await expect(link).toHaveCount(0);
  await tab(page, "Active").click();
  await expect(link).toBeVisible();
  await page.goto(`${base}/desk/arrivals`);
  await expect(page.getByRole("button", { name: /^All here:/ }).first()).toBeEnabled();

  await page.goto(`${base}/setup`);
  const archiveNote = page.getByText("Archived tournaments move to the Archived list. Scores stay saved.", { exact: true }).filter({ visible: true });
  await expect(archiveNote).toHaveCount(1);
  await page.getByRole("button", { name: "Archive tournament", exact: true }).click();
  await confirm.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archive tournament", exact: true })).toHaveCount(0);
});

test("v22-4 Overview menu archives a finished pools-only event without an unfinished warning", async ({ page }) => {
  const email = await admin(page);
  const name = `Finished dummy ${Date.now()}`;
  const id = await seed(email, name, false);
  const board = await localAdminRpc<{ code: string }>(email, `
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s, jsonb_array_elements(s.teams) team));
    select public.admin_tournament_desk(${q(id)},2,'settings','{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}');
    select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
  const matches = await localAdminRpc<string[]>(email, `
    do $$declare team jsonb; rev integer;
    begin
      for team in select value from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams) loop
        select revision into rev from public.admin_get_tournament_state(${q(id)});
        perform public.admin_tournament_desk(${q(id)},rev,'arrival',jsonb_build_object('team',team->>'id','arrived',true));
      end loop;
    end $$;
    select jsonb_agg(f->'id') from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') f`);
  for (const match of matches) {
    await localAdminRpc(email, `
      do $$declare f jsonb; rev integer;
      begin
        select revision into rev from public.admin_get_tournament_state(${q(id)});
        perform public.admin_tournament_desk(${q(id)},rev,'call',jsonb_build_object('match',${q(match)},'court',1));
        select (value->>'score_revision')::integer into rev
          from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') where value->>'id'=${q(match)};
        f := public.tournament_score(${q(match)},rev,gen_random_uuid(),'start','{}');
        for n in 1..2 loop
          f := public.tournament_score(${q(match)},(f->>'score_revision')::integer,gen_random_uuid(),'point',
            jsonb_build_object('side',case when f->>'team_a'=(
              select value->>'id' from public.admin_get_tournament_state(${q(id)}) s,jsonb_array_elements(s.teams)
              where value->>'id' in (f->>'team_a', f->>'team_b') order by value->>'name' limit 1
            ) then 'a' else 'b' end,'delta',1));
        end loop;
        perform public.tournament_score(${q(match)},(f->>'score_revision')::integer,gen_random_uuid(),'finalize','{}');
      end $$;
      select 'true'::jsonb`);
  }
  expect(matches).toHaveLength(6);
  await page.goto(`${LIST}/${id}`);
  await expect(page.locator("[data-next]")).toContainText("Done");
  await expect(page.locator("[data-next]")).toContainText("Champion: Team 1");
  await page.getByRole("navigation", { name: "Desk" }).getByRole("link", { name: "Standings" }).click();
  await expect(page.locator("[data-stage=champion]")).toContainText("Champion: Team 1");
  await expect(page.getByRole("link", { name: "Confirm knockout" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Desk" }).getByRole("link", { name: "Overview" }).click();
  await pressMenu(page, name, "Archive");
  const confirm = dialog(page, "Archive tournament");
  await expect(confirm.getByText(/isn't finished/)).toHaveCount(0);
  await confirm.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText(READ_ONLY, { exact: true })).toBeVisible();
  const publicPage = await page.context().browser()!.newPage();
  await publicPage.goto(new URL(`/t/${board.code}`, page.url()).href);
  await expect(publicPage.getByRole("heading", { name, exact: true })).toBeVisible();
  await publicPage.close();
});

test("v22-4 screen 02 fit across all tabs, languages, themes and text sizes", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(240_000);
  const email = await admin(page);
  const prefix = `Fit ${Date.now().toString(36)}`;
  const active = await seed(email, `${prefix} VeryLongUnbrokenTournamentNameForWrapping`, true);
  const draft = await seed(email, `${prefix} Draft`, false);
  const archived = await seed(email, `${prefix} Archived`, true);
  await localAdminRpc(email, `select public.admin_archive_tournament(${q(archived)},2,true); select 'true'::jsonb`);

  expect(await checkMatrix(page, "v22-4", "tournaments-active", LIST, async (lang, text) => {
    const fil = lang === "fil";
    await expect(page.getByRole("heading", { name: fil ? "Mga tournament Beta" : "Tournaments Beta", exact: true })).toBeVisible();
    await page.getByRole("searchbox", { name: fil ? "Maghanap ng tournament" : "Search tournaments" }).fill(prefix);
    const fit = await page.getByRole("tab").evaluateAll((buttons) => {
      // Lines of text in each tab (its label and count spans share a line): distinct line tops.
      const lines = buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
      });
      return { lines, rows: new Set(buttons.map((button) => button.getBoundingClientRect().top)).size };
    });
    expect(fit.lines, `${lang}, ${text}% at ${page.viewportSize()!.width}px`).toEqual([1, 1, 1]);
    expect(fit.rows).toBe(text === 200 ? 3 : 1);
    const activeTab = tab(page, fil ? "Aktibo" : "Active");
    const backKey = text === 200 ? "ArrowUp" : "ArrowLeft";
    const nextKey = text === 200 ? "ArrowDown" : "ArrowRight";
    await activeTab.press(nextKey);
    const draftsTab = tab(page, fil ? "Mga draft" : "Drafts");
    await expect(draftsTab).toBeFocused();
    await expect(draftsTab).toHaveAttribute("aria-selected", "true");
    await draftsTab.press(backKey);
    await expect(activeTab).toHaveAttribute("aria-selected", "true");
    // Lines of the title words (section G puts a Beta badge after them, which may wrap to its own line).
    const titleLines = await page.locator("[data-tournament-list-title]").evaluate((title) => {
      const range = document.createRange();
      range.selectNodeContents(title.firstChild!);
      return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
    });
    expect(titleLines).toBeLessThanOrEqual(2);
    const tabs = [
      { label: fil ? "Mga draft" : "Drafts", id: draft, key: "drafts" },
      { label: fil ? "Naka-archive" : "Archived", id: archived, key: "archived" },
    ];
    const suffix = `${page.viewportSize()!.width}-${lang}-${await page.locator("html").getAttribute("data-theme")}${text === 200 ? "-200" : ""}`;
    for (const item of tabs) {
      await tab(page, item.label).click();
      await expect(rowLink(page, item.id)).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoOverflow(page, `${item.key}-${suffix}`);
      await capturePage(page, shotPath("v22-4", `tournaments-${item.key}-${suffix}`));
    }
    await tab(page, fil ? "Aktibo" : "Active").click();
    await expect(rowLink(page, active)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
  })).toEqual([]);
});
