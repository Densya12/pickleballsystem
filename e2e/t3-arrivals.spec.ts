import { expect, test } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

test("T3 Arrivals checks in a team in one tap and keeps a short team's call private", async ({ page, browser }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 390, height: 290 });
  const email = uniqueEmail("t3-attendance");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, "select to_jsonb(public.admin_create_tournament('Dummy attendance',null,1))");
  const base = `/admin/tournaments/${id}`;
  const roster = ["San Nicolas", "Dagat", "Ulap", "Bituin"].map((name) => ({
    name: `Barangay ${name}`, players: ["Ana", "Bea", "Cai", "Dina", "Eli", "Faye"],
  }));
  await localAdminRpc(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb);
    select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,
      (select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  const state = () => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);
  const op = async (kind: string, args: unknown) =>
    localAdminRpc(email, `select to_jsonb(public.admin_tournament_desk(${q(id)},${(await state()).revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  await op("settings", { courts: 1, rest: 0, points: 2, margin: 1, needed: 1, format: "rally", confirmed: true });
  await page.goto(`${base}/desk/arrivals`);
  const san = page.getByRole("listitem", { name: "Barangay San Nicolas", exact: true });
  await expect(san.getByText("San Nicolas", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Show" })).toHaveValue("incomplete");
  await expect(san.getByRole("button", { name: "Ana", exact: true })).toHaveCount(0);
  const order = await page.locator("[data-attendance]").evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label")));
  await san.getByRole("button", { name: /^All here:/ }).click();
  await expect(san).toHaveAttribute("data-attendance", "complete");
  await expect(page.getByText("1/4 teams complete · 6/24 players")).toBeVisible();
  expect(await page.locator("[data-attendance]").evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label")))).toEqual(order);
  // The card stays in place during a gesture and folds once it leaves the viewport.
  await page.mouse.move(5, 120);
  await page.mouse.down();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(san).not.toBeInViewport();
  await expect(san).toHaveCount(1);
  await page.mouse.up();
  const foldedSan = page.getByRole("button", { name: "1 complete", exact: true });
  await expect(foldedSan).toHaveAttribute("aria-expanded", "false");
  await expect(san).toHaveCount(0);
  await foldedSan.click();
  await expect(san).toHaveAttribute("data-attendance", "complete");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(san).toHaveAttribute("data-attendance", "absent");
  await san.getByRole("button", { name: /^All here:/ }).click();
  await expect(san).toHaveAttribute("data-attendance", "complete");
  await san.getByRole("button", { name: /^Players:/ }).click();
  const ana = san.getByRole("button", { name: "Ana", exact: true });
  await expect(ana).toHaveAttribute("aria-pressed", "true");
  await expect(ana.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  await ana.click();
  await expect(ana).toHaveAttribute("aria-pressed", "false");
  await expect(ana.locator("svg")).toHaveCount(0);
  await expect(san).toContainText("5/6 · missing Ana");
  await page.getByRole("combobox", { name: "Show" }).selectOption("partial");
  await expect(page.locator("[data-attendance]")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Show" }).selectOption("incomplete");
  const snapshot = await state();
  const team = snapshot.teams.find((item) => item.name === "Barangay San Nicolas")!;
  const match = snapshot.fixtures.find((item) => [item.team_a, item.team_b].includes(team.id))!;
  const other = match.team_a === team.id ? match.name_b : match.name_a;
  const partner = page.getByRole("listitem", { name: other, exact: true });
  await partner.getByRole("button", { name: /^All here:/ }).click();
  await expect(partner).toHaveAttribute("data-attendance", "complete");

  const scorer = await browser.newContext();
  try {
    const scorerPage = await scorer.newPage();
    const account = uniqueEmail("t3-attendance-scorer");
    await signInFrom(scorerPage, "/tournaments", account);
    await op("assign", { court: 1, email: account });
    await page.goto(`${base}/desk`);
    const call = page.getByRole("button", { name: "Call to Court 1", exact: true });
    await expect(call).toContainText("5/6 · missing Ana");
    await call.click();
    const court = page.getByRole("main").locator('[data-court="1"]').filter({ visible: true });
    await expect(court).toHaveCount(1);
    await expect(court).toContainText("5/6 · missing Ana");
    await scorerPage.goto(`/tournaments/${id}?court=1`);
    await expect(scorerPage.getByText(/5\/6 · missing Ana/)).toBeVisible();

    const publication = await localAdminRpc<{ code: string }>(email,
      `select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
    await expect.poll(async () => {
      const response = await page.request.get(`/t/${publication.code}/data`);
      const body = await response.text();
      return response.ok() && body.includes("Barangay San Nicolas")
        && !/"(?:present_players|attendance)"\s*:|missing Ana|"Ana"/.test(body);
    }).toBe(true);

    await page.goto(`${base}/desk/arrivals`);
    await san.getByRole("button", { name: "Ana", exact: true }).click();
    await expect(san).toHaveAttribute("data-attendance", "complete");
    await expect(scorerPage.getByText(/5\/6 · missing Ana/)).toHaveCount(0);
    await op("cancel", { match: match.id });
    const current = await state();
    await localAdminRpc(email, `select to_jsonb(public.admin_archive_tournament(${q(id)},${current.revision},true))`);
    await page.reload();
    await expect(page.getByRole("button", { name: /^All here:/ }).first()).toBeDisabled();
    const complete = page.getByRole("button", { name: "2 complete", exact: true });
    await expect(complete).toHaveAttribute("aria-expanded", "false");
    await expect(san).toHaveCount(0);
    await complete.click();
    await san.getByRole("button", { name: /^Players:/ }).click();
    await expect(san.getByRole("button", { name: "Ana", exact: true })).toBeDisabled();
  } finally {
    await scorer.close();
  }
});
