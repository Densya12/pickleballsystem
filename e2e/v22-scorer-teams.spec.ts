import { expect, test, type Page } from "@playwright/test";
import { dictionaries as dictionary } from "../src/lib/i18n/dictionary";
import type { DeskState } from "../src/lib/tournament/desk";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, doubleText, expectNoOverflow, shotPath } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

const BATCH = "v22-8";
test.use({ deviceScaleFactor: 1 });
test.describe.configure({ mode: "default" });

async function draft(page: Page) {
  const email = uniqueEmail("v22-scorer-teams");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, "select to_jsonb(public.admin_create_tournament('Dummy v22 Scorer and Teams',null,1))");
  return { email, id };
}

const longName = "Dummy Barangay Talipapa " + "MahabangPangalan".repeat(4);

test("v22-8 Teams upload fits a 32-team preview with two advisory rows", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(180_000);
  const { email, id } = await draft(page);
  const csv = [
    "Team,Player 1,Player 2",
    ...Array.from({ length: 32 }, (_, i) => {
      const name = i === 0 ? longName : `Dummy Team ${i + 1}`;
      const player = i === 0 ? "Dummy Peña" : i === 1 ? "Dummy Pena" : `Dummy A ${i}`;
      return `${name},${player}${i === 0 ? "" : `,Dummy B ${i}`}`;
    }),
  ].join("\n");
  const url = `/admin/tournaments/${id}/teams`;
  expect(await checkMatrix(page, BATCH, "teams-upload", url, async (locale, size) => {
    const m = dictionary[locale].tournamentTeams;
    const u = dictionary[locale].rosterUpload;
    const t = dictionary[locale].tournament;
    if (page.viewportSize()?.width === 360 && size === 100) {
      const tabs = page.getByRole("tablist", { name: m.addTitle }).getByRole("tab");
      await expect(tabs).toHaveText(locale === "fil" ? ["Upload", "I-paste", "Magdagdag"] : ["Upload", "Paste", "Add team"]);
      expect(await tabs.evaluateAll((buttons) => buttons.map((button) => {
        const text = document.createRange();
        text.selectNodeContents(button);
        return text.getClientRects().length;
      }))).toEqual([1, 1, 1]);
    }
    await page.getByLabel(u.file, { exact: true }).setInputFiles({
      name: "dummy-teams-with-a-long-filename-for-the-fit-check.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    const columns = page.getByRole("region", { name: m.columnsTitle });
    await expect(columns.getByRole("switch", { name: m.headerLabel })).toBeChecked();
    await expect(page.getByText(m.fileRows(33), { exact: false })).toBeVisible();
    await expectNoOverflow(page, `Column mapping, ${locale} at ${size}%`);
    await columns.getByRole("button", { name: m.previewTeams }).click();
    const preview = page.getByRole("form", { name: m.previewTitle });
    const problems = preview.getByRole("region", { name: m.needsLook(2) });
    const result = preview.getByRole("heading", { name: m.lookRight(30, 32) });
    await expect(result).toBeVisible();
    await expect(preview.getByText(`${m.playerCount(63)} · ${m.perTeam(2)}`)).toBeVisible();
    await expect(problems.getByRole("listitem")).toHaveCount(2);
    await expect(problems).toContainText(m.sizeWarning(1, 2));
    await expect(problems).toContainText(m.repeatedPlayer("Dummy Peña", "Dummy Team 2"));
    await expect(preview.getByText(m.checkResults(32, m.usualSize))).toBeVisible();
    await expect(preview.getByRole("button", { name: m.save(32) })).toBeEnabled();
    const fix = problems.getByRole("button", { name: m.fixTeam(longName) });
    const replaceColor = await page.getByText(m.replaceFile, { exact: true }).evaluate((label) => getComputedStyle(label).color);
    await expect(fix).toHaveCSS("color", replaceColor);
    await fix.click();
    await expect(problems.getByRole("textbox", { name: t.teamName })).toHaveValue(longName);
    await expectNoOverflow(page, `Upload editor, ${locale} at ${size}%`);
    await problems.getByRole("button", { name: m.done }).click();
    await result.scrollIntoViewIfNeeded();
    const save = preview.getByRole("button", { name: m.save(32) });
    await expect(save).toBeInViewport();
    await expect(save.locator("..")).toHaveClass(/\bglass\b/);
  })).toEqual([]);
  // Accent-only name matches and a different team size are advisory, and save as spelled.
  const m = dictionary.fil.tournamentTeams;
  await page.getByRole("button", { name: m.save(32) }).click();
  await expect(page.getByText(m.savedTeams(32))).toBeVisible();
  const teams = await localAdminRpc<{ name: string; players: string[] }[]>(email,
    `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(teams).toHaveLength(32);
  expect(teams.find((team) => team.name === longName)?.players).toEqual(["Dummy Peña"]);
});

test("v22-8 Scorer fits long teams, the named deciding game, and three unsent points", { tag: "@fit" }, async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { email, id } = await draft(page);
  const scorerEmail = uniqueEmail("v22-scorer-phone");
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  try {
    const view = await phone.newPage();
    await signInFrom(view, "/tournaments", scorerEmail);
    const teams = ["Dummy A", "Dummy B", "Dummy C", "Dummy D"].map((name, i) => ({
      name: `${name} ${longName}`,
      players: [`Dummy Player ${i}`],
    }));
    const state = `public.tournament_desk_state(${q(id)})`;
    const snapshot = () => localAdminRpc<DeskState>(email, `select ${state}`);
    const desk = (kind: string, args: unknown) => `select to_jsonb(public.admin_tournament_desk(${q(id)},(${state}->>'revision')::int,${q(kind)},${q(JSON.stringify(args))}))`;
    await localAdminRpc(email, [
      `select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))})`,
      `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,
        (select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`,
    ].join(";"));
    const drawn = await snapshot();
    const match = drawn.fixtures[0];
    await localAdminRpc(email, [
      desk("settings", { courts: 1, rest: 0, points: 2, margin: 1, needed: 3, format: "rally", confirmed: true, per_game: [{ game: 5, name: "Deciding game", points: 21, confirm_end: true }] }),
      desk("assign", { court: 1, email: scorerEmail }),
      ...drawn.teams.map((team) => desk("arrival", { team: team.id, arrived: true })),
      desk("call", { match: match.id, court: 1 }),
    ].join(";"));

    const rev = `(select (f->>'score_revision')::int from jsonb_array_elements(${state}->'fixtures') f where f->>'id'=${q(match.id)})`;
    const score = (kind: string, args: unknown = {}) => `select public.tournament_score(${q(match.id)},${rev},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))})`;
    const points = (side: "a" | "b", n: number) => Array.from({ length: n }, () => score("point", { side, delta: 1 }));
    await localAdminRpc(email, [
      score("start"),
      ...(["a", "b", "a", "b"] as const).flatMap((side) => [...points(side, 2), score("next")]),
      ...points("a", 12), ...points("b", 7),
    ].join(";"));
    const url = `/tournaments/${id}`;
    expect(await checkMatrix(view, BATCH, "scorer", url, async (locale, size) => {
      const c = dictionary[locale].tournamentCourts;
      const sync = dictionary[locale].tournamentFlow.sync;
      const plus = (p: Page, n: number) => p.getByRole("button", { name: c.addPoint(match.name_a, n), exact: true });
      await expect(view.getByRole("link", { name: c.myCourts })).toBeVisible();
      await expect(view.getByText(sync.saved, { exact: true })).toBeVisible();
      await expect(view.getByText(`Pool A · ${c.gameOf(5, 5)} · Deciding game · ${c.gameTo(21)} · ${c.gamesTally(2, 2)}`)).toBeVisible();
      await expect(plus(view, 12)).toHaveAttribute("data-leading", "true");
      await expect(view.getByRole("navigation", { name: "Desk" })).toHaveCount(0);

      // One fresh browser per combination leaves the three queued points isolated from the saved match.
      const viewport = view.viewportSize()!;
      const offline = await browser.newContext({ viewport, storageState: await phone.storageState(), isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
      try {
        const screen = await offline.newPage();
        await screen.goto(url);
        await expect(plus(screen, 12)).toBeVisible();
        if (size === 200) await doubleText(screen);
        await offline.setOffline(true);
        for (let n = 12; n < 15; n++) await plus(screen, n).click();
        await expect(plus(screen, 15)).toHaveAttribute("data-unsent", "true");
        await expect(screen.getByText(c.notSent(3))).toBeVisible();
        await expect(screen.locator("[data-sync=offline]")).toHaveText(sync.waiting(3));
        const theme = await view.locator("html").getAttribute("data-theme");
        await expect(screen.locator("html")).toHaveAttribute("data-theme", theme!);
        await expectNoOverflow(screen, `Offline scorer, ${viewport.width} px, ${locale}, ${theme}, ${size}%`);
        await screen.screenshot({ path: shotPath(BATCH, `scorer-offline-${viewport.width}-${locale}-${theme}-${size}`), fullPage: true });
      } finally {
        await offline.close();
      }
    })).toEqual([]);
    expect((await snapshot()).fixtures[0].games.at(-1)).toEqual({ a: 12, b: 7 });
  } finally {
    await phone.close();
  }
});
