import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { setDevice, shotPath } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";
import { PRESET } from "../src/lib/tournament/advancement/rules";

const container = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_PickleBallSystem";
const state = (email: string, id: string) => localAdminRpc<DeskState>(email, `select public.tournament_desk_state(${q(id)})`);

async function event(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const email = uniqueEmail("t2-courts");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, "select to_jsonb(public.admin_create_tournament('Dummy Cup',null,2))");
  const roster = Array.from({ length: 32 }, (_, i) => {
    const name = `Dummy ${String.fromCharCode(65 + Math.floor(i / 4))}${1 + i % 4}`;
    return { name, players: [`Player ${i + 1}`] };
  });
  const teams = await localAdminRpc<{ id: string; name: string }[]>(email, `
    select public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(roster))}::jsonb);
    select teams from public.admin_get_tournament_state(${q(id)})`);
  const ordered = roster.map(({ name }) => teams.find((team) => team.name === name)!.id);
  const pools = Array.from({ length: 8 }, (_, i) => ordered.slice(i * 4, i * 4 + 4));
  await localAdminRpc(email, `
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,${q(JSON.stringify(pools))}::jsonb);
    select to_jsonb(public.admin_tournament_desk(${q(id)},2,'settings','{"courts":2,"rest":0,"points":2,"margin":1,"needed":1,"format":"rally","confirmed":true}'));
    select 'true'::jsonb`);
  const missing = [ordered[8], ordered[9]];
  const initial = await state(email, id);
  const last = initial.fixtures.find((match) => missing.includes(match.team_a) && missing.includes(match.team_b))!;
  const sql = (statement: string) => execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-q", "-v", "ON_ERROR_STOP=1", "-c", statement]);
  sql(`update public.tournament_teams set arrived_at=now() where tournament_id=${q(id)} and id not in (${missing.map(q).join(",")})`);
  function finishOthers() {
    sql(`update public.tournament_fixtures
      set status='finished',court_number=1,started_at=now()-interval '1 minute',finished_at=now(),winner=team_a,
        games='[{"a":2,"b":0}]',scoring_rules='{"points":2,"margin":1,"games":1,"format":"rally"}'
      where tournament_id=${q(id)} and id<>${q(last.id)}`);
  }
  return { id, email, last, missing, finishOthers };
}

test("T2 Courts show every absent team, the last fixture and the age of a call", async ({ page }) => {
  test.setTimeout(90_000);
  const { id, email, last, missing, finishOthers } = await event(page);
  const base = `/admin/tournaments/${id}`;
  const tab = (name: string) => page.getByRole("navigation", { name: "Desk" }).getByRole("link", { name, exact: true }).click();
  const courts = page.locator("[data-court-grid]");
  const waiting = page.getByRole("region", { name: "Waiting to play" });
  const held = page.getByRole("region", { name: "Held: team not here" });
  await page.goto(base);
  await expect(held.getByRole("link")).toHaveText([/Dummy C1.*3 matches held/, /Dummy C2.*3 matches held/]);
  await tab("Courts");
  await expect(held.getByRole("link")).toHaveText([/Dummy C1.*Pool C.*3 matches held/, /Dummy C2.*Pool C.*3 matches held/]);
  await expect(waiting.getByRole("listitem").first()).toContainText(/Held: Waiting for Dummy C[12].*to arrive/);
  await expect(waiting.getByTestId(`waiting-${last.id}`)).toBeVisible();
  await expect(courts.getByText("Coming up", { exact: false })).toHaveCount(2);
  const suggested = await courts.locator("[data-court] ul").evaluateAll((cards) =>
    cards.map((card) => Array.from(card.querySelectorAll("li"), (team) => team.textContent).join(" vs ")));
  await waiting.getByRole("button", { name: /See all/ }).click();
  for (const match of suggested) await expect(waiting.getByText(match, { exact: true })).toHaveCount(0);
  await waiting.getByRole("button", { name: "Show fewer" }).click();
  await page.screenshot({ path: shotPath("t2-courts", "after-courts"), fullPage: true });

  for (const court of [1, 2]) {
    await page.getByRole("button", { name: `Call to Court ${court}` }).click();
    await expect(page.locator(`[data-court="${court}"]`)).toHaveAttribute("data-state", "called");
  }
  await waiting.getByRole("button", { name: /See all/ }).click();
  await expect(waiting.getByText(/Waiting for a free court/).first()).toBeVisible();
  for (const court of [1, 2]) {
    await page.getByRole("button", { name: `More for Court ${court}` }).click();
    await page.getByRole("dialog", { name: `Court ${court}` }).getByRole("button", { name: "Cancel call" }).click();
    await expect(page.locator(`[data-court="${court}"]`)).toHaveAttribute("data-state", "free");
  }

  await held.getByRole("link", { name: /Dummy C1/ }).click();
  await expect(page).toHaveURL(`${base}/desk/arrivals?team=${missing[0]}`);
  await expect(page.getByRole("searchbox", { name: "Search team or player" })).toHaveValue("Dummy C1");
  await expect(page.getByRole("button", { name: /^All here:/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "All here: Dummy C1" })).toBeEnabled();
  await page.getByRole("button", { name: "All here: Dummy C1" }).click();
  await expect.poll(async () => (await state(email, id)).teams.find((team) => team.id === missing[0])?.arrived).toBeTruthy();
  await tab("Courts");
  await expect(held.getByRole("link")).toHaveText([/Dummy C2.*3 matches held/]);

  finishOthers();
  await tab("Overview");
  const hero = page.locator("[data-next]:visible");
  await expect(hero.getByRole("heading", { name: "1 match left: Pool C · Dummy C2 isn't here" })).toBeVisible();
  await expect(hero.getByRole("link", { name: "Go to Courts" })).toHaveCount(0);
  await expect(page.getByText("47/48", { exact: true })).toBeVisible();
  await expect(held.getByRole("link")).toHaveText([/Dummy C2.*1 match held/]);
  await page.screenshot({ path: shotPath("t2-courts", "after-overview-47-of-48"), fullPage: true });

  const forfeit = `team=${missing[1]}&match=${last.id}`;
  await hero.getByRole("link", { name: "Record a forfeit" }).click();
  await expect(page).toHaveURL(`${base}/standings/exceptions?${forfeit}`);
  await page.locator('[data-knockout-rules="pending"]:visible a').click();
  await expect(page.getByRole("link", { name: "Exceptions", exact: true })).toHaveAttribute("href", `${base}/standings/exceptions?${forfeit}`);
  const payload = q(JSON.stringify({ rules: PRESET, reason: "Dummy standard rules" }));
  const preview = await localAdminRpc<{ token: string }>(email, `select public.admin_preview_tournament_advancement(${q(id)},'rules',${payload}::jsonb)`);
  await localAdminRpc(email, `select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},gen_random_uuid(),'rules',${payload}::jsonb,true)`);
  await page.getByRole("link", { name: "Exceptions", exact: true }).click();
  await expect(page.getByLabel("Affected team")).toHaveValue(missing[1]);
  await expect(page.getByLabel("Outcome type")).toHaveValue("forfeit");
  await expect(page.getByLabel("Affected match")).toHaveValue(last.id);
  expect((await state(email, id)).fixtures.find((match) => match.id === last.id)?.status).toBe("scheduled");

  await setDevice(page, "fil", "light");
  await page.goto(base);
  await expect(hero.getByRole("heading", { name: /1 match ang natitira: Pool C · Wala pa ang Dummy C2/ })).toBeVisible();
  await expect(hero.getByRole("link", { name: "Buksan ang Arrivals" })).toHaveAttribute("href", `${base}/desk/arrivals?team=${missing[1]}`);
  await expect(hero.getByRole("link", { name: "Mag-record ng forfeit" })).toHaveAttribute("href", `${base}/standings/exceptions?${forfeit}`);
  await setDevice(page, "en", "light");
  await page.goto(base);
  await hero.getByRole("link", { name: "Open Arrivals" }).click();
  await expect(page).toHaveURL(`${base}/desk/arrivals?team=${missing[1]}`);
  await expect(page.getByRole("button", { name: /^All here:/ })).toHaveCount(1);
  await page.getByRole("button", { name: "All here: Dummy C2" }).click();
  await expect.poll(async () => (await state(email, id)).fixtures.find((match) => match.id === last.id)?.ineligible).toBeNull();
  await tab("Overview");
  await hero.getByRole("link", { name: "Go to Courts" }).click();
  await expect(held).toHaveCount(0);
  await expect(waiting).toContainText("The next matches are shown on the free court cards.");
  await page.getByRole("button", { name: "Call to Court 1" }).click();
  await expect(page.getByText("Called just now", { exact: true })).toBeVisible();
  await expect(page.getByText("Called just now", { exact: true })).not.toHaveClass(/text-warn/);
  const savedCall = (await state(email, id)).fixtures.find((match) => match.id === last.id)!;
  const calledAt = Date.parse(savedCall.called_at!);
  await page.clock.setFixedTime(calledAt + 12 * 60_000 + 5_000);
  await page.reload();
  const oldCall = page.getByText("Called 12 min ago", { exact: true });
  await expect(oldCall).toHaveClass(/text-warn/);
  await expect(page.getByRole("button", { name: "Start match" })).toBeVisible();
  expect((await state(email, id)).fixtures.find((match) => match.id === last.id)?.status).toBe("called");
  await page.screenshot({ path: shotPath("t2-courts", "after-called-12-min"), fullPage: true });
});
